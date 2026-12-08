// Stock Notifier Agent: ask a question, get the facts the app has, put together. No AI and no cost:
// it reads analyst ratings, news, insider trades, short selling, prices and your own portfolio.
// It never tells anyone to buy or sell; for "should I..." questions it lays out the facts on both sides.
// Shared by the phone and PC apps.
//
// ctx: { holdings, value(h), profit(h) (or null), live, analysts (merged list), prices, charts, goal, total }
(function (root) {
  "use strict";

  var DAYMS = 864e5;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function kr(n) { return Math.round(n).toLocaleString("sv-SE") + " kr"; }
  function pct(n, d) { return (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(d == null ? 1 : d).replace(".", ",") + " %"; }
  function norm(n) { return String(n || "").toLowerCase().replace(/&/g, "").replace(/\s+(a|b|c|d|sdb)$/, "").replace(/[^a-z0-9åäöéü]/g, ""); }
  function same(a, b) { return norm(a) && norm(a) === norm(b); }
  function short(n) { return String(n || "").replace(/\s+(A|B|C|D|SDB)$/, ""); }
  function has(q, rx) { return rx.test(q); }

  // ---------- finding the stock the question is about
  function candidates(ctx) {
    var seen = {}, out = [];
    function add(name, symbol, owned) {
      if (!name) return;
      var k = norm(name);
      if (!k || seen[k]) { if (seen[k] && owned) seen[k].owned = true; return; }
      seen[k] = { name: name, symbol: symbol || "", owned: !!owned }; out.push(seen[k]);
    }
    (ctx.holdings || []).forEach(function (h) { if (h.type !== "Cash") add(h.name, h.ticker, true); });
    ((ctx.analysts && ctx.analysts.stocks) || []).forEach(function (s) { add(s.name, s.symbol); });
    ((ctx.prices && ctx.prices.catalog) || []).forEach(function (c) { if (/stock/i.test(c.type || "")) add(c.name, c.symbol); });
    return out;
  }
  function findStock(q, ctx) {
    var ql = " " + q.toLowerCase().replace(/[^a-z0-9åäöéü& ]/g, " ") + " ", best = null;
    candidates(ctx).forEach(function (c) {
      var base = short(c.name).toLowerCase().replace(/&/g, "&");
      // a ticker only counts when typed in capitals (SAVE, not "save")
      var tick = c.symbol ? c.symbol.split(".")[0].replace(/-/g, " ") : "";
      var hit = base.length >= 3 && (ql.indexOf(" " + base + " ") >= 0 || ql.indexOf(" " + base.replace(/&/g, "") + " ") >= 0 || (tick.length >= 3 && (" " + q + " ").indexOf(" " + tick + " ") >= 0));
      if (!hit && base.indexOf(" ") > 0) hit = ql.indexOf(" " + base.split(" ")[0] + " ") >= 0 && base.split(" ")[0].length >= 5;
      if (hit && (!best || base.length > short(best.name).length || (c.owned && !best.owned))) best = c;
    });
    return best;
  }
  function numbers(q) {
    return (q.replace(/(\d)[\s\u00a0](?=\d{3}\b)/g, "$1").match(/\d+(?:[.,]\d+)?(?:\s*(?:k|tusen|m|miljon(?:er)?)(?![a-zåäö]))?/gi) || []).map(function (t) {
      var n = parseFloat(t.replace(",", ".")), u = (t.match(/[a-zåäö]+$/i) || [""])[0].toLowerCase();
      if (u === "k" || u === "tusen") n *= 1000; else if (u === "m" || u.indexOf("miljon") === 0) n *= 1e6;
      return n;
    });
  }

  // ---------- facts about one stock
  function quote(ctx, sym) { return sym && ctx.prices && ctx.prices.quotes ? ctx.prices.quotes[sym] : null; }
  function change(ctx, sym, days) {
    var q = quote(ctx, sym), s = ctx.charts && ctx.charts.daily && ctx.charts.daily[sym];
    if (!q || !s || !s.t.length) return null;
    var t0 = Math.floor((Date.now() - days * DAYMS) / 60000), p0 = null;
    for (var i = s.t.length - 1; i >= 0; i--) if (s.t[i] <= t0) { p0 = s.c[i]; break; }
    return p0 ? (q.price / p0 - 1) * 100 : null;
  }
  // How much the price usually moves in a month (from the last year of daily prices)
  function monthlySwing(ctx, sym) {
    var s = ctx.charts && ctx.charts.daily && ctx.charts.daily[sym];
    if (!s || s.t.length < 60) return null;
    var cut = s.t[s.t.length - 1] - 370 * 1440, r = [];
    for (var i = 1; i < s.t.length; i++) if (s.t[i] >= cut && s.t[i] - s.t[i - 1] < 6 * 1440) r.push(Math.log(s.c[i] / s.c[i - 1]));
    if (r.length < 40) return null;
    var m = r.reduce(function (a, b) { return a + b; }, 0) / r.length;
    var v = r.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (r.length - 1);
    return Math.sqrt(v) * Math.sqrt(21) * 100;
  }
  function views(ctx, stock) {
    var s = ((ctx.analysts && ctx.analysts.stocks) || []).filter(function (x) { return (stock.symbol && x.symbol === stock.symbol) || same(x.name, stock.name); })[0];
    var cut = new Date(Date.now() - 14 * DAYMS).toISOString().slice(0, 10);
    return s ? s.views.filter(function (v) { return String(v.date) >= cut; }) : [];
  }
  function targetValue(t) {
    var m = /^\s*([\d\s ]+(?:[.,]\d+)?)\s*(kr|SEK|USD|EUR|GBP|CHF|DKK|NOK)/.exec(t || "");
    return m ? { v: parseFloat(m[1].replace(/[\s ]/g, "").replace(",", ".")), cur: m[2] === "kr" ? "SEK" : m[2] } : null;
  }
  function stockFacts(ctx, stock) {
    var f = { stock: stock, q: quote(ctx, stock.symbol), ups: [], downs: [], lines: [] };
    var live = ctx.live || {};
    // banks
    var vs = views(ctx, stock), c = { buy: 0, hold: 0, sell: 0 };
    vs.forEach(function (v) { if (c[v.kind] != null) c[v.kind]++; });
    f.counts = c; f.views = vs;
    var tv = vs.filter(function (v) { return v.kind === "buy"; }).map(function (v) { return targetValue(v.target); }).filter(function (t) { return t && f.q && t.cur === (f.q.currency || "SEK"); });
    if (tv.length && f.q) { f.avgTarget = tv.reduce(function (a, t) { return a + t.v; }, 0) / tv.length; f.upside = (f.avgTarget / f.q.price - 1) * 100; }
    f.label = c.buy >= 2 && !c.sell ? "Highly recommended" : c.buy && c.sell ? "Mixed" : c.buy ? "Recommended" : c.sell ? "Not recommended" : vs.length ? "Hold" : "";
    if (c.buy) f.ups.push(c.buy + (c.buy === 1 ? " bank says" : " banks say") + " buy (last 2 weeks)" + (f.upside != null ? ", their targets average " + Math.round(f.avgTarget).toLocaleString("sv-SE") + " (" + pct(f.upside, 0) + " from today)" : ""));
    if (c.sell) f.downs.push(c.sell + (c.sell === 1 ? " bank says" : " banks say") + " sell (last 2 weeks)");
    if (f.upside != null && f.upside <= 0) f.downs.push("The price is already at or above the buying banks' average target");
    // news (week)
    var since = Date.now() - 7 * DAYMS;
    f.news = (live.news || []).filter(function (n) { return Date.parse(n.time) >= since && (n.companies || []).some(function (x) { return same(x, stock.name); }); });
    var pos = 0, neg = 0;
    f.news.forEach(function (n) { var e = (n.effects && Object.keys(n.effects).filter(function (k) { return same(k, stock.name); }).map(function (k) { return n.effects[k]; })[0]); if (e == null) e = n.effect || 0; if (e > 0) pos++; else if (e < 0) neg++; });
    if (pos) f.ups.push(pos + " news " + (pos === 1 ? "item looks" : "items look") + " positive this week");
    if (neg) f.downs.push(neg + " news " + (neg === 1 ? "item looks" : "items look") + " negative this week");
    // insiders (14 days)
    var ins = (live.insiders || []).filter(function (x) { return same(x.name, stock.name) && x.type === "Aktie"; });
    var bought = ins.filter(function (x) { return x.action === "bought"; }), sold = ins.filter(function (x) { return x.action === "sold"; });
    var sum = function (l) { return l.reduce(function (a, x) { return a + (x.amount || 0); }, 0); };
    f.insiders = ins;
    if (bought.length) f.ups.push("Insiders bought shares for " + kr(sum(bought)) + " (last 2 weeks)");
    if (sold.length) f.downs.push("Insiders sold shares for " + kr(sum(sold)) + " (last 2 weeks)");
    // short selling
    Object.keys(live.shorts || {}).forEach(function (k) { if (same(k, stock.name)) f.short = live.shorts[k]; });
    if (f.short && f.short.pct >= 2) f.downs.push("Funds bet against " + String(f.short.pct).replace(".", ",") + " % of the shares (short selling)");
    else if (f.short && f.short.prev != null && f.short.pct < f.short.prev) f.ups.push("Short selling went down to " + String(f.short.pct).replace(".", ",") + " %");
    // price
    f.m1 = change(ctx, stock.symbol, 31); f.y1 = change(ctx, stock.symbol, 365); f.swing = monthlySwing(ctx, stock.symbol);
    return f;
  }

  // ---------- answers
  function section(title, body) { return body ? '<div class="ag-sec"><div class="ag-h">' + esc(title) + "</div>" + body + "</div>" : ""; }
  function list(items, cls) { return items.length ? '<ul class="ag-list ' + (cls || "") + '">' + items.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : ""; }
  function newsList(f, max) {
    return f.news.slice(0, max || 3).map(function (n) {
      var e = n.effect || 0;
      return '<div class="ag-news"><span class="live-eff ' + (e > 0 ? "pos" : e < 0 ? "neg" : "") + '">' + (e > 0 ? "▲" : e < 0 ? "▼" : "•") + "</span> " + esc(n.summary || n.title) +
        ' <a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + esc(n.source) + "</a></div>";
    }).join("");
  }
  function owned(ctx, stock) { return (ctx.holdings || []).filter(function (h) { return same(h.name, stock.name); })[0]; }

  function decision(q, ctx, stock) {
    var f = stockFacts(ctx, stock), h = owned(ctx, stock), tot = ctx.total || 0, nums = numbers(q);
    var cur = f.q ? (f.q.currency === "SEK" || !f.q.currency ? "kr" : f.q.currency) : "kr";
    var me = [];
    if (h) {
      var v = ctx.value(h), share = tot ? v / tot * 100 : 0, p = ctx.profit ? ctx.profit(h) : null;
      me.push("You own about " + kr(v) + " of " + short(stock.name) + ", " + share.toFixed(0) + " % of your portfolio" + (p != null ? ", with " + (p >= 0 ? "a profit of " : "a loss of ") + kr(Math.abs(p)) : "") + ".");
      if (share >= 20) f.downs.push("It is already " + share.toFixed(0) + " % of your money, so a fall in this one stock would hit you hard");
    } else me.push("You don't own " + short(stock.name) + " today.");
    var amount = nums.filter(function (n) { return n >= 100; })[0];
    if (amount && tot) me.push("Putting in " + kr(amount) + " would make it about " + ((amount + (h ? ctx.value(h) : 0)) / (tot + amount) * 100).toFixed(0) + " % of your portfolio.");
    if (f.swing != null) {
      f.downs.push("It usually moves about ±" + f.swing.toFixed(0) + " % in a month" + (amount ? ", so " + kr(amount) + " could be worth about " + kr(amount * (1 - f.swing / 100)) + "–" + kr(amount * (1 + f.swing / 100)) + " a month later" : ""));
    }
    var price = f.q ? "Price " + Number(f.q.price).toLocaleString("sv-SE", { maximumFractionDigits: 2 }) + " " + cur + (f.m1 != null ? " · 1 month " + pct(f.m1) : "") + (f.y1 != null ? " · 1 year " + pct(f.y1) : "") : "";
    return '<div class="ag-title">' + esc(short(stock.name)) + (f.label ? ' <span class="pill ' + (f.label === "Highly recommended" ? "rec2" : f.label === "Recommended" ? "rec1" : f.label === "Not recommended" ? "rec0" : "") + '">' + esc(f.label) + "</span>" : "") + "</div>" +
      (price ? '<div class="meta">' + esc(price) + "</div>" : "") +
      section("Pointing up", list(f.ups, "up")) + section("Worth being careful about", list(f.downs, "down")) +
      section("You", list(me)) + section("News this week", newsList(f, 3)) +
      '<p class="ag-note">I can\'t tell you to buy, sell or put in more: that depends on your plan, how long you will keep the money invested and how big a drop you can live with. These are the facts the app has; the banks\' ratings are their opinions. A common rule of thumb for long-term savers is to keep any single stock to a small part of your savings.</p>';
  }
  function why(q, ctx, stock) {
    var f = stockFacts(ctx, stock), d = f.q && f.q.prevClose ? (f.q.price / f.q.prevClose - 1) * 100 : null, w = change(ctx, stock.symbol, 7);
    return '<div class="ag-title">What happened with ' + esc(short(stock.name)) + "</div>" +
      '<div class="meta">' + (d != null ? "Today " + pct(d) : "") + (w != null ? " · Week " + pct(w) : "") + "</div>" +
      (f.news.length ? section("News this week", newsList(f, 5)) : '<p class="meta">No news about it in the last week in the sources the app reads. Moves without news often follow the whole market or the sector.</p>') +
      (f.insiders.length ? section("Insider trades (2 weeks)", list(f.insiders.slice(0, 3).map(function (x) { return x.role + " " + x.person + " " + (x.action || x.kind) + (x.amount ? " for " + kr(x.amount) : "") + " (" + x.date + ")"; }))) : "");
  }
  function analystsAnswer(q, ctx, stock) {
    var f = stockFacts(ctx, stock);
    if (!f.views.length) return '<div class="ag-title">' + esc(short(stock.name)) + '</div><p class="meta">No bank ratings in the last 2 weeks in the app\'s sources.</p>';
    return '<div class="ag-title">What banks say about ' + esc(short(stock.name)) + "</div>" + (f.label ? '<div class="meta">' + esc(f.label) + (f.upside != null ? " · average buy target " + pct(f.upside, 0) + " from today" : "") + "</div>" : "") +
      list(f.views.map(function (v) { return v.firm + ": " + v.rating + (v.target ? ", target " + v.target : "") + " (" + v.date + ")"; }));
  }
  function insidersAnswer(q, ctx, stock) {
    var live = ctx.live || {}, l = (live.insiders || []).filter(function (x) { return x.type === "Aktie" && (x.action === "bought" || x.action === "sold") && (!stock || same(x.name, stock.name)); });
    if (!stock) { var mine = (ctx.holdings || []).map(function (h) { return h.name; }); l = l.filter(function (x) { return mine.some(function (m) { return same(m, x.name); }); }); }
    return '<div class="ag-title">Insider trades' + (stock ? " in " + esc(short(stock.name)) : " in your stocks") + " (2 weeks)</div>" +
      (l.length ? list(l.slice(0, 8).map(function (x) { return short(x.name) + ": " + x.role + " " + x.person + " " + x.action + (x.amount ? " shares for " + kr(x.amount) : " shares") + " (" + x.date + ")"; })) : '<p class="meta">None found.</p>') +
      '<p class="ag-note">From Finansinspektionen\'s insider register. Insiders buy and sell for many reasons, such as taxes, bonuses or a house.</p>';
  }
  function shortsAnswer(q, ctx, stock) {
    var live = ctx.live || {}, rows = [];
    Object.keys(live.shorts || {}).forEach(function (k) {
      var s = live.shorts[k];
      if (stock ? same(k, stock.name) : (ctx.holdings || []).some(function (h) { return same(h.name, k); })) rows.push(short(k) + ": " + String(s.pct).replace(".", ",") + " % of the shares" + (s.prev != null ? " (was " + String(s.prev).replace(".", ",") + " %)" : "") + " (" + s.date + ")");
    });
    return '<div class="ag-title">Short selling' + (stock ? " in " + esc(short(stock.name)) : " in your stocks") + "</div>" + (rows.length ? list(rows) : '<p class="meta">No reported short selling (FI publishes positions of 0.1 % and more).</p>') +
      '<p class="ag-note">Short selling means funds bet that the price will fall. From Finansinspektionen.</p>';
  }
  function portfolioAnswer(q, ctx) {
    var hs = (ctx.holdings || []).filter(function (h) { return h.type !== "Cash"; });
    if (!hs.length) return '<p class="meta">Add your holdings first (Portfolio).</p>';
    var tot = ctx.total || 0, rows = hs.map(function (h) { var v = ctx.value(h), q = quote(ctx, h.ticker); return { h: h, v: v, d: q && q.prevClose ? (q.price / q.prevClose - 1) * 100 : null, p: ctx.profit ? ctx.profit(h) : null }; });
    rows.sort(function (a, b) { return b.v - a.v; });
    var big = rows[0], profit = rows.filter(function (r) { return r.p != null; }).reduce(function (a, r) { return a + r.p; }, 0), withP = rows.filter(function (r) { return r.p != null; }).length;
    var foreign = rows.filter(function (r) { return /foreign|global|us/i.test(r.h.type || "") || (r.h.ticker && r.h.ticker.indexOf(".") < 0); }).reduce(function (a, r) { return a + r.v; }, 0);
    var today = rows.filter(function (r) { return r.d != null; }).sort(function (a, b) { return b.d - a.d; });
    var facts = ["Worth about " + kr(tot) + " in " + hs.length + (hs.length === 1 ? " holding" : " holdings") + "."];
    if (withP) facts.push("Your profit" + (withP < rows.length ? " (" + withP + " of " + rows.length + " holdings)" : "") + ": " + (profit >= 0 ? "+" : "−") + kr(Math.abs(profit)) + ".");
    facts.push("Biggest: " + short(big.h.name) + ", " + (big.v / tot * 100).toFixed(0) + " % of the total.");
    if (tot) facts.push("About " + (foreign / tot * 100).toFixed(0) + " % is outside Sweden.");
    if (today.length) facts.push("Today: best " + short(today[0].h.name) + " " + pct(today[0].d) + ", worst " + short(today[today.length - 1].h.name) + " " + pct(today[today.length - 1].d) + ".");
    return '<div class="ag-title">Your portfolio</div>' + list(facts) +
      (big.v / tot >= 0.25 ? '<p class="ag-note">' + esc(short(big.h.name)) + " is a big part of your money. Spreading over more stocks or a broad fund makes one company's bad news hurt less.</p>" : "");
  }
  function goalAnswer(q, ctx) {
    if (!root.SNPlan) return "";
    var n = numbers(q), monthly = null, goal = null;
    n.forEach(function (x) { if (x >= 50000 && goal === null) goal = x; else if (x < 50000 && x >= 100 && monthly === null) monthly = x; });
    goal = goal || ctx.goal || 500000; monthly = monthly == null ? 3000 : monthly;
    var p = SNPlan.plan(ctx.total || 0, monthly, goal);
    return '<div class="ag-title">Saving ' + kr(monthly) + " a month towards " + kr(goal) + "</div>" + '<div class="meta">Starting from ' + kr(ctx.total || 0) + " (what you have now)</div>" + SNPlan.resultHtml(p) + '<p class="ag-note">' + esc(SNPlan.note) + "</p>";
  }
  function highlyAnswer(q, ctx) {
    var l = (ctx.live && ctx.live.highly) || [];
    return '<div class="ag-title">Highly recommended right now</div>' + (l.length ? list(l.map(function (x) { return short(x.name) + ": " + x.firms.join(", ") + " say buy" + (x.upside != null ? ", targets " + pct(x.upside, 0) + " from today" : ""); })) : '<p class="meta">None right now.</p>') +
      '<p class="ag-note">2 or more banks say buy and none say sell, in the last 2 weeks. Their opinion, not advice.</p>';
  }

  var EXAMPLES = ["Should I put more money into Saab?", "Why did Boliden move?", "What do analysts say about Volvo?", "How is my portfolio doing?", "If I save 3 000 kr a month, when do I reach 500 000?", "Any insider trades in my stocks?", "Which stocks are highly recommended?"];

  function answer(question, ctx) {
    var q = String(question || "").trim(), ql = q.toLowerCase();
    if (!q) return { html: "", examples: EXAMPLES };
    var stock = findStock(q, ctx);
    if (has(ql, /insider|insyn|ledning|bought shares|köpt aktier|vd köp|ceo (buy|bought|sold)/)) return { html: insidersAnswer(ql, ctx, stock) };
    if (has(ql, /short|blank/)) return { html: shortsAnswer(ql, ctx, stock) };
    if (has(ql, /highly|best stocks|bästa|top stocks|starkast rekommend|mest rekommend/)) return { html: highlyAnswer(ql, ctx) };
    if (has(ql, /goal|reach|save .* (a|per) month|a month|per month|spara|i månaden|mål|when will i/) && numbers(q).length && !has(ql, /should|buy|köpa|invest/)) return { html: goalAnswer(q, ctx) };
    if (has(ql, /goal|reach|spara|mål|when will i/) && !stock) return { html: goalAnswer(q, ctx) };
    if (stock && has(ql, /why|move|moved|happen|varför|hände|rasa|rusa|föll|steg|drop|jump/)) return { html: why(ql, ctx, stock) };
    if (stock && has(ql, /analyst|rating|recommend|rekommend|riktkurs|target|bank/)) return { html: analystsAnswer(ql, ctx, stock) };
    if (stock) return { html: decision(q, ctx, stock) };
    if (has(ql, /portfolio|portfölj|profit|vinst|my stocks|mina aktier|how am i|how is my|risk|spread|diversif|sprid/)) return { html: portfolioAnswer(ql, ctx) };
    return { html: '<p class="meta">I didn\'t find a stock name or a topic I know in that. Try one of these:</p>', examples: EXAMPLES };
  }

  root.SNAgent = { answer: answer, examples: EXAMPLES, stockFacts: stockFacts };
})(window);
