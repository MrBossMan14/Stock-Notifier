// Stock Notifier budget planner: YOU pick the stocks and a rule for splitting the money;
// this file only does the maths. It never picks stocks or says what is right for you.
(function (root) {
  "use strict";

  var DAY = 1440;
  var METHODS = {
    equal: { name: "Equal", how: "The same amount in each pick." },
    steady: { name: "Steadier get more", how: "Picks that swung less over the past year get more; bumpy ones get less." },
    analysts: { name: "More analyst buys get more", how: "Each pick starts with 1 share of the money, plus 1 for every firm that said buy in the last 2 weeks, minus 1 for every sell (never below 0)." },
    own: { name: "My own amounts", how: "You type the amount for each pick." }
  };

  // How much a stock typically swings in a year (%), from the past year of daily prices.
  function swing(symbol, charts) {
    var d = charts && charts.daily && charts.daily[symbol];
    if (!d || d.t.length < 30) return null;
    var cut = d.t[d.t.length - 1] - 365 * DAY, r = [];
    for (var i = 1; i < d.t.length; i++) {
      if (d.t[i] < cut) continue;
      if (d.c[i - 1] > 0 && d.c[i] > 0) r.push(Math.log(d.c[i] / d.c[i - 1]));
    }
    if (r.length < 20) return null;
    var m = r.reduce(function (a, b) { return a + b; }, 0) / r.length;
    var v = r.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (r.length - 1);
    return Math.sqrt(v * 252) * 100;
  }
  function swingWord(s) { return s == null ? "" : s < 20 ? "Calm" : s < 35 ? "Medium" : "Bumpy"; }
  function change(symbol, charts, days, price) {
    var d = charts && charts.daily && charts.daily[symbol];
    if (!d || !d.t.length || !price) return null;
    var want = d.t[d.t.length - 1] - days * DAY, then = null;
    for (var i = 0; i < d.t.length; i++) { if (d.t[i] >= want) { then = d.c[i]; break; } }
    return then ? (price / then - 1) * 100 : null;
  }

  // b: { amount, method, picks: [{ symbol, name, horizon, own }] }; ctx: { quotes, fx, charts, stocks (SNStocks.list), portfolioTotal }
  function plan(b, ctx) {
    var picks = (b.picks || []).map(function (p) {
      var q = ctx.quotes && ctx.quotes[p.symbol], cur = q ? q.currency || "SEK" : "SEK";
      var fx = cur === "SEK" ? 1 : Number((ctx.fx || {})[cur]) || 0;
      var info = (ctx.stocks || []).filter(function (s) { return s.symbol === p.symbol; })[0];
      var buys = 0, sells = 0, seen = {};
      ((info && info.views) || []).forEach(function (v) { if (seen[v.firm]) return; seen[v.firm] = 1; if (v.kind === "buy") buys++; if (v.kind === "sell") sells++; });
      var price = q ? Number(q.price) : 0;
      return { symbol: p.symbol, name: p.name, horizon: p.horizon || "long", own: Number(p.own) || 0, ownedValue: Number((ctx.owned || {})[p.symbol]) || 0, price: price, currency: cur, fx: fx, priceSek: price * fx,
        label: info ? info.label : "none", buys: buys, sells: sells, swing: swing(p.symbol, ctx.charts),
        y1: change(p.symbol, ctx.charts, 365, price), y5: change(p.symbol, ctx.charts, 5 * 365, price) };
    });
    var amount = Math.max(0, Number(b.amount) || 0), method = METHODS[b.method] ? b.method : "equal", note = "";
    var w = picks.map(function (p) {
      if (method === "steady") return p.swing ? 1 / p.swing : 0;
      if (method === "analysts") return Math.max(0, 1 + p.buys - p.sells);
      if (method === "own") return p.own;
      return 1;
    });
    var sum = w.reduce(function (a, x) { return a + x; }, 0);
    if (method === "steady" && picks.some(function (p) { return !p.swing; })) note = "Some picks have no price history, so they get nothing with this rule.";
    if (method === "analysts" && picks.some(function (p, i) { return w[i] === 0; })) note = "Picks with more sells than buys get nothing with this rule.";
    var spent = 0, total = 0;
    picks.forEach(function (p, i) {
      p.target = method === "own" ? p.own : sum > 0 ? amount * w[i] / sum : 0;
      p.shares = p.priceSek > 0 ? Math.floor(p.target / p.priceSek) : 0;
      p.cost = p.shares * p.priceSek;
      spent += p.cost; total += p.target;
    });
    // Share of all savings (what you have now + this budget), compared with the plan's "max about 5% per single stock"
    var all = (Number(ctx.portfolioTotal) || 0) + amount;
    picks.forEach(function (p) {
      p.ofAll = all > 0 ? (p.cost + (p.ownedValue || 0)) / all * 100 : 0;
      p.tooBig = /stock/i.test((ctx.stocks || []).filter(function (s) { return s.symbol === p.symbol; }).map(function (s) { return s.type; })[0] || "stock") && p.ofAll > 5;
      if (p.target > 0 && p.shares === 0) p.tooExpensive = true;
    });
    return { method: method, how: METHODS[method].how, note: note, amount: amount, picks: picks, spent: spent, left: amount - spent, planned: total,
      over: method === "own" && total > amount };
  }

  root.SNBudget = { plan: plan, methods: METHODS, swingWord: swingWord };
})(window);
