// Stock Notifier phone app: works offline with the last data it saw, and shows notifications.
// Always tries the network first, so new versions and prices show up right away.
var CACHE = "sn-phone-37";
var STATE = "sn-state";
var SHELL = ["./", "index.html", "phone.css", "phone.js", "snchart.js", "snqr.js", "snstocks.js", "snlive.js", "snsources.js", "snpush.js", "snlink.js", "snplan.js", "snagent.js", "snbudget.js", "snsync.js", "snconfig.js", "manifest.webmanifest", "icons/icon-192.png", "icons/favicon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== STATE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      var key = req.url.split("?")[0];
      caches.open(CACHE).then(function (c) { c.put(key, copy); });
    }
    return res;
  }).catch(function () {
    return caches.match(req.url.split("?")[0]).then(function (hit) { return hit || caches.match("index.html"); });
  }));
});

// ---------------------------------------------------------------- notifications

function getState(key) {
  return caches.open(STATE).then(function (c) { return c.match("/state/" + key); }).then(function (r) { return r ? r.text() : ""; });
}
function setState(key, value) {
  return caches.open(STATE).then(function (c) { return c.put("/state/" + key, new Response(String(value))); });
}
function show(title, body, tag, url) {
  return self.registration.showNotification(title, {
    body: body, tag: tag || "stock-notifier", icon: "icons/icon-192.png", badge: "icons/favicon.png", data: { url: url || "./#updates" }
  });
}

// Look at the shared weekly update; notify once per new update.
function checkFeed() {
  return getState("notify").then(function (on) {
    if (on !== "1") return;
    return fetch("../feed/latest.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (u) {
      if (!u || !u.id) return;
      return getState("lastId").then(function (last) {
        if (last === u.id) return;
        return setState("lastId", u.id).then(function () {
          if (!last) return; // first check after switching on: just remember it
          var first = (u.items || []).filter(function (it) { return it.category === "summary"; })[0] || (u.items || [])[0];
          return show(u.title || "New weekly update", (first && first.text) || "Tap to read this week's update.", "weekly");
        });
      });
    });
  }).catch(function () { });
}

// Live news about the stocks you own (names are stored by the app); one notification per new headline.
function checkLive() {
  return getState("notify").then(function (on) {
    if (on !== "1") return;
    return Promise.all([getState("names"), getState("liveSeen")]).then(function (st) {
      var names = []; try { names = JSON.parse(st[0] || "[]"); } catch (x) { }
      var seen = {}; (st[1] || "").split(",").forEach(function (id) { if (id) seen[id] = 1; });
      if (!names.length) return;
      return fetch("https://raw.githubusercontent.com/MrBossMan14/Stock-Notifier/live/live.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (l) {
        var norm = function (n) { return String(n || "").toLowerCase().replace(/&/g, "").replace(/\s+(a|b|c|d|sdb)$/, "").replace(/[^a-z0-9åäöéü]/g, ""); };
        var mine = names.map(norm).filter(function (n) { return n.length >= 2; });
        var fresh = (l.news || []).filter(function (n) {
          return !seen[n.id] && Date.now() - Date.parse(n.time) < 6 * 3600e3 && (n.companies || []).some(function (c) { c = norm(c); return mine.some(function (m) { return c === m; }); });
        });
        var ids = Object.keys(seen).concat((l.news || []).map(function (n) { return n.id; }));
        return setState("liveSeen", ids.slice(-600).join(",")).then(function () {
          return Promise.all(fresh.slice(0, 3).map(function (n) { return show((n.companies && n.companies[0]) || "Stock news", n.summary || n.title, "live-" + n.id); }));
        });
      });
    });
  }).catch(function () { });
}

self.addEventListener("periodicsync", function (e) {
  if (e.tag === "weekly-update") e.waitUntil(Promise.all([checkFeed(), checkLive()]));
});

// Pushed messages (from the Stock Notifier server, when set up)
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(show(d.title || "Stock Notifier", d.body || "There is news about your stocks.", d.tag || "push", d.url));
});

self.addEventListener("message", function (e) {
  var m = e.data || {};
  if (m.type === "notify-on") e.waitUntil(setState("notify", m.on ? "1" : "").then(function () { return m.lastId ? setState("lastId", m.lastId) : null; })
    .then(function () { return m.names ? setState("names", JSON.stringify(m.names)) : null; }));
  if (m.type === "check") e.waitUntil(checkFeed());
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf(self.registration.scope) === 0 && "focus" in list[i]) { list[i].postMessage({ type: "open", tab: (url.split("#")[1] || "updates") }); return list[i].focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
