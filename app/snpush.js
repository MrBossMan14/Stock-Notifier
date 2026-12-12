// Stock Notifier phone push: notifications that arrive even when the app is closed.
// The phone makes a push address (Web Push, built into the browser) and sends it, together with the
// names of what you own, to the Stock Notifier news job. Everything is encrypted on the phone with the
// job's public key first, so only the job can read it; the mailbox in between (ntfy.sh) sees only
// scrambled text. The job then pushes news about your stocks, big moves and the Friday update.
(function (root) {
  "use strict";

  var P = root.SN_PUSH || null; // { vapid, rsa, mailbox } from snconfig.js

  function b64uToBytes(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return b64ToBytes(s);
  }
  function b64ToBytes(s) { var bin = atob(s), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  function bytesToB64(buf) { var u = new Uint8Array(buf), s = ""; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }

  function supported() {
    return !!(P && P.vapid && P.rsa && P.mailbox && "serviceWorker" in navigator && "PushManager" in window && root.crypto && crypto.subtle);
  }

  function encrypt(obj) {
    var data = new TextEncoder().encode(JSON.stringify(obj)), iv = crypto.getRandomValues(new Uint8Array(12)), aes;
    return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]).then(function (k) {
      aes = k;
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, aes, data);
    }).then(function (ct) {
      return Promise.all([ct, crypto.subtle.exportKey("raw", aes), crypto.subtle.importKey("spki", b64ToBytes(P.rsa), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"])]);
    }).then(function (r) {
      return crypto.subtle.encrypt({ name: "RSA-OAEP" }, r[2], r[1]).then(function (wrapped) {
        return "snp1." + bytesToB64(wrapped) + "." + bytesToB64(iv) + "." + bytesToB64(r[0]);
      });
    });
  }

  function post(text) {
    return fetch(P.mailbox, { method: "POST", body: text }).then(function (r) {
      if (!r.ok) throw new Error("mailbox " + r.status);
    });
  }

  // info: { id, names: [...], tickers: [...] }. Resolves when the job has the new details.
  function register(info) {
    if (!supported()) return Promise.reject(new Error("not supported"));
    return navigator.serviceWorker.ready.then(function (reg) {
      var key = b64uToBytes(P.vapid);
      var fresh = function () { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }); };
      return reg.pushManager.getSubscription().then(function (s) {
        if (!s) return fresh();
        // An address made with older keys is refused by the push service (403): replace it.
        var k = s.options && s.options.applicationServerKey ? new Uint8Array(s.options.applicationServerKey) : null;
        var same = k && k.length === key.length && Array.prototype.every.call(k, function (b, i) { return b === key[i]; });
        return same ? s : s.unsubscribe().then(fresh, fresh);
      });
    }).then(function (sub) {
      return encrypt({ v: 1, id: info.id, sub: sub.toJSON(), names: info.names || [], tickers: info.tickers || [], srcOff: info.srcOff || [], test: !!info.test, ts: Date.now() }).then(post).then(function () { return sub.endpoint; });
    });
  }

  // Tell the job to stop. The phone keeps its push address, so turning notifications on again
  // right after works at once (removing the address here raced with signing up again).
  function unregister(id) {
    if (!supported()) return Promise.resolve();
    return encrypt({ v: 1, id: id, off: true, ts: Date.now() }).then(post).catch(function () { });
  }

  // The phone's current push address, to notice when the browser has replaced it.
  function endpoint() {
    if (!supported()) return Promise.resolve("");
    return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (s) { return s ? s.endpoint : ""; }).catch(function () { return ""; });
  }

  root.SNPush = { supported: supported, register: register, unregister: unregister, endpoint: endpoint };
})(window);
