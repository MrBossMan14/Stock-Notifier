// Stock Notifier sign-in and sync (optional). Sign in with Google on the PC and the phone, and your
// holdings, money goal and name follow you. Stored in Firebase under your account: only you can read it.
// Nothing is loaded from Google until you sign in (or have signed in before on this device).
(function (root) {
  "use strict";

  var CONFIG = null; // set by SNSync.init
  var SDK = "https://www.gstatic.com/firebasejs/10.14.1/";
  var FLAG = "sn-sync-on", SYNCED = "sn-sync-ms", DEVICE = "sn-device";
  var fb = null, auth = null, db = null, user = null, unsub = null, opts = null, pushTimer = null, lastPushedJson = "", loading = null;

  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { }
    return null;
  }
  function deviceId() {
    var d = ls(DEVICE);
    if (!d) { d = Math.random().toString(36).slice(2) + Date.now().toString(36); ls(DEVICE, d); }
    return d;
  }
  function script(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { fail(new Error("Could not load " + src)); };
      document.head.appendChild(s);
    });
  }
  function loadSdk() {
    if (loading) return loading;
    loading = script(SDK + "firebase-app-compat.js")
      .then(function () { return Promise.all([script(SDK + "firebase-auth-compat.js"), script(SDK + "firebase-firestore-compat.js")]); })
      .then(function () {
        fb = root.firebase;
        if (!fb.apps.length) fb.initializeApp(CONFIG);
        auth = fb.auth(); db = fb.firestore();
        return auth.setPersistence(fb.auth.Auth.Persistence.LOCAL);
      })
      .then(function () {
        auth.onAuthStateChanged(onUser);
        return auth.getRedirectResult().catch(function (e) { report("error", e); });
      });
    loading.catch(function () { loading = null; });
    return loading;
  }
  function toEmail(name) {
    var n = String(name || "").trim().toLowerCase();
    return n.indexOf("@") > 0 ? n : n.replace(/[^a-z0-9._-]/g, "") + "@users.stock-notifier.app";
  }
  function state() {
    var email = user ? user.email || "" : "";
    if (/@users\.stock-notifier\.app$/.test(email)) email = "Username: " + email.split("@")[0];
    return { configured: !!CONFIG, signedIn: !!user, name: user ? user.displayName || "" : "", email: email, photo: user ? user.photoURL || "" : "" };
  }
  function report(kind, e) { if (opts && opts.onState) opts.onState(state(), kind, e); }

  function ref() { return db.collection("users").doc(user.uid); }

  function onUser(u) {
    user = u;
    if (unsub) { unsub(); unsub = null; }
    if (!u) { report("signed-out"); return; }
    ls(FLAG, "1");
    report("signed-in");
    var first = true;
    unsub = ref().onSnapshot(function (snap) {
      var d = snap.exists ? snap.data() : null;
      var local = opts.getData();
      if (first) {
        first = false;
        var synced = Number(ls(SYNCED)) || 0;
        var cloudHas = d && d.data && Array.isArray(d.data.holdings) && d.data.holdings.length;
        var localHas = local && Array.isArray(local.holdings) && local.holdings.length;
        // First time on this device: use what is in the account. Empty account: upload this device's data.
        if (!cloudHas && localHas) { push(true); return; }
        if (cloudHas && (!synced || !localHas || (d.updatedMs || 0) > synced)) { apply(d); return; }
        if (localHas && opts.localChangedMs && opts.localChangedMs() > synced) push(true);
        return;
      }
      if (d && d.device !== deviceId() && (d.updatedMs || 0) > (Number(ls(SYNCED)) || 0)) apply(d);
    }, function (e) { report("error", e); });
  }
  function apply(d) {
    ls(SYNCED, String(d.updatedMs || Date.now()));
    lastPushedJson = JSON.stringify(d.data || {});
    opts.applyData(d.data || {});
    report("pulled");
  }
  function push(now) {
    if (!user || !db) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      var data = opts.getData(), json = JSON.stringify(data);
      if (json === lastPushedJson) return;
      var ms = Date.now();
      ref().set({ data: data, updatedMs: ms, device: deviceId(), app: opts.app || "", updatedAt: fb.firestore.FieldValue.serverTimestamp() })
        .then(function () { lastPushedJson = json; ls(SYNCED, String(ms)); report("pushed"); })
        .catch(function (e) { report("error", e); });
    }, now ? 0 : 1500);
  }

  root.SNSync = {
    // o: { config, app: "pc"|"phone", getData(), applyData(data), onState(state, kind, error), localChangedMs() }
    init: function (o) {
      opts = o; CONFIG = o.config && o.config.apiKey ? o.config : null;
      if (CONFIG && ls(FLAG)) loadSdk().catch(function (e) { report("error", e); });
      return state();
    },
    state: state,
    signIn: function () {
      if (!CONFIG) return Promise.reject(new Error("Sign-in is not set up yet."));
      return loadSdk().then(function () {
        var p = new fb.auth.GoogleAuthProvider();
        p.setCustomParameters({ prompt: "select_account" });
        return auth.signInWithPopup(p).catch(function (e) {
          if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) return auth.signInWithRedirect(p);
          throw e;
        });
      });
    },
    // Username + password. A username without "@" becomes a private sign-in name (no e-mail is ever sent to it).
    logIn: function (name, password) {
      return loadSdk().then(function () { return auth.signInWithEmailAndPassword(toEmail(name), password); });
    },
    createAccount: function (name, password) {
      return loadSdk().then(function () { return auth.createUserWithEmailAndPassword(toEmail(name), password); })
        .then(function (cred) { var n = String(name).split("@")[0]; return cred.user.updateProfile({ displayName: n }).then(function () { onUser(cred.user); return cred; }); });
    },
    explain: function (e) {
      var c = e && e.code || "";
      if (c === "auth/invalid-credential" || c === "auth/wrong-password" || c === "auth/user-not-found" || c === "auth/invalid-login-credentials") return "Wrong username or password";
      if (c === "auth/email-already-in-use") return "That username is taken. Pick another, or log in";
      if (c === "auth/weak-password") return "Use a password with at least 6 characters";
      if (c === "auth/invalid-email") return "Use letters, numbers, dots or dashes in the username";
      if (c === "auth/too-many-requests") return "Too many tries. Wait a minute and try again";
      if (c === "auth/network-request-failed") return "No connection. Try again";
      if (c === "auth/popup-closed-by-user") return "Sign-in cancelled";
      return "Could not log in: " + (c || (e && e.message) || "unknown error");
    },
    signOut: function () {
      ls(FLAG, null); ls(SYNCED, null);
      return auth ? auth.signOut() : Promise.resolve();
    },
    changed: function () { push(false); }
  };
})(window);
