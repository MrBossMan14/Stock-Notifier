// Stock Notifier PC <-> phone sync. The PC makes a random key and gives it to the phone inside the QR code
// (the link part after #, which never reaches any server). Each change to the portfolio is encrypted with
// that key and posted to a mailbox on ntfy.sh named after a hash of the key; the other device reads it.
// The mailbox only ever sees scrambled text. The newest change wins. Shared by the phone and PC apps.
(function (root) {
  "use strict";

  var BOX = "https://ntfy.sh/";
  var state = null; // { key, topic, me, get, apply, es, timer, pubTimer }

  function b64uToBytes(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function bytesToB64u(buf) { var u = new Uint8Array(buf), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }

  function newKey() { return bytesToB64u(crypto.getRandomValues(new Uint8Array(32))); }
  function supported() { return !!(root.crypto && crypto.subtle && root.fetch); }

  // Compact, stable form of a holdings list, so both apps compare and send the same thing.
  function pack(holdings) {
    return (holdings || []).filter(function (h) { return h && h.name; }).map(function (h) {
      return [String(h.name), h.type || "Other", String(h.ticker || "").toUpperCase(), h.sharesEstimated ? 0 : Math.round((Number(h.shares) || 0) * 10000) / 10000,
        Math.round(Number(h.value) || 0), Math.round(Number(h.paid) || 0), h.bought || ""];
    });
  }
  function unpack(h) {
    return (h || []).map(function (a) { return { name: String(a[0] || ""), type: a[1] || "Other", ticker: String(a[2] || ""), shares: Number(a[3]) || 0, sharesEstimated: false, value: Number(a[4]) || 0, paid: Number(a[5]) || 0, bought: a[6] || "" }; })
      .filter(function (h) { return h.name; });
  }
  function signature(holdings, goal) { return JSON.stringify([pack(holdings), Number(goal) || 0]); }

  function cryptoKey(key) { return crypto.subtle.importKey("raw", b64uToBytes(key), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]); }
  function seal(key, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return cryptoKey(key).then(function (k) { return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, new TextEncoder().encode(JSON.stringify(obj))); })
      .then(function (ct) { return "snl1." + bytesToB64u(iv) + "." + bytesToB64u(ct); });
  }
  function open(key, text) {
    var p = String(text || "").split(".");
    if (p.length !== 3 || p[0] !== "snl1") return Promise.resolve(null);
    return cryptoKey(key).then(function (k) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64uToBytes(p[1]) }, k, b64uToBytes(p[2])); })
      .then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); }).catch(function () { return null; });
  }
  function topicFor(key) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode("stock-notifier-sync:" + key)).then(function (h) { return BOX + "sn-sync-" + hex(h).slice(0, 24); });
  }

  function publish() {
    if (!state) return Promise.resolve();
    var snap = state.get();
    if (!snap || !snap.t) return Promise.resolve();
    snap.from = state.me;
    return seal(state.key, snap).then(function (text) { return fetch(state.topic, { method: "POST", body: text }); }).catch(function () { });
  }
  function consider(snap) {
    if (!state || !snap || !snap.t) return false;
    var mine = state.get();
    if (snap.t > (mine && mine.t || 0) && signature(unpack(snap.h), snap.g) !== signature(unpack(mine.h), mine.g)) { state.apply(snap); return true; }
    return false;
  }
  // Read what is waiting (the mailbox keeps the last 12 hours). If ours is newer, send it again,
  // so the other device finds it even if it was off when the change was made.
  function poll() {
    if (!state) return Promise.resolve();
    return fetch(state.topic + "/json?poll=1&since=12h", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
      var lines = t.split("\n").filter(Boolean).map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } }).filter(function (e) { return e && e.event === "message"; });
      return Promise.all(lines.map(function (e) { return open(state.key, e.message); }));
    }).then(function (snaps) {
      var newest = (snaps || []).filter(Boolean).sort(function (a, b) { return b.t - a.t; })[0];
      var mine = state.get();
      if (newest && consider(newest)) return;
      if (mine && mine.t && (!newest || mine.t > newest.t)) return publish();
    }).catch(function () { });
  }
  function listen() {
    if (!state || !root.EventSource) return;
    try {
      state.es = new EventSource(state.topic + "/sse");
      state.es.onmessage = function (ev) {
        var e; try { e = JSON.parse(ev.data); } catch (x) { return; }
        if (e.event === "message") open(state.key, e.message).then(consider);
      };
    } catch (x) { }
  }

  // opts: { key, me: "pc" | "phone", get: () => ({ t, h, g }), apply: (snap) => void }
  function start(opts) {
    stop();
    if (!supported() || !opts || !opts.key) return;
    state = { key: opts.key, me: opts.me, get: opts.get, apply: opts.apply };
    topicFor(opts.key).then(function (topic) {
      if (!state) return;
      state.topic = topic;
      poll(); listen();
      state.timer = setInterval(poll, 2 * 60 * 1000);
    });
  }
  function stop() {
    if (!state) return;
    if (state.es) state.es.close();
    clearInterval(state.timer); clearTimeout(state.pubTimer);
    state = null;
  }
  function changed() {
    if (!state || !state.topic) return;
    clearTimeout(state.pubTimer);
    state.pubTimer = setTimeout(publish, 1500);
  }

  // ---- Pairing with a short code (for the installed phone app, which a scanned QR link can't reach on iPhone).
  // The PC posts the portfolio and sync key, encrypted with a key made from the code, to a mailbox named after
  // the code. The phone types the code, reads and decrypts it. The code works for 10 minutes.
  var CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function newCode() {
    var r = crypto.getRandomValues(new Uint8Array(8)), c = "";
    for (var i = 0; i < 8; i++) c += CODE_CHARS[r[i] % CODE_CHARS.length];
    return c.slice(0, 4) + "-" + c.slice(4);
  }
  function cleanCode(c) { return String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").slice(0, 8); }
  function codeKey(code) {
    return crypto.subtle.importKey("raw", new TextEncoder().encode(cleanCode(code)), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: new TextEncoder().encode("stock-notifier-pair"), iterations: 150000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function codeTopic(code) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode("stock-notifier-pair:" + cleanCode(code))).then(function (h) { return BOX + "sn-pair-" + hex(h).slice(0, 24); });
  }
  function pairPublish(code, data) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return Promise.all([codeKey(code), codeTopic(code)]).then(function (x) {
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, x[0], new TextEncoder().encode(JSON.stringify(data))).then(function (ct) {
        return fetch(x[1], { method: "POST", body: "snp1." + bytesToB64u(iv) + "." + bytesToB64u(ct) });
      });
    });
  }
  function pairFetch(code) {
    if (cleanCode(code).length !== 8) return Promise.reject(new Error("The code has 8 letters and numbers"));
    return Promise.all([codeKey(code), codeTopic(code)]).then(function (x) {
      return fetch(x[1] + "/json?poll=1&since=15m", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
        var msgs = t.split("\n").filter(Boolean).map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } }).filter(function (e) { return e && e.event === "message"; });
        if (!msgs.length) throw new Error("No portfolio found for that code. Check it, or make a new one on the PC");
        var p = msgs[msgs.length - 1].message.split(".");
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64uToBytes(p[1]) }, x[0], b64uToBytes(p[2])).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
      });
    });
  }

  root.SNLink = { newCode: newCode, pairPublish: pairPublish, pairFetch: pairFetch,  newKey: newKey, start: start, stop: stop, changed: changed, poll: poll, pack: pack, unpack: unpack, signature: signature, active: function () { return !!state; } };
})(window);
