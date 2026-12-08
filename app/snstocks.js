// Stock Notifier "Stocks" list: what named banks and analysts said about stocks in the last 2 weeks.
// Labels (their opinions, not advice from Stock Notifier):
//   Highly recommended = 2 or more different firms say buy (and none say sell)
//   Recommended        = 1 firm says buy (and none say sell)
//   Mixed views        = some firms say buy, others say sell
//   Not recommended    = a firm says sell/underweight, none say buy
// Ratings older than 14 days are left out, so old labels disappear by themselves.
(function (root) {
  "use strict";

  var LABELS = {
    high: { text: "Highly recommended", cls: "rec", order: 0 },
    rec: { text: "Recommended", cls: "rec1", order: 1 },
    none: { text: "", cls: "", order: 2 },
    mixed: { text: "Mixed views", cls: "mixed", order: 3 },
    not: { text: "Not recommended", cls: "down", order: 4 }
  };
  var MAX_DAYS = 14;

  function labelFor(views) {
    var buy = {}, sell = {}, nb = 0, ns = 0;
    views.forEach(function (v) {
      if (v.kind === "buy" && !buy[v.firm]) { buy[v.firm] = 1; nb++; }
      if (v.kind === "sell" && !sell[v.firm]) { sell[v.firm] = 1; ns++; }
    });
    if (nb && ns) return "mixed";
    if (nb >= 2) return "high";
    if (nb === 1) return "rec";
    if (ns) return "not";
    return "none";
  }
  function norm(n) { return String(n || "").toLowerCase().replace(/\s+ab\b/g, "").replace(/\s+/g, " ").trim(); }

  // analysts: feed/analysts.json, prices: feed/prices.json. Returns every stock, labelled ones first.
  function list(analysts, prices) {
    var now = Date.now(), out = [], bySym = {}, byName = {};
    var cat = (prices && prices.catalog) || [];
    ((analysts && analysts.stocks) || []).forEach(function (s) {
      var views = (s.views || []).filter(function (v) { return !v.date || (now - Date.parse(v.date + "T12:00:00Z")) / 864e5 <= MAX_DAYS; })
        .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      var c = s.symbol ? cat.filter(function (x) { return x.symbol === s.symbol; })[0] : null;
      var item = { name: s.name, symbol: s.symbol || "", type: c ? c.type : "Swedish stock", views: views, label: labelFor(views) };
      out.push(item);
      if (item.symbol) bySym[item.symbol] = item;
      byName[norm(s.name)] = item;
    });
    cat.forEach(function (c) {
      if (!/stock/i.test(c.type || "") || bySym[c.symbol] || byName[norm(c.name)]) return;
      out.push({ name: c.name, symbol: c.symbol, type: c.type, views: [], label: "none" });
    });
    out.forEach(function (it) {
      var q = prices && prices.quotes && it.symbol ? prices.quotes[it.symbol] : null;
      it.price = q ? Number(q.price) : null;
      it.currency = q ? q.currency || "SEK" : "";
      it.dayPct = q && q.prevClose ? (Number(q.price) / Number(q.prevClose) - 1) * 100 : null;
    });
    out.sort(function (a, b) { return LABELS[a.label].order - LABELS[b.label].order || a.name.localeCompare(b.name); });
    return out;
  }
  function fmtDate(d) {
    var t = Date.parse(String(d || "") + "T12:00:00Z");
    return isNaN(t) ? "" : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  root.SNStocks = { list: list, labels: LABELS, labelFor: labelFor, fmtDate: fmtDate, maxDays: MAX_DAYS };
})(window);
