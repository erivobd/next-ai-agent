(function () {
  "use strict";
  const pending = new Map();
  let seq = 0;
  const keyIds = ["gemini", "cf_acc", "cf_tok", "pixabay", "unsplash", "pexels"];
  const native = () => window.MotionLiteNative;
  const getKey = id => state.apiKeys.find(k => k.id === id)?.val?.trim() || "";
  const setKey = (id, value) => {
    const item = state.apiKeys.find(k => k.id === id);
    if (item) item.val = value.trim();
    if (native()) native().saveKey(id, value.trim());
  };

  window.__motionLiteHttpResult = raw => {
    try {
      const result = JSON.parse(raw);
      const waiter = pending.get(result.reqId);
      if (!waiter) return;
      pending.delete(result.reqId);
      waiter.resolve(result);
    } catch (_) {}
  };

  function request(url, method = "GET", headers = {}, body = "") {
    return new Promise((resolve, reject) => {
      if (!native()) return reject(new Error("Native network bridge is unavailable"));
      const reqId = "ml-" + (++seq) + "-" + Date.now();
      pending.set(reqId, { resolve, reject });
      native().httpRequest(reqId, url, method, JSON.stringify(headers), body);
      setTimeout(() => {
        if (pending.has(reqId)) { pending.delete(reqId); reject(new Error("API request timed out")); }
      }, 70000);
    });
  }

  function reportApiError(keyId, status, message) {
    const reasons = {
      401: "API Key সঠিক নয় অথবা বাতিল হয়েছে। নতুন key দিয়ে আপডেট করো।",
      403: "এই API key-এর permission নেই অথবা API access বন্ধ। key ও account permission পরীক্ষা করো।",
      429: "API rate limit শেষ হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করো।",
      invalid: "API key গ্রহণ করা হয়নি। key-টি আবার পরীক্ষা করে আপডেট করো।"
    };
    const reason = reasons[status] || (message || "API request ব্যর্থ হয়েছে। key ও internet connection পরীক্ষা করো।");
    if (typeof showApiErrorPopup === "function") showApiErrorPopup(keyId, reason + " (HTTP " + status + ")");
  }

  async function checked(keyId, url, method = "GET", headers = {}, body = "") {
    const result = await request(url, method, headers, body);
    if (result.status < 200 || result.status >= 300) {
      const msg = result.body || "";
      if ([401, 403, 429].includes(result.status) || /invalid api key|api key not valid|unauthorized/i.test(msg)) {
        reportApiError(keyId, [401, 403, 429].includes(result.status) ? result.status : "invalid", msg);
      }
      throw new Error("HTTP " + result.status + ": " + msg.slice(0, 240));
    }
    return result;
  }

  const negative = /biology|biological|microscope|microscopy|cell culture|petri dish|medical lab|music studio|recording studio|mixing console|audio workstation|dj booth|microphone close.?up/i;
  const safeQuery = q => String(q || "").replace(/[<>]/g, " ").trim().slice(0, 140);

  async function fetchImage(url, keyId) {
    const r = await checked(keyId, url, "GET", {});
    if (!r.isBase64) throw new Error("Image response was not binary");
    return "data:" + (r.mimeType || "image/png") + ";base64," + r.body;
  }

  async function searchPixabay(q, kind) {
    const key = getKey("pixabay"); if (!key) return [];
    const results = [];
    if (kind !== "video") {
      const url = "https://pixabay.com/api/?key=" + encodeURIComponent(key) + "&q=" + encodeURIComponent(q) + "&image_type=photo&safesearch=true&per_page=12";
      const r = await checked("pixabay", url);
      const j = JSON.parse(r.body);
      for (const x of (j.hits || [])) results.push({ id: "pb-i-" + x.id, title: x.tags || q, kind: "image", duration: 5, thumb: x.webformatURL, full: x.largeImageURL || x.webformatURL, source: "Pixabay", tags: x.tags || "" });
    }
    if (kind !== "image") {
      const url = "https://pixabay.com/api/videos/?key=" + encodeURIComponent(key) + "&q=" + encodeURIComponent(q) + "&safesearch=true&per_page=12";
      const r = await checked("pixabay", url);
      const j = JSON.parse(r.body);
      for (const x of (j.hits || [])) {
        const v = x.videos?.medium || x.videos?.small || x.videos?.tiny;
        if (v) results.push({ id: "pb-v-" + x.id, title: x.tags || q, kind: "video", duration: Number(x.duration || 5), thumb: x.videos?.tiny?.thumbnail || "", full: v.url, source: "Pixabay", tags: x.tags || "" });
      }
    }
    return results;
  }

  async function searchPexels(q, kind) {
    const key = getKey("pexels"); if (!key) return [];
    const results = [];
    if (kind !== "video") {
      const r = await checked("pexels", "https://api.pexels.com/v1/search?query=" + encodeURIComponent(q) + "&per_page=12", "GET", { Authorization: key });
      const j = JSON.parse(r.body);
      for (const x of (j.photos || [])) results.push({ id: "px-i-" + x.id, title: x.alt || q, kind: "image", duration: 5, thumb: x.src?.medium, full: x.src?.large || x.src?.original, source: "Pexels", tags: x.alt || "" });
    }
    if (kind !== "image") {
      const r = await checked("pexels", "https://api.pexels.com/videos/search?query=" + encodeURIComponent(q) + "&per_page=12", "GET", { Authorization: key });
      const j = JSON.parse(r.body);
      for (const x of (j.videos || [])) {
        const f = (x.video_files || []).find(v => v.quality === "hd" && v.file_type === "video/mp4") || (x.video_files || [])[0];
        if (f) results.push({ id: "px-v-" + x.id, title: x.user?.name || q, kind: "video", duration: Number(x.duration || 5), thumb: x.image, full: f.link, source: "Pexels", tags: "" });
      }
    }
    return results;
  }

  async function searchUnsplash(q) {
    const key = getKey("unsplash"); if (!key) return [];
    const r = await checked("unsplash", "https://api.unsplash.com/search/photos?query=" + encodeURIComponent(q) + "&per_page=12", "GET", { Authorization: "Client-ID " + key });
    const j = JSON.parse(r.body);
    return (j.results || []).map(x => ({ id: "un-" + x.id, title: x.alt_description || q, kind: "image", duration: 5, thumb: x.urls?.small, full: x.urls?.regular || x.urls?.full, source: "Unsplash", tags: x.alt_description || "" }));
  }

  async function searchAll(q, kind = "all") {
    const clean = safeQuery(q);
    if (!clean) return [];
    const calls = [];
    if (getKey("pixabay")) calls.push(searchPixabay(clean, kind).catch(e => { console.warn(e); return []; }));
    if (getKey("pexels")) calls.push(searchPexels(clean, kind).catch(e => { console.warn(e); return []; }));
    if (kind !== "video" && getKey("unsplash")) calls.push(searchUnsplash(clean).catch(e => { console.warn(e); return []; }));
    const groups = await Promise.all(calls);
    return groups.flat().filter(x => !negative.test((x.title + " " + x.tags).toLowerCase()));
  }

  async function hydrateResult(item) {
    if (item.kind === "image") {
      const owner = item.source.toLowerCase();
      const keyId = owner === "pixabay" ? "pixabay" : owner === "pexels" ? "pexels" : "unsplash";
      item.mediaUrl = await fetchImage(item.full, keyId);
    } else item.mediaUrl = item.full;
    if (!item.thumb && item.kind === "image") item.thumb = item.mediaUrl;
    return item;
  }

  async function findFallbackPhoto(query) {
    const broad = safeQuery(query + " documentary photo");
    let photos = await searchAll(broad, "image");
    if (!photos.length) photos = await searchAll("cinematic documentary landscape history architecture", "image");
    for (const photo of photos) {
      try {
        const ready = await hydrateResult({ ...photo });
        if (ready.mediaUrl && ready.thumb) return ready;
      } catch (_) {}
    }
    return null;
  }

  function stockCard(item, i) {
    const thumb = item.thumb || (item.kind === "image" ? item.mediaUrl : "");
    return '<button data-real-stock="' + i + '" class="real-stock-pick rounded-2xl overflow-hidden border border-[#32323d] bg-[#141418] text-left">' +
      '<div class="h-24 bg-[#20202a] relative overflow-hidden">' + (thumb ? '<img src="' + thumb + '" class="w-full h-full object-cover" />' : '<div class="w-full h-full flex items-center justify-center text-white/50">Preview</div>') +
      '<span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-black/70 text-[9px] font-bold">' + (item.kind === "video" ? "VIDEO" : "IMG") + '</span>' +
      (item.kind === "video" ? '<span class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px]">' + Number(item.duration).toFixed(1) + 's</span>' : '') +
      '</div><div class="p-2"><div class="text-[11px] font-bold text-white truncate">' + escapeHtml(item.title) + '</div><div class="text-[9.5px] text-[#9ca3af]">' + item.source + '</div></div></button>';
  }
  function escapeHtml(s) { return String(s || "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }

  let liveResults = [];
  async function runStockSearch() {
    const input = document.getElementById("stockQueryInput");
    const q = input.value.trim();
    const grid = document.getElementById("stockResultsGrid");
    if (!q) { grid.innerHTML = '<div class="col-span-2 text-center text-xs text-[#9ca3af] py-8">সার্চ করতে একটি বিষয় লিখো</div>'; return; }
    grid.innerHTML = '<div class="col-span-2 text-center text-xs text-[#a5b4fc] py-8">লাইভ স্টক সার্চ হচ্ছে…</div>';
    try {
      const type = state.stockFilter;
      liveResults = await searchAll(q, type);
      if (!liveResults.length) { grid.innerHTML = '<div class="col-span-2 text-center text-xs text-[#9ca3af] py-8">কোনো ফল পাওয়া যায়নি। API key যোগ করো বা অন্য query দাও।</div>'; return; }
      grid.innerHTML = liveResults.map(stockCard).join("");
      grid.querySelectorAll(".real-stock-pick").forEach(btn => btn.addEventListener("click", async () => {
        const item = liveResults[Number(btn.dataset.realStock)];
        try {
          btn.disabled = true;
          const hydrated = await hydrateResult({ ...item });
          if (typeof pushHistory === "function") pushHistory();
          const id = state.nextId++;
          state.clips.push({ id, label: hydrated.title.slice(0, 12), headline: hydrated.title, sub: hydrated.source, color: "white", source: hydrated.source, duration: Math.max(1.5, Math.min(20, Number(hydrated.duration || 5))), zoom: 106, panX: 0, sfx: "none", filter: "normal", transition: "fade", transitionDuration: 0.45, bg: "#10131a", icon: hydrated.kind === "video" ? "video" : "image", mediaUrl: hydrated.mediaUrl, mediaKind: hydrated.kind });
          state.selectedClipId = id; state.toolbarMode = "clip";
          document.getElementById("stockSearchModal").classList.add("hidden");
          renderAllEditor(); persistProject();
          toast("লাইভ " + hydrated.source + " মিডিয়া যোগ হয়েছে");
        } catch (e) { toast("মিডিয়া লোড হয়নি: " + e.message); }
      }));
      if (window.lucide) lucide.createIcons();
    } catch (e) { grid.innerHTML = '<div class="col-span-2 text-center text-xs text-rose-300 py-8">' + escapeHtml(e.message) + '</div>'; }
  }

  let stockTimer;
  function bindStock() {
    const input = document.getElementById("stockQueryInput");
    input.addEventListener("input", e => {
      e.stopImmediatePropagation();
      clearTimeout(stockTimer);
      stockTimer = setTimeout(runStockSearch, 450);
    }, true);
    document.querySelectorAll(".stype-btn").forEach(b => b.addEventListener("click", e => {
      e.stopImmediatePropagation();
      state.stockFilter = b.dataset.stype;
      runStockSearch();
    }, true));
    document.getElementById("optStockSearchBtn").addEventListener("click", () => setTimeout(() => {
      if (input.value.trim()) runStockSearch();
      else document.getElementById("stockResultsGrid").innerHTML = '<div class="col-span-2 text-center text-xs text-[#9ca3af] py-8">লাইভ সার্চের জন্য একটি বিষয় লিখো</div>';
    }, 50));
    document.querySelectorAll(".h-tool[data-act='stock']").forEach(b => b.addEventListener("click", () => setTimeout(() => {
      if (input.value.trim()) runStockSearch();
      else document.getElementById("stockResultsGrid").innerHTML = '<div class="col-span-2 text-center text-xs text-[#9ca3af] py-8">লাইভ সার্চের জন্য একটি বিষয় লিখো</div>';
    }, 50)));
  }

  function parseSrt(text) {
    const normalized = String(text || "").replace(/\r/g, "");
    const timestampRegex = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/g;
    const matches = [...normalized.matchAll(timestampRegex)];
    const cues = matches.map((match, index) => {
      const startSec = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
      const endSec = Number(match[5]) * 3600 + Number(match[6]) * 60 + Number(match[7]) + Number(match[8]) / 1000;
      const nextIndex = matches[index + 1]?.index ?? normalized.length;
      const cueText = normalized.slice(match.index + match[0].length, nextIndex)
        .replace(/^\s*\d+\s*/, "")
        .replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
      return { startSec, endSec, text: cueText };
    }).filter(cue => cue.endSec > cue.startSec && cue.text);
    return cues;
  }

  async function getScriptInput() {
    if (state.inputMode === "text") {
      const text = document.getElementById("directScriptInput").value.trim();
      const cues = parseSrt(text);
      if (cues.length) return cues;
      return text.split(/\n+/).map(s => s.trim()).filter(Boolean).map((text, i) => ({ startSec: i * 5, endSec: (i + 1) * 5, text }));
    }
    const file = document.getElementById("srtFileInput").files?.[0];
    if (!file) throw new Error("আগে SRT ফাইল বাছাই করো");
    const text = await file.text();
    const cues = parseSrt(text);
    if (!cues.length) throw new Error("SRT থেকে বৈধ timestamp পাওয়া যায়নি");
    return cues;
  }

  let workingGeminiModel = "";
  const GEMINI_MODEL_EXCLUSIONS = /(?:embedding|imagen|veo|tts|audio|robotics|aqa|bisheng)/i;

  function geminiModelName(model) { return String(model?.name || "").replace(/^models\//, ""); }
  function geminiVersion(name) {
    const match = name.match(/^gemini-(\d+(?:\.\d+)*)(?:-|$)/i);
    return match ? match[1].split(".").map(Number) : [];
  }
  function compareGeminiVersions(a, b) {
    const av = geminiVersion(a), bv = geminiVersion(b);
    for (let i = 0; i < Math.max(av.length, bv.length); i++) {
      const diff = (bv[i] || 0) - (av[i] || 0); if (diff) return diff;
    }
    return 0;
  }
  function geminiModelTier(name) {
    if (/-flash-lite(?:-|$)/i.test(name)) return 0;
    if (/-flash(?:-|$)/i.test(name)) return 1;
    if (/-pro(?:-|$)/i.test(name)) return 2;
    return 3;
  }
  function geminiStability(name) {
    return /(?:^|[-_.])(?:exp|experimental|preview|pre-release)(?:[-_.]|$)/i.test(name) ? 1 : 0;
  }
  function rankGeminiModels(models) {
    const unique = [...new Set(models.filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
      .map(geminiModelName).filter(n => /^gemini-/i.test(n) && !GEMINI_MODEL_EXCLUSIONS.test(n)))];
    const aliases = ["gemini-flash-lite-latest", "gemini-flash-latest"];
    const preferred = aliases.filter(n => unique.includes(n));
    const rest = unique.filter(n => !preferred.includes(n));
    const flash = rest.filter(n => /-flash/i.test(n));
    const other = rest.filter(n => !/-flash/i.test(n));
    const tier = (a,b) => geminiModelTier(a) - geminiModelTier(b);
    flash.sort((a,b) => compareGeminiVersions(a,b) || tier(a,b) || geminiStability(a)-geminiStability(b) || a.localeCompare(b));
    other.sort((a,b) => compareGeminiVersions(a,b) || geminiStability(a)-geminiStability(b) || a.localeCompare(b));
    return [...preferred, ...flash, ...other];
  }
  function geminiApiError(r) {
    const body = String(r?.body || "");
    return r?.status === 401 || r?.status === 403 || /API_KEY_INVALID|invalid api key|api key not valid|unauthorized/i.test(body);
  }
  function reportGeminiKeyError(status, body) {
    const reason = status === 403 ? "এই Gemini API key-এর permission নেই অথবা API access বন্ধ। key ও account permission পরীক্ষা করো।" : "Gemini API key সঠিক নয় অথবা বাতিল হয়েছে। নতুন key দিয়ে আপডেট করো।";
    reportApiError("gemini", status === 403 ? 403 : "invalid", body || reason);
  }
  async function discoverGeminiModels(key) {
    const url = "https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(key);
    const r = await request(url, "GET", {});
    if (geminiApiError(r)) { reportGeminiKeyError(r.status, r.body); throw new Error("Gemini API key invalid বা unauthorized"); }
    if (r.status < 200 || r.status >= 300) throw new Error("Gemini model discovery ব্যর্থ (HTTP " + r.status + ")");
    const models = JSON.parse(r.body || "{}").models || [];
    const ranked = rankGeminiModels(models);
    if (!ranked.length) throw new Error("এই API key-এর জন্য generateContent সমর্থিত কোনো Gemini model পাওয়া যায়নি");
    return ranked;
  }
  async function generateWithGeminiModel(model, key, prompt) {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key);
    return request(url, "POST", { "Content-Type": "application/json" }, JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.35 } }));
  }
  async function geminiScenes(cues) {
    const key = getKey("gemini");
    if (!key) { reportGeminiKeyError("invalid", "Gemini API key সেভ করা নেই।"); throw new Error("Gemini API key প্রয়োজন"); }
    const prompt = "You are a precise documentary footage researcher and video editor. Return ONLY valid JSON: {scenes:[{startSec:number,endSec:number,headlineBn:string,mediaPreference:'stock_video'|'stock_photo'|'ai_image',stockQuery:string,imagePrompt:string}]}. Produce exactly one scene per input cue in the same order. Copy cue timestamps exactly; do not merge, split, reorder, shorten, or invent timestamps. Write concise natural Bengali headlines. IMPORTANT stockQuery rules: write 3-7 concrete literal English words describing the actual visible subject and setting, suitable for Pixabay/Pexels search. Match the cue's real domain and physical object; use specific nouns plus setting/material/action. Never use vague single verbs, abstract concepts, metaphors, generic adjectives, or misleading phrases. Examples: use 'industrial computer server room' for data-centre/computer infrastructure, NOT 'fake monitor'; use 'industrial steel turbine machinery' for factory turbines, NOT 'spinning'; use 'nuclear reactor control room', 'Roman stone amphitheatre ruins', 'cargo ship ocean aerial', 'submarine sonar control console', 'tropical rainforest river canopy'. Do not return medical/ECG imagery for technology, music studios for sound-related history, or wind turbines for factory machinery. Never request biology, microscope, medical lab, music studio, recording studio or audio equipment visuals unless explicitly the subject. imagePrompt must be a detailed photorealistic documentary image prompt for the exact scene subject, with no text/logos/watermarks. For each cue: " + JSON.stringify(cues);
    let candidates = await discoverGeminiModels(key);
    if (workingGeminiModel) candidates = [workingGeminiModel, ...candidates.filter(name => name !== workingGeminiModel)];
    let lastFailure = null;
    while (candidates.length) {
      const model = candidates.shift();
      let r;
      try { r = await generateWithGeminiModel(model, key, prompt); } catch (e) { lastFailure = e; continue; }
      if (geminiApiError(r)) { reportGeminiKeyError(r.status, r.body); throw new Error("Gemini API key invalid বা unauthorized"); }
      if (r.status >= 200 && r.status < 300) {
        workingGeminiModel = model;
        try {
          const data = JSON.parse(r.body || "{}");
          const raw = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
          const parsed = JSON.parse(raw.replace(/^\s*```json/i, "").replace(/```\s*$/, "").trim());
          const scenes = parsed.scenes || parsed;
          if (!Array.isArray(scenes) || !scenes.length) throw new Error("Gemini scene JSON পাওয়া যায়নি");
          return scenes;
        } catch (e) { workingGeminiModel = ""; throw e; }
      }
      lastFailure = new Error("Gemini model " + model + " returned HTTP " + r.status);
      // Model-specific 400/404/429 responses fall through to the next candidate.
    }
    workingGeminiModel = "";
    reportApiError("gemini", "invalid", "সব আবিষ্কৃত Gemini model ব্যর্থ হয়েছে। সর্বশেষ সমস্যা: " + (lastFailure?.message || "কোনো উপলভ্য model কাজ করেনি।"));
    throw new Error("সব উপলভ্য Gemini model ব্যর্থ হয়েছে। API key, quota এবং internet connection পরীক্ষা করো।");
  }
  async function makeFlux(prompt) {
    const acc = getKey("cf_acc"), token = getKey("cf_tok");
    if (!acc) { reportApiError("cf_acc", "invalid", "Cloudflare Account ID সেভ করা নেই।"); throw new Error("Cloudflare Account ID প্রয়োজন"); }
    if (!token) { reportApiError("cf_tok", "invalid", "Cloudflare API Token সেভ করা নেই।"); throw new Error("Cloudflare API Token প্রয়োজন"); }
    const url = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(acc) + "/ai/run/@cf/black-forest-labs/flux-1-schnell";
    let r;
    try {
      r = await checked("cf_tok", url, "POST", { Authorization: "Bearer " + token, "Content-Type": "application/json" }, JSON.stringify({ prompt: "Dark cinematic documentary still, photorealistic, no text, no logos, no watermark. " + prompt, num_steps: 4 }));
    } catch (e) {
      if (String(e.message).includes("HTTP 404")) reportApiError("cf_acc", 404, "Cloudflare Account ID ভুল অথবা account endpoint পাওয়া যায়নি।");
      throw e;
    }
    if (r.isBase64) {
      const mime = String(r.mimeType || "image/png").startsWith("image/") ? r.mimeType : "image/png";
      if (!r.body) throw new Error("Cloudflare FLUX binary image response খালি");
      return "data:" + mime + ";base64," + String(r.body).replace(/^data:[^,]*;base64,/i, "");
    }
    let data;
    try { data = JSON.parse(r.body || "{}"); }
    catch (e) { throw new Error("Cloudflare FLUX JSON parse ব্যর্থ: " + e.message); }
    const rawImage = data.result?.image || data.result?.images?.[0] || data.image;
    const b64 = typeof rawImage === "string" ? rawImage.replace(/^data:image\/[^;]+;base64,/i, "").replace(/\s/g, "") : "";
    if (!b64) throw new Error("Cloudflare FLUX image পাওয়া যায়নি: " + String(data.errors?.[0]?.message || data.message || "empty image payload"));
    return "data:image/jpeg;base64," + b64;
  }

  async function assembleScenes(scenes) {
    const clips = [];
    const cfReady = !!(getKey("cf_acc") && getKey("cf_tok"));
    const aiTarget = cfReady && scenes.length ? Math.max(1, Math.round(scenes.length * 0.45)) : 0;
    const concept = /(underground|bunker|nuclear|centrifuge|malware|cyber|code|secret|destroy|explosion|dramatic|finale|historical|ancient|war room|underground|গোপন|পারমাণবিক|সেন্ট্রিফিউজ|ম্যালওয়্যার|সাইবার|ধ্বংস|যুদ্ধ|ইতিহাস|বাংকার)/i;
    const aiIndices = new Set();
    const conceptIndices = new Set(scenes.map((scene, i) => concept.test([scene.headlineBn, scene.stockQuery, scene.imagePrompt].join(" ")) ? i : -1).filter(i => i >= 0));
    for (let i = 0; aiIndices.size < aiTarget && i < scenes.length; i += 2) if (conceptIndices.has(i)) aiIndices.add(i);
    for (let i = 1; aiIndices.size < aiTarget && i < scenes.length; i += 2) if (conceptIndices.has(i)) aiIndices.add(i);
    for (let i = 0; aiIndices.size < aiTarget && i < scenes.length; i += 2) aiIndices.add(i);
    for (let i = 1; aiIndices.size < aiTarget && i < scenes.length; i += 2) aiIndices.add(i);
    const mode = String(state.studioMode || "");
    const filterPreset = /(crimson|ক্রিমসন)/i.test(mode) ? "Midnight" : /(explainer|এক্সপ্লেইনার)/i.test(mode) ? "Vivid" : "teal_orange";
    const filterIntensity = /(crimson|ক্রিমসন)/i.test(mode) ? 50 : /(explainer|এক্সপ্লেইনার)/i.test(mode) ? 35 : 45;
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      const start = Number(s.startSec ?? i * 5);
      const end = Number(s.endSec ?? start + 5);
      const duration = Math.max(0.1, end - start);
      const query = safeQuery(s.stockQuery || s.headlineBn || "documentary cinematic");
      let media = null, kind = "image", source = "Stock photo", thumb = "";
      const wantsAi = aiIndices.has(i);
      const autoEditButton = document.getElementById("startAutoEditBtn");
      if (wantsAi) {
        if (autoEditButton) autoEditButton.textContent = "AI ইমেজ তৈরি হচ্ছে... (" + (i + 1) + "/" + scenes.length + ")";
        try { media = await makeFlux(s.imagePrompt || s.headlineBn || query); kind = "image"; source = "Cloudflare FLUX"; thumb = media; }
        catch (e) { console.error("Cloudflare FLUX failed for scene " + (i + 1) + "; falling back to stock media:", e); }
      } else if (autoEditButton) {
        autoEditButton.textContent = "স্টক ফুটেজ খোঁজা হচ্ছে... (" + (i + 1) + "/" + scenes.length + ")";
      }
      if (!media) {
        const found = await searchAll(query, "video");
        const candidate = found.find(x => x.kind === "video" && x.full && !negative.test((x.title + " " + x.tags).toLowerCase()));
        if (candidate) {
          try { const ready = await hydrateResult({ ...candidate }); media = ready.mediaUrl; kind = "video"; source = ready.source; thumb = ready.thumb || ""; }
          catch (_) {}
        }
      }
      if (!media) {
        const photo = await findFallbackPhoto(query);
        if (photo) { media = photo.mediaUrl; kind = "image"; source = photo.source; thumb = photo.thumb || photo.mediaUrl; }
      }
      if (!media && cfReady) {
        try {
          if (autoEditButton) autoEditButton.textContent = "AI ইমেজ তৈরি হচ্ছে... (" + (i + 1) + "/" + scenes.length + ")";
          media = await makeFlux(s.imagePrompt || s.headlineBn || query); kind = "image"; source = "Cloudflare FLUX"; thumb = media;
        } catch (e) { console.error("Cloudflare FLUX retry failed for scene " + (i + 1) + ":", e); }
      }
      if (!media) {
        const label = String(s.headlineBn || "Documentary scene").replace(/[<>&"]/g, " ").slice(0, 70);
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#101827"/><stop offset="1" stop-color="#3b1d32"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/><text x="640" y="360" fill="#fff" font-size="42" text-anchor="middle">' + label + '</text></svg>';
        media = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg))); thumb = media; kind = "image"; source = "MotionStudio fallback";
      }
      if (!thumb) {
        const photo = await findFallbackPhoto(query);
        thumb = photo?.thumb || photo?.mediaUrl || (kind === "image" ? media : "");
      }
      if (!thumb) thumb = media;
      const crimson = /(crimson|ক্রিমসন)/i.test(mode), explainer = /(explainer|এক্সপ্লেইনার)/i.test(mode);
      const animIn = kind === "image" ? (i % 3 === 0 ? "zoom_in" : i % 3 === 1 ? "rise" : "float_in") : (i % 2 ? "fade_in" : "zoom_in");
      const bg = i % 2 ? "#17202b" : "#211a27";
      clips.push({
        id: i + 1, label: String(s.headlineBn || "Scene").slice(0, 14),
        headline: s.headlineBn || "", headlineBn: s.headlineBn || "", sub: "", subtitle: "",
        color: crimson ? "crimson" : explainer ? "gold" : "white", headlineColor: explainer ? "#F59E0B" : "#FFFFFF",
        subtitleAccent: explainer ? "gold" : "crimson", source, duration, zoom: 108, panX: 0, sfx: "none",
        filter: "normal", filterPreset, filterIntensity, animIn, animOut: "none", animCombo: "none", animDur: 0.65,
        effectType: /(crimson|ক্রিমসন)/i.test(mode) ? "film_grain" : "vignette", effectIntensity: /(crimson|ক্রিমসন)/i.test(mode) ? 35 : 40,
        bg, bgStartHex: bg, bgEndHex: "#090b12", icon: kind === "video" ? "video" : "image",
        mediaUrl: media, thumbUrl: thumb, mediaKind: kind, imageDataUrlOrPath: media, startSec: start, endSec: end
      });
    }
    return clips;
  }

  function persistProject() {
    try {
      const title = document.getElementById("editorTitle")?.textContent || "নতুন প্রজেক্ট";
      const id = "p-" + (Date.now());
      const phase2=window.MotionLiteEffectsBridge?.getData?.()||{stickers:[],overlays:[]};
      const project={id,title,mode:state.studioMode,aspect:state.aspect,res:state.res,projectDurationSec:state.projectDurationSec||state.clips.reduce((n,c)=>n+c.duration,0),duration:state.projectDurationSec||state.clips.reduce((n,c)=>n+c.duration,0),audioDurationSec:state.audioDurationSec||0,bgMode:state.bgMode,bgColor:state.bgColor,bgBlur:state.bgBlur,bgImageUrl:state.bgImageUrl,dur:fmtSec(state.projectDurationSec||state.clips.reduce((n,c)=>n+c.duration,0)),bg:"#171722",icon:"clapperboard",clips:state.clips,nextId:state.nextId,stickers:phase2.stickers,overlays:phase2.overlays};
      let all = JSON.parse(localStorage.getItem("ms_lite_projects") || "[]");
      const existing = all.findIndex(p => p.title === title);
      if (existing >= 0) all[existing] = { ...project, id: all[existing].id }; else all.unshift(project);
      all = all.slice(0, 12);
      localStorage.setItem("ms_lite_projects", JSON.stringify(all));
      window.__motionLiteSavedProjects = all;
      state.projects = all.map(({ clips: _clips, nextId: _nextId, ...p }) => p);
      if (typeof renderHomeRecent === "function") renderHomeRecent();
    } catch (e) { console.warn("Project save failed", e); }
  }

  function restoreProjects() {
    try {
      const all = JSON.parse(localStorage.getItem("ms_lite_projects") || "[]");
      if (all.length) {
        state.projects = all.map(({ clips: _clips, nextId: _nextId, ...p }) => p);
        window.__motionLiteSavedProjects = all;
        renderHomeRecent(); renderProjectsList();
      }
    } catch (_) {}
  }

  async function waitForAudioDuration(audioFile) {
    if (!audioFile) return 0;
    const existing = document.getElementById("voiceoverAudio");
    if (existing && existing.src && Number.isFinite(existing.duration) && existing.duration > 0) return existing.duration;
    const url = URL.createObjectURL(audioFile);
    const probe = new Audio();
    return await new Promise(resolve => {
      let settled = false;
      const finish = value => { if (settled) return; settled = true; clearTimeout(timer); probe.removeAttribute("src"); probe.load(); URL.revokeObjectURL(url); resolve(Number.isFinite(value) ? value : 0); };
      const timer = setTimeout(() => finish(0), 15000);
      probe.preload = "metadata";
      probe.addEventListener("loadedmetadata", () => finish(probe.duration), { once: true });
      probe.addEventListener("error", () => finish(0), { once: true });
      probe.src = url;
      probe.load();
    });
  }

  async function startAutoEdit() {
    const btn = document.getElementById("startAutoEditBtn");
    window.MotionLiteEffectsBridge?.clear?.();
    btn.disabled = true; btn.textContent = "AI দৃশ্য তৈরি হচ্ছে…";
    try {
      const cues = await getScriptInput();
      if (!cues.length) throw new Error("স্ক্রিপ্ট খালি");
      const audioFile = document.getElementById("audioFileInput")?.files?.[0] || window.__motionLiteAudioFile || null;
      const audioDurationSec = await waitForAudioDuration(audioFile);
      const srtCues = cues;
      const lockedCues = srtCues.map((cue, index) => {
        const startSec = index === 0 ? 0 : Number(cue.startSec);
        const nextStartSec = index < srtCues.length - 1 ? Number(srtCues[index + 1].startSec) : NaN;
        const endSec = Number.isFinite(nextStartSec)
          ? Math.max(startSec + 0.05, nextStartSec)
          : Math.max(Number(cue.endSec), audioDurationSec || 0, startSec + 0.05);
        return { ...cue, startSec, endSec };
      });
      const scenes = await geminiScenes(lockedCues);
      const alignedScenes = scenes.slice(0, lockedCues.length).map((scene, index) => ({
        ...scene, startSec: lockedCues[index].startSec, endSec: lockedCues[index].endSec
      }));
      if (alignedScenes.length !== cues.length) throw new Error("Gemini সব SRT cue-এর scene তৈরি করেনি");
      const clips = await assembleScenes(alignedScenes);
      const documentaryTransitions = ["fade", "zoom_in", "dip_black", "flash_burn"];
      const explainerTransitions = ["fade", "zoom_in", "slide_left"];
      const transitionSet = /(explainer|এক্সপ্লেইনার)/i.test(state.studioMode) ? explainerTransitions : documentaryTransitions;
      clips.forEach((clip, index) => {
        clip.startSec = Number(alignedScenes[index].startSec);
        clip.endSec = Number(alignedScenes[index].endSec);
        clip.duration = Math.max(0.05, clip.endSec - clip.startSec);
        clip.transitionDuration = 0.45;
        clip.transition = index === 0 ? "none" : transitionSet[(index - 1) % transitionSet.length];
      });
      const projectDuration = Math.max(audioDurationSec || 0, Number(clips[clips.length - 1]?.endSec) || 0);
      clips.forEach((clip, index) => {
        clip.startSec = Number(lockedCues[index].startSec);
        clip.endSec = index === clips.length - 1
          ? Math.max(Number(lockedCues[index].endSec), audioDurationSec || 0)
          : Number(lockedCues[index].endSec);
        clip.duration = Math.max(0.05, clip.endSec - clip.startSec);
      });
      state.audioDurationSec = audioDurationSec; state.projectDurationSec = projectDuration;
      state.clips = clips; state.nextId = clips.length + 1; state.selectedClipId = clips[0].id;
      state.history = []; state.redoStack = []; state.playheadSec = 0;
      const title = "নতুন " + state.studioMode + " প্রজেক্ট";
      document.getElementById("editorTitle").textContent = title;
      persistProject();
      openEditor(title);
      persistProject();
      toast("Gemini + লাইভ মিডিয়া দিয়ে Auto-Edit তৈরি হয়েছে");
    } catch (e) { toast(e.message || "Auto-Edit ব্যর্থ হয়েছে"); }
    finally { btn.disabled = false; btn.innerHTML = '<i data-lucide="sparkles" class="w-4 h-4"></i>অটো-এডিট তৈরি করো'; if (window.lucide) lucide.createIcons(); }
  }

  let nativeExportActive = false;
  function setExportProgress(pct, label) {
    const bar = document.getElementById("expBar");
    const text = document.getElementById("expText");
    if (!bar || !text) return;
    bar.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + "%";
    text.textContent = String(label || "এক্সপোর্ট হচ্ছে…");
  }
  window.__onExportProgress = (pct, label) => setExportProgress(pct, label + " · " + pct + "%");
  window.__onExportDone = (name, savedPath) => {
    nativeExportActive = false;
    setExportProgress(100, "✓ Gallery-তে সেভ হয়েছে: " + (name || "MP4"));
    toast("🎉 MP4 সফলভাবে গ্যালারিতে সেভ হয়েছে");
  };
  window.__onExportError = err => {
    nativeExportActive = false;
    setExportProgress(0, "✕ " + (err || "Export ব্যর্থ হয়েছে"));
    toast("Export ব্যর্থ: " + (err || "আবার চেষ্টা করো"));
  };
  window.__motionLiteExportProgress = raw => {
    try {
      const p = JSON.parse(raw);
      if (p.done && p.error) window.__onExportError(p.error);
      else if (p.done) window.__onExportDone(p.savedName || "MP4", "");
      else window.__onExportProgress(p.percent || 0, p.stage || "Export হচ্ছে");
    } catch (_) {}
  };

  async function startExport() {
    if (!native() || typeof native().exportProjectNative !== "function") { toast("নতুন Native MP4 exporter পাওয়া যায়নি"); return; }
    const title = document.getElementById("editorTitle").textContent || "MotionStudio Lite";
    const base=state.aspect==="9:16"?[720,1280]:state.aspect==="1:1"?[720,720]:state.aspect==="4:3"?[960,720]:state.aspect==="3:4"?[720,960]:[1280,720];const factor=state.res==="720P"?1:1.5;const width=Math.round(base[0]*factor),height=Math.round(base[1]*factor);
    let cursor = 0;
    const clips = state.clips.map(c => {
      const duration = Math.max(0.1, Number(c.duration) || 5);
      const startSec = Number.isFinite(Number(c.startSec)) ? Number(c.startSec) : cursor;
      const endSec = Number.isFinite(Number(c.endSec)) && Number(c.endSec) > startSec ? Number(c.endSec) : startSec + duration;
      const mediaUrl = c.mediaUrl || c.imageDataUrlOrPath || "";
      const mediaType = c.mediaKind === "video" || /\.(mp4|webm|mov)(?:[?#]|$)/i.test(mediaUrl) ? "video" : "image";
      const clip = { startSec, endSec, mediaUrl, thumbUrl: c.thumbUrl || c.thumb || c.posterUrl || (mediaType === "image" ? mediaUrl : ""), mediaType,
        headline: c.headline || "", subline: c.sub || c.subtitle || "", style: c.style || c.filter || "documentary",
        transition: c.transition || "fade", transitionDuration: Number(c.transitionDuration ?? 0.45), animIn:c.animIn||"none",animOut:c.animOut||"none",animCombo:c.animCombo||"none",animDur:Number(c.animDur??.6),filterPreset:c.filterPreset||"None",filterIntensity:Number(c.filterIntensity??100),brightness:Number(c.brightness??0),contrast:Number(c.contrast??0),saturation:Number(c.saturation??0),warmth:Number(c.warmth??0),effectType:c.effectType||"none",effectIntensity:Number(c.effectIntensity??65),headlineColor:c.color==="gold"?"#FFD166":"#FFFFFF",subtitleAccent:c.subtitleAccent||(c.color==="gold"?"gold":"crimson") };
      cursor = Math.max(cursor, endSec); return clip;
    });
    const audioFile = document.getElementById("audioFileInput")?.files?.[0] || window.__motionLiteAudioFile || null;
    const audioDuration = await waitForAudioDuration(audioFile);
    if (clips.length) clips[clips.length - 1].endSec = Math.max(Number(clips[clips.length - 1].endSec) || 0, audioDuration || 0);
    const manifestDurationSec = Math.max(audioDuration || 0, Number(clips[clips.length - 1]?.endSec) || 0);
    if (clips.length) clips[clips.length - 1].endSec = manifestDurationSec;
    const phase2=window.MotionLiteEffectsBridge?.getData?.()||{stickers:[],overlays:[]};
    const manifest = { width,height,fps:60,durationSec:Math.max(audioDuration || 0, Number(clips[clips.length - 1]?.endSec) || 0),title,clips,stickers:phase2.stickers||[],overlays:phase2.overlays||[],resolution:state.res||"1080P",bgMode:state.bgMode||"color",bgColor:state.bgColor||"#0E1015",bgBlur:Number(state.bgBlur??18),bgImageUrl:state.bgImageUrl||"",studioMode:state.studioMode||"Documentary" };
    if (audioFile && native() && typeof native().saveTempAudioChunk === "function") {
      const bytes = await audioFile.arrayBuffer(), chunkBytes = 256 * 1024; let path = "";
      for (let offset = 0, chunkIndex = 0; offset < bytes.byteLength; offset += chunkBytes, chunkIndex++) {
        const slice = new Uint8Array(bytes, offset, Math.min(chunkBytes, bytes.byteLength - offset)); let binary = "";
        for (let i = 0; i < slice.length; i += 0x8000) binary += String.fromCharCode(...slice.subarray(i, Math.min(i + 0x8000, slice.length)));
        const extensionFromName = String(audioFile.name || "").match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
        const extensionFromType = ({ "audio/mpeg":"mp3", "audio/mp3":"mp3", "audio/wav":"wav", "audio/x-wav":"wav", "audio/mp4":"m4a", "audio/aac":"aac", "audio/ogg":"ogg", "audio/opus":"opus" })[String(audioFile.type || "").toLowerCase()];
        const audioExtension = ["mp3","wav","m4a","aac","ogg","opus"].includes(extensionFromName) ? extensionFromName : (extensionFromType || "mp3");
        path = native().saveTempAudioChunk(btoa(binary), chunkIndex === 0, audioExtension);
      }
      if (path) manifest.audioFilePath = path;
    } else if (window.__motionLiteAudioUri) manifest.audioUri = window.__motionLiteAudioUri;
    else if (window.__motionLiteAudioBase64) manifest.audioBase64 = window.__motionLiteAudioBase64;
    document.getElementById("expBarWrap").classList.remove("hidden");
    setExportProgress(0, "মিডিয়া প্রস্তুত হচ্ছে…");
    nativeExportActive = true;
    native().exportProjectNative(JSON.stringify(manifest));
  }

  function patchKeyPersistence() {
    if (!native()) return;
    keyIds.forEach(id => {
      const stored = native().getKey(id);
      if (stored) { const item = state.apiKeys.find(k => k.id === id); if (item) item.val = stored; }
      else if (getKey(id)) native().saveKey(id, getKey(id));
    });
    const originalReset = document.getElementById("resetAllKeysBtn");
    originalReset.addEventListener("click", () => native().deleteAllKeys());
    renderSettingsApiKeys();
  }

  function patchProjectRestore() {
    restoreProjects();
    const original = window.renderAllEditor;
    if (typeof original === "function") window.renderAllEditor = function () { original(); persistProject(); };
    const preview = window.renderPreview;
    if (typeof preview === "function") window.renderPreview = function () { preview(); scheduleProjectSave(); };
    const timeline = window.renderTimeline;
    if (typeof timeline === "function") window.renderTimeline = function () { timeline(); scheduleProjectSave(); };
    document.getElementById("timelineScroll").addEventListener("pointerup", scheduleProjectSave);
    document.querySelectorAll(".op-btn").forEach(() => {});
  }

  let projectSaveTimer;
  function scheduleProjectSave() {
    clearTimeout(projectSaveTimer);
    projectSaveTimer = setTimeout(persistProject, 500);
  }

  function bindAutoEditAndExport() {
    document.getElementById("startAutoEditBtn").addEventListener("click", e => { e.stopImmediatePropagation(); startAutoEdit(); }, true);
    document.getElementById("startExportBtn").addEventListener("click", e => { e.stopImmediatePropagation(); startExport(); }, true);
    document.getElementById("closeExportBtn").addEventListener("click", () => {
      if (nativeExportActive && native() && typeof native().cancelExport === "function") {
        native().cancelExport();
        nativeExportActive = false;
        setExportProgress(0, "Export বাতিল করা হয়েছে");
      }
    }, true);
    document.querySelectorAll(".set-k-save").forEach(() => {});
    const originalSave = window.saveKeys;
  }

  function bindSavedProjectOpen() {
    document.getElementById("homeRecentRow").addEventListener("click", e => {
      const button = e.target.closest(".hr-card");
      if (!button) return;
      const all = window.__motionLiteSavedProjects || [];
      const project = all.find(p => p.title === button.dataset.pt);
      if (project?.clips?.length) {
        state.clips=project.clips.map(c=>({transition:"fade",transitionDuration:.45,animIn:"none",animOut:"none",animCombo:"none",animDur:.6,filterPreset:"None",filterIntensity:100,effectType:"none",effectIntensity:65,brightness:0,contrast:0,saturation:0,warmth:0,...c}));state.nextId=project.nextId||state.clips.length+1;state.selectedClipId=state.clips[0].id;state.aspect=project.aspect||"16:9";state.res=project.res||"1080P";state.bgMode=project.bgMode||"color";state.bgColor=project.bgColor||"#0E1015";state.bgBlur=project.bgBlur||18;state.bgImageUrl=project.bgImageUrl||"";window.MotionLiteEffectsBridge?.restore?.(project);
        setTimeout(() => renderAllEditor(), 0);
      }
    }, true);
    document.getElementById("projectsListWrap").addEventListener("click", e => {
      const button = e.target.closest(".op-btn");
      if (!button) return;
      const all = window.__motionLiteSavedProjects || [];
      const title = button.dataset.pt || button.closest(".bg-\[\#141418\]")?.querySelector(".text-sm")?.textContent;
      const project = all.find(p => p.title === title);
      if (project?.clips?.length) {
        state.clips=project.clips.map(c=>({transition:"fade",transitionDuration:.45,animIn:"none",animOut:"none",animCombo:"none",animDur:.6,filterPreset:"None",filterIntensity:100,effectType:"none",effectIntensity:65,brightness:0,contrast:0,saturation:0,warmth:0,...c}));state.nextId=project.nextId||state.clips.length+1;state.selectedClipId=state.clips[0].id;state.aspect=project.aspect||"16:9";state.res=project.res||"1080P";state.bgMode=project.bgMode||"color";state.bgColor=project.bgColor||"#0E1015";state.bgBlur=project.bgBlur||18;state.bgImageUrl=project.bgImageUrl||"";window.MotionLiteEffectsBridge?.restore?.(project);
        setTimeout(() => renderAllEditor(), 0);
      }
    }, true);
  }

  function styleToast() {
    const el = document.getElementById("toast");
    if (!el) return;
    el.style.whiteSpace = "normal";
    el.style.maxWidth = "90%";
    el.style.textAlign = "center";
    el.style.borderRadius = "16px";
  }

  window.MotionLiteProBridge = { getState:()=>state, getClip:()=>state.clips.find(c=>c.id===state.selectedClipId)||state.clips[0], renderPreview:()=>renderPreview(), pushHistory:()=>pushHistory(), persist:()=>persistProject() };
  function init() {
    styleToast();
    patchKeyPersistence();
    patchProjectRestore();
    bindStock();
    bindAutoEditAndExport();
    bindSavedProjectOpen();
    document.getElementById("resetAllKeysBtn").addEventListener("click", () => { localStorage.removeItem("ms_dark_m3_keys"); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.MotionLiteEngine = { request, searchAll, startAutoEdit, startExport, persistProject };
})();
