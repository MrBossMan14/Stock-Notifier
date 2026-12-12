// Stock Notifier phone app. Everything you enter stays in this phone's browser storage;
// the app only downloads the shared weekly update and the shared price list from the website.
(function () {
  "use strict";

  var CHARTS = "../feed/charts.json", ANALYSTS = "../feed/analysts.json";
  var FEED = "../feed/latest.json", HISTORY = "../feed/history/", PRICES = "../feed/prices.json", SITE = "../feed/";
  var KEY = "stock-notifier-phone";
  var CATS = [
    { id: "summary", name: "Weekly summary", desc: "The week's headline in a line.", color: "#1d3cf2" },
    { id: "holdings", name: "My holdings", desc: "News for what you own.", color: "#55aeae" },
    { id: "bigMoves", name: "Big moves", desc: "When something you own moves more than 5 % in a week.", color: "#ec5e6a" },
    { id: "market", name: "Market overview", desc: "OMXS30, S&P 500 and the world in brief.", color: "#f6c84f" },
    { id: "plan", name: "Plan reminders", desc: "Monthly saving and the next step.", color: "#9a5cf5" },
    { id: "upcoming", name: "Coming up", desc: "Reports and rate decisions next week.", color: "#3fb36b" },
    { id: "analysts", name: "Analyst views", desc: "What named analysts say about your companies. Their opinion, not advice.", color: "#f39a5b" }
  ];
  var TYPES = ["Global fund", "Swedish fund", "Swedish stock", "Foreign stock", "Cash", "Other"];
  var GOALS = [25000, 50000, 100000, 250000, 500000, 1000000];

  // ------------------------------------------------------------ state

  var D = load();
  var live = null, liveMine = true, analysts = null, stockFilter = "all", stockQuery = "", openStock = "", stockPeriod = "year";
  var STOCK_PERIODS = [["today", "Today"], ["week", "Week"], ["month", "Month"], ["year", "Year"], ["5y", "5 yrs"], ["10y", "10 yrs+"]];
  var latest = null, prices = null, charts = null, tab = "home", installEvent = null;
  var PERIODS = [["today", "Today"], ["week", "Week"], ["month", "Month"], ["year", "Year"], ["5y", "5 yrs"], ["10y", "10 yrs+"]];

  function load() {
    var d = {};
    try { d = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { d = {}; }
    d.holdings = Array.isArray(d.holdings) ? d.holdings : [];
    d.moneyGoal = Number(d.moneyGoal) || 0;
    d.celebrated = Number(d.celebrated) || 0;
    d.topics = d.topics || { summary: true, holdings: true, bigMoves: true, market: true, plan: true, upcoming: true, analysts: false };
    d.updates = d.updates || {};
    d.seen = d.seen || "";
    d.installHidden = !!d.installHidden;
    d.period = d.period && d.period !== "overall" ? d.period : "today";
    d.budget = d.budget || { amount: 0, method: "equal", picks: [] };
    d.liveSeen = Array.isArray(d.liveSeen) ? d.liveSeen : [];
    d.moveSeen = d.moveSeen || {};
    d.srcOff = d.srcOff || {};   // news sources switched off (all are on until you turn one off)
    return d;
  }
  var applying = false, linkApplying = false;
  function save() {
    if (!applying) D.changedMs = Date.now();
    // PC <-> phone sync: a change to the holdings or goal made here is sent to the PC (see snlink.js)
    if (!linkApplying && window.SNLink) {
      var hs = SNLink.signature(D.holdings, D.moneyGoal);
      if (hs !== D.holdSig) { D.holdSig = hs; D.holdMs = Date.now(); if (D.syncKey) setTimeout(SNLink.changed, 0); }
    }
    try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { toast("Could not save on this phone"); }
    if (!applying && window.SNSync) SNSync.changed();
  }

  // ------------------------------------------------------------ account (sign in with Google, optional)

  var account = { configured: false, signedIn: false };
  function syncData() {
    return { holdings: D.holdings.map(function (h) { return { name: h.name, type: h.type, ticker: h.ticker || "", shares: h.sharesEstimated ? 0 : h.shares || 0, value: Math.round(h.value || 0), paid: Math.round(h.paid || 0), bought: h.bought || "" }; }),
      moneyGoal: D.moneyGoal, celebrated: D.celebrated, userName: D.userName || "" };
  }
  function applySync(d) {
    applying = true;
    if (Array.isArray(d.holdings)) D.holdings = d.holdings.map(function (h) { var x = { name: h.name, type: h.type || "Other", ticker: h.ticker || "", shares: Number(h.shares) || 0, sharesEstimated: false, value: Number(h.value) || 0, paid: Number(h.paid) || 0, bought: h.bought || "" }; link(x); return x; });
    if (typeof d.moneyGoal === "number") D.moneyGoal = d.moneyGoal;
    if (typeof d.celebrated === "number") D.celebrated = d.celebrated;
    if (typeof d.userName === "string") D.userName = d.userName;
    save(); applying = false;
    if (!$("sheet-wrap").innerHTML) render();
  }
  function accountCard() {
    if (!account.configured) return "";
    if (!account.signedIn) {
      return '<section class="card"><div class="head"><div><h2>Account</h2><div class="sub">Log in to get the same holdings, goal and name on your phone and PC. Optional: without it, everything stays on this phone.</div></div></div>' +
        '<label class="f" for="acc-user">Username</label><input class="input" id="acc-user" autocomplete="username" autocapitalize="none" placeholder="e.g. thebigboss">' +
        '<label class="f" for="acc-pass">Password</label><input class="input" id="acc-pass" type="password" autocomplete="current-password" placeholder="At least 6 characters">' +
        '<div class="btn-row"><button class="btn" data-act="acc-create">Create account</button><button class="btn primary" data-act="acc-login">Log in</button></div>' +
        '<div class="meta" style="text-align:center;margin:12px 0 8px">or</div>' +
        '<button class="btn block" data-act="sign-in"><svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M21 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h5c-.2 1.2-.9 2.2-1.9 2.8v2.3h3.1c1.8-1.7 2.8-4.1 2.8-6.8z" fill="#4285f4" stroke="none"/><path d="M12 21c2.6 0 4.7-.9 6.3-2.3l-3.1-2.3c-.9.6-2 .9-3.2.9-2.5 0-4.6-1.7-5.3-3.9H3.5v2.4C5 18.8 8.2 21 12 21z" fill="#34a853" stroke="none"/></svg>Sign in with Google</button></section>';
    }
    return '<section class="card"><div class="head"><div><h2>Account</h2><div class="sub">Signed in. Holdings, goal and name are kept in sync with your other devices.</div></div></div>' +
      '<div style="display:flex;align-items:center;gap:12px">' + (account.photo ? '<img src="' + esc(account.photo) + '" alt="" style="width:40px;height:40px;border-radius:50%">' : "") +
      '<div style="flex:1;min-width:0"><b>' + esc(account.name) + '</b><div class="meta" style="overflow:hidden;text-overflow:ellipsis">' + esc(account.email) + "</div></div>" +
      '<button class="btn" data-act="sign-out">Sign out</button></div></section>';
  }

  // ------------------------------------------------------------ helpers

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function kr(n) { return Math.round(n).toLocaleString("sv-SE") + " kr"; }
  function signPct(p) { return (p > 0 ? "+" : "") + p.toFixed(1).replace(".", ",") + " %"; }
  function catOf(id) { return CATS.filter(function (c) { return c.id === id; })[0] || CATS[0]; }
  function $(id) { return document.getElementById(id); }
  var toastTimer;
  function toast(t) {
    var el = $("toast"); el.textContent = t; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }
  function getJson(url) {
    return fetch(url + (url.indexOf("?") < 0 ? "?" : "&") + "t=" + Date.now(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  // ------------------------------------------------------------ prices (approximate, same rules as the PC app)

  function normName(n) { return String(n || "").toLowerCase().replace(/\s+ab\b/g, "").replace(/\s+/g, " ").trim(); }
  function words(x) { return x.replace(/\s+[abc]$/, "").replace(/[^a-z0-9åäö ]/g, " ").split(/\s+/).filter(Boolean).sort().join(" "); }
  function editDistance(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function symbolFor(name) {
    var map = (prices && prices.symbols) || {}, n = normName(name), keys = Object.keys(map), hit = "";
    keys.forEach(function (k) { if (!hit && normName(k) === n) hit = map[k]; });
    if (hit) return hit;
    keys.forEach(function (k) {
      var m = normName(k);
      if (!hit && ["a", "b", "c"].some(function (l) { return m === n + " " + l || n === m + " " + l; })) hit = map[k];
    });
    if (hit) return hit;
    var nw = words(n);
    keys.forEach(function (k) { if (!hit && nw && words(normName(k)) === nw) hit = map[k]; });
    if (hit) return hit;
    var nb = nw.replace(/ /g, ""), best = null, bestD = 99, tie = false;
    if (nb.length < 5) return "";
    keys.forEach(function (k) {
      var mb = words(normName(k)).replace(/ /g, "");
      if (mb.length < 5) return;
      var d = editDistance(nb, mb);
      if (d < bestD) { bestD = d; best = map[k]; tie = false; } else if (d === bestD) tie = true;
    });
    return best && bestD <= (nb.length >= 9 ? 2 : 1) && !tie ? best : "";
  }
  function quote(h) { return prices && prices.quotes && h.ticker ? prices.quotes[h.ticker] || null : null; }
  function fx(cur) {
    if (!cur || cur === "SEK") return 1;
    var f = prices && prices.fx && prices.fx[cur];
    return f ? Number(f) : 0;
  }
  function isLive(h) { var q = quote(h); return !!(q && h.shares > 0 && fx(q.currency)); }
  function value(h) { if (!isLive(h)) return Number(h.value) || 0; var q = quote(h); return h.shares * Number(q.price) * fx(q.currency); }
  function dayPct(h) { var q = quote(h); return q && q.prevClose ? (Number(q.price) / Number(q.prevClose) - 1) * 100 : null; }
  function total() { return D.holdings.reduce(function (a, h) { return a + value(h); }, 0); }
  function anyLive() { return D.holdings.some(isLive); }
  function portfolioDay() {
    var now = 0, before = 0;
    D.holdings.forEach(function (h) {
      var d = dayPct(h);
      if (!isLive(h) || d === null) return;
      var v = value(h); now += v; before += v / (1 + d / 100);
    });
    return before > 0 ? (now / before - 1) * 100 : null;
  }
  function approx(n) { return (anyLive() ? "≈ " : "") + kr(n); }
  function catalog() { return (prices && prices.catalog) || []; }
  function catalogEntry(sym) { return catalog().filter(function (c) { return c.symbol === sym; })[0] || null; }
  function initials(name) {
    var w = String(name || "?").replace(/\s+[ABC]$/, "").split(/\s+/);
    return ((w[0] || "?").charAt(0) + (w[1] ? w[1].charAt(0) : (w[0] || "").charAt(1) || "")).toUpperCase();
  }
  function logo(name, sym, sz, cash) {
    var txt = '<span class="logo-txt" style="width:' + sz + "px;height:" + sz + "px;font-size:" + Math.round(sz * .36) + 'px">' + (cash ? "kr" : esc(initials(name))) + "</span>";
    var c = sym ? catalogEntry(sym) : null;
    if (!c || !c.logo) return txt;
    return '<span class="logo-box" style="width:' + sz + "px;height:" + sz + 'px">' + txt + '<img class="logo-img" alt="" src="' + esc(SITE + c.logo) + '" onerror="this.remove()"></span>';
  }
  // Fill in ticker/type from the name, and estimate shares from the value at today's price.
  function link(h) {
    if (h.type === "Cash") return;
    if (!h.ticker) {
      var sym = symbolFor(h.name);
      if (sym) { h.ticker = sym; var ce = catalogEntry(sym); if (ce && ce.type) h.type = ce.type; }
    }
    var q = quote(h);
    if (q && !(h.shares > 0) && h.value > 0 && Number(q.price) > 0 && fx(q.currency)) {
      h.shares = Math.round(h.value / (Number(q.price) * fx(q.currency)) * 10000) / 10000;
      h.sharesEstimated = true;
    }
  }
  function suggest(query) {
    var q = normName(query).replace(/[^a-z0-9åäö ]/g, "");
    if (!q) return [];
    var scored = catalog().map(function (c) {
      var n = normName(c.name), s = c.symbol.toLowerCase(), score = 99;
      if (n.indexOf(q) === 0 || s.indexOf(q) === 0) score = 0;
      else if (n.indexOf(" " + q) >= 0) score = 1;
      else if (n.indexOf(q) >= 0) score = 2;
      else if (q.length >= 4) { var d = editDistance(q, n.slice(0, q.length)); if (d <= (q.length >= 8 ? 2 : 1)) score = 3 + d; }
      return { c: c, score: score };
    }).filter(function (x) { return x.score < 99; });
    scored.sort(function (a, b) { return a.score - b.score || a.c.name.localeCompare(b.c.name); });
    return scored.slice(0, 6).map(function (x) { return x.c; });
  }
  function priceText(sym) {
    var q = prices && prices.quotes && prices.quotes[sym];
    if (!q) return "";
    return "≈ " + Number(q.price).toLocaleString("sv-SE", { maximumFractionDigits: 2 }) + " " + (q.currency === "SEK" || !q.currency ? "kr" : q.currency);
  }

  // ------------------------------------------------------------ weekly updates

  function updatesList() {
    return Object.keys(D.updates).map(function (k) { return D.updates[k]; }).sort(function (a, b) { return String(b.id).localeCompare(String(a.id)); });
  }
  function follows(it) {
    var list = Array.isArray(it.companies) ? it.companies : [];
    if (!list.length) return true;
    var mine = D.holdings.map(function (h) { return normName(h.name); }).filter(function (n) { return n.length >= 3; });
    return list.some(function (c) {
      var a = normName(c);
      return a.length >= 3 && mine.some(function (b) { return a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0; });
    });
  }
  function visible(u) {
    var all = u.items && u.items.length ? u.items : (u.lines || []).map(function (t) { return { category: "summary", text: t }; });
    return all.filter(function (it) {
      var cat = catOf(it.category).id;
      if (D.topics[cat] === false) return false;
      if (window.SNSources && !SNSources.isOn(D.srcOff, it)) return false;
      if ((cat === "holdings" || cat === "bigMoves" || cat === "analysts") && !follows(it)) return false;
      if (cat === "bigMoves" && typeof it.movePercent === "number" && Math.abs(it.movePercent) < 5) return false;
      return true;
    });
  }
  function itemHtml(it) {
    var c = catOf(it.category);
    var src = it.source ? (it.url ? ' <a class="src" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(it.source) + "</a>" : ' <span class="src meta">' + esc(it.source) + "</span>") : "";
    var extra = "";
    if (Array.isArray(it.views) && it.views.length) {
      var neg = it.rating === "sell", mixed = it.level === "mixed";
      if (it.label) extra += ' <span class="pill ' + (mixed ? "mixed" : neg ? "down" : it.level === "high" ? "rec" : "rec1") + '">' + esc(it.label) + "</span>";
      extra += '<div class="views">' + it.views.map(function (v) {
        return "<div><b>" + esc(v.firm) + "</b>: " + esc(v.rating || "") + (v.target ? ", target " + esc(v.target) : "") +
          (v.date ? ' <span class="meta">' + esc(v.date) + "</span>" : "") +
          (v.source ? ' <a class="src" href="' + esc(v.url || "#") + '" target="_blank" rel="noopener">' + esc(v.source) + "</a>" : "") + "</div>";
      }).join("") + "</div>";
      src = "";
    }
    return '<li><i class="dot" style="background:' + c.color + '"></i><div><span class="cat">' + esc(c.name) + "</span>" + esc(it.text) + src + extra + "</div></li>";
  }
  function updateCard(u, limit) {
    var items = visible(u), shown = limit ? items.slice(0, limit) : items;
    var isNew = u.id === latestId() && D.seen !== u.id;
    var hasViews = items.some(function (it) { return Array.isArray(it.views) && it.views.length; });
    return '<section class="card"><div class="head"><div><h2>' + esc(u.title || "Weekly update") + (isNew ? ' <span class="pill new">New</span>' : "") + "</h2>" +
      '<div class="sub">' + esc([u.weekLabel, u.date].filter(Boolean).join(" · ")) + "</div></div>" +
      (limit ? '<button class="link" data-tab-go="updates">All</button>' : "") + "</div>" +
      (shown.length ? '<ul class="items">' + shown.map(itemHtml).join("") + "</ul>" : '<div class="meta">Nothing in this update matched your topics, holdings or news sources. <button class="link" data-goto="settings#sources-card">Check your settings</button></div>') +
      (limit && items.length > limit ? '<button class="btn block" style="margin-top:12px" data-tab-go="updates">Read all ' + items.length + " lines</button>" : "") +
      (!limit ? '<div class="disc">Summarised from the linked sources. Not financial advice.' + (hasViews ? " Analyst views are the named firms' own opinions." : "") + "</div>" : "") +
      "</section>";
  }
  function latestId() { var l = updatesList()[0]; return l ? l.id : ""; }
  function markSeen() { var id = latestId(); if (id && D.seen !== id) { D.seen = id; save(); } }

  // ------------------------------------------------------------ views

  function nextFriday() {
    // Every Friday 09:00 Swedish time
    var now = new Date(), d = new Date(now);
    d.setHours(9, 0, 0, 0);
    var add = (5 - d.getDay() + 7) % 7;
    if (add === 0 && now >= d) add = 7;
    d.setDate(d.getDate() + add);
    var days = Math.round((d - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    return days === 0 ? "Today 09:00" : days === 1 ? "Tomorrow 09:00" : "Fri 09:00";
  }

  function goalCard(big) {
    var goal = D.moneyGoal, t = total(), pct = goal ? Math.min(100, t / goal * 100) : 0, reached = goal > 0 && t >= goal, live = anyLive();
    var picks = '<div class="chips">' + GOALS.map(function (v) {
      return '<button class="chip' + (v === goal ? " on" : "") + '" data-goal="' + v + '">' + kr(v) + "</button>";
    }).join("") + "</div>";
    var own = '<label class="f" for="goal-in">Or type your own</label><div style="display:flex;gap:10px"><input class="input num" id="goal-in" inputmode="numeric" placeholder="e.g. 50 000" value="' + (goal || "") + '"><button class="btn primary" data-act="goal-save">Set</button></div>';
    if (!goal) {
      return '<section class="card" id="goal"><div class="head"><div><h2>Money goal</h2><div class="sub">Pick an amount to save towards. You get a celebration when you reach it.</div></div></div>' + picks + (big ? own : "") + "</section>";
    }
    var body = reached
      ? '<div class="goal-won">🎉 <b>Whoopee! You reached ' + kr(goal) + "!</b> Let's set a new goal.</div>"
      : '<div class="goal-row"><div><div class="goal-now num">' + approx(t) + '</div><div class="meta">of ' + kr(goal) + '</div></div><div><div class="goal-pct num">' + (live ? "≈ " : "") + Math.floor(pct) + ' %</div><div class="meta" style="text-align:right">' + (live ? "≈ " : "") + kr(goal - t) + " to go</div></div></div>";
    return '<section class="card' + (reached ? " won" : "") + '" id="goal"><div class="head"><div><h2>Money goal</h2><div class="sub">' + (live ? "Approximate, from current prices" : "From the values you entered") + "</div></div>" +
      (big ? "" : '<button class="link" data-tab-go="settings">' + (reached ? "New goal" : "Change") + "</button>") + "</div>" + body +
      '<div class="goal-bar"><span style="width:' + pct.toFixed(1) + '%"></span></div>' + (big ? picks + own : "") + "</section>";
  }

  // ------------------------------------------------------------ notifications

  function isIos() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function notifySupported() { return "Notification" in window && "serviceWorker" in navigator; }
  function notifyOn() { return !!D.notify && notifySupported() && Notification.permission === "granted"; }
  function toSw(msg) {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then(function (reg) { if (reg.active) reg.active.postMessage(msg); });
  }
  // Push to this phone even when the app is closed (see snpush.js). Re-sent when holdings change, and every few days.
  function pushInfo() {
    if (!D.pushId) { D.pushId = "ph-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); save(); }
    var tickers = D.holdings.filter(function (h) { return h.ticker && h.type !== "Cash"; }).map(function (h) { return { name: h.name, ticker: h.ticker }; });
    return { id: D.pushId, names: myNames(), tickers: tickers, srcOff: window.SNSources ? SNSources.offList(D.srcOff) : [] };
  }
  function pushRegister(force) {
    if (!notifyOn() || !window.SNPush || !SNPush.supported()) return Promise.resolve();
    var info = pushInfo(), sig = JSON.stringify([info.names, info.tickers, info.srcOff]);
    return SNPush.endpoint().then(function (ep) {
      if (!force && ep && ep === D.pushEp && D.pushSig === sig && Date.now() - (D.pushAt || 0) < 3 * 864e5) return;
      return SNPush.register(info).then(function (sent) { D.pushSig = sig; D.pushEp = sent || ""; D.pushAt = Date.now(); save(); });
    }).catch(function () { });
  }

  function enableNotifications() {
    if (isIos() && !standalone()) { notifyHelpSheet(); return; }
    if (!notifySupported()) { toast("This browser can't show notifications. Try Chrome, or add the app to your home screen"); return; }
    Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") { toast(perm === "denied" ? "Notifications are blocked. Allow them in your phone's settings for this app" : "Notifications not turned on"); return; }
      D.notify = true; save();
      toSw({ type: "notify-on", on: true, lastId: latestId() });
      return navigator.serviceWorker.ready.then(function (reg) {
        var jobs = [reg.showNotification("Notifications are on \uD83C\uDF89", { body: "You'll get a note about news on your stocks, big moves and the Friday update, even when the app is closed.", icon: "icons/icon-192.png", badge: "icons/favicon.png", tag: "welcome", data: { url: "./#updates" } })];
        // Android (Chrome): look for the Friday update in the background, about once a day
        if (reg.periodicSync) {
          jobs.push(navigator.permissions.query({ name: "periodic-background-sync" }).then(function (st) {
            if (st.state === "granted") return reg.periodicSync.register("weekly-update", { minInterval: 12 * 60 * 60 * 1000 });
          }).catch(function () { }));
        }
        jobs.push(pushRegister(true));
        return Promise.all(jobs);
      }).then(function () { render(); });
    });
  }
  function disableNotifications() {
    D.notify = false; save(); toSw({ type: "notify-on", on: false });
    if (window.SNPush && D.pushId) { SNPush.unregister(D.pushId); D.pushSig = ""; save(); }
    if ("serviceWorker" in navigator) navigator.serviceWorker.ready.then(function (reg) { if (reg.periodicSync) reg.periodicSync.unregister("weekly-update").catch(function () { }); });
    render(); toast("Notifications off");
  }
  function notifyHelpSheet() {
    var wrap = $("sheet-wrap");
    wrap.innerHTML = '<div class="backdrop" data-act="close"></div><div class="sheet"><div class="grab"></div>' +
      '<div style="text-align:center;font-size:44px">\uD83D\uDD14</div><h2 style="text-align:center;margin:6px 0">One step first</h2>' +
      '<p class="meta" style="text-align:center;font-size:15px">On iPhone, notifications only work when Stock Notifier is on your home screen.</p>' +
      '<ol class="steps"><li>Tap <svg class="share-ico" viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg> <b>Share</b> at the bottom of Safari.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>Stocks</b> from the home screen and tap <b>Turn on notifications</b> again.</li></ol>' +
      '<button class="btn block" data-act="close" style="margin-top:14px">OK</button></div>';
    wrap.onclick = function (e) { if (e.target.closest("[data-act]")) closeSheet(); };
  }
  function notifyCard(inSettings) {
    if (notifyOn()) {
      if (!inSettings) return "";
      return '<section class="card"><div class="head"><div><h2>Notifications</h2><div class="sub">On. News about your stocks (with whether it is likely good or bad), big moves of 3 % or more, newly Highly recommended stocks and the Friday update, even when the app is closed.</div></div><button class="sw on" data-act="notify-off" aria-label="Turn off"></button></div>' +
        '<button class="btn block" data-act="notify-test">Send a test (arrives with the app closed)</button></section>';
    }
    if (!inSettings && D.notifyHidden) return "";
    var blocked = notifySupported() && Notification.permission === "denied";
    return '<section class="card notify"><div class="bell">\uD83D\uDD14</div><div style="flex:1"><b>Get notes about your stocks</b><div class="meta" style="margin-top:2px">' +
      (blocked ? "Notifications are blocked for this app. Allow them in your phone's settings, then try again." : "News about what you own (likely good or bad), big moves, newly Highly recommended stocks and the Friday update, even when the app is closed.") + "</div>" +
      '<button class="btn primary" style="margin-top:10px" data-act="notify-on">Turn on notifications</button></div>' +
      (inSettings ? "" : '<button class="icon-btn" data-act="notify-hide" aria-label="Hide"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>') + "</section>";
  }

  function installCard() {
    var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (standalone || D.installHidden) return "";
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var how = ios
      ? 'In Safari, tap <svg class="share-ico" viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg> <b>Share</b>, then <b>Add to Home Screen</b>.'
      : installEvent ? "Get Stock Notifier as an app on your home screen." : "In your browser menu (⋮), tap <b>Add to Home screen</b> or <b>Install app</b>.";
    return '<section class="card install"><img src="icons/icon-192.png" alt=""><div style="flex:1"><b>Put it on your home screen</b><div class="meta" style="margin-top:2px">' + how + "</div>" +
      (installEvent ? '<button class="btn primary" style="margin-top:10px" data-act="install">Install app</button>' : "") +
      '</div><button class="icon-btn" data-act="hide-install" aria-label="Hide"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></section>';
  }


  // ------------------------------------------------------------ help: where things are and how to do them

  function srcCount() { return window.SNSources ? SNSources.countOn(D.srcOff) : 0; }
  var HELP = {
    home: { title: "Home", what: ["Your portfolio's value today. Tap it to open Portfolio.", "News about the stocks you own, checked every 5 minutes.", "The weekly update, every Friday at 09:00."],
      how: [["Add a stock or fund", "Tap Portfolio at the bottom, then + Add a holding."], ["Get notifications", "Settings → Notifications → Turn on."], ["Choose news sites", "Settings → News sources."]] },
    updates: { title: "Updates", what: ["Live news, checked every 5 minutes.", "The full weekly update, every Friday at 09:00."],
      how: [["Only news about my stocks", "Tap For you at the top. All news shows everything."], ["Read the whole article", "Tap the source name at the end of a line."], ["Fewer or more news sites", "Settings → News sources."], ["Fewer topics in the weekly update", "Settings → What to show."]] },
    stocks: { title: "Stocks", what: ["Every stock in the app, with what banks said about it in the last 2 weeks.", "Highly recommended = 2 or more banks say buy and none say sell. It's their opinion, not advice."],
      how: [["Find a stock", "Type its name in the search box."], ["See its graph, news and bank ratings", "Tap the stock."], ["Add it to your portfolio", "Tap the stock, then + Add to portfolio."], ["Plan a purchase", "Tap the stock, then + Add to budget. The budget planner splits the money for you."]] },
    portfolio: { title: "Portfolio", what: ["What you own and what it's worth (≈ = approximate, from live prices).", "A graph of how your money has grown."],
      how: [["Add a stock or fund", "Tap + Add a holding at the bottom."], ["Change or remove one", "Tap it in the list."], ["Fix the profit to match Avanza", "Tap the holding and fill in Profit."], ["See another time period", "Tap Today, Week, Month, Year, 5 yrs or 10 yrs+ above the graph."], ["Pick exact dates", "Tap Drag a timeline under the graph."], ["Mark a date on the graph", "Tap + Marker, or tell the Agent “marker today called Payday”."], ["Set a savings goal", "Pick an amount in the Goal card."]] },
    agent: { title: "Agent", what: ["Ask questions in your own words. Typos, slang and Swedish are fine.", "It shows facts and what the sources say. It never tells you to buy or sell."],
      how: [["Compare stocks", "Ask “Volvo or Atlas Copco?”"], ["Learn a word", "Ask “what is an ISK?” or “what does P/E mean?”"], ["Find something in the app", "Ask “how do I change sources?”"], ["Start over", "Tap Clear."]] },
    settings: { title: "Settings", what: ["Notifications, news sources, what to show, PC sync and your data."],
      how: [["Turn notifications on or off", "The Notifications card at the top."], ["Choose news sites", "News sources: switch each site on or off."], ["Show fewer topics", "What to show."], ["Same portfolio on PC and phone", "Sync with your PC: type the code from the PC (Settings → Phone app)."]] }
  };
  function helpBtn(t) { return '<button class="help-btn" data-help="' + t + '" aria-label="How to use this screen">?</button>'; }
  function title(text, t) { return '<div class="title-row"><h1>' + text + "</h1>" + helpBtn(t) + "</div>"; }
  function helpSheet(t) {
    var H = HELP[t] || HELP.home, wrap = $("sheet-wrap");
    wrap.innerHTML = '<div class="backdrop" data-act="close"></div><div class="sheet"><div class="grab"></div><h2 style="margin:4px 0 6px">' + esc(H.title) + "</h2>" +
      '<div class="help-what">' + H.what.map(function (w) { return "<p>" + esc(w) + "</p>"; }).join("") + "</div>" +
      '<div class="meta" style="font-weight:600;margin:12px 0 4px">How to…</div><div class="help-how">' +
      H.how.map(function (h) { return '<div class="help-row"><b>' + esc(h[0]) + "</b><span>" + esc(h[1]) + "</span></div>"; }).join("") + "</div>" +
      '<p class="meta" style="margin-top:12px">Stuck? Ask the Agent, e.g. “how do I add a stock?”</p>' +
      '<button class="btn block" data-act="close" style="margin-top:10px">Got it</button></div>';
    wrap.onclick = function (e) { if (e.target.closest("[data-act]")) closeSheet(); };
  }
  // go to a screen and show a card on it ("settings#sources-card")
  function goTo(where) {
    var parts = String(where).split("#");
    if (parts[1] === "sources-card" && !D.srcVisited) { D.srcVisited = true; save(); }
    go(parts[0]);
    if (parts[1]) setTimeout(function () { var el = $(parts[1]); if (el) { var hd = document.querySelector("header"); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (hd ? hd.offsetHeight : 0) - 10, behavior: "smooth" }); el.classList.add("flash"); setTimeout(function () { el.classList.remove("flash"); }, 1600); } }, 60);
  }
  // Getting started: the first things to do, each with a button that takes you there
  function startSteps() {
    return [
      ["Add what you own", "Your stocks and funds, so the app can follow them.", D.holdings.length > 0, "add", "Add"],
      ["Turn on notifications", "News about your stocks, even when the app is closed.", notifyOn(), "settings#notify-card", "Go"],
      ["Choose your news sites", "Pick which sites your news comes from.", !!D.srcVisited, "settings#sources-card", "Go"],
      ["Ask the Agent something", "E.g. “how is my portfolio doing?”", !!D.askedAgent, "agent", "Try"],
      ["Link your PC (optional)", "Same portfolio on PC and phone.", !!D.syncKey, "settings#sync-card", "Go"]
    ];
  }
  function startCard() {
    if (D.startHidden) return "";
    var st = startSteps(), done = st.filter(function (x) { return x[2]; }).length;
    if (done === st.length) return "";
    return '<section class="card start"><div class="head"><div><h2>Getting started</h2><div class="sub">' + done + " of " + st.length + ' done</div></div><button class="link" data-act="start-hide">Hide</button></div>' +
      '<div class="bar"><i style="width:' + Math.round(done / st.length * 100) + '%"></i></div>' +
      st.map(function (x) {
        return '<div class="step' + (x[2] ? " done" : "") + '"><span class="tick">' + (x[2] ? "✓" : "") + '</span><div class="grow"><b>' + esc(x[0]) + '</b><div class="meta">' + esc(x[1]) + "</div></div>" +
          (x[2] ? "" : x[3] === "add" ? '<button class="btn small" data-act="add">' + x[4] + "</button>" : '<button class="btn small" data-goto="' + x[3] + '">' + x[4] + "</button>") + "</div>";
      }).join("") + "</section>";
  }
  // News sources: switch each site on or off (same list as on the PC)
  function sourcesCard() {
    if (!window.SNSources) return "";
    var groups = SNSources.regions.map(function (r) {
      var list = SNSources.list.filter(function (x) { return x.region === r[0]; });
      var on = list.filter(function (x) { return D.srcOff[x.id] !== false; }).length;
      return '<div class="src-group"><div class="src-head"><b>' + esc(r[0]) + '</b><span class="meta">' + on + " of " + list.length + " on</span>" +
        (list.length > 1 ? '<button class="link" data-srcall="' + r[0] + '|' + (on === list.length ? "off" : "on") + '">' + (on === list.length ? "All off" : "All on") + "</button>" : "") + "</div>" +
        list.map(function (x) {
          var isOn = D.srcOff[x.id] !== false;
          return '<div class="opt src-row"><span class="src-logo" style="background:' + x.color + '">' + esc(x.mono) + '</span><div class="text"><div>' + esc(x.name) + '</div><div class="d">' + esc(x.desc) + "</div></div>" +
            '<button class="sw' + (isOn ? " on" : "") + '" data-src="' + x.id + '" aria-label="' + esc(x.name) + (isOn ? " is on" : " is off") + '"></button></div>';
        }).join("") + "</div>";
    }).join("");
    return '<section class="card" id="sources-card"><div class="head"><div><h2>News sources</h2><div class="sub">' + srcCount() + " of " + SNSources.list.length +
      " on. Live news, the weekly update and your notifications only use the sites that are on.</div></div></div>" + groups + "</section>";
  }

  function viewHome() {
    var t = total(), day = portfolioDay(), u = updatesList()[0];
    var hour = new Date().getHours(), hi = (hour < 10 ? "Good morning" : hour < 18 ? "Hello" : "Good evening") + (D.userName ? ", " + esc(D.userName) : "");
    var hero = D.holdings.length
      ? '<section class="card hero" data-tab-go="portfolio"><div class="label">Your portfolio</div><div class="big num">' + approx(t) + '</div><div class="row2"><span>' +
        (day !== null ? "Today" : "Values you entered") + "</span>" + (day !== null ? '<span class="chip-pill">≈ ' + signPct(day) + "</span>" : "") + "</div></section>"
      : '<section class="card hero"><div class="label">Your portfolio</div><div class="big">Add what you own</div><div class="row2"><span>Stocks and funds, with approximate live values.</span></div>' +
        '<button class="btn" style="margin-top:14px;background:#fff" data-act="add">Add a holding</button></section>';
    return title(hi, "home") + '<p class="lead">Your savings and the market this week.</p>' + startCard() + installCard() + notifyCard(false) + hero +
      '<div class="tiles"><div class="tile blue"><div class="t">Next update</div><div class="v">' + nextFriday() + '</div></div>' +
      '<div class="tile teal"><div class="t">Holdings</div><div class="v">' + D.holdings.length + "</div></div></div>" +
      goalCard(false) + liveCard(4, true) +
      (u ? updateCard(u, 3) : '<section class="card"><div class="empty">The weekly update arrives every Friday at 09:00.</div></section>') +
      '<p class="disc" style="text-align:center">Values marked ≈ are approximate. Not financial advice.</p>';
  }

  // ------------------------------------------------------------ live news (checked every 5 minutes, no AI)

  function liveRef() { return live; }
  function mergedAnalysts() { return window.SNLive && live ? SNLive.merge(analysts, live) : analysts; }
  function myNames() {
    return D.holdings.filter(function (h) { return h.type !== "Cash"; }).map(function (h) { return h.name; });
  }
  function liveItems(onlyMine) {
    if (!live || !live.news) return [];
    var names = myNames();
    return live.news.filter(function (n) { return (!window.SNSources || SNSources.isOn(D.srcOff, n)) && (!onlyMine || SNLive.mine(n, names)); });
  }
  function liveCard(limit, home) {
    if (!window.SNLive) return "";
    var mine = liveItems(true), all = liveItems(false);
    var show = home ? mine : (liveMine && D.holdings.length ? mine : all);
    if (home && !mine.length) return "";
    var when = live && live.updated ? SNLive.ago(live.updated) : "";
    var seg = home ? "" : '<div class="seg">' + [["mine", "For you"], ["all", "All news"]].map(function (p) {
      return '<button class="' + ((p[0] === "mine") === (liveMine && !!D.holdings.length) ? "on" : "") + '" data-live="' + p[0] + '">' + p[1] + (p[0] === "mine" && mine.length ? " (" + mine.length + ")" : "") + "</button>";
    }).join("") + "</div>";
    return '<section class="card live"><div class="head"><div><h2><span class="live-dot"></span>' + (home ? "News about your stocks" : "Live news") + '</h2><div class="sub">Checked every 5 minutes' + (when ? " \u00b7 last " + when : "") + "</div></div></div>" + seg +
      (show.length ? SNLive.rowsHtml(show.slice(0, limit), myNames()) : '<div class="empty">' + (live ? (!srcCount() ? "All news sources are switched off. Turn some on under Settings \u2192 News sources." : liveMine && D.holdings.length ? "No news about your stocks in the last 3 days. Tap \u201cAll news\u201d to see everything." : "No news right now.") : "Loading news...") + "</div>") +
      (show.length > limit ? '<div class="meta" style="margin-top:6px">' + (show.length - limit) + " more in the last 3 days</div>" : "") +
      '<p class="disc">From your news sources (' + srcCount() + ' on). <button class="link" data-goto="settings#sources-card">Change sources</button> · Analyst ratings are their opinions, not advice.</p></section>';
  }
  // A tapped notification can say which saved version of the news it was about ("#stock=Volvo&v=abc123")
  var liveVersion = (/[#&]v=([0-9a-f]{7,40})/.exec(location.hash) || [])[1] || "";
  function refreshLive() {
    if (!window.SNLive) return Promise.resolve();
    var ver = liveVersion; liveVersion = "";
    return SNLive.load(ver).then(function (l) {
      live = l;
      try { localStorage.setItem(KEY + "-live", JSON.stringify(l)); } catch (e) { }
      notifyLive();
      pushRegister(false);
      if (pendingStock && openFromHash("stock=" + encodeURIComponent(pendingStock))) render();
      if (!$("sheet-wrap").innerHTML && (tab === "updates" || tab === "home" || tab === "stocks")) render();
    }).catch(function () { });
  }
  // A phone notification for new headlines about what you own, and for big moves today (once per stock per day).
  function notifyLive() {
    if (!live) return;
    var names = myNames(), fresh = [];
    var seen = {}; D.liveSeen.forEach(function (id) { seen[id] = 1; });
    var first = !D.liveSeen.length;
    (live.news || []).forEach(function (n) {
      if (seen[n.id]) return;
      D.liveSeen.push(n.id);
      if (!first && SNLive.mine(n, names) && Date.now() - Date.parse(n.time) < 6 * 3600e3) fresh.push(n);
    });
    if (D.liveSeen.length > 600) D.liveSeen = D.liveSeen.slice(-600);
    var moves = SNLive.bigMoves(prices, D.holdings, 3).filter(function (m) {
      var k = m.name + "|" + m.day, sign = m.pct >= 0 ? "+" : "-";
      if (D.moveSeen[k] === sign) return false;
      D.moveSeen[k] = sign; return true;
    });
    Object.keys(D.moveSeen).forEach(function (k) { if (k.split("|")[1] < new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10)) delete D.moveSeen[k]; });
    save();
    // Stocks that just became Highly recommended (2+ firms say buy, none sell), owned or not
    var highNow = (live.highly || []).map(function (x) { return x.name; });
    var firstHigh = !Array.isArray(D.highSeen);
    var highs = firstHigh ? [] : (live.highly || []).filter(function (x) { return D.highSeen.indexOf(x.name) < 0; });
    D.highSeen = highNow; save();
    if (!notifyOn() || (!fresh.length && !moves.length && !highs.length)) return;
    var serverSends = window.SNPush && SNPush.supported && SNPush.supported() ? SNPush.endpoint().catch(function () { return ""; }) : Promise.resolve("");
    serverSends.then(function (ep) {
      if (ep) return; // the news job already sent these to this phone, even while the app was closed
      return navigator.serviceWorker.ready;
    }).then(function (reg) {
      if (!reg) return;
      fresh.slice(0, 3).forEach(function (n) {
        var comp = ((n.companies || []).filter(function (c) { return names.some(function (x) { return SNLive.same(c, x); }); })[0] || (n.companies && n.companies[0]) || "Stock news").replace(/\s+(A|B|C|D|SDB)$/, "");
        var e = SNLive.effectFor(n, names), cause = n.cause && n.cause !== "News" && n.kind !== "rating" ? n.cause + ": " : "";
        reg.showNotification(comp + (e > 0 ? " \u25B2 likely positive" : e < 0 ? " \u25BC likely negative" : ""), { body: cause + (n.summary || n.title), icon: "icons/icon-192.png", badge: "icons/favicon.png", tag: "live-" + n.id, data: { url: "./#updates" } });
      });
      highs.slice(0, 3).forEach(function (x) {
        reg.showNotification(x.name.replace(/\s+(A|B|C|D|SDB)$/, "") + " is now Highly recommended", { body: x.firms.join(", ").replace(/, ([^,]*)$/, " and $1") + " say buy (last 2 weeks). Their opinion, not advice.",
          icon: "icons/icon-192.png", badge: "icons/favicon.png", tag: "high-" + x.name.toLowerCase().replace(/&/g, "").replace(/\s+(a|b|c|d|sdb)$/, "").replace(/[^a-z0-9åäöéü]/g, ""), data: { url: "./#stocks" } });
      });
      moves.forEach(function (m) {
        reg.showNotification(m.name + " " + (m.pct >= 0 ? "+" : "\u2212") + Math.abs(m.pct).toFixed(1) + "% today", {
          body: m.name + " is at " + m.price.toLocaleString("sv-SE", { maximumFractionDigits: 2 }) + " " + (m.currency === "SEK" ? "kr" : m.currency) + ", " + (m.pct >= 0 ? "up" : "down") + " " + Math.abs(m.pct).toFixed(1) + "% since yesterday's close.",
          icon: "icons/icon-192.png", badge: "icons/favicon.png", tag: "move-" + (m.ticker || m.name), data: { url: "./#portfolio" } });
      });
    }).catch(function () { });
  }

  function viewUpdates() {
    var list = updatesList();
    setTimeout(function () { markSeen(); renderBadge(); }, 600);
    return '<div class="title-row"><h1>Updates</h1>' + helpBtn("updates") + '</div><p class="lead">Live news every 5 minutes, and the full update every Friday at 09:00.</p>' + liveCard(12, false) +
      (list.length ? list.map(function (u) { return updateCard(u, 0); }).join("") : '<section class="card"><div class="empty">No updates yet. Pull down or tap refresh.</div></section>');
  }

  function growthCard() {
    var seg = '<div class="seg">' + PERIODS.map(function (p) { return '<button class="' + (D.period === p[0] ? "on" : "") + '" data-period="' + p[0] + '">' + p[1] + "</button>"; }).join("") + "</div>";
    if (!D.holdings.length) return "";
    if (!charts || !prices || !window.SNChart) return '<section class="card">' + seg + '<div class="empty">Loading the graph...</div></section>';
    var r = growthResult();
    if (!r.hasData) return '<section class="card">' + seg + '<div class="empty">The graph needs at least one stock or fund with a live price.</div></section>';
    var head = '<div class="g-head" id="g-head">' + growthHead(r) + "</div>";
    var custom = D.period === "custom";
    var tools = '<div class="row-between" style="margin-top:6px"><button class="link-btn" data-period="' + (custom ? "year" : "custom") + '">' + (custom ? "\u2190 Back to quick choices" : "\uD83D\uDCC5 Drag a timeline to pick exact dates") + "</button></div>" +
      (custom ? '<div id="range"></div>' : "") + markersHtml();
    var rows = r.rows.slice().sort(function (a, b) { return b.change - a.change; }).map(function (x) {
      var h = D.holdings[x.i], cup = x.change >= 0;
      return '<button class="hold" data-edit="' + x.i + '">' + logo(h.name, h.ticker, 28, h.type === "Cash") + '<div class="grow"><div class="nm">' + esc(h.name) + '</div><div class="meta num">' + approx(x.end) +
        (D.period === "overall" ? (x.paid ? " \u00b7 paid " + kr(x.start) : " \u00b7 add what you paid") : "") + "</div></div>" +
        '<div class="right">' + (x.tracked ? '<div class="nm num ' + (cup ? "pos" : "neg") + '">' + (cup ? "+" : "\u2212") + kr(Math.abs(x.change)) + "</div>" + (x.pct !== null ? '<div class="meta num ' + (cup ? "pos" : "neg") + '">' + signPct(x.pct) + "</div>" : "") : '<div class="meta">no price</div>') + "</div></button>";
    }).join("");
    var foot = D.period !== "today" && D.period !== "week" && D.period !== "month"
      ? '<p class="disc">This shows how the prices moved, as if you had owned today\'s shares the whole time. It is not your profit: see Your profits above.</p>'
      : '<p class="disc">\u2248 Approximate, using the number of shares you have today for the whole period.</p>';
    return '<section class="card">' + seg + head + '<div id="chart" class="chart"></div>' + tools + rows + foot + "</section>";
  }
  function nowMin() { return Math.floor(Date.now() / 60000); }
  function growthResult() {
    var o = { holdings: D.holdings, quotes: prices.quotes, fx: prices.fx, charts: charts, period: D.period };
    if (D.period === "custom") { D.range = D.range || { from: nowMin() - 365 * 1440, to: nowMin() }; o.from = D.range.from; o.to = D.range.to; }
    return SNChart.build(o);
  }
  function growthHead(r) {
    var up = r.change >= 0, longP = D.period !== "today" && D.period !== "week" && D.period !== "month";
    return '<div class="meta">' + esc(r.label) + (longP ? " \u00b7 price change, not your profit" : "") + '</div><div class="g-change num ' + (up ? "pos" : "neg") + '">\u2248 ' + (up ? "+" : "\u2212") + kr(Math.abs(r.change)) +
      (r.pct !== null ? ' <span class="g-pct">(' + signPct(r.pct) + ")</span>" : "") + '</div><div class="meta num">' + approx(r.end) + (D.period === "custom" && D.range && D.range.to < nowMin() - 720 ? " then" : " now") + "</div>";
  }
  // Markers on the graph: your own ("Started", a date and a word) plus "Bought X" from the holdings
  function allMarkers() {
    var list = (D.markers || []).map(function (m, i) { return { t: SNChart.boughtMinutes(m.d), label: m.label, i: i }; });
    D.holdings.forEach(function (h) { if (h.bought) list.push({ t: SNChart.boughtMinutes(h.bought), label: "Bought " + h.name.replace(/\s+(A|B|C|D|SDB)$/, "") }); });
    return list.filter(function (m) { return m.t; });
  }
  function markersHtml() {
    var chips = (D.markers || []).map(function (m, i) { return '<button class="marker-chip" data-marker-del="' + i + '" title="Remove">' + esc(m.label) + " \u00b7 " + esc(m.d) + " \u00d7</button>"; }).join("");
    return '<div class="markers">' + chips + '<button class="marker-chip" data-act="marker-add" style="background:none;border:1px dashed #b9a9ff">+ Marker</button></div>' +
      (markerForm ? '<div class="marker-form"><input class="input" id="mk-date" type="date" value="' + new Date().toISOString().slice(0, 10) + '"><input class="input" id="mk-label" maxlength="18" placeholder="e.g. Started"><button class="btn primary" data-act="marker-save">Add</button></div>' : "");
  }
  var markerForm = false;
  function drawChart() {
    var el = $("chart");
    if (!el || !charts || !prices) return;
    var r = growthResult();
    SNChart.draw(el, r, { height: 160, markers: allMarkers() });
    var rg = $("range");
    if (rg && D.period === "custom" && !rg.firstChild) {
      SNChart.rangeBar(rg, { min: SNChart.earliest(D.holdings, charts), max: nowMin(), from: D.range.from, to: D.range.to,
        onInput: function (f, t) { D.range = { from: f, to: t }; var rr = growthResult(); SNChart.draw($("chart"), rr, { height: 160, markers: allMarkers() }); $("g-head").innerHTML = growthHead(rr); },
        onChange: function (f, t) { D.range = { from: f, to: t }; save(); render(); } });
    }
  }

  // Your real profit per holding: the profit typed from Avanza is stored as "what you paid" (value now minus
  // profit), so afterwards the profit follows the price by itself.
  function profitOf(h) { return h.paid > 0 ? value(h) - h.paid : null; }
  function profitsCard() {
    var owned = D.holdings.map(function (h, i) { return { h: h, i: i }; }).filter(function (x) { return x.h.type !== "Cash"; });
    if (!owned.length) return "";
    var tot = 0, totPaid = 0, have = 0;
    var rows = owned.map(function (x) {
      var h = x.h, p = profitOf(h);
      if (p !== null) { tot += p; totPaid += h.paid; have++; }
      return '<button class="hold" data-edit="' + x.i + '" data-focus="profit">' + logo(h.name, h.ticker, 28) + '<div class="grow"><div class="nm">' + esc(h.name) + '</div><div class="meta num">' + approx(value(h)) + "</div></div>" +
        '<div class="right">' + (p === null ? '<div class="meta" style="color:var(--blue-ink);font-weight:600">+ Add profit</div>'
          : '<div class="nm num ' + (p >= 0 ? "pos" : "neg") + '">' + (p >= 0 ? "+" : "\u2212") + kr(Math.abs(p)) + '</div><div class="meta num ' + (p >= 0 ? "pos" : "neg") + '">' + signPct(p / h.paid * 100) + "</div>") + "</div></button>";
    }).join("");
    var head = have ? '<div class="g-head"><div class="meta">Your profit' + (have < owned.length ? " (" + have + " of " + owned.length + ")" : "") + '</div><div class="g-change num ' + (tot >= 0 ? "pos" : "neg") + '">\u2248 ' + (tot >= 0 ? "+" : "\u2212") + kr(Math.abs(tot)) +
      ' <span class="g-pct">(' + signPct(tot / totPaid * 100) + ")</span></div></div>" : "";
    return '<section class="card"><div class="head"><div><h2>Your profits</h2><div class="sub">Tap a holding and type the profit Avanza shows (minus for a loss). After that it follows the price by itself.</div></div></div>' + head + rows + "</section>";
  }

  // Under each holding: what happened in the last 24 hours or week (news, ratings, insider trades, short selling)
  var recapOpen = -1, recapSpan = "day";
  function recapHtml(h, i) {
    if (h.type === "Cash" || !window.SNLive) return "";
    var ctx = { live: liveRef(), name: h.name, ticker: h.ticker, quotes: prices && prices.quotes, charts: charts, span: recapSpan };
    var r = SNLive.recap(ctx), open = recapOpen === i;
    return '<button class="recap-line" data-recap="' + i + '"><span>' + (recapSpan === "week" ? "Week" : "24 h") + ": " + esc(r.summary) + "</span><span>" + (open ? "\u25B4" : "\u25BE") + "</span></button>" +
      (open ? '<div class="recap-panel"><div class="seg seg-sm">' + [["day", "24 h"], ["week", "Week"]].map(function (p) { return '<button class="' + (recapSpan === p[0] ? "on" : "") + '" data-recap-span="' + p[0] + '">' + p[1] + "</button>"; }).join("") + "</div>" + r.html + "</div>" : "");
  }

  // Goal planner: when do I reach my goal if I save X a month? A range, not one number (snplan.js)
  function planInputs() {
    var pl = D.plan || {};
    return { start: pl.start != null && pl.start !== "" ? Number(pl.start) : Math.round(total()), monthly: pl.monthly != null ? Number(pl.monthly) : 3000, goal: pl.goal || D.moneyGoal || 500000 };
  }
  function planCard() {
    if (!window.SNPlan) return "";
    var v = planInputs();
    var f = function (id, label, val) { return '<div style="flex:1;min-width:0"><label class="f" for="' + id + '">' + label + '</label><input class="input num" id="' + id + '" inputmode="numeric" value="' + Math.round(val).toLocaleString("sv-SE") + '"></div>'; };
    return '<section class="card"><div class="head"><div><h2>When do I reach my goal?</h2><div class="sub">Change the numbers and see a range of outcomes.</div></div></div>' +
      '<div style="display:flex;gap:8px">' + f("plan-start", "Have now (kr)", v.start) + f("plan-monthly", "Save a month", v.monthly) + f("plan-goal", "Goal (kr)", v.goal) + "</div>" +
      '<div id="plan-res" style="margin-top:12px">' + SNPlan.resultHtml(SNPlan.plan(v.start, v.monthly, v.goal)) + "</div>" +
      '<p class="disc">' + esc(SNPlan.note) + "</p></section>";
  }
  document.addEventListener("input", function (e) {
    var id = e.target && e.target.id;
    if (id !== "plan-start" && id !== "plan-monthly" && id !== "plan-goal") return;
    var num = function (x) { return Number(String($(x).value).replace(/[^\d]/g, "")) || 0; };
    D.plan = { start: num("plan-start"), monthly: num("plan-monthly"), goal: num("plan-goal") };
    var v = planInputs();
    $("plan-res").innerHTML = SNPlan.resultHtml(SNPlan.plan(v.start, v.monthly, v.goal));
    clearTimeout(planInputs.t); planInputs.t = setTimeout(save, 800);
  });

  // In a stock's detail: the last week's news, insider trades and short selling
  function weekRecap(it) {
    var r = SNLive.recap({ live: liveRef(), name: it.name, ticker: it.symbol, quotes: prices && prices.quotes, charts: charts, span: "week" });
    return '<div class="meta" style="margin:8px 0 2px;font-weight:600">Last week: ' + esc(r.summary) + "</div>" + r.html;
  }

  function viewPortfolio() {
    var rows = D.holdings.map(function (h, i) {
      var live = isLive(h), d = dayPct(h);
      return '<button class="hold" data-edit="' + i + '">' + logo(h.name, h.ticker, 32, h.type === "Cash") +
        '<div class="grow"><div class="nm">' + esc(h.name) + '</div><div class="meta">' + esc(h.type || "") + (h.ticker ? " · " + esc(h.ticker) : "") + "</div></div>" +
        '<div class="right"><div class="nm num">' + (live ? "≈ " : "") + kr(value(h)) + "</div>" +
        (live && d !== null ? '<div class="meta num ' + (d >= 0 ? "pos" : "neg") + '">' + signPct(d) + " today</div>" : '<div class="meta">' + (h.type === "Cash" ? "cash" : "as entered") + "</div>") + "</div></button>" + recapHtml(h, i);
    }).join("");
    var when = prices && prices.updated ? new Date(prices.updated).toLocaleString("sv-SE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
    return '<div class="title-row"><h1>Portfolio</h1>' + helpBtn("portfolio") + '</div><p class="lead">' + (D.holdings.length ? approx(total()) + " in " + D.holdings.length + (D.holdings.length === 1 ? " holding" : " holdings") : "Add the stocks and funds you own.") + "</p>" +
      profitsCard() + growthCard() + planCard() + '<section class="card"><div class="head"><div><h2>Holdings</h2></div></div>' + (rows || '<div class="empty">Nothing here yet.</div>') +
      '<button class="btn primary block" style="margin-top:12px" data-act="add">+ Add a holding</button></section>' +
      '<p class="disc">≈ = approximate. Prices can be about 15 minutes behind, and funds update once a day' + (when ? ". Price list from " + esc(when) : "") +
      ". Your holdings are saved only on this phone.</p>";
  }

  function sw(key, on) { return '<button class="sw' + (on ? " on" : "") + '" data-topic="' + key + '" aria-label="Toggle"></button>'; }
  function viewSettings() {
    var topics = CATS.map(function (c) {
      return '<div class="opt"><i class="dot" style="background:' + c.color + ';margin-top:0"></i><div class="text"><div>' + esc(c.name) + '</div><div class="d">' + esc(c.desc) + "</div></div>" + sw(c.id, D.topics[c.id] !== false) + "</div>";
    }).join("");
    return '<div class="title-row"><h1>Settings</h1>' + helpBtn("settings") + '</div><p class="lead">' + (account.signedIn ? "Synced with your account." : "Everything here is saved on this phone only.") + "</p>" + '<div id="notify-card">' + notifyCard(true) + "</div>" + sourcesCard() + accountCard() +
      '<section class="card"><div class="head"><div><h2>Your name</h2></div></div><input class="input" id="name-in" placeholder="What should we call you?" value="' + esc(D.userName || "") + '"></section>' + goalCard(true) +
      '<section class="card"><div class="head"><div><h2>What to show</h2><div class="sub">Which kinds of lines the Friday update shows. Switch off what you don\'t need.</div></div></div>' + topics + "</section>" +
      (D.accountId ? '<section class="card"><div class="head"><div><h2>Your account code</h2><div class="sub">This phone is linked to the portfolio from your PC with this code.</div></div></div><div class="acct-code">' + esc(D.accountId) + "</div></section>" : "") +
      '<section class="card" id="sync-card"><div class="head"><div><h2>Sync with your PC</h2><div class="sub">' + (D.syncKey
        ? "\u2713 On. When you change your holdings or goal here or on the PC, the other one updates within a minute or two (when it is open). Encrypted; only your PC and phone can read it."
        : "Off. On your PC, open Stock Notifier, go to Settings, Phone app, and click Show link code. Type the code here.") + "</div></div>" +
        (D.syncKey ? '<button class="sw on" data-act="unlink" aria-label="Turn off sync"></button>' : "") + "</div>" +
        (D.syncKey ? "" : '<div class="btn-row" style="margin-top:4px"><input class="input" id="link-code" placeholder="Code, e.g. K7P2-9QXM" autocapitalize="characters" autocomplete="off" style="flex:1;text-transform:uppercase"><button class="btn primary" data-act="link-code">Link</button></div>') + "</section>" +
      '<section class="card"><div class="head"><div><h2>Move your portfolio</h2><div class="sub">Scan this with another phone\'s camera, or copy the link and paste it on the PC (Settings, Phone app). Your holdings are in the part after #, which is never sent to the website.</div></div></div>' +
      (D.holdings.length && window.SNQR ? '<div class="qr">' + SNQR.svg(exportLink(), 190) + "</div>" : "") +
      '<button class="btn block" data-act="export">Copy link with my portfolio</button></section>' +
      '<section class="card"><div class="head"><div><h2>About</h2></div></div><div class="meta">Stock Notifier summarises public news once a week and shows approximate values from a shared price list. It never tells you to buy or sell. Not financial advice.</div>' +
      '<div class="btn-row"><a class="btn" href="../" target="_blank" rel="noopener">Website</a><button class="btn danger" data-act="reset">Clear my data</button></div></section>';
  }

  // ------------------------------------------------------------ Stocks: what analysts said in the last 2 weeks

  var STOCK_FILTERS = [["all", "All"], ["high", "Highly recommended"], ["rec", "Recommended"], ["not", "Not recommended"]];
  function stockItems() {
    if (!window.SNStocks) return [];
    var q = normName(stockQuery);
    return SNStocks.list(mergedAnalysts(), prices).filter(function (it) {
      if (stockFilter === "high" && it.label !== "high") return false;
      if (stockFilter === "rec" && it.label !== "rec") return false;
      if (stockFilter === "not" && it.label !== "not" && it.label !== "mixed") return false;
      return !q || normName(it.name).indexOf(q) >= 0 || it.symbol.toLowerCase().indexOf(q) >= 0;
    });
  }
  function stockRow(it) {
    var L = SNStocks.labels[it.label], own = D.holdings.some(function (h) { return (it.symbol && h.ticker === it.symbol) || normName(h.name) === normName(it.name); });
    var price = it.price != null ? "\u2248 " + it.price.toLocaleString("sv-SE", { maximumFractionDigits: 2 }) + " " + (it.currency === "SEK" ? "kr" : it.currency) : "";
    var day = it.dayPct != null ? ' <span class="' + (it.dayPct >= 0 ? "pos" : "neg") + '">' + signPct(it.dayPct) + "</span>" : "";
    var open = openStock === (it.symbol || it.name);
    var html = '<button class="hold stock-row" data-stock="' + esc(it.symbol || it.name) + '">' + logo(it.name, it.symbol, 30) +
      '<div class="grow"><div class="nm">' + esc(it.name) + (own ? ' <span class="own">You own</span>' : "") + '</div><div class="meta num">' + (price || esc(it.type)) + day + "</div></div>" +
      (L.text ? '<span class="pill ' + L.cls + '">' + L.text + "</span>" : '<span class="meta">' + (it.views.length ? "Hold" : "") + "</span>") + "</button>";
    if (open) {
      html += '<div class="views-box">' + stockChartHtml(it) + (window.SNLive ? SNLive.highInfoHtml(live, it.name) + weekRecap(it) : "") + '<div class="meta" style="margin:8px 0 2px;font-weight:600">What analysts said</div>' + (it.views.length ? it.views.map(function (v) {
        return '<div class="view"><span class="vk ' + v.kind + '"></span><div>' + (v.summary ? esc(v.summary) : "<b>" + esc(v.firm) + "</b>: " + esc(v.rating) + (v.target ? ", target " + esc(v.target) : "")) +
          '<div class="meta">' + esc(SNStocks.fmtDate(v.date)) + (v.url ? ' \u00b7 <a href="' + esc(v.url) + '" target="_blank" rel="noopener">' + esc(v.source) + "</a>" : "") + "</div></div></div>";
      }).join("") : '<div class="meta">No analyst ratings reported in the last 2 weeks.</div>') +
        '<div class="btn-row">' + (it.symbol && prices.quotes[it.symbol] ? '<button class="btn" data-badd="' + esc(it.symbol) + '">' + (inBudget(it.symbol) ? "\u2713 In budget" : "+ Add to budget") + "</button>" : "") +
        (own ? "" : '<button class="btn" data-add-stock="' + esc(it.symbol || it.name) + '">+ Add to portfolio</button>') + "</div></div>";
    }
    return html;
  }
  function stockChartHtml(it) {
    if (!it.symbol || !charts || !prices || !prices.quotes[it.symbol]) return '<div class="meta">No price history for this stock.</div>';
    var seg = '<div class="seg">' + STOCK_PERIODS.map(function (p) { return '<button class="' + (stockPeriod === p[0] ? "on" : "") + '" data-speriod="' + p[0] + '">' + p[1] + "</button>"; }).join("") + "</div>";
    var r = SNChart.buildStock(it.symbol, prices.quotes, charts, stockPeriod);
    if (!r || !r.hasData) return seg + '<div class="meta">No price history for this period.</div>';
    var up = r.change >= 0;
    return seg + '<div class="s-head"><span class="meta">' + esc(r.label) + '</span><span class="s-change num ' + (up ? "pos" : "neg") + '">' + (r.pct !== null ? signPct(r.pct) : "") + "</span></div>" +
      '<div class="meta num">' + esc(SNChart.fmtPrice(r.start, it.currency)) + " \u2192 " + esc(SNChart.fmtPrice(r.end, it.currency)) + "</div>" +
      '<div id="stock-chart" class="chart" style="min-height:150px"></div>';
  }
  function drawStockChart() {
    var el = $("stock-chart");
    if (!el) return;
    var it = SNStocks.list(mergedAnalysts(), prices).filter(function (x) { return (x.symbol || x.name) === openStock; })[0];
    var r = it && SNChart.buildStock(it.symbol, prices.quotes, charts, stockPeriod);
    if (r) SNChart.draw(el, r, { height: 150, percent: true, format: function (n) { return SNChart.fmtPrice(n, it.currency); } });
  }
  function refreshStockList() { $("stock-list").innerHTML = stockListHtml(); drawStockChart(); }
  function stockListHtml() {
    var items = stockItems();
    return items.length ? items.map(stockRow).join("") : '<div class="empty">No stocks match.</div>';
  }
  // ------------------------------------------------------------ budget planner (you pick; the app does the maths)

  function inBudget(sym) { return D.budget.picks.some(function (p) { return p.symbol === sym; }); }
  function budgetPlan() {
    var owned = {};
    D.holdings.forEach(function (h) { if (h.ticker) owned[h.ticker] = (owned[h.ticker] || 0) + value(h); });
    return SNBudget.plan(D.budget, { quotes: prices.quotes, fx: prices.fx, charts: charts, stocks: SNStocks.list(mergedAnalysts(), prices), portfolioTotal: total(), owned: owned });
  }
  function budgetCard() {
    var B = D.budget;
    var head = '<div class="head"><div><h2>Budget planner</h2><div class="sub">You pick the stocks and a rule; the app splits the money and counts the shares.</div></div></div>' +
      '<div style="display:flex;gap:8px;align-items:center"><input class="input num" id="budget-in" inputmode="numeric" placeholder="Budget, e.g. 20 000" value="' + (B.amount || "") + '"><span class="meta">kr</span></div>';
    if (!B.picks.length) return '<section class="card">' + head + '<div class="meta" style="margin-top:8px">Tap a stock below and choose <b>+ Add to budget</b>.</div></section>';
    if (!charts || !prices) return '<section class="card">' + head + '<div class="empty">Loading...</div></section>';
    var P = budgetPlan();
    var chips = '<div class="chips" style="margin-top:10px">' + Object.keys(SNBudget.methods).map(function (k) {
      return '<button class="chip' + (P.method === k ? " on" : "") + '" data-bmethod="' + k + '">' + SNBudget.methods[k].name + "</button>";
    }).join("") + '</div><div class="meta" style="margin-top:4px">' + esc(P.how) + (P.note ? " " + esc(P.note) : "") + "</div>";
    var longSum = 0, shortSum = 0;
    var rows = P.picks.map(function (p, i) {
      if (p.horizon === "short") shortSum += p.cost; else longSum += p.cost;
      var L = SNStocks.labels[p.label] || {};
      var facts = [L.text ? '<span class="pill ' + L.cls + '">' + L.text + "</span>" : "",
        p.y1 != null ? "1 yr " + signPct(p.y1) : "", p.y5 != null ? "5 yrs " + signPct(p.y5) : "",
        p.swing != null ? "Swing: " + SNBudget.swingWord(p.swing) + " (" + Math.round(p.swing) + " %)" : ""].filter(Boolean).join(" \u00b7 ");
      var warn = p.tooExpensive ? "One share costs " + SNChart.fmtPrice(p.priceSek, "SEK") + ", more than this amount." :
        p.tooBig ? "Would be " + Math.round(p.ofAll) + " % of your savings. Your plan says max about 5 % per stock." : "";
      return '<div class="b-row">' + logo(p.name, p.symbol, 28) + '<div class="grow"><div class="nm">' + esc(p.name) +
        ' <button class="hz ' + p.horizon + '" data-bhz="' + i + '">' + (p.horizon === "short" ? "Short-term" : "Long-term") + "</button></div>" +
        '<div class="meta">' + facts + "</div>" + (warn ? '<div class="b-warn">' + esc(warn) + "</div>" : "") + "</div>" +
        '<div class="right">' + (P.method === "own" ? '<input class="input num b-own" data-bown="' + i + '" inputmode="numeric" value="' + (p.own || "") + '" placeholder="kr">' : '<div class="nm num">' + kr(p.cost) + "</div>") +
        '<div class="meta num">' + p.shares + (p.shares === 1 ? " share" : " shares") + "</div>" +
        '<button class="link" style="font-size:12px" data-bremove="' + i + '">Remove</button></div></div>';
    }).join("");
    var sum = '<div class="b-sum"><div><span class="meta">Spent</span><b class="num"> \u2248 ' + kr(P.spent) + '</b></div><div><span class="meta">Left over</span><b class="num ' + (P.left < 0 ? "neg" : "") + '"> \u2248 ' + kr(P.left) + "</b></div></div>" +
      '<div class="meta">Long-term \u2248 ' + kr(longSum) + " \u00b7 Short-term \u2248 " + kr(shortSum) + (P.over ? ' \u00b7 <span class="neg">Your amounts add up to more than the budget</span>' : "") + "</div>";
    return '<section class="card">' + head + chips + '<div style="margin-top:8px">' + rows + "</div>" + sum +
      '<p class="disc">This is maths on the rule you picked, not advice: the app does not know your situation, and analysts never say how much to put in. Whole shares at today\'s \u2248 prices; fees not included.</p></section>';
  }

  function viewStocks() {
    if (!analysts || !prices) return '<h1>Stocks</h1><section class="card"><div class="empty">Loading...</div></section>';
    var chips = '<div class="chips" style="margin:0 0 8px">' + STOCK_FILTERS.map(function (f) {
      return '<button class="chip' + (stockFilter === f[0] ? " on" : "") + '" data-sfilter="' + f[0] + '">' + f[1] + "</button>";
    }).join("") + "</div>";
    return '<div class="title-row"><h1>Stocks</h1>' + helpBtn("stocks") + '</div><p class="lead">What banks and analysts said in the last 2 weeks (' + esc(analysts.covers || "") + ").</p>" +
      budgetCard() + '<section class="card info"><b>How to read the labels.</b> <span class="pill rec">Highly recommended</span> 2 or more firms say buy. <span class="pill rec1">Recommended</span> 1 firm says buy. ' +
      '<span class="pill down">Not recommended</span> a firm says sell and none say buy. These are the firms\' opinions, not advice from Stock Notifier. Tap a stock to see who said what.</section>' +
      '<input class="input" id="stock-search" placeholder="Search stocks" value="' + esc(stockQuery) + '" style="margin-bottom:8px" autocomplete="off">' + chips +
      '<section class="card" id="stock-list">' + stockListHtml() + "</section>";
  }

  // ------------------------------------------------------------ Agent: ask a question, get the facts (snagent.js)
  var agentLog = [];
  function agentCtx() {
    return { holdings: D.holdings, value: value, profit: function (h) { return h.paid > 0 ? value(h) - h.paid : null; }, live: live,
      analysts: mergedAnalysts(), prices: prices, charts: charts, goal: D.moneyGoal, total: total(), markers: D.markers || [] };
  }
  // The Agent can put markers on the portfolio graph for you
  function agentAct(a) {
    if (!a) return;
    D.markers = D.markers || [];
    if (a.type === "marker-add") D.markers.push({ d: a.d, label: a.label });
    else if (a.type === "marker-remove") D.markers = D.markers.filter(function (m) { return !(m.d === a.d && m.label === a.label); });
    else if (a.type === "markers-clear") D.markers = [];
    save();
  }
  function viewAgent() {
    var ex = (window.SNAgent ? SNAgent.examples : []).map(function (x) { return '<button class="chip" data-ask="' + esc(x) + '">' + esc(x) + "</button>"; }).join("");
    var log = agentLog.map(function (m) { return '<div class="ag-q">' + esc(m.q) + '</div><div class="ag-a card">' + m.html + (m.examples ? '<div class="chips" style="margin-top:8px">' + m.examples.map(function (x) { return '<button class="chip" data-ask="' + esc(x) + '">' + esc(x) + "</button>"; }).join("") + "</div>" : "") + "</div>"; }).join("");
    return '<div class="title-row"><h1>Agent</h1>' + helpBtn("agent") + '</div><p class="lead">Ask me anything about stocks, your portfolio or your savings goal. Typos and slang are fine. I won\'t tell you what to buy though, that\'s your call.</p>' +
      (log || '<div class="chips">' + ex + "</div>") +
      '<form class="ag-form" id="ag-form"><input class="input" id="ag-in" placeholder="e.g. volvo or atlas copco? / shud i buy more saab" autocomplete="off"><button class="btn primary">Ask</button></form>' +
      (agentLog.length ? '<button class="link-btn" data-act="ag-clear">Clear</button>' : "");
  }
  function ask(q) {
    if (!window.SNAgent || !q) return;
    var r = SNAgent.answer(q, agentCtx());
    if (!D.askedAgent) { D.askedAgent = true; save(); }
    agentAct(r.action);
    agentLog.push({ q: q, html: r.html, examples: r.examples });
    if (agentLog.length > 12) agentLog.shift();
    render();
    setTimeout(function () { var a = document.querySelectorAll(".ag-q"); if (a.length) a[a.length - 1].scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
  }
  document.addEventListener("submit", function (e) { if (e.target && e.target.id === "ag-form") { e.preventDefault(); ask($("ag-in").value.trim()); } });

  function render() {
    var v = tab === "updates" ? viewUpdates() : tab === "stocks" ? viewStocks() : tab === "agent" ? viewAgent() : tab === "portfolio" ? viewPortfolio() : tab === "settings" ? viewSettings() : viewHome();
    $("main").innerHTML = v;
    drawChart();
    drawStockChart();
    [].forEach.call(document.querySelectorAll(".tabs button"), function (b) { b.classList.toggle("on", b.getAttribute("data-tab") === tab); });
    renderBadge();
  }
  function renderBadge() { $("new-dot").classList.toggle("show", !!latestId() && D.seen !== latestId() && tab !== "updates"); }
  function go(t) { tab = t; render(); window.scrollTo(0, 0); }

  // ------------------------------------------------------------ add / edit sheet

  function openSheet(i, preset) {
    var h = i >= 0 ? D.holdings[i] : preset ? { name: preset.name, ticker: preset.ticker, type: preset.type, value: 0 } : { name: "", type: "Swedish stock", value: 0 };
    var draft = { name: h.name, ticker: h.ticker || "", type: h.type || "Swedish stock" };
    var wrap = $("sheet-wrap");
    wrap.innerHTML = '<div class="backdrop" data-act="close"></div><div class="sheet"><div class="grab"></div>' +
      "<h2 style=\"margin:4px 0 0\">" + (i >= 0 ? "Edit holding" : "Add a holding") + "</h2>" +
      '<label class="f" for="h-name">Stock or fund</label><div class="ac"><input class="input" id="h-name" autocomplete="off" placeholder="Search, e.g. Investor or Avanza Global" value="' + esc(h.name) + '"><div class="ac-list" id="ac" hidden></div></div>' +
      '<div class="hint" id="h-pick">' + (draft.ticker ? esc(draft.ticker) + " · " + esc(draft.type) : "") + "</div>" +
      '<label class="f" for="h-value">What it is worth now (kr)</label><input class="input num" id="h-value" inputmode="numeric" placeholder="e.g. 10 000" value="' + (h.value ? Math.round(h.value) : "") + '">' +
      '<label class="f" for="h-shares">Number of shares (optional)</label><input class="input num" id="h-shares" inputmode="decimal" placeholder="' + (h.shares && h.sharesEstimated ? "≈ " + String(Math.round(h.shares * 100) / 100).replace(".", ",") + " (worked out for you)" : "Worked out for you from the value") + '" value="' + (h.shares && !h.sharesEstimated ? String(h.shares).replace(".", ",") : "") + '">' +
      '<label class="f" for="h-profit">Your profit now (kr), as Avanza shows it</label><input class="input num" id="h-profit" inputmode="text" placeholder="e.g. 2 500 or \u22121 200 (optional)" value="' + (i >= 0 && h.paid > 0 ? String(Math.round(value(h) - h.paid)).replace("-", "\u2212") : "") + '">' +
      '<div class="hint">For Your profits. After you type it, it follows the price by itself.</div>' +
      '<label class="f" for="h-type">Type</label><select class="input" id="h-type">' + TYPES.map(function (t) { return "<option" + (t === draft.type ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select>" +
      '<div class="btn-row">' + (i >= 0 ? '<button class="btn danger" data-act="delete">Remove</button>' : '<button class="btn" data-act="close">Cancel</button>') + '<button class="btn primary" data-act="save-holding">Save</button></div></div>';
    var name = $("h-name"), ac = $("ac");
    function showAc() {
      var list = suggest(name.value);
      ac.hidden = !list.length;
      ac.innerHTML = list.map(function (c) {
        return '<button class="ac-item" data-sym="' + esc(c.symbol) + '">' + logo(c.name, c.symbol, 34) + '<div class="grow"><div><b>' + esc(c.name) + '</b></div><div class="meta">' + esc(c.type || "") + " · " + esc(c.symbol) + "</div></div>" +
          '<span class="meta num">' + esc(priceText(c.symbol)) + "</span></button>";
      }).join("");
    }
    name.addEventListener("input", function () { draft.ticker = ""; $("h-pick").textContent = ""; showAc(); });
    ac.addEventListener("click", function (e) {
      var b = e.target.closest(".ac-item"); if (!b) return;
      var c = catalogEntry(b.getAttribute("data-sym")); if (!c) return;
      name.value = c.name; draft.ticker = c.symbol; draft.type = c.type || draft.type;
      $("h-type").value = draft.type; $("h-pick").textContent = c.symbol + " · " + (c.type || "") + (priceText(c.symbol) ? " · " + priceText(c.symbol) : "");
      ac.hidden = true; $("h-value").focus();
    });
    wrap.onclick = function (e) {
      var t = e.target.closest("[data-act]"); if (!t) return;
      var act = t.getAttribute("data-act");
      if (act === "close") closeSheet();
      else if (act === "delete") { D.holdings.splice(i, 1); save(); closeSheet(); render(); toast("Removed"); }
      else if (act === "save-holding") {
        var n = name.value.trim();
        if (!n) { toast("Type the name of a stock or fund"); return; }
        var val = Number(String($("h-value").value).replace(/[^\d,.]/g, "").replace(",", ".")) || 0;
        var sh = Number(String($("h-shares").value).replace(/\s/g, "").replace(",", ".")) || 0;
        var type = $("h-type").value;
        var praw = String($("h-profit").value).replace(/\u2212/g, "-").replace(/[^\d,.-]/g, "").replace(",", ".");
        var nh = { name: n, type: type, value: val, paid: 0, bought: h.bought || "", ticker: n === h.name && !draft.ticker ? h.ticker || "" : draft.ticker, shares: sh, sharesEstimated: false };
        if (type === "Cash") { nh.ticker = ""; nh.shares = 0; }
        link(nh);
        if (praw !== "" && praw !== "-" && type !== "Cash") nh.paid = Math.max(1, Math.round(value(nh) - (Number(praw) || 0)));
        if (i >= 0) D.holdings[i] = nh; else D.holdings.push(nh);
        save(); closeSheet(); render(); checkGoal();
        toast(nh.ticker ? "Saved. Live ≈ value from " + nh.ticker : "Saved");
      }
    };
    if (i < 0) setTimeout(function () { (preset ? $("h-value") : name).focus(); }, 280);
  }
  function closeSheet() { $("sheet-wrap").innerHTML = ""; }

  function installSheet() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var wrap = $("sheet-wrap");
    wrap.innerHTML = '<div class="backdrop" data-act="close"></div><div class="sheet"><div class="grab"></div>' +
      '<div style="text-align:center;font-size:44px">\u2705</div><h2 style="text-align:center;margin:6px 0">Your portfolio is here</h2>' +
      '<p class="meta" style="text-align:center;font-size:15px">' + D.holdings.length + (D.holdings.length === 1 ? " holding" : " holdings") + (D.moneyGoal ? " and your " + kr(D.moneyGoal) + " goal" : "") + ". Last step: put the app on your home screen.</p>" +
      (ios
        ? '<ol class="steps"><li>Tap <svg class="share-ico" viewBox="0 0 24 24"><path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg> <b>Share</b> at the bottom of Safari.</li><li>Scroll and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>Stocks</b> from your home screen. Your portfolio comes along.</li></ol>'
        : installEvent ? '<button class="btn primary block" data-act="install" style="margin-top:12px">Install app</button>'
          : '<ol class="steps"><li>Tap the browser menu <b>\u22ee</b>.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>') +
      '<button class="btn block" data-act="close" style="margin-top:12px">Later</button></div>';
    wrap.onclick = function (e) {
      var t = e.target.closest("[data-act]"); if (!t) return;
      if (t.getAttribute("data-act") === "install" && installEvent) { installEvent.prompt(); installEvent = null; }
      closeSheet();
    };
  }

  // ------------------------------------------------------------ celebration

  function party(goal) {
    var box = document.createElement("div");
    box.className = "party";
    var colors = ["#1d3cf2", "#f6c84f", "#ec5e6a", "#3fb36b", "#9a5cf5", "#55aeae"], bits = "";
    for (var k = 0; k < 70; k++) {
      bits += '<i class="confetti" style="left:' + (Math.random() * 100).toFixed(1) + "%;background:" + colors[k % colors.length] +
        ";animation-duration:" + (2.2 + Math.random() * 2.4).toFixed(2) + "s;animation-delay:" + (Math.random() * .8).toFixed(2) + "s;transform:rotate(" + Math.round(Math.random() * 360) + 'deg)"></i>';
    }
    box.innerHTML = bits + '<div class="party-box"><div class="emoji">🎉</div><h2>Whoopee!</h2><p>You reached <b>' + kr(goal) + "</b>.</p><p>Your savings are now about " + kr(total()) + ". Well done!</p>" +
      '<p style="font-weight:650;color:var(--ink)">Let\'s set a new goal!</p><div class="btn-row"><button class="btn" data-p="close">Later</button><button class="btn primary" data-p="new">Set a new goal</button></div>' +
      '<p class="meta" style="margin-top:12px">Based on approximate prices. Not financial advice.</p></div>';
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-p]"); if (!b && e.target !== box) return;
      box.remove();
      if (b && b.getAttribute("data-p") === "new") go("settings");
    });
    document.body.appendChild(box);
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
  }
  function checkGoal() {
    if (D.moneyGoal > 0 && D.celebrated !== D.moneyGoal && total() >= D.moneyGoal) {
      D.celebrated = D.moneyGoal; save(); party(D.moneyGoal);
    }
  }
  function setGoal(v) {
    if (!(v > 0)) { toast("Type an amount in kronor, e.g. 50000"); return; }
    D.moneyGoal = v; save(); render();
    toast("Goal set: " + kr(v));
    checkGoal();
  }

  // ------------------------------------------------------------ move portfolio between devices (link fragment, never sent to a server)

  function b64encode(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function b64decode(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return decodeURIComponent(escape(atob(s))); }
  function exportLink() {
    var data = { v: 2, i: D.accountId || "", t: Math.floor(Date.now() / 60000), x: 24 * 60, g: D.moneyGoal, n: D.userName || "", h: D.holdings.map(function (h) { return [h.name, h.type, h.ticker || "", h.sharesEstimated ? 0 : h.shares || 0, Math.round(h.value || 0), Math.round(h.paid || 0), h.bought || ""]; }) };
    return location.href.split("#")[0].split("?")[0] + "#import=" + b64encode(JSON.stringify(data));
  }
  function standalone() { return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true; }
  function sig(t) { var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return String(h); }
  var justImported = false;
  function readImport() {
    var m = /[#&]import=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (!m) return;
    // In the browser the link stays in the address bar, so "Add to Home Screen" takes it along:
    // the home-screen app has its own storage (on iPhone) and reads the portfolio from it on its first start.
    if (standalone()) { try { history.replaceState(null, "", location.pathname); } catch (e) { } }
    D.imported = D.imported || [];
    if (D.imported.indexOf(sig(m[1])) >= 0) return; // already added on this device
    var data;
    try { data = JSON.parse(b64decode(m[1])); } catch (e) { toast("That portfolio link could not be read"); return; }
    // Codes only work for a while (QR: 30 minutes), so an old photo or screenshot can't be used.
    // (The home-screen app reads the same code on its first start, which can be later: it gets 7 days.)
    if (data.t && data.x && Date.now() / 60000 - data.t > (standalone() ? Math.max(data.x, 7 * 24 * 60) : data.x)) {
      D.imported.push(sig(m[1])); save();
      setTimeout(function () { alert("This code has expired.\n\nOpen Stock Notifier on your PC (Settings, Phone app) and scan the new code shown there."); }, 300);
      return;
    }
    useImport(data, sig(m[1]));
  }
  // Apply a portfolio from the PC (QR link or typed link code). mark: remembered so it is used once.
  function useImport(data, mark) {
    D.imported = D.imported || [];
    if (data.i && D.accountId && data.i !== D.accountId && D.holdings.length &&
      !confirm("This code is from another account (" + data.i + "). This phone is linked to " + D.accountId + ". Replace the holdings on this phone?")) { D.imported.push(mark); save(); return false; }
    if (data.i) D.accountId = data.i;
    var linkKey = data.k || "";
    var list = (data.h || []).map(function (a) { return { name: String(a[0] || ""), type: a[1] || "Other", ticker: a[2] || "", shares: Number(a[3]) || 0, sharesEstimated: false, value: Number(a[4]) || 0, paid: Number(a[5]) || 0, bought: a[6] || "" }; }).filter(function (h) { return h.name; });
    var msg = "Use " + list.length + (list.length === 1 ? " holding" : " holdings") + (data.g ? " and your " + kr(data.g) + " goal" : "") + " from the link?" +
      (D.holdings.length ? " This replaces the " + D.holdings.length + " on this phone." : "");
    D.imported.push(mark); save();
    if (D.holdings.length && !confirm(msg)) return false;
    D.holdings = list; justImported = !standalone();
    if (data.n && !D.userName) D.userName = String(data.n); if (data.g) { D.moneyGoal = Number(data.g) || 0; D.celebrated = 0; }
    if (linkKey && window.SNLink) {
      // Linked with the PC from now on: changes on either side show up on the other
      D.syncKey = linkKey; linkApplying = true;
      D.holdSig = SNLink.signature(D.holdings, D.moneyGoal); D.holdMs = data.hm || (data.t || 0) * 60000;
      save(); linkApplying = false; startLink();
    }
    save(); if (standalone()) toast("Portfolio added");
    if (D.moneyGoal && total() >= D.moneyGoal) D.celebrated = D.moneyGoal; // don't celebrate an old goal right after moving
    save();
    return true;
  }
  function linkWithCode() {
    var el = $("link-code"), code = el ? el.value : "";
    if (!window.SNLink) return;
    toast("Looking for your portfolio...");
    SNLink.pairFetch(code).then(function (data) {
      if (data.t && data.x && Date.now() / 60000 - data.t > data.x) { toast("That code has expired. Make a new one on the PC"); return; }
      if (useImport(data, "code-" + code)) { render(); toast("Linked with your PC \u2713"); }
    }).catch(function (e) { toast(e && e.message && e.message.length < 90 ? e.message : "That code didn't work. Make a new one on the PC"); });
  }

  // ------------------------------------------------------------ PC <-> phone sync (snlink.js)

  function startLink() {
    if (!D.syncKey || !window.SNLink) return;
    SNLink.start({ key: D.syncKey, me: "phone",
      get: function () { return { t: D.holdMs || 0, h: SNLink.pack(D.holdings), g: D.moneyGoal || 0 }; },
      apply: function (snap) {
        linkApplying = true;
        D.holdings = SNLink.unpack(snap.h); D.holdings.forEach(link);
        if (snap.g != null) D.moneyGoal = Number(snap.g) || 0;
        D.holdMs = snap.t; D.holdSig = SNLink.signature(D.holdings, D.moneyGoal);
        save(); linkApplying = false;
        if (!$("sheet-wrap").innerHTML) render();
        toast("Portfolio updated from your PC");
        pushRegister(false);
      } });
  }

  // ------------------------------------------------------------ data

  function refresh(userAsked) {
    var btn = $("refresh"); btn.classList.add("spin");
    var p1 = getJson(PRICES).then(function (p) { prices = p; try { localStorage.setItem(KEY + "-prices", JSON.stringify(p)); } catch (e) { } }).catch(function () { });
    var p2 = getJson(FEED).then(function (u) {
      if (u && u.id) { D.updates[u.id] = u; latest = u; }
      return getJson(HISTORY + "index.json").then(function (idx) {
        var ids = (idx && idx.ids || []).filter(function (id) { return !D.updates[id]; }).slice(0, 8);
        return Promise.all(ids.map(function (id) { return getJson(HISTORY + encodeURIComponent(id) + ".json").then(function (h) { if (h && h.id) D.updates[h.id] = h; }).catch(function () { }); }));
      }).catch(function () { });
    }).catch(function () { if (userAsked) toast("Offline: showing what was saved"); });
    var p3 = getJson(CHARTS).then(function (c) { charts = c; }).catch(function () { });
    var p4 = getJson(ANALYSTS).then(function (a) { analysts = a; }).catch(function () { });
    var ver = liveVersion; liveVersion = "";
    var p5 = window.SNLive ? SNLive.load(ver).then(function (l) { live = l; try { localStorage.setItem(KEY + "-live", JSON.stringify(l)); } catch (e) { } }).catch(function () { }) : null;
    return Promise.all([p1, p2, p3, p4, p5]).then(function () {
      var changed = false;
      D.holdings.forEach(function (h) { var b = h.ticker + "|" + h.shares; link(h); if (b !== h.ticker + "|" + h.shares) changed = true; });
      save(); btn.classList.remove("spin");
      if (!$("sheet-wrap").innerHTML) render();
      checkGoal();
      if (D.notify) toSw({ type: "notify-on", on: notifyOn(), lastId: D.seen || "", names: myNames() });
      notifyLive();
      pushRegister(false);
      if (pendingStock && openFromHash("stock=" + encodeURIComponent(pendingStock))) render();
      if (userAsked) toast("Up to date");
    });
  }

  // ------------------------------------------------------------ events

  document.addEventListener("click", function (e) {
    var sr = e.target.closest("[data-stock]");
    if (sr && !e.target.closest("a")) { var k = sr.getAttribute("data-stock"); openStock = openStock === k ? "" : k; refreshStockList(); return; }
    var bb = e.target.closest("[data-badd],[data-bmethod],[data-bhz],[data-bremove]");
    if (bb) {
      var B = D.budget;
      if (bb.hasAttribute("data-badd")) {
        var sym = bb.getAttribute("data-badd"), at = -1;
        B.picks.forEach(function (p, i) { if (p.symbol === sym) at = i; });
        if (at >= 0) B.picks.splice(at, 1);
        else { var si = SNStocks.list(mergedAnalysts(), prices).filter(function (x) { return x.symbol === sym; })[0]; B.picks.push({ symbol: sym, name: si ? si.name : sym, horizon: "long", own: 0 }); toast("Added to your budget plan"); }
      } else if (bb.hasAttribute("data-bmethod")) B.method = bb.getAttribute("data-bmethod");
      else if (bb.hasAttribute("data-bhz")) { var pk = B.picks[+bb.getAttribute("data-bhz")]; pk.horizon = pk.horizon === "short" ? "long" : "short"; }
      else if (bb.hasAttribute("data-bremove")) B.picks.splice(+bb.getAttribute("data-bremove"), 1);
      save(); var y = window.scrollY; render(); window.scrollTo(0, y); return;
    }
    var spb = e.target.closest("[data-speriod]");
    if (spb) { stockPeriod = spb.getAttribute("data-speriod"); refreshStockList(); return; }
    var sf = e.target.closest("[data-sfilter]");
    if (sf) { stockFilter = sf.getAttribute("data-sfilter"); render(); return; }
    var as = e.target.closest("[data-add-stock]");
    if (as) {
      var key = as.getAttribute("data-add-stock"), it = SNStocks.list(mergedAnalysts(), prices).filter(function (x) { return (x.symbol || x.name) === key; })[0];
      if (it) openSheet(-1, { name: it.name, ticker: it.symbol, type: it.type || "Swedish stock" });
      return;
    }
    var lb = e.target.closest("[data-live]");
    if (lb) { liveMine = lb.getAttribute("data-live") === "mine"; render(); return; }
    var ak = e.target.closest("[data-ask]");
    if (ak) { ask(ak.getAttribute("data-ask")); return; }
    var rc = e.target.closest("[data-recap]");
    if (rc) { var ri = +rc.getAttribute("data-recap"); recapOpen = recapOpen === ri ? -1 : ri; render(); return; }
    var rs = e.target.closest("[data-recap-span]");
    if (rs) { recapSpan = rs.getAttribute("data-recap-span"); render(); return; }
    var md = e.target.closest("[data-marker-del]");
    if (md) { D.markers.splice(+md.getAttribute("data-marker-del"), 1); save(); render(); return; }
    var pb = e.target.closest("[data-period]");
    if (pb && !pb.closest("#sheet-wrap")) { D.period = pb.getAttribute("data-period"); save(); render(); return; }
    var hb = e.target.closest("[data-help]");
    if (hb && !hb.closest("#sheet-wrap")) { helpSheet(hb.getAttribute("data-help")); return; }
    var gt = e.target.closest("[data-goto]");
    if (gt && !gt.closest("#sheet-wrap")) { goTo(gt.getAttribute("data-goto")); return; }
    var sb = e.target.closest("[data-src],[data-srcall]");
    if (sb && !sb.closest("#sheet-wrap")) {
      if (sb.hasAttribute("data-src")) { var sid = sb.getAttribute("data-src"); if (D.srcOff[sid] === false) delete D.srcOff[sid]; else D.srcOff[sid] = false; }
      else { var pa = sb.getAttribute("data-srcall").split("|"); SNSources.list.forEach(function (x) { if (x.region === pa[0]) { if (pa[1] === "on") delete D.srcOff[x.id]; else D.srcOff[x.id] = false; } }); }
      D.srcVisited = true; save(); pushRegister(false);
      var y = window.scrollY; render(); window.scrollTo(0, y);
      toast(srcCount() + " news sources on");
      return;
    }
    var t = e.target.closest("[data-tab],[data-tab-go],[data-goal],[data-topic],[data-edit],[data-act]");
    if (!t || t.closest("#sheet-wrap")) return;
    if (t.hasAttribute("data-tab")) go(t.getAttribute("data-tab"));
    else if (t.hasAttribute("data-tab-go")) go(t.getAttribute("data-tab-go"));
    else if (t.hasAttribute("data-goal")) setGoal(Number(t.getAttribute("data-goal")));
    else if (t.hasAttribute("data-topic")) { var k = t.getAttribute("data-topic"); D.topics[k] = D.topics[k] === false; save(); render(); }
    else if (t.hasAttribute("data-edit")) {
      openSheet(Number(t.getAttribute("data-edit")));
      if (t.getAttribute("data-focus") === "profit") setTimeout(function () { var f = $("h-profit"); if (f) { f.scrollIntoView({ block: "center" }); f.focus(); } }, 300);
    }
    else {
      var act = t.getAttribute("data-act");
      if (act === "add") openSheet(-1);
      else if (act === "goal-save") setGoal(Number(String($("goal-in").value).replace(/[^\d]/g, "")));
      else if (act === "hide-install") { D.installHidden = true; save(); render(); }
      else if (act === "start-hide") { D.startHidden = true; save(); render(); toast("Hidden. Tap ? at the top of any screen for help"); }
      else if (act === "install" && installEvent) { installEvent.prompt(); installEvent = null; render(); }
      else if (act === "export") {
        var url = exportLink();
        var done = function () { toast("Link copied. Open it on your other device"); };
        if (navigator.share) navigator.share({ title: "My Stock Notifier portfolio", url: url }).catch(function () { });
        else if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt("Copy this link:", url); });
        else prompt("Copy this link:", url);
      }
      else if (act === "notify-on") enableNotifications();
      else if (act === "notify-off") disableNotifications();
      else if (act === "notify-hide") { D.notifyHidden = true; save(); render(); }
      else if (act === "link-code") { linkWithCode(); }
      else if (act === "ag-clear") { agentLog = []; if (window.SNAgent && SNAgent.reset) SNAgent.reset(); render(); }
      else if (act === "marker-add") { markerForm = !markerForm; render(); }
      else if (act === "marker-save") {
        var md = $("mk-date").value, ml = $("mk-label").value.trim();
        if (!md || !ml) { toast("Pick a date and type a word"); return; }
        D.markers = (D.markers || []).concat([{ d: md, label: ml }]); markerForm = false; save(); render();
      }
      else if (act === "unlink") {
        if (confirm("Stop syncing this phone with your PC? Your holdings stay on both.")) { D.syncKey = ""; save(); if (window.SNLink) SNLink.stop(); render(); toast("Sync off"); }
      }
      else if (act === "notify-test") {
        // Ask the news job to push a test note: close the app now, and it arrives within about 5 minutes.
        if (window.SNPush && SNPush.supported()) {
          var ti = pushInfo(); ti.test = true;
          SNPush.register(ti).then(function (ep) { D.pushEp = ep || ""; D.pushAt = Date.now(); save(); toast("Test sent. Close the app: it arrives within about 5 minutes"); })
            .catch(function () { toast("Could not reach the notification service. Try again"); });
        } else toast("This phone can't get notifications when the app is closed");
      }
      else if (act === "sign-in") {
        SNSync.signIn().catch(function (err) { toast(err && err.code === "auth/popup-closed-by-user" ? "Sign-in cancelled" : "Could not sign in: " + (err && (err.code || err.message) || "")); });
      }
      else if (act === "acc-login" || act === "acc-create") {
        var u = $("acc-user").value.trim(), pw = $("acc-pass").value;
        if (!u || pw.length < 6) { toast("Type a username and a password of at least 6 characters"); return; }
        (act === "acc-create" ? SNSync.createAccount(u, pw) : SNSync.logIn(u, pw)).then(function () { toast(act === "acc-create" ? "Account created" : "Logged in"); })
          .catch(function (err) { toast(SNSync.explain(err)); });
      }
      else if (act === "sign-out") { SNSync.signOut().then(function () { toast("Signed out. Your data stays on this phone"); }); }
      else if (act === "reset") {
        if (confirm("Remove your holdings, goal and saved updates from this phone?")) { localStorage.removeItem(KEY); D = load(); render(); toast("Cleared"); }
      }
    }
  });
  $("refresh").addEventListener("click", function () { refresh(true); });
  document.addEventListener("input", function (e) {
    if (e.target.id === "stock-search") { stockQuery = e.target.value; refreshStockList(); }
  });
  document.addEventListener("change", function (e) {
    if (e.target.id === "name-in") { D.userName = e.target.value.trim(); save(); toast("Name saved"); }
    if (e.target.id === "budget-in" || e.target.hasAttribute("data-bown")) {
      if (e.target.id === "budget-in") D.budget.amount = Number(String(e.target.value).replace(/[^\d]/g, "")) || 0;
      else D.budget.picks[+e.target.getAttribute("data-bown")].own = Number(String(e.target.value).replace(/[^\d]/g, "")) || 0;
      save(); var y2 = window.scrollY; render(); window.scrollTo(0, y2);
    }
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { refresh(false); if (window.SNLink && SNLink.active()) SNLink.poll(); } });
  setInterval(function () { if (!document.hidden) refreshLive(); }, 5 * 60 * 1000);
  try { live = JSON.parse(localStorage.getItem(KEY + "-live") || "null"); } catch (e) { live = null; }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); installEvent = e; if (tab === "home") render(); });
  window.addEventListener("appinstalled", function () { installEvent = null; D.installHidden = true; save(); render(); });

  // ------------------------------------------------------------ start

  try { prices = JSON.parse(localStorage.getItem(KEY + "-prices") || "null"); } catch (e) { prices = null; }
  readImport();
  startLink();
  if (/#stocks/.test(location.hash)) { tab = "stocks"; try { history.replaceState(null, "", location.pathname); } catch (e) { } }
  if (/#portfolio/.test(location.hash)) { tab = "portfolio"; try { history.replaceState(null, "", location.pathname); } catch (e) { } }
  if (/#updates/.test(location.hash)) { tab = "updates"; try { history.replaceState(null, "", location.pathname); } catch (e) { } }
  // A tapped note can open one stock: "#stock=Saab B" (opens the Stocks tab with it unfolded)
  function openFromHash(h) {
    var m = /stock=([^&]+)/.exec(h || "");
    if (!m) return false;
    var name = decodeURIComponent(m[1]);
    var list = window.SNStocks && analysts && prices ? SNStocks.list(mergedAnalysts(), prices) : [];
    var it = list.filter(function (x) { return window.SNLive && SNLive.same(x.name, name); })[0];
    tab = "stocks"; stockFilter = "all"; stockQuery = it ? "" : name; openStock = it ? (it.symbol || it.name) : "";
    pendingStock = it ? "" : name;
    return true;
  }
  var pendingStock = "";
  if (openFromHash(location.hash)) { try { history.replaceState(null, "", location.pathname); } catch (e) { } }
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", function (e) {
    if (!e.data || e.data.type !== "open") return;
    var t = String(e.data.tab || ""), v = (/(?:^|&)v=([0-9a-f]{7,40})/.exec(t) || [])[1];
    t = t.replace(/&?v=[0-9a-f]{7,40}/, "");
    if (v) { liveVersion = v; refreshLive(); }
    if (openFromHash(t)) { render(); window.scrollTo(0, 0); } else go(t || "updates");
  });
  if (window.SNSync) {
    account = SNSync.init({ config: window.SN_FIREBASE, app: "phone", getData: syncData, applyData: applySync,
      localChangedMs: function () { return D.changedMs || 0; },
      onState: function (st, kind, err) {
        account = st;
        if (kind === "error") toast("Sync: " + (err && (err.code || err.message) || "error"));
        if (kind === "pulled") toast("Synced from your account");
        if (!$("sheet-wrap").innerHTML) render();
      } });
  }
  render();
  refresh(false).then(function () { if (justImported) installSheet(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () { });
})();
