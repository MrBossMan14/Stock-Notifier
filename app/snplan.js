// Stock Notifier goal planner: "If I save 3 000 kr a month, when do I reach 500 000?"
// Shows a range, not one number: weak, typical and strong years for stock markets, plus no growth at all.
// The rates are rough long-run figures for broad global stock markets over 10+ years, before fees and tax.
// They are not a forecast. Shared by the phone and PC apps.
(function (root) {
  "use strict";

  var SCENARIOS = [
    { key: "weak", name: "Weak markets", rate: 0.03, color: "#e08a2e" },
    { key: "typical", name: "Typical", rate: 0.07, color: "#2f9e5b" },
    { key: "strong", name: "Strong markets", rate: 0.10, color: "#3a63f0" },
    { key: "none", name: "No growth", rate: 0, color: "#9aa0b4" }
  ];
  var MAX_MONTHS = 60 * 12;

  // start, monthly, goal in kr. Returns { scenarios: [{ key, name, rate, months, date, path: [[month, value]] }] }
  function plan(start, monthly, goal) {
    start = Math.max(0, Number(start) || 0); monthly = Math.max(0, Number(monthly) || 0); goal = Math.max(0, Number(goal) || 0);
    var out = SCENARIOS.map(function (s) {
      var r = Math.pow(1 + s.rate, 1 / 12) - 1, v = start, m = 0, path = [[0, v]], hit = v >= goal ? 0 : null;
      while (m < MAX_MONTHS && (hit === null || m < (hit + 12))) {
        m++; v = v * (1 + r) + monthly;
        if (m % 3 === 0) path.push([m, v]);
        if (hit === null && v >= goal) hit = m;
        if (hit === null && m > 600 && monthly === 0 && s.rate === 0) break;
      }
      var d = null;
      if (hit !== null) { d = new Date(); d.setMonth(d.getMonth() + hit); }
      return { key: s.key, name: s.name, rate: s.rate, color: s.color, months: hit, date: d, path: path };
    });
    return { start: start, monthly: monthly, goal: goal, scenarios: out };
  }

  function duration(m) {
    if (m === null) return "more than 60 years";
    if (m === 0) return "already there";
    var y = Math.floor(m / 12), mo = m % 12;
    return (y ? y + (y === 1 ? " year" : " years") : "") + (y && mo ? " " : "") + (mo ? mo + (mo === 1 ? " month" : " months") : "");
  }
  function when(d) { return d ? d.toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : ""; }
  function kr(n) { return Math.round(n).toLocaleString("sv-SE") + " kr"; }

  // A small chart: the four paths and the goal line.
  function svg(p, W, H) {
    W = W || 320; H = H || 150;
    var maxM = 12;
    p.scenarios.forEach(function (s) { if (s.key !== "none" && s.months !== null) maxM = Math.max(maxM, s.months + 6); });
    var typ = p.scenarios[1]; if (typ.months === null) maxM = Math.min(MAX_MONTHS, 30 * 12);
    var maxV = p.goal * 1.15;
    p.scenarios.forEach(function (s) { s.path.forEach(function (pt) { if (pt[0] <= maxM) maxV = Math.max(maxV, Math.min(pt[1], p.goal * 1.6)); }); });
    function X(m) { return 6 + m / maxM * (W - 12); }
    function Y(v) { return 8 + (1 - Math.min(v, maxV) / maxV) * (H - 30); }
    var lines = p.scenarios.map(function (s) {
      var d = "";
      s.path.forEach(function (pt, i) { if (pt[0] <= maxM) d += (i ? "L" : "M") + X(pt[0]).toFixed(1) + " " + Y(pt[1]).toFixed(1); });
      return '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="' + (s.key === "typical" ? 2.6 : 1.6) + '"' + (s.key === "none" ? ' stroke-dasharray="4 4"' : "") + "/>";
    }).join("");
    var gy = Y(p.goal).toFixed(1), years = Math.round(maxM / 12), labels = "";
    for (var j = 0; j <= 3; j++) { var mm = Math.round(maxM * j / 3); labels += '<text x="' + X(mm).toFixed(1) + '" y="' + (H - 6) + '" font-size="10.5" fill="#858a9c" text-anchor="' + (j === 0 ? "start" : j === 3 ? "end" : "middle") + '">' + (mm === 0 ? "Now" : maxM <= 36 ? new Date(new Date().getFullYear(), new Date().getMonth() + mm).toLocaleDateString("en-GB", { month: "short", year: "2-digit" }) : new Date(new Date().getFullYear(), new Date().getMonth() + mm).getFullYear()) + "</text>"; }
    return '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="xMinYMid meet" style="display:block;width:100%;max-width:' + W + "px;height:auto;aspect-ratio:" + W + "/" + H + ';fill:none;stroke:none;overflow:visible">' +
      '<line x1="0" x2="' + W + '" y1="' + gy + '" y2="' + gy + '" stroke="#c9cfe0" stroke-dasharray="5 4"/><text x="' + (W - 4) + '" y="' + (+gy - 4) + '" font-size="10.5" fill="#858a9c" text-anchor="end">Goal ' + kr(p.goal) + "</text>" +
      lines + labels + "</svg>";
  }

  function resultHtml(p, W) {
    var rows = p.scenarios.map(function (s) {
      return '<div class="plan-row"><span class="plan-dot" style="background:' + s.color + '"></span><div class="grow"><b>' + s.name + "</b>" + (s.rate ? ' <span class="meta">(' + Math.round(s.rate * 100) + " % a year)</span>" : "") +
        '</div><div class="right"><b>' + duration(s.months) + '</b><div class="meta">' + when(s.date) + "</div></div></div>";
    }).join("");
    return svg(p, W) + rows;
  }

  root.SNPlan = { plan: plan, resultHtml: resultHtml, duration: duration, when: when, SCENARIOS: SCENARIOS,
    note: "Weak, typical and strong are rough yearly returns that broad global stock markets have had over periods of 10 years or more, before fees and tax. It is not a forecast: a few bad years can come at any time, especially close to your goal." };
})(window);
