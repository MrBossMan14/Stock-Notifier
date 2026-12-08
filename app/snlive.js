// Stock Notifier live news: headlines and analyst ratings checked every 5 minutes by the
// "Live news" job on GitHub (no AI; see scripts/news_watch.py). Shared by the phone and PC apps.
(function (root) {
  "use strict";

  var URL = "https://raw.githubusercontent.com/MrBossMan14/Stock-Notifier/live/live.json";

  // version: the saved version a notification was about (its commit). That copy is never stale, while the
  // newest one can be up to 5 minutes old in GitHub's cache. Falls back to the newest if anything fails.
  function load(version) {
    var get = function (u) { return fetch(u, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); };
    var newest = function () { return get(URL + "?t=" + Date.now()); };
    if (!/^[0-9a-f]{7,40}$/.test(version || "")) return newest();
    return Promise.all([get(URL.replace("/live/", "/" + version + "/")).catch(function () { return null; }), newest().catch(function () { return null; })]).then(function (r) {
      var a = r[0], b = r[1];
      if (!a && !b) throw new Error("live news unavailable");
      return !a ? b : !b ? a : String(b.checked || "") > String(a.checked || "") ? b : a;
    });
  }
  function norm(n) { return String(n || "").toLowerCase().replace(/&/g, "").replace(/\s+(a|b|c|d|sdb)$/, "").replace(/[^a-z0-9åäöéü]/g, ""); }
  // Same company? "Saab B" = "Saab" = "SAAB", but "Avanza" (the bank) is not "Avanza Global" (a fund).
  function same(a, b) { a = norm(a); b = norm(b); return a.length >= 2 && a === b; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  // The weekly analyst list with the newer live ratings added. A firm's newest rating replaces its older one.
  function merge(analysts, live) {
    var out = { updated: analysts && analysts.updated, covers: analysts && analysts.covers, about: analysts && analysts.about, stocks: [] };
    ((analysts && analysts.stocks) || []).forEach(function (s) { out.stocks.push({ name: s.name, symbol: s.symbol, views: (s.views || []).slice() }); });
    ((live && live.ratings) || []).forEach(function (r) {
      var s = out.stocks.filter(function (x) { return (r.symbol && x.symbol === r.symbol) || same(x.name, r.name); })[0];
      if (!s) { s = { name: r.name, symbol: r.symbol || "", views: [] }; out.stocks.push(s); }
      var older = s.views.filter(function (v) { return v.firm.toLowerCase() === r.firm.toLowerCase(); })[0];
      if (older && String(older.date) >= String(r.date)) return;
      if (older) s.views.splice(s.views.indexOf(older), 1);
      s.views.unshift({ firm: r.firm, rating: cap(r.kind) + (r.rating === "upgrade" ? " (upgrade)" : r.rating === "downgrade" ? " (downgrade)" : r.rating === "new coverage" ? " (new coverage)" : ""),
        kind: r.kind, date: r.date, target: r.target || "", source: r.source, url: r.url, summary: r.summary, live: true });
    });
    return out;
  }

  // Does this headline mention something the user owns or follows?
  function mine(item, names) {
    return (item.companies || []).some(function (c) { return names.some(function (n) { return same(c, n); }); });
  }

  function ago(iso) {
    var m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (isNaN(m)) return "";
    if (m < 1) return "just now";
    if (m < 60) return m + " min ago";
    if (m < 24 * 60) return Math.round(m / 60) + " h ago";
    return new Date(Date.parse(iso)).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // Likely good or bad for the share, by simple word rules on the headline (no AI): a hint, not a verdict.
  function effectFor(n, names) {
    var e = n.effect || 0;
    if (n.effects && names) Object.keys(n.effects).forEach(function (c) { if (names.some(function (x) { return same(c, x); })) e = n.effects[c]; });
    return e;
  }
  function effectBadge(n, names) {
    var e = effectFor(n, names);
    return e > 0 ? '<span class="live-eff pos" title="Likely positive for the share">\u25B2</span>' : e < 0 ? '<span class="live-eff neg" title="Likely negative for the share">\u25BC</span>' : "";
  }

  // One row per headline: the clear one-sentence summary when there is one, else the headline itself.
  function rowsHtml(items, names, opts) {
    return items.map(function (n) {
      var own = names && mine(n, names) && !(opts && opts.plain);
      return '<div class="live-row' + (own ? " mine" : "") + (n.kind === "rating" ? " rating" : "") + '">' +
        '<div class="live-text">' + effectBadge(n, names) + (n.cause && n.cause !== "News" && n.kind !== "rating" ? '<span class="live-cause">' + esc(n.cause) + ":</span> " : "") + esc(n.summary || n.title) + "</div>" +
        '<div class="live-meta">' + (own ? '<span class="live-tag">Yours</span>' : "") + esc(ago(n.time)) + " · " +
        '<a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + esc(n.source) + "</a></div></div>";
    }).join("");
  }

  // Owned stocks that moved a lot today (from the shared price list). holdings: [{name, ticker}]
  function bigMoves(prices, holdings, limit) {
    var out = [], q = (prices && prices.quotes) || {};
    (holdings || []).forEach(function (h) {
      var x = h.ticker && q[h.ticker];
      if (!x || !x.prevClose) return;
      var pct = (Number(x.price) / Number(x.prevClose) - 1) * 100;
      if (Math.abs(pct) >= (limit || 3)) out.push({ name: h.name, ticker: h.ticker, pct: pct, price: Number(x.price), currency: x.currency || "SEK", day: String(x.time || "").slice(0, 10) });
    });
    return out;
  }

  // For a stock's detail view: is it still Highly recommended, and how does today's price compare with the
  // buying banks' targets? Re-checked by the news job on every run (at least hourly).
  function highInfoHtml(live, name) {
    if (!live) return "";
    var h = (live.highly || []).filter(function (x) { return same(x.name, name); })[0];
    var d = (live.dropped || []).filter(function (x) { return same(x.name, name); })[0];
    function money(v, cur) { return Number(v).toLocaleString("sv-SE", { maximumFractionDigits: v >= 100 ? 0 : 2 }) + " " + (cur === "SEK" ? "kr" : cur); }
    var when = live.updated ? "Checked " + ago(live.updated) : "";
    if (h) {
      var line = "Still Highly recommended: " + h.firms.join(", ").replace(/, ([^,]*)$/, " and $1") + " say buy, none say sell.";
      if (h.upside != null) line += " Price " + money(h.price, h.currency) + ", their targets average " + money(h.avgTarget, h.currency) + " (" + (h.upside >= 0 ? "+" : "") + h.upside.toFixed(0) + "%)" + (h.upside <= 0 ? ", so the price has reached their targets." : ".");
      if (h.expires) line += " Without new ratings the label ends " + new Date(h.expires + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ".";
      return '<div class="high-info ok">' + esc(line) + '<span class="live-meta">' + esc(when) + "</span></div>";
    }
    if (d) return '<div class="high-info off">' + esc("No longer Highly recommended (" + new Date(Date.parse(d.time || d.date)).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + "): " + d.why + ".") + "</div>";
    return "";
  }

  // What happened to one holding in the last 24 hours or week: price, news, analyst ratings, insider trades
  // and short selling. ctx: { live, name, ticker, quotes, charts, span: "day" | "week" }
  function recap(ctx) {
    var live = ctx.live || {}, name = ctx.name, span = ctx.span === "week" ? 7 : 1, since = Date.now() - span * 864e5;
    var sinceDay = new Date(since).toISOString().slice(0, 10);
    var parts = [], items = [];
    // price
    var q = ctx.quotes && ctx.ticker ? ctx.quotes[ctx.ticker] : null, pct = null;
    if (q && q.price) {
      if (span === 1 && q.prevClose) pct = (q.price / q.prevClose - 1) * 100;
      else if (ctx.charts) {
        var s = (ctx.charts.daily || {})[ctx.ticker] || (ctx.charts.intraday || {})[ctx.ticker], t0 = Math.floor(since / 60000), p0 = null;
        if (s) for (var i = s.t.length - 1; i >= 0; i--) if (s.t[i] <= t0) { p0 = s.c[i]; break; }
        if (p0) pct = (q.price / p0 - 1) * 100;
      }
    }
    var news = (live.news || []).filter(function (n) { return Date.parse(n.time) >= since && mine(n, [name]); });
    var ins = (live.insiders || []).filter(function (x) { return x.published >= sinceDay && same(x.name, name) && x.type === "Aktie"; });
    var sh = null; Object.keys(live.shorts || {}).forEach(function (k) { if (same(k, name)) sh = live.shorts[k]; });
    var shChanged = sh && sh.changed && sh.changed >= sinceDay;
    var ratings = news.filter(function (n) { return n.kind === "rating"; }).length;
    if (pct !== null) parts.push((pct >= 0 ? "\u25B2 +" : "\u25BC \u2212") + Math.abs(pct).toFixed(1).replace(".", ",") + " %");
    if (news.length - ratings) parts.push((news.length - ratings) + " news");
    if (ratings) parts.push(ratings + (ratings === 1 ? " analyst rating" : " analyst ratings"));
    if (ins.length) parts.push(ins.length === 1 ? "1 insider trade" : ins.length + " insider trades");
    if (shChanged) parts.push("short selling " + (sh.pct > sh.prev ? "up" : "down"));
    news.forEach(function (n) { items.push(rowsHtml([n], [name], { plain: true })); });
    var agg = {};
    ins.forEach(function (x) { var k = x.person + "|" + x.action; agg[k] = agg[k] || { x: x, amount: 0 }; agg[k].amount += x.amount || 0; });
    Object.keys(agg).forEach(function (k) {
      var g = agg[k], x = g.x, who = (x.related ? "Someone close to the " + x.role + " " : x.role.charAt(0).toUpperCase() + x.role.slice(1) + " ") + x.person;
      var amt = g.amount >= 1e6 ? (g.amount / 1e6).toFixed(1).replace(".", ",") + " m kr" : Math.round(g.amount).toLocaleString("sv-SE") + " kr";
      items.push('<div class="live-row"><div class="live-text"><span class="live-eff ' + (x.action === "bought" ? "pos" : "neg") + '">' + (x.action === "bought" ? "\u25B2" : "\u25BC") + '</span><span class="live-cause">Insider:</span> ' + esc(who + " " + (x.action || x.kind.toLowerCase()) + (g.amount ? " shares for " + amt : " shares")) + '</div><div class="live-meta">' + esc(x.date) + ' \u00b7 <a href="' + esc(x.url) + '" target="_blank" rel="noopener">Finansinspektionen</a></div></div>');
    });
    if (sh) items.push('<div class="live-row"><div class="live-text"><span class="live-cause">Short selling:</span> ' + esc("funds bet against " + String(sh.pct).replace(".", ",") + " % of the shares" + (sh.prev != null && shChanged ? " (was " + String(sh.prev).replace(".", ",") + " %)" : "")) + '</div><div class="live-meta">' + esc(sh.date || "") + ' \u00b7 <a href="https://www.fi.se/sv/vara-register/blankningsregistret/" target="_blank" rel="noopener">Finansinspektionen</a></div></div>');
    return { summary: parts.join(" \u00b7 ") || "Nothing new", html: items.join("") || '<div class="meta">No news, ratings or insider trades in this period.</div>', count: news.length + ins.length + (shChanged ? 1 : 0) };
  }

  root.SNLive = { recap: recap,  highInfoHtml: highInfoHtml,  effectFor: effectFor, url: URL, load: load, merge: merge, mine: mine, rowsHtml: rowsHtml, bigMoves: bigMoves, ago: ago, same: same };
})(window);
