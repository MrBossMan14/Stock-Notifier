// Stock Notifier live news: headlines and analyst ratings checked every 5 minutes by the
// "Live news" job on GitHub (no AI; see scripts/news_watch.py). Shared by the phone and PC apps.
(function (root) {
  "use strict";

  var URL = "https://raw.githubusercontent.com/MrBossMan14/Stock-Notifier/live/live.json";

  function load() {
    return fetch(URL + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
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
  function rowsHtml(items, names) {
    return items.map(function (n) {
      var own = names && mine(n, names);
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

  root.SNLive = { highInfoHtml: highInfoHtml,  effectFor: effectFor, url: URL, load: load, merge: merge, mine: mine, rowsHtml: rowsHtml, bigMoves: bigMoves, ago: ago, same: same };
})(window);
