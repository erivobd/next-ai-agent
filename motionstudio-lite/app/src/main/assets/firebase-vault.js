(function () {
  "use strict";
  const FIREBASE_PROJECT_ID = "tathya-diganta-studio";
  const FIREBASE_API_KEY = "AIzaSyCIIZv_A4ExsvOFz7DnvKgujekOgxEiJ2Q";
  const AUTH_KEY = "fb_auth";
  const KEY_MAP = {
    geminiKey: "gemini", cfAccountId: "cf_acc", cfToken: "cf_tok",
    pixabayKey: "pixabay", unsplashKey: "unsplash", pexelsKey: "pexels"
  };
  const AUTH_BASE = "https://identitytoolkit.googleapis.com/v1";
  const FIRESTORE_DOC = uid => "https://firestore.googleapis.com/v1/projects/" + FIREBASE_PROJECT_ID + "/databases/(default)/documents/users/" + encodeURIComponent(uid) + "/vault/apiKeys";
  let session = null;
  let requestSeq = 0;
  const pending = new Map();

  function toast(message) {
    if (typeof window.toast === "function") window.toast(message);
    else {
      const el = document.getElementById("toast");
      if (el) { el.textContent = message; el.classList.remove("hidden"); setTimeout(() => el.classList.add("hidden"), 2800); }
    }
  }
  function saveSession() {
    const raw = session ? JSON.stringify(session) : "";
    try { if (window.MotionLiteNative && window.MotionLiteNative.savePref) window.MotionLiteNative.savePref(AUTH_KEY, raw); } catch (_) {}
    try { if (raw) localStorage.setItem(AUTH_KEY, raw); else localStorage.removeItem(AUTH_KEY); } catch (_) {}
  }
  function loadSession() {
    try {
      const raw = window.MotionLiteNative && window.MotionLiteNative.getPref ? window.MotionLiteNative.getPref(AUTH_KEY) : "";
      session = raw ? JSON.parse(raw) : null;
    } catch (_) { session = null; }
    if (!session) {
      try { session = JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); } catch (_) { session = null; }
    }
    if (session && (!session.refreshToken || !session.uid)) session = null;
  }

  const previousNativeResult = window.__motionLiteHttpResult;
  window.__motionLiteHttpResult = function (raw) {
    try { if (typeof previousNativeResult === "function") previousNativeResult(raw); } catch (_) {}
    try {
      const result = typeof raw === "string" ? JSON.parse(raw) : raw;
      const waiter = pending.get(result.reqId);
      if (waiter) { pending.delete(result.reqId); waiter.resolve({ status: result.status, body: result.body || "", isBase64: !!result.isBase64 }); }
    } catch (_) {}
  };

  function request(method, url, headers, body) {
    if (window.MotionLiteNative && typeof window.MotionLiteNative.httpRequest === "function") {
      return new Promise((resolve, reject) => {
        const reqId = "vault-" + (++requestSeq);
        const timer = setTimeout(() => { pending.delete(reqId); reject(new Error("নেটওয়ার্ক অনুরোধের সময় শেষ হয়েছে")); }, 90000);
        pending.set(reqId, { resolve: value => { clearTimeout(timer); resolve(value); } });
        try {
          const nativeHeaders = Object.assign({}, headers || {});
          const nativeMethod = method === "PATCH" ? "POST" : method;
          if (method === "PATCH") nativeHeaders["X-HTTP-Method-Override"] = "PATCH";
          window.MotionLiteNative.httpRequest(reqId, url, nativeMethod, JSON.stringify(nativeHeaders), body || "");
        }
        catch (e) { clearTimeout(timer); pending.delete(reqId); reject(e); }
      });
    }
    return fetch(url, { method, headers: headers || {}, body: body || undefined }).then(async response => ({ status: response.status, body: await response.text(), isBase64: false }));
  }
  window.MotionLiteHttp = { request };

  function parseBody(result) {
    let data = {};
    try { data = JSON.parse(result.body || "{}"); } catch (_) {}
    if (result.status < 200 || result.status >= 300) {
      const code = data.error && data.error.message ? data.error.message : data.nativeError || ("HTTP_" + result.status);
      const error = new Error(code);
      error.code = code;
      error.status = result.status;
      throw error;
    }
    return data;
  }
  function authError(code) {
    const key = String(code || "").split(":")[0].toUpperCase();
    const messages = {
      INVALID_LOGIN_CREDENTIALS: "ইমেইল অথবা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করো।",
      EMAIL_NOT_FOUND: "এই ইমেইলে কোনো অ্যাকাউন্ট পাওয়া যায়নি।",
      INVALID_PASSWORD: "পাসওয়ার্ড সঠিক নয়। আবার লিখে দেখো।",
      EMAIL_EXISTS: "এই ইমেইল দিয়ে আগে থেকেই অ্যাকাউন্ট খোলা আছে। লগইন করো।",
      WEAK_PASSWORD: "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের শক্তিশালী পাসওয়ার্ড দাও।",
      TOO_MANY_ATTEMPTS_TRY_LATER: "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করো।",
      OPERATION_NOT_ALLOWED: "Firebase Console-এ Email/Password sign-in চালু করতে হবে।"
    };
    return messages[key] || "অ্যাকাউন্টে সমস্যা হয়েছে: " + key;
  }
  async function authPost(endpoint, payload) {
    const result = await request("POST", AUTH_BASE + endpoint + "?key=" + encodeURIComponent(FIREBASE_API_KEY), { "Content-Type": "application/json" }, JSON.stringify(payload));
    return parseBody(result);
  }
  function applyAuth(data, email) {
    session = {
      email: email || data.email || session?.email || "",
      uid: data.localId || data.user_id || session?.uid || "",
      idToken: data.idToken || data.id_token || session?.idToken || "",
      refreshToken: data.refreshToken || data.refresh_token || session?.refreshToken || "",
      expiresAt: Date.now() + Math.max(60, Number(data.expiresIn || data.expires_in || 3600)) * 1000
    };
    saveSession();
  }
  async function ensureFreshToken() {
    if (!session) throw new Error("আগে ক্লাউড অ্যাকাউন্টে লগইন করো");
    if (Date.now() <= Number(session.expiresAt || 0) - 60000) return session.idToken;
    const form = "grant_type=refresh_token&refresh_token=" + encodeURIComponent(session.refreshToken);
    const result = await request("POST", "https://securetoken.googleapis.com/v1/token?key=" + encodeURIComponent(FIREBASE_API_KEY), { "Content-Type": "application/x-www-form-urlencoded" }, form);
    const data = parseBody(result);
    applyAuth(data, session.email);
    return session.idToken;
  }
  function readLocalKeys() {
    const result = {};
    Object.entries(KEY_MAP).forEach(([cloudName, localId]) => {
      let value = "";
      try { value = window.MotionLiteNative?.getKey(localId) || ""; } catch (_) {}
      if (!value && typeof state !== "undefined") value = state.apiKeys.find(k => k.id === localId)?.val || "";
      result[cloudName] = String(value || "").trim();
    });
    return result;
  }
  function writeLocalKeys(values) {
    Object.entries(KEY_MAP).forEach(([cloudName, localId]) => {
      const value = String(values[cloudName] || "").trim();
      if (!value) return;
      try { window.MotionLiteNative?.saveKey(localId, value); } catch (_) {}
      try {
        if (typeof state !== "undefined") {
          const item = state.apiKeys.find(k => k.id === localId);
          if (item) item.val = value;
        }
      } catch (_) {}
    });
    try { if (typeof renderSettingsApiKeys === "function") renderSettingsApiKeys(); } catch (_) {}
  }
  function decodeFields(fields) {
    const values = {};
    Object.keys(KEY_MAP).forEach(name => { values[name] = fields?.[name]?.stringValue || ""; });
    return values;
  }
  function hasKeys(values) { return Object.values(values).some(value => String(value || "").trim()); }
  async function getVault() {
    const token = await ensureFreshToken();
    return request("GET", FIRESTORE_DOC(session.uid), { Authorization: "Bearer " + token });
  }
  async function saveVault(values) {
    const token = await ensureFreshToken();
    const fields = {};
    Object.entries(KEY_MAP).forEach(([cloudName]) => { fields[cloudName] = { stringValue: String(values[cloudName] || "") }; });
    fields.updatedAt = { stringValue: new Date().toISOString() };
    const result = await request("PATCH", FIRESTORE_DOC(session.uid), {
      Authorization: "Bearer " + token, "Content-Type": "application/json"
    }, JSON.stringify({ fields }));
    return parseBody(result);
  }
  async function syncAfterLogin() {
    const result = await getVault();
    if (result.status >= 200 && result.status < 300) {
      const cloud = decodeFields(parseBody(result).fields || {});
      if (hasKeys(cloud)) {
        const merged = readLocalKeys();
        Object.keys(KEY_MAP).forEach(key => { if (cloud[key]) merged[key] = cloud[key]; });
        writeLocalKeys(merged);
        await saveVault(merged);
      } else {
        const local = readLocalKeys();
        if (hasKeys(local)) await saveVault(local);
      }
    } else if (result.status === 404) {
      const local = readLocalKeys();
      if (hasKeys(local)) await saveVault(local);
    } else {
      parseBody(result);
    }
    renderAccountCard();
    toast("ক্লাউড API Key সিঙ্ক সম্পন্ন হয়েছে ✓");
  }
  async function signInOrUp(signUp) {
    const email = document.getElementById("fbEmail")?.value.trim() || "";
    const password = document.getElementById("fbPassword")?.value || "";
    if (!email || !password) { toast("ইমেইল ও পাসওয়ার্ড দুটোই দাও"); return; }
    const button = document.getElementById("fbAuthSubmit");
    if (button) { button.disabled = true; button.textContent = "অপেক্ষা করো…"; }
    try {
      const data = await authPost(signUp ? "/accounts:signUp" : "/accounts:signInWithPassword", { email, password, returnSecureToken: true });
      applyAuth(data, email);
      await syncAfterLogin();
    } catch (e) {
      toast(authError(e.code || e.message));
    } finally {
      if (button) { button.disabled = false; button.textContent = signUp ? "অ্যাকাউন্ট খোলো" : "লগইন করো"; }
    }
  }
  async function syncNow() {
    try {
      const result = await getVault();
      if (result.status === 404) await saveVault(readLocalKeys());
      else {
        const cloud = decodeFields(parseBody(result).fields || {});
        const local = readLocalKeys();
        Object.keys(KEY_MAP).forEach(key => { if (cloud[key]) local[key] = cloud[key]; });
        writeLocalKeys(local);
        await saveVault(local);
      }
      toast("API Key লোকাল ও ক্লাউডে সেভ হয়েছে ✓");
    } catch (e) { toast("সিঙ্ক ব্যর্থ: " + authError(e.code || e.message)); }
  }
  function renderAccountCard() {
    const host = document.getElementById("firebaseVaultCard");
    if (!host) return;
    if (session?.uid) {
      host.innerHTML = '<div class="flex items-start justify-between gap-3"><div><div class="text-[15px] font-bold text-white">ক্লাউড অ্যাকাউন্ট</div><div class="text-xs text-slate-400 mt-1 break-all"></div></div><span class="shrink-0 rounded-full bg-emerald-950 text-emerald-300 px-2.5 py-1 text-[10px] font-bold">সিঙ্ক চালু আছে ✓</span></div><div class="flex gap-2 mt-3"><button id="fbSyncNow" class="flex-1 rounded-xl bg-indigo-600 text-white text-xs font-bold py-3">এখনই সিঙ্ক করো</button><button id="fbLogout" class="rounded-xl border border-slate-700 text-slate-200 text-xs font-semibold px-4">লগআউট</button></div>';
      host.querySelector(".text-slate-400").textContent = session.email || "";
      host.querySelector("#fbSyncNow").addEventListener("click", syncNow);
      host.querySelector("#fbLogout").addEventListener("click", () => { session = null; saveSession(); renderAccountCard(); toast("ক্লাউড অ্যাকাউন্ট থেকে লগআউট হয়েছে"); });
    } else {
      host.innerHTML = '<div class="text-[15px] font-bold text-white">ক্লাউড অ্যাকাউন্ট (API Key সিঙ্ক)</div><p class="text-xs leading-5 text-slate-400 mt-1 mb-3">একবার লগইন করলে আপনার সব API Key নিরাপদে সেভ থাকবে — নতুন ফোনে বা আপডেটের পর অটোমেটিক চলে আসবে।</p><div class="space-y-2"><input id="fbEmail" type="email" autocomplete="email" placeholder="ইমেইল" class="w-full rounded-xl bg-[#0E1015] border border-slate-700 px-3 py-3 text-sm text-white outline-none focus:border-indigo-500"><input id="fbPassword" type="password" autocomplete="current-password" placeholder="পাসওয়ার্ড" class="w-full rounded-xl bg-[#0E1015] border border-slate-700 px-3 py-3 text-sm text-white outline-none focus:border-indigo-500"><button id="fbAuthSubmit" class="w-full rounded-xl bg-[#5B5CE6] text-white text-sm font-bold py-3">লগইন করো</button><button id="fbModeToggle" class="w-full rounded-xl border border-slate-700 text-slate-200 text-xs font-semibold py-2.5">নতুন অ্যাকাউন্ট খোলো</button></div>';
      let signUp = false;
      host.querySelector("#fbModeToggle").addEventListener("click", () => {
        signUp = !signUp;
        host.querySelector("#fbAuthSubmit").textContent = signUp ? "অ্যাকাউন্ট খোলো" : "লগইন করো";
        host.querySelector("#fbModeToggle").textContent = signUp ? "আগে অ্যাকাউন্ট আছে? লগইন করো" : "নতুন অ্যাকাউন্ট খোলো";
      });
      host.querySelector("#fbAuthSubmit").addEventListener("click", () => signInOrUp(signUp));
      host.querySelector("#fbPassword").addEventListener("keydown", e => { if (e.key === "Enter") signInOrUp(signUp); });
    }
  }
  function installCard() {
    const settings = document.getElementById("tab-settings");
    if (!settings || document.getElementById("firebaseVaultCard")) return;
    const card = document.createElement("section");
    card.id = "firebaseVaultCard";
    card.className = "rounded-[22px] border border-slate-700/70 bg-[#171A22] p-4 shadow-lg";
    card.style.order = "-1";
    settings.insertBefore(card, settings.firstElementChild);
    renderAccountCard();
  }
  document.addEventListener("click", event => {
    if (event.target.closest(".set-k-save") || event.target.closest("#saveErrorKeyBtn")) {
      setTimeout(async () => {
        if (!session) return;
        try { await saveVault(readLocalKeys()); toast("API Key লোকাল ও ক্লাউডে সেভ হয়েছে ✓"); }
        catch (e) { toast("লোকাল সেভ হয়েছে, ক্লাউড সিঙ্ক হয়নি: " + (e.message || "নেটওয়ার্ক সমস্যা")); }
      }, 120);
    }
  }, true);
  loadSession();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installCard);
  else installCard();
  setTimeout(() => { installCard(); renderAccountCard(); if (session) ensureFreshToken().catch(() => {}); }, 900);
  window.MotionLiteFirebaseVault = { syncNow, renderAccountCard };
})();