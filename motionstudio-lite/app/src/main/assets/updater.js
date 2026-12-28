(function () {
  "use strict";
  const VERSION_URL = "https://github.com/erivobd/next-ai-agent/releases/download/lite-latest/version.json?t=" + Date.now();
  const APK_FALLBACK = "https://github.com/erivobd/next-ai-agent/releases/download/lite-latest/motionstudio-lite-release.apk";
  let latest = null;
  let modal = null;
  function toast(message) {
    if (typeof window.toast === "function") window.toast(message);
    else {
      const el = document.getElementById("toast");
      if (el) { el.textContent = message; el.classList.remove("hidden"); setTimeout(() => el.classList.add("hidden"), 3200); }
    }
  }
  function localCode() {
    try { return Number(window.MotionLiteNative?.getAppVersionCode?.() || 0); } catch (_) { return 0; }
  }
  function localName() {
    try { return String(window.MotionLiteNative?.getAppVersionName?.() || ""); } catch (_) { return ""; }
  }
  function request(method, url) {
    if (window.MotionLiteHttp?.request) return window.MotionLiteHttp.request(method, url, { Accept: "application/json" }, "");
    return fetch(url).then(async r => ({ status: r.status, body: await r.text() }));
  }
  function addCard() {
    const settings = document.getElementById("tab-settings");
    if (!settings || document.getElementById("liteUpdateCard")) return;
    const card = document.createElement("section");
    card.id = "liteUpdateCard";
    card.className = "rounded-[20px] border border-slate-700/70 bg-[#171A22] p-4 mt-3";
    card.innerHTML = '<div class="flex items-center justify-between gap-3"><div><div class="text-sm font-bold text-white">অ্যাপ আপডেট</div><div class="text-[11px] text-slate-400 mt-1">নতুন ফিচার ও নিরাপত্তা আপডেট</div></div><button id="liteCheckUpdate" class="rounded-xl bg-[#5B5CE6] text-white text-xs font-bold px-4 py-2.5">অ্যাপ আপডেট চেক করো (v' + localName() + ')</button></div><div id="liteUpdateStatus" class="text-[11px] text-slate-400 mt-2"></div>';
    settings.appendChild(card);
    card.querySelector("#liteCheckUpdate").addEventListener("click", () => checkUpdate(true));
  }
  function closeModal() { if (modal) modal.remove(); modal = null; }
  function showUpdate(remote) {
    latest = remote;
    closeModal();
    modal = document.createElement("div");
    modal.className = "absolute inset-0 z-[100] bg-black/75 flex items-center justify-center p-5";
    modal.innerHTML = '<div class="w-full max-w-sm rounded-[24px] border border-slate-700 bg-[#171A22] p-5 shadow-2xl"><div class="text-lg font-bold text-white">নতুন আপডেট পাওয়া গেছে (v' + String(remote.versionName || localName()) + ')</div><p class="text-xs leading-5 text-slate-300 mt-2" id="liteReleaseNotes"></p><div id="liteProgressWrap" class="hidden mt-4"><div class="flex justify-between text-[11px] text-slate-300 mb-2"><span id="liteProgressLabel">ডাউনলোড হচ্ছে...</span><span id="liteProgressPct">0%</span></div><div class="h-2 rounded-full bg-slate-800 overflow-hidden"><div id="liteProgressBar" class="h-full bg-indigo-500 rounded-full" style="width:0%"></div></div></div><div class="flex gap-2 mt-5"><button id="liteInstallNow" class="flex-1 rounded-xl bg-[#5B5CE6] text-white text-sm font-bold py-3">এখনই আপডেট করো</button><button id="liteLater" class="rounded-xl border border-slate-600 text-slate-200 text-sm px-4">পরে</button></div></div>';
    modal.querySelector("#liteReleaseNotes").textContent = remote.notes || "নতুন ফিচার ও উন্নতি যুক্ত হয়েছে।";
    document.querySelector(".phone-shell")?.appendChild(modal);
    modal.querySelector("#liteLater").addEventListener("click", closeModal);
    modal.querySelector("#liteInstallNow").addEventListener("click", () => {
      if (!window.MotionLiteNative?.downloadAndInstallUpdate) { toast("Native updater পাওয়া যায়নি"); return; }
      modal.querySelector("#liteProgressWrap").classList.remove("hidden");
      modal.querySelector("#liteProgressLabel").textContent = "ডাউনলোড হচ্ছে...";
      modal.querySelector("#liteInstallNow").disabled = true;
      window.MotionLiteNative.downloadAndInstallUpdate(remote.apkUrl || APK_FALLBACK);
    });
  }
  async function checkUpdate(showCurrent) {
    addCard();
    const status = document.getElementById("liteUpdateStatus");
    try {
      const result = await request("GET", VERSION_URL);
      if (result.status < 200 || result.status >= 300) throw new Error("version manifest unavailable");
      const remote = JSON.parse(result.body || "{}");
      if (Number(remote.versionCode) > localCode()) showUpdate(remote);
      else if (showCurrent && status) status.textContent = "তোমার অ্যাপ সর্বশেষ সংস্করণে আছে ✓";
    } catch (_) {
      if (showCurrent && status) status.textContent = "এখন আপডেট তথ্য পাওয়া যাচ্ছে না। ইন্টারনেট সংযোগ পরীক্ষা করো।";
    }
  }
  window.__onUpdateProgress = pct => {
    if (!modal) return;
    modal.querySelector("#liteProgressWrap")?.classList.remove("hidden");
    modal.querySelector("#liteProgressPct").textContent = Math.max(0, Math.min(100, Number(pct) || 0)) + "%";
    modal.querySelector("#liteProgressBar").style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + "%";
  };
  window.__onUpdateNeedsPermission = () => {
    toast("Install unknown apps অনুমতি চালু করো, তারপর আবার “এখনই আপডেট করো” চাপো।");
    if (modal) {
      const button = modal.querySelector("#liteInstallNow");
      button.disabled = false;
      button.textContent = "এখনই আপডেট করো";
      modal.querySelector("#liteProgressLabel").textContent = "অনুমতি দিয়ে আবার চেষ্টা করো";
    }
  };
  window.__onUpdateError = message => {
    toast("আপডেট ব্যর্থ: " + message);
    if (modal) {
      const button = modal.querySelector("#liteInstallNow");
      button.disabled = false;
      modal.querySelector("#liteProgressLabel").textContent = "ডাউনলোড ব্যর্থ হয়েছে";
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addCard);
  else addCard();
  setTimeout(() => checkUpdate(false), 1500);
})();