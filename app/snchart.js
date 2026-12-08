// Stock Notifier graphs: how much your portfolio (and each holding) went up or down
// Today, this Week, this Month, this Year or Overall. Shared by the PC and phone apps.
// Everything is approximate: it uses today's number of shares for the whole period.
(function (root) {
  "use strict";

  var DAY = 1440; // minutes

  function lastAt(s, t) {
    // last price at or before t (t in unix minutes); null if the series starts later
    if (!s || !s.t || !s.t.length || t < s.t[0]) return null;
    var lo = 0, hi = s.t.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (s.t[mid] <= t) lo = mid; else hi = mid - 1; }
    return s.c[lo];
  }
  function firstAfter(s, t) {
    if (!s || !s.t) return null;
    for (var i = 0; i < s.t.length; i++) if (s.t[i] >= t) return s.c[i];
    return null;
  }
  function boughtMinutes(b) {
    var m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(b || ""));
    return m ? Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1)) / 60000 : 0;
  }

  // opts: holdings, quotes, fx (current, per currency), charts (feed/charts.json), period
  function build(opts) {
    var H = opts.holdings || [], Q = opts.quotes || {}, FX = opts.fx || {}, C = opts.charts || {}, period = opts.period || "today";
    var intra = C.intraday || {}, daily = C.daily || {}, fxSyms = C.fxSymbols || {};
    var now = Math.floor(Date.now() / 60000);
    var useIntra = period === "today" || period === "week";

    function fxNow(cur) { return !cur || cur === "SEK" ? 1 : Number(FX[cur]) || 0; }
    function fxAt(cur, t) {
      if (!cur || cur === "SEK") return 1;
      var v = lastAt(daily[fxSyms[cur]], t);
      return v || fxNow(cur);
    }
    function series(sym) { return useIntra ? (intra[sym] || daily[sym]) : daily[sym]; }

    // which holdings move with prices
    var items = H.map(function (h, i) {
      var q = h.ticker ? Q[h.ticker] : null, cur = q ? q.currency : "SEK";
      var tracked = !!(q && h.shares > 0 && fxNow(cur) && h.type !== "Cash");
      return { i: i, h: h, q: q, cur: cur, tracked: tracked, s: tracked ? series(h.ticker) : null, since: boughtMinutes(h.bought) };
    });

    // period start (and end: now, except for picked dates that end in the past)
    var t0, label, tEnd = now;
    if (period === "today") {
      var last = 0;
      items.forEach(function (it) { if (it.s && intra[it.h.ticker]) last = Math.max(last, it.s.t[it.s.t.length - 1]); });
      t0 = last ? Math.floor(last / DAY) * DAY : Math.floor(now / DAY) * DAY;
      // start just before the first trade of the day (not at midnight)
      var first = 0;
      items.forEach(function (it) {
        if (!it.s || !intra[it.h.ticker]) return;
        for (var q = 0; q < it.s.t.length; q++) if (it.s.t[q] >= t0) { if (!first || it.s.t[q] < first) first = it.s.t[q]; break; }
      });
      if (first) t0 = first - 15;
      var lastDay = new Date((last || now) * 60000), today = new Date();
      label = lastDay.toDateString() === today.toDateString() ? "Today" : "Last trading day (" + lastDay.toLocaleDateString("en-GB", { weekday: "long" }) + ")";
    } else if (period === "week") { t0 = now - 7 * DAY; label = "Past week"; }
    else if (period === "month") { t0 = now - 31 * DAY; label = "Past month"; }
    else if (period === "year") { t0 = now - 365 * DAY; label = "Past year"; }
    else if (period === "5y") { t0 = now - 5 * 365 * DAY; label = "Past 5 years"; }
    else if (period === "10y") {
      // "10 years+": as far back as the price history goes (at least 10 years where there is data)
      var first10 = 0;
      items.forEach(function (it) { if (it.s && it.s.t.length && (!first10 || it.s.t[0] < first10)) first10 = it.s.t[0]; });
      t0 = first10 || now - 10 * 365 * DAY; // starts where the price history starts
      label = "Since " + new Date(t0 * 60000).getFullYear();
    } else if (period === "custom") {
      // dates picked on the timeline: opts.from / opts.to in unix minutes
      t0 = Math.max(0, Math.floor(opts.from || now - 365 * DAY));
      tEnd = Math.min(now, Math.floor(opts.to || now));
      if (tEnd <= t0 + DAY) tEnd = Math.min(now, t0 + DAY);
      var fd = function (t) { return new Date(t * 60000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
      label = fd(t0) + " \u2013 " + (tEnd >= now - DAY / 2 ? "today" : fd(tEnd));
    }
    else {
      var earliest = 0;
      items.forEach(function (it) { if (it.since && (!earliest || it.since < earliest)) earliest = it.since; });
      t0 = earliest || now - 365 * DAY;
      t0 = Math.max(t0, now - 5 * 365 * DAY);
      label = earliest ? "Since you bought" : "Past year";
    }

    // the time grid: every price time in the period, then now
    var grid = {};
    items.forEach(function (it) {
      if (!it.s) return;
      for (var k = 0; k < it.s.t.length; k++) if (it.s.t[k] > t0 && it.s.t[k] < tEnd) grid[it.s.t[k]] = 1;
    });
    var times = Object.keys(grid).map(Number).sort(function (a, b) { return a - b; });
    if (period !== "today" && period !== "week" && times.length > 400) {
      var step = Math.ceil(times.length / 400);
      times = times.filter(function (t, k) { return k % step === 0; });
    }
    times.unshift(t0);
    // the last point is "now" with today's price; before the market opens, put it at the last trade instead
    var lastTrade = times.length ? times[times.length - 1] : now;
    var pastEnd = tEnd < now - DAY / 2;
    times.push(period === "today" && label !== "Today" && lastTrade < now ? lastTrade + 1 : pastEnd ? tEnd : now);

    function priceAt(it, t, k) {
      if (k === times.length - 1 && !pastEnd) return Number(it.q.price);
      if (period === "today" && k === 0 && it.q.prevClose) return Number(it.q.prevClose);
      var p = lastAt(it.s, t);
      if (p == null && it.s !== daily[it.h.ticker]) p = lastAt(daily[it.h.ticker], t);
      if (p == null) p = firstAfter(it.s, t);
      return p == null ? Number(it.q.price) : p;
    }
    function valueAt(it, t, k) {
      if (!it.tracked) return Number(it.h.value) || 0;
      if (period === "overall" && it.since && t < it.since) return 0;
      var fx = k === times.length - 1 && !pastEnd ? fxNow(it.cur) : fxAt(it.cur, t);
      return it.h.shares * priceAt(it, t, k) * fx;
    }

    var points = times.map(function (t, k) {
      var v = 0;
      items.forEach(function (it) { v += valueAt(it, t, k); });
      return [t, v];
    });

    // gains per holding
    var paidTotal = 0;
    var rows = items.map(function (it) {
      var end = valueAt(it, times[times.length - 1], times.length - 1), start;
      if (period === "overall" && it.h.paid > 0) { start = Number(it.h.paid); paidTotal += start; }
      else if (period === "overall" && it.since) {
        var k0 = 0; while (k0 < times.length - 1 && times[k0] < it.since) k0++;
        start = valueAt(it, times[k0], k0);
      } else start = valueAt(it, t0, 0);
      return { i: it.i, name: it.h.name, ticker: it.h.ticker || "", type: it.h.type, tracked: it.tracked || (period === "overall" && it.h.paid > 0),
        start: start, end: end, change: end - start, pct: start > 0 ? (end / start - 1) * 100 : null, paid: it.h.paid > 0 };
    });
    var start = rows.reduce(function (a, r) { return a + r.start; }, 0);
    var end = rows.reduce(function (a, r) { return a + r.end; }, 0);
    return {
      period: period, label: label, t0: t0, now: now, points: points, rows: rows,
      start: start, end: end, change: end - start, pct: start > 0 ? (end / start - 1) * 100 : null,
      paidTotal: paidTotal, hasData: items.some(function (it) { return it.tracked && it.s; })
    };
  }

  // ------------------------------------------------------------ drawing

  function fmtKr(n) { return Math.round(n).toLocaleString("sv-SE") + " kr"; }
  function fmtTime(t, period) {
    var d = new Date(t * 60000);
    if (period === "today") return d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
    if (period === "week") return d.toLocaleDateString("en-GB", { weekday: "short" }) + " " + d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
    if (period === "month") return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function axisLabel(t, period, span) {
    var d = new Date(t * 60000);
    if (period === "today") return d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
    if (period === "week") return d.toLocaleDateString("en-GB", { weekday: "short" });
    if (period === "month") return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    if (period === "5y" || period === "10y") return String(d.getFullYear());
    if (period === "custom" && span > 3 * 365 * DAY) return String(d.getFullYear());
    if (period === "custom" && span < 62 * DAY) return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
  }

  // Draws the line into el (a div). Hover or touch shows the value at that moment.
  function draw(el, r, o) {
    o = o || {};
    var fmt = o.format || function (n) { return "\u2248 " + fmtKr(n); };
    var W = el.clientWidth || 600, Hh = o.height || 220, padL = 4, padR = 4, padT = 14, padB = 24;
    var pts = r.points;
    if (!pts.length) { el.innerHTML = ""; return; }
    var up = r.change >= 0, col = up ? "#2f9e5b" : "#e04555", fill = up ? "rgba(47,158,91," : "rgba(224,69,85,";
    var minV = Infinity, maxV = -Infinity;
    pts.forEach(function (p) { if (p[1] < minV) minV = p[1]; if (p[1] > maxV) maxV = p[1]; });
    if (r.period === "overall" && r.paidTotal > 0) { minV = Math.min(minV, r.paidTotal); maxV = Math.max(maxV, r.paidTotal); }
    var span = maxV - minV || Math.max(1, maxV * 0.01);
    minV -= span * 0.08; maxV += span * 0.08;
    // x by index for intraday (no gaps overnight), by time otherwise
    var byIndex = r.period === "today" || r.period === "week";
    var tMin = pts[0][0], tMax = pts[pts.length - 1][0] || tMin + 1;
    function X(k) {
      var f = byIndex ? k / Math.max(1, pts.length - 1) : (pts[k][0] - tMin) / Math.max(1, tMax - tMin);
      return padL + f * (W - padL - padR);
    }
    function Y(v) { return padT + (1 - (v - minV) / (maxV - minV)) * (Hh - padT - padB); }
    var d = "", k;
    for (k = 0; k < pts.length; k++) d += (k ? "L" : "M") + X(k).toFixed(1) + " " + Y(pts[k][1]).toFixed(1);
    var area = d + "L" + X(pts.length - 1).toFixed(1) + " " + (Hh - padB) + "L" + X(0).toFixed(1) + " " + (Hh - padB) + "Z";
    var base = Y(r.period === "overall" && r.paidTotal > 0 ? r.paidTotal : pts[0][1]);
    var gid = "g" + Math.random().toString(36).slice(2, 8);
    // 4 axis labels
    var labels = "";
    for (var j = 0; j < 4; j++) {
      var kk = Math.round(j / 3 * (pts.length - 1));
      if (!byIndex) { var want = tMin + j / 3 * (tMax - tMin), bdist = 1e15; for (var q = 0; q < pts.length; q++) { var dq = Math.abs(pts[q][0] - want); if (dq < bdist) { bdist = dq; kk = q; } } }
      var x = X(kk), anchor = j === 0 ? "start" : j === 3 ? "end" : "middle";
      labels += '<text x="' + x.toFixed(1) + '" y="' + (Hh - 6) + '" text-anchor="' + anchor + '" font-size="11" fill="#858a9c">' + axisLabel(pts[kk][0], r.period, tMax - tMin) + "</text>";
    }
    // Markers (o.markers: [{ t: unix minutes, label }]), e.g. "Started" or "Bought Saab"
    function markerSvg() {
      if (byIndex || !o.markers) return "";
      var out = "", lastX = -999, row = 0;
      o.markers.filter(function (m) { return m.t >= tMin && m.t <= tMax; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (m) {
        var mx = padL + (m.t - tMin) / Math.max(1, tMax - tMin) * (W - padL - padR);
        row = mx - lastX < 70 ? (row + 1) % 3 : 0; lastX = mx;
        var lbl = String(m.label || "").slice(0, 18).replace(/[<&>]/g, "");
        out += '<line x1="' + mx.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y1="' + (padT + row * 12) + '" y2="' + (Hh - padB) + '" stroke="#7b61ff" stroke-width="1.2" stroke-dasharray="3 3"/>' +
          '<circle cx="' + mx.toFixed(1) + '" cy="' + (padT + row * 12) + '" r="3" fill="#7b61ff"/>' +
          '<text x="' + (mx + 5).toFixed(1) + '" y="' + (padT + 4 + row * 12) + '" font-size="10.5" fill="#5b45d6" text-anchor="' + (mx > W - 90 ? "end" : "start") + '" dx="' + (mx > W - 90 ? -10 : 0) + '">' + lbl + "</text>";
      });
      return out;
    }
    el.style.position = "relative";
    el.innerHTML = '<svg width="' + W + '" height="' + Hh + '" viewBox="0 0 ' + W + " " + Hh + '" style="display:block;touch-action:pan-y;width:' + W + "px;height:" + Hh + 'px;fill:none;stroke:none;overflow:visible">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + fill + '.22)"/><stop offset="1" stop-color="' + fill + '0)"/></linearGradient></defs>' +
      '<line x1="0" x2="' + W + '" y1="' + base.toFixed(1) + '" y2="' + base.toFixed(1) + '" stroke="#c9cfe0" stroke-dasharray="4 4"/>' +
      '<path d="' + area + '" fill="url(#' + gid + ')"/><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' +
      markerSvg() + labels + '<line class="sn-cur" y1="' + padT + '" y2="' + (Hh - padB) + '" stroke="#858a9c" stroke-width="1" visibility="hidden"/>' +
      '<circle class="sn-dot" r="4.5" fill="' + col + '" stroke="#fff" stroke-width="2" visibility="hidden"/></svg>' +
      '<div class="sn-tip" style="position:absolute;top:0;pointer-events:none;background:#161827;color:#fff;font-size:12px;padding:5px 8px;border-radius:8px;white-space:nowrap;visibility:hidden"></div>';
    var svg = el.firstChild, line = svg.querySelector(".sn-cur"), dot = svg.querySelector(".sn-dot"), tip = el.querySelector(".sn-tip");
    function show(clientX) {
      var rect = svg.getBoundingClientRect(), x = clientX - rect.left, best = 0, bd = 1e9;
      for (var i = 0; i < pts.length; i++) { var dd = Math.abs(X(i) - x); if (dd < bd) { bd = dd; best = i; } }
      var px = X(best), py = Y(pts[best][1]);
      line.setAttribute("x1", px); line.setAttribute("x2", px); line.setAttribute("visibility", "visible");
      dot.setAttribute("cx", px); dot.setAttribute("cy", py); dot.setAttribute("visibility", "visible");
      var ch = pts[best][1] - (r.period === "overall" && r.paidTotal > 0 ? r.paidTotal : pts[0][1]);
      var chTxt = o.percent ? (ch >= 0 ? "+" : "\u2212") + Math.abs(ch / (pts[0][1] || 1) * 100).toFixed(1).replace(".", ",") + " %" : (ch >= 0 ? "+" : "\u2212") + fmtKr(Math.abs(ch));
      tip.innerHTML = "<b>" + fmt(pts[best][1]) + '</b> <span style="color:' + (ch >= 0 ? "#7fe0a6" : "#ff9aa5") + '">' + chTxt + "</span><br>" + fmtTime(pts[best][0], r.period);
      tip.style.visibility = "visible";
      var tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(W - tw, px - tw / 2)) + "px";
    }
    function hide() { line.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.style.visibility = "hidden"; }
    svg.addEventListener("pointermove", function (e) { show(e.clientX); });
    svg.addEventListener("pointerdown", function (e) { show(e.clientX); });
    svg.addEventListener("pointerleave", hide);
  }

  // A timeline to drag with a finger or the mouse: two handles set the start and end date.
  // opts: { min, max, from, to (unix minutes), onInput(from, to), onChange(from, to) }
  function rangeBar(el, opts) {
    var min = opts.min, max = opts.max, steps = 1000;
    function toStep(t) { return Math.round((t - min) / Math.max(1, max - min) * steps); }
    function toT(v) { return Math.round(min + v / steps * (max - min)); }
    function fd(t) { return new Date(t * 60000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); }
    el.innerHTML = '<div class="sn-range"><div class="sn-track"><div class="sn-sel"></div></div>' +
      '<input type="range" min="0" max="' + steps + '" value="' + toStep(opts.from) + '" class="sn-a" aria-label="Start date">' +
      '<input type="range" min="0" max="' + steps + '" value="' + toStep(opts.to) + '" class="sn-b" aria-label="End date"></div>' +
      '<div class="sn-dates"><span class="sn-da"></span><span class="sn-db"></span></div>';
    var a = el.querySelector(".sn-a"), b = el.querySelector(".sn-b"), sel = el.querySelector(".sn-sel");
    function sync(fire) {
      var va = +a.value, vb = +b.value;
      if (va > vb - 5) { if (this === b) b.value = vb = Math.min(steps, va + 5); else a.value = va = Math.max(0, vb - 5); }
      sel.style.left = va / steps * 100 + "%"; sel.style.width = (vb - va) / steps * 100 + "%";
      el.querySelector(".sn-da").textContent = fd(toT(va));
      el.querySelector(".sn-db").textContent = vb >= steps - 1 ? "Today" : fd(toT(vb));
      if (fire) fire(toT(va), vb >= steps - 1 ? max : toT(vb));
    }
    [a, b].forEach(function (inp) {
      inp.addEventListener("input", function () { sync.call(inp, opts.onInput); });
      inp.addEventListener("change", function () { sync.call(inp, opts.onChange); });
    });
    sync();
  }

  // One stock's price over a period, in its own currency (no currency conversion).
  function buildStock(symbol, quotes, charts, period, from, to) {
    var q = quotes && quotes[symbol];
    if (!q) return null;
    var fx = {}; fx[q.currency || "SEK"] = 1;
    return build({ holdings: [{ name: symbol, ticker: symbol, shares: 1, value: Number(q.price), type: "Stock" }], quotes: quotes, fx: fx,
      charts: { intraday: (charts || {}).intraday, daily: (charts || {}).daily, fxSymbols: {} }, period: period, from: from, to: to });
  }
  function fmtPrice(n, cur) { return "\u2248 " + Number(n).toLocaleString("sv-SE", { maximumFractionDigits: n < 100 ? 2 : 1 }) + " " + (!cur || cur === "SEK" ? "kr" : cur); }

  // Earliest daily price among the holdings, for the timeline's left end.
  function earliest(holdings, charts) {
    var e = 0, d = (charts && charts.daily) || {};
    (holdings || []).forEach(function (h) { var s = h.ticker && d[h.ticker]; if (s && s.t.length && (!e || s.t[0] < e)) e = s.t[0]; });
    return e || Math.floor(Date.now() / 60000) - 5 * 365 * DAY;
  }

  root.SNChart = { build: build, draw: draw, buildStock: buildStock, fmtPrice: fmtPrice, rangeBar: rangeBar, earliest: earliest, boughtMinutes: boughtMinutes };
})(window);
