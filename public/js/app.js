const isSpotify = (t) => /spotify\.com/i.test((t && (t.url || t.src)) || ""); // was used below but never defined
/* Math Hacks UI */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = {
  get: (k, d) => { try { const v = localStorage.getItem("halo." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("halo." + k, JSON.stringify(v)); } catch {} },
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2400); }

/* icons */
const IC = {
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  game: '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 12h4M9 10v4M15.5 11.5h.01M17.5 13.5h.01"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', chev: '<path d="M7 14l5-5 5 5"/>',
  home: '<path d="M4 11l8-7 8 7v9H4z"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24">${IC[n] || ""}</svg>`;
const paintIcons = (r = document) => $$("i[data-ic]", r).forEach((e) => { if (!e.firstChild) e.innerHTML = icon(e.dataset.ic); });
paintIcons();

/* ---------- background ---------- */
  const WALLS = {
  obsidian: { name: "Black obsidian", css: "center/cover no-repeat url(/img/obsidian.jpg) #000" },
  mh: { name: "Night sky", css: "transparent" },
  crown: { name: "Crowned (default)", css: "center/cover no-repeat url(/img/crown.jpg) #12030a" },
  aurora: { name: "Aurora (live)", live: true },
  ember: { name: "Ember (live)", live: true, hue: [18, 40, 350] },
  ocean: { name: "Deep ocean (live)", live: true, hue: [190, 215, 260] },
  void: { name: "Void", css: "#030405" },
  dusk: { name: "Dusk", css: "linear-gradient(160deg,#10081c,#2a1030 55%,#40201a)" },
  forest: { name: "Forest", css: "linear-gradient(160deg,#04100a,#0a2a1a 60%,#143a2a)" },
};
const cv = $("#bg"), cx = cv.getContext("2d");
let stars = [], W = 0, H = 0, raf = 0;
function sizeBg() {
  const d = Math.min(devicePixelRatio || 1, 1.5); W = cv.width = innerWidth * d; H = cv.height = innerHeight * d;
  stars = Array.from({ length: Math.min(230, Math.floor(innerWidth / 6)) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 * d + .3, p: Math.random() * 6.28, s: .4 + Math.random() }));
}
function drawBg(t) {
  const w = WALLS[store.get("wall", "obsidian")] || WALLS.aurora; const hue = w.hue || [150, 170, 30];
  cx.fillStyle = "#05070f"; cx.fillRect(0, 0, W, H);
  cx.globalCompositeOperation = "lighter";
  const calm = store.get("wall", "obsidian") === "mh"; // default = plain night sky, no aurora bands
  for (let i = 0; i < (calm ? 0 : 3); i++) {
    cx.beginPath(); const base = H * (.25 + i * .22), amp = H * .08;
    for (let x = 0; x <= W; x += 24) { const y = base + Math.sin(x / W * 4 + t / 4200 + i * 2) * amp + Math.sin(x / W * 9 - t / 3000 + i) * amp * .4 + x * .12 * (i - 1) / 3; x ? cx.lineTo(x, y) : cx.moveTo(x, y); }
    cx.lineWidth = H * (.07 + i * .02); cx.lineCap = "round";
    cx.strokeStyle = `hsla(${hue[i % hue.length]},70%,${i === 2 ? 42 : 30}%,.16)`; cx.filter = "blur(26px)"; cx.stroke();
  }
  cx.filter = "none"; cx.globalCompositeOperation = "source-over";
  for (const s of stars) { cx.globalAlpha = .35 + .65 * Math.abs(Math.sin(t / 1400 * s.s + s.p)); cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.28); cx.fill(); }
  cx.globalAlpha = 1; raf = requestAnimationFrame(drawBg);
}
function applyLook() {
  const wall = store.get("wall", "obsidian"), low = store.get("low", false), img = store.get("img", null);
  document.body.classList.toggle("low", low); document.body.classList.toggle("nohat", !store.get("hat", new Date().getMonth() === 11));
  const bi = $("#bgimg"); cancelAnimationFrame(raf);
  if (img && wall === "custom") { bi.style.background = `center/cover url(${img})`; bi.classList.add("on"); }
  else if (WALLS[wall] && WALLS[wall].css) { bi.style.background = WALLS[wall].css; bi.classList.add("on"); }
  else bi.classList.remove("on");
  if (false && !(WALLS[wall] && WALLS[wall].css) && !(wall === "custom")) { sizeBg(); raf = requestAnimationFrame(drawBg); }
  else if (!low) { cv.style.display = "none"; }
  if (!low && (wall === "aurora" || WALLS[wall]?.live)) cv.style.display = "";
  $("#cLow").textContent = "Low Detail Mode: " + (low ? "On" : "Off");
}
addEventListener("resize", () => { if (!store.get("low", false)) sizeBg(); });

/* ---------- views ---------- */
let view = "home", active = "home";
function show(v, cat) {
  view = v; active = "home"; document.body.classList.toggle("sub", v !== "home" && v !== "search"); document.body.classList.remove("proxying"); document.body.classList.toggle("cinema-mode", v === "cinema"); $("#main").classList.toggle("cinema-mode", v === "cinema"); $("#toolbar").hidden = true;
  $$(".view").forEach((e) => (e.hidden = e.id !== "v-" + v));
  if (v === "search") { show("home"); $("#q").focus(); return; }
  $$(".menu a[data-view]").forEach((a) => a.classList.toggle("on", a.dataset.view === v && (v !== "links" || (a.dataset.cat || "All") === (cat || "All"))));
  $("#musicBtn").classList.remove("on"); $("#pillMusic")?.classList.remove("on");
  $$("#tabs .tab").forEach((t) => t.classList.toggle("on", t.id === "homeTab"));
  $$("#frames iframe").forEach((f) => f.classList.remove("on"));
  if (v === "games") applyMode(); if (v === "links") renderLinks(cat || "All"); if (v === "settings") loadSettings(); if (v === "chat") window.Chat?.open(); if (v === "ai") window.AI?.open(); if (v === "diag") { show("settings"); $("#diagOut").scrollIntoView(); runDiagnostics(); }
  // Cinema opens at a versioned URL so a redirect cached by an older build can never be replayed.
  if (v === "cinema") { const cf = $("#cinemaFrame"); if (cf) { installFrameAdBlock(cf); if (!cf.src) cf.src = "/cinema/?v=2.0.0"; } }
  if (v !== "chat") window.Chat?.close();
  document.body.dataset.page = v;
  // A section view always clears the Music shortcut state; only an active Spotify tab owns it.
  $("#musicBtn").classList.remove("on"); $("#pillMusic")?.classList.remove("on");
}
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-view]"); if (a && !a.closest(".tab")) show(a.dataset.view, a.dataset.cat);
});


/* ---------- tab session persistence ---------- */
function saveTabSession() {
  try {
    const data = tabs.map((t) => ({ id: t.id, url: t.url, title: t.title || t.url }));
    store.set("tabSession", { active, tabs: data, at: Date.now() });
  } catch {}
}
function restoreTabSession() {
  const ses = store.get("tabSession", null);
  if (!ses || !Array.isArray(ses.tabs) || !ses.tabs.length) return;
  // Only restore if relatively recent (7 days)
  if (ses.at && Date.now() - ses.at > 7 * 864e5) return;
  // Defer actual frame creation until user activates — avoid auto-starting many tunnels
  store.set("tabSessionPending", ses);
}
function offerSessionRestore() {
  const pending = store.get("tabSessionPending", null);
  if (!pending || !pending.tabs || !pending.tabs.length) return;
  // Light toast; user can re-open from history/recents. Full auto-restore of N proxy frames is expensive.
  if (pending.tabs.length) toast(`${pending.tabs.length} previous tab(s) remembered`);
}

/* ---------- proxy tabs ---------- */
const tabs = []; let tid = 0;
const normalize = (raw) => {
  raw = raw.trim(); if (!raw) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return raw;
  if (/^[^\s]+\.[a-z]{2,}(:\d+)?([\/?#].*)?$/i.test(raw) || /^localhost(:\d+)?/.test(raw)) return "https://" + raw;
  return store.get("engine", "https://duckduckgo.com/?q=%s").replace("%s", encodeURIComponent(raw));
};

const AD_HOST_SUFFIXES = [
  "doubleclick.net","googlesyndication.com","googleadservices.com","googletagservices.com",
  "adservice.google.com","adnxs.com","adsrvr.org","taboola.com","outbrain.com","criteo.com",
  "exoclick.com","popads.net","popcash.net","adsterra.com","propellerads.com","zedo.com",
  "rubiconproject.com","openx.net","pubmatic.com","casalemedia.com","sharethrough.com",
  "scorecardresearch.com","hotjar.com","mixpanel.com","segment.io","analytics.google.com",
  "googletagmanager.com","quantserve.com","adform.net","smartadserver.com","trafficjunky.net"
];
function installFrameAdBlock(iframe) {
  const enabled = () => store.get("adblock", true);
  const apply = () => {
    try {
      const w = iframe.contentWindow, d = iframe.contentDocument;
      if (!w || !d || !d.documentElement || w.__mathHacksAdBlockInstalled) return;
      w.__mathHacksAdBlockInstalled = true;
      const blocked = raw => {
        try {
          if (!enabled()) return false;
          const u = new URL(String(raw), w.location.href), host = u.hostname.toLowerCase();
          return AD_HOST_SUFFIXES.some(s => host === s || host.endsWith("." + s));
        } catch { return false; }
      };
      const nativeFetch = w.fetch && w.fetch.bind(w);
      if (nativeFetch) w.fetch = (input, init) => blocked(typeof input === "string" ? input : input?.url)
        ? Promise.resolve(new w.Response(null, { status: 204 })) : nativeFetch(input, init);
      const nativeOpen = w.open && w.open.bind(w);
      if (nativeOpen) w.open = (url, ...args) => blocked(url) ? null : nativeOpen(url, ...args);
      const XHR = w.XMLHttpRequest;
      if (XHR) {
        const nativeXhrOpen = XHR.prototype.open, nativeXhrSend = XHR.prototype.send;
        XHR.prototype.open = function(method, url, ...args) {
          this.__mhBlocked = blocked(url);
          return nativeXhrOpen.call(this, method, url, ...args);
        };
        XHR.prototype.send = function(...args) {
          if (this.__mhBlocked) { try { this.abort(); } catch {} return; }
          return nativeXhrSend.apply(this, args);
        };
      }
      if (w.navigator?.sendBeacon) {
        const beacon = w.navigator.sendBeacon.bind(w.navigator);
        w.navigator.sendBeacon = (url, data) => blocked(url) ? true : beacon(url, data);
      }
      const selectors = [
        '[id^="google_ads"]','[data-ad-slot]','[data-ad-client]',
        'iframe[src*="doubleclick.net"]','iframe[src*="googlesyndication.com"]',
        'iframe[src*="adnxs.com"]','iframe[src*="taboola.com"]'
      ].join(",");
      const removeAds = node => {
        if (!enabled() || !node || node.nodeType !== 1) return;
        if (node.matches?.(selectors) || (node.tagName === "SCRIPT" && blocked(node.src)) ||
            (node.tagName === "IFRAME" && blocked(node.src))) { node.remove(); return; }
        node.querySelectorAll?.(selectors).forEach(el => el.remove());
        node.querySelectorAll?.("script[src],iframe[src]").forEach(el => { if (blocked(el.src)) el.remove(); });
      };
      const style = d.createElement("style");
      style.textContent = selectors.split(",").map(selector => ":root.mh-adblock-enabled " + selector).join(",") + "{display:none!important;visibility:hidden!important;pointer-events:none!important}";
      style.id = "mathhacks-adblock-style";
      (d.head || d.documentElement).appendChild(style);
      d.documentElement.classList.toggle("mh-adblock-enabled", enabled());
      if (enabled()) d.querySelectorAll(selectors).forEach(el => el.remove());
      const observer = new w.MutationObserver(records => {
        if (!enabled()) return;
        for (const record of records) for (const node of record.addedNodes) removeAds(node);
      });
      observer.observe(d.documentElement, { childList: true, subtree: true });
      w.addEventListener("pagehide", () => observer.disconnect(), { once: true });
    } catch {}
  };
  iframe.addEventListener("load", apply);
  setTimeout(apply, 500);
}
async function openUrl(raw, opts = {}) {
  const url = normalize(raw); if (!url) return;
  $("#note").textContent = "Connecting…"; $("#note").className = "note";
  try { await Engine.start(); } catch (e) { $("#note").textContent = "Proxy failed to start: " + e.message; $("#note").className = "note err"; toast("Proxy failed to start"); return; }
  $("#note").textContent = "";
  const iframe = document.createElement("iframe"); iframe.allow = "fullscreen; autoplay; clipboard-write; encrypted-media; gamepad";
  $("#frames").appendChild(iframe);
  const frame = Engine.createFrame(iframe);
  installFrameAdBlock(iframe);
  const t = { id: ++tid, url, title: new URL(url).hostname, iframe, frame };
  tabs.push(t); frame.go(url); renderTabs(); activate(t.id);
  t.timer = setInterval(() => pollTab(t), 800);
}
function pollTab(t) {
  if (document.hidden) return;                                  // nobody is looking: skip
  if (active !== t.id && (t.skip = ((t.skip || 0) + 1) % 5)) return; // background tabs: every ~5th tick
  const i = Engine.inspect(t.frame); let dirty = false;
  if (i.url && i.url !== t.url) { t.url = i.url; dirty = true; if (active === t.id) $("#tbUrl").value = t.url; }
  if (i.title && i.title !== t.title) { t.title = i.title; dirty = true; }
  if (dirty) { renderTabs(); try { saveTabSession(); } catch {} }
}
function activate(id) { try { saveTabSession(); } catch {}
  active = id; const t = tabs.find((x) => x.id === id); if (!t) return show("home");
  $$(".view").forEach((e) => (e.hidden = true)); document.body.classList.add("proxying"); $("#toolbar").hidden = false;
  $$(".menu a").forEach((a) => a.classList.remove("on"));
  const musicActive = isSpotify(t); $("#musicBtn").classList.toggle("on", musicActive); $("#pillMusic")?.classList.toggle("on", musicActive);
  tabs.forEach((x) => x.iframe.classList.toggle("on", x === t)); $("#tbUrl").value = t.url; renderTabs();
}
function closeTab(id) { try { saveTabSession(); } catch {}
  const i = tabs.findIndex((x) => x.id === id); if (i < 0) return; const [t] = tabs.splice(i, 1);
  clearInterval(t.timer); t.iframe.src = "about:blank"; t.iframe.remove();
  if (active === id) tabs.length ? activate(tabs[Math.max(0, i - 1)].id) : show("home"); else renderTabs();
}
function renderTabs() {
  $$("#tabs .tab:not(#homeTab)").forEach((e) => e.remove());
  $("#homeTab").classList.toggle("on", active === "home");
  for (const t of tabs) {
    const d = document.createElement("div"); d.className = "tab" + (active === t.id ? " on" : "");
    d.innerHTML = `<i data-ic="globe"></i><span>${esc(t.title)}</span><i class="x" data-ic="x"></i>`;
    d.onclick = (e) => (e.target.closest(".x") ? closeTab(t.id) : activate(t.id)); $("#tabs").appendChild(d);
  }
  paintIcons($("#tabs"));
}
$("#homeTab").onclick = () => show("home"); $("#newTab").onclick = () => { show("home"); $("#q").focus(); };
$("#go").onclick = () => openUrl($("#q").value); $("#q").addEventListener("keydown", (e) => e.key === "Enter" && openUrl($("#q").value));
$("#tbForm").onsubmit = (e) => { e.preventDefault(); const t = tabs.find((x) => x.id === active); const u = normalize($("#tbUrl").value); if (t && u) { t.url = u; t.frame.go(u); } };
$("#tbBack").onclick = () => tabs.find((x) => x.id === active)?.frame.back();
$("#tbFwd").onclick = () => tabs.find((x) => x.id === active)?.frame.forward();
$("#tbReload").onclick = () => tabs.find((x) => x.id === active)?.frame.reload();
$("#tbFull").onclick = () => tabs.find((x) => x.id === active)?.iframe.requestFullscreen?.();

/* ---------- engine status ---------- */
Engine.onStatus((s, d) => {
  const dot = $("#dot"); dot.className = "dot" + (s === "ready" ? " ok" : s === "error" ? " err" : "");
  const badge = $("#engine"); badge.classList.toggle("status-ready", s === "ready"); badge.classList.toggle("status-error", s === "error");
  $("#engineName").textContent = "Mathhacks Halo Backend";
  if (s === "error") toast("Engine error: " + (d && d.message));
});
$("#engine").onclick = (e) => { const b = e.target.closest("button[data-t]"); if (b) { Engine.setTransport(b.dataset.t).then(() => { toast("Transport: " + b.dataset.t); }); } $("#engine").classList.toggle("open"); };
document.addEventListener("click", (e) => { if (!e.target.closest("#engine")) $("#engine").classList.remove("open"); });
// warm up the engine in the background so Launch is instant
Engine.start().catch(() => {});

/* ---------- quick links / Links page ---------- */
const LINKS = [
  ["YouTube", "https://www.youtube.com", "Movies", "#e53935", "▶"], ["Netflix", "https://www.netflix.com", "Movies", "#c2185b", "N"], ["Twitch", "https://www.twitch.tv", "Movies", "#7e57c2", "T"],
  ["Disney+", "https://www.disneyplus.com", "Movies", "#1e63c9", "D"], ["Hulu", "https://www.hulu.com", "Movies", "#27a560", "H"],
  ["ChatGPT", "https://chatgpt.com", "AI", "#10a37f", "G"], ["Claude", "https://claude.ai", "AI", "#d97757", "C"], ["Gemini", "https://gemini.google.com", "AI", "#4f7bf0", "✦"], ["Perplexity", "https://www.perplexity.ai", "AI", "#20808d", "P"],
  ["Discord", "https://discord.com/app", "Chat", "#5865f2", "D"], ["Reddit", "https://www.reddit.com", "Chat", "#ff5722", "R"], ["X", "https://x.com", "Chat", "#222", "X"], ["Instagram", "https://www.instagram.com", "Chat", "#d6249f", "I"],
  ["Spotify", "https://open.spotify.com", "Music", "#1db954", "♪"], ["SoundCloud", "https://soundcloud.com", "Music", "#ff5500", "S"], ["Apple Music", "https://music.apple.com", "Music", "#fa2d48", "♫"],
  ["Google", "https://www.google.com", "Tools", "#4285f4", "G"], ["Wikipedia", "https://www.wikipedia.org", "Tools", "#555", "W"], ["GitHub", "https://github.com", "Tools", "#333", "⌥"], ["Desmos", "https://www.desmos.com/calculator", "Tools", "#2e9b4f", "∑"],
];
const catColor = (n) => LINKS.find((l) => l[0] === n)?.[3];
const TILES = [["YouTube", "u:https://www.youtube.com", "<svg viewBox=\"0 0 48 48\"><rect x=\"2\" y=\"9\" width=\"44\" height=\"30\" rx=\"9\" fill=\"#ff0033\"/><path d=\"M20 17v14l12-7z\" fill=\"#fff\"/></svg>"], ["TikTok", "u:https://www.tiktok.com", "<svg viewBox=\"0 0 48 48\"><rect width=\"48\" height=\"48\" rx=\"10\" fill=\"#000\"/><g fill=\"none\" stroke-width=\"4.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path id=\"n\" d=\"M27 10v19.5a6 6 0 1 1-6-6\" stroke=\"#25f4ee\" transform=\"translate(-1.6,-1.2)\"/><path d=\"M27 10c.8 5 4 8 9 8.4\" stroke=\"#25f4ee\" transform=\"translate(-1.6,-1.2)\"/><path d=\"M27 10v19.5a6 6 0 1 1-6-6\" stroke=\"#fe2c55\" transform=\"translate(1.6,1.2)\"/><path d=\"M27 10c.8 5 4 8 9 8.4\" stroke=\"#fe2c55\" transform=\"translate(1.6,1.2)\"/><path d=\"M27 10v19.5a6 6 0 1 1-6-6\" stroke=\"#fff\"/><path d=\"M27 10c.8 5 4 8 9 8.4\" stroke=\"#fff\"/></g></svg>"], ["GeForce Now", "u:https://play.geforcenow.com", "<svg viewBox=\"0 0 48 48\"><rect width=\"48\" height=\"48\" rx=\"10\" fill=\"#76b900\"/><path d=\"M6 24c5-8 11-12 18-12s13 4 18 12c-5 8-11 12-18 12S11 32 6 24z\" fill=\"none\" stroke=\"#111\" stroke-width=\"3.4\"/><circle cx=\"24\" cy=\"24\" r=\"6.5\" fill=\"#111\"/><circle cx=\"24\" cy=\"24\" r=\"2.6\" fill=\"#76b900\"/></svg>"], ["Roblox", "u:https://www.roblox.com", "<svg viewBox=\"0 0 48 48\"><rect width=\"48\" height=\"48\" rx=\"11\" fill=\"#2f66f5\"/><g transform=\"rotate(14 24 24)\"><rect x=\"12\" y=\"12\" width=\"24\" height=\"24\" rx=\"3\" fill=\"#fff\"/><rect x=\"20\" y=\"20\" width=\"8\" height=\"8\" fill=\"#2f66f5\"/></g></svg>"], ["Geometry Dash", "g:geometry dash", "<svg viewBox=\"0 0 48 48\"><rect x=\"3\" y=\"3\" width=\"42\" height=\"42\" rx=\"6\" fill=\"#f2b705\" stroke=\"#6b4a00\" stroke-width=\"2.5\"/><rect x=\"9\" y=\"9\" width=\"30\" height=\"30\" rx=\"3\" fill=\"#2cc4ee\" stroke=\"#0f5870\" stroke-width=\"2\"/><rect x=\"14\" y=\"16\" width=\"7\" height=\"8\" fill=\"#111\"/><rect x=\"27\" y=\"16\" width=\"7\" height=\"8\" fill=\"#111\"/><rect x=\"16\" y=\"30\" width=\"16\" height=\"4\" fill=\"#111\"/></svg>"], ["Kick", "u:https://kick.com", "<svg viewBox=\"0 0 48 48\"><path d=\"M9 7h11v10l9-10h11L28 23l13 18H29l-9-13v13H9z\" fill=\"#53fc18\"/></svg>"], ["Twitch", "u:https://www.twitch.tv", "<svg viewBox=\"0 0 48 48\"><path d=\"M8 5h34v23l-10 10h-8l-6 6v-6H8z\" fill=\"#9146ff\"/><path d=\"M12 9h26v17l-6 6h-9l-5 5v-5h-6z\" fill=\"#9146ff\" stroke=\"#9146ff\"/><rect x=\"24\" y=\"15\" width=\"3.6\" height=\"10\" fill=\"#fff\"/><rect x=\"32\" y=\"15\" width=\"3.6\" height=\"10\" fill=\"#fff\"/></svg>"], ["Snapchat", "u:https://www.snapchat.com", "<svg viewBox=\"0 0 48 48\"><rect width=\"48\" height=\"48\" rx=\"11\" fill=\"#fffc00\"/><path d=\"M24 9c-5 0-8.5 3.800-8.500 9v3.500c-1 .6-3 .7-4 1.100.5 1.600 3 2.200 4 2.600-.6 2.200-2 3.600-4 4.600 1 1.300 3 1.300 4.600 1.600.5 1.100 1 2.100 2.600 2.100 2 0 3.200-1.700 5.300-1.700s3.300 1.700 5.300 1.700c1.600 0 2.100-1 2.600-2.100 1.600-.3 3.600-.3 4.600-1.600-2-1-3.400-2.400-4-4.600 1-.4 3.500-1 4-2.600-1-.4-3-.5-4-1.100V18c0-5.200-3.500-9-8.500-9z\" fill=\"#fff\" stroke=\"#111\" stroke-width=\"2\" stroke-linejoin=\"round\"/></svg>"], ["Instagram", "u:https://www.instagram.com", "<svg viewBox=\"0 0 48 48\"><defs><radialGradient id=\"ig\" cx=\"30%\" cy=\"107%\" r=\"140%\"><stop offset=\"0\" stop-color=\"#fdf497\"/><stop offset=\".08\" stop-color=\"#fdf497\"/><stop offset=\".45\" stop-color=\"#fd5949\"/><stop offset=\".6\" stop-color=\"#d6249f\"/><stop offset=\"1\" stop-color=\"#285aeb\"/></radialGradient></defs><rect width=\"48\" height=\"48\" rx=\"12\" fill=\"url(#ig)\"/><rect x=\"11\" y=\"11\" width=\"26\" height=\"26\" rx=\"8\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3\"/><circle cx=\"24\" cy=\"24\" r=\"6.2\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3\"/><circle cx=\"32\" cy=\"16\" r=\"1.9\" fill=\"#fff\"/></svg>"], ["Discord", "u:https://discord.com/app", "<svg viewBox=\"0 0 48 48\"><circle cx=\"24\" cy=\"24\" r=\"22\" fill=\"#5865f2\"/><path d=\"M16.500 15.500c2-1 4.200-1.600 6.200-1.800l.6 1.200a17 17 0 0 1 3.400 0l.6-1.200c2 .2 4.200.8 6.200 1.800 3.200 4.600 4 9.600 3.600 15.500-2.200 1.700-4.600 2.700-6.900 3.300l-1.400-2.300c.8-.3 1.500-.6 2.200-1.100-.2.100-.5.300-.7.400-3.900 1.600-8.200 1.600-12.100 0-.2-.1-.5-.3-.7-.4.700.5 1.400.8 2.200 1.100l-1.400 2.300c-2.300-.6-4.700-1.600-6.900-3.300-.4-5.900.4-10.900 3.600-15.500z\" fill=\"#fff\"/><ellipse cx=\"19.400\" cy=\"25.500\" rx=\"2.600\" ry=\"3\" fill=\"#5865f2\"/><ellipse cx=\"28.600\" cy=\"25.500\" rx=\"2.600\" ry=\"3\" fill=\"#5865f2\"/></svg>"], ["Games", "g:", "<svg viewBox=\"0 0 48 48\"><defs><linearGradient id=\"st\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#2a475e\"/><stop offset=\"1\" stop-color=\"#0f1620\"/></linearGradient></defs><circle cx=\"24\" cy=\"24\" r=\"22\" fill=\"url(#st)\"/><circle cx=\"30.500\" cy=\"19\" r=\"7\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3.400\"/><circle cx=\"30.500\" cy=\"19\" r=\"2.600\" fill=\"#fff\"/><path d=\"M9.500 27.500l8.500 3.400\" stroke=\"#fff\" stroke-width=\"3.600\" stroke-linecap=\"round\"/><circle cx=\"19.500\" cy=\"32.500\" r=\"5.200\" fill=\"#fff\"/><circle cx=\"19.500\" cy=\"32.500\" r=\"2.200\" fill=\"#16202d\"/><path d=\"M23.500 27.800l3.200-4.300\" stroke=\"#fff\" stroke-width=\"3.400\"/></svg>"], ];
$("#quick").innerHTML = TILES.map(([n, a, svg]) => `<a data-act="${esc(a)}" title="${esc(n)}"><span class="lg">${svg}</span>${esc(n)}</a>`).join("");
$("#quick").onclick = (e) => {
  const t = e.target.closest("a[data-act]"); if (!t) return;
  const [kind, ...rest] = t.dataset.act.split(":"), arg = rest.join(":");
  if (kind === "u") return openUrl(arg);
  if (kind === "v") return show(arg);
  if (kind === "g") { store.set("cloudMode", false); gamePage = 1; show("games"); $("#gSearch").value = arg; renderGames(); }
};
const QAPPS = [["YouTube", "https://www.youtube.com"], ["Discord", "https://discord.com/app"], ["Google", "https://www.google.com", "<svg viewBox=\"0 0 48 48\"><g fill=\"none\" stroke-width=\"7\"><circle cx=\"24\" cy=\"24\" r=\"14\" stroke=\"#ea4335\" stroke-dasharray=\"28.1 88\" transform=\"rotate(200 24 24)\"/><circle cx=\"24\" cy=\"24\" r=\"14\" stroke=\"#fbbc05\" stroke-dasharray=\"17.1 88\" transform=\"rotate(130 24 24)\"/><circle cx=\"24\" cy=\"24\" r=\"14\" stroke=\"#34a853\" stroke-dasharray=\"17.1 88\" transform=\"rotate(60 24 24)\"/><circle cx=\"24\" cy=\"24\" r=\"14\" stroke=\"#4285f4\" stroke-dasharray=\"14.7 88\" transform=\"rotate(0 24 24)\"/></g><rect x=\"24\" y=\"20.500\" width=\"16.500\" height=\"7\" fill=\"#4285f4\"/></svg>"], ["Spotify", "https://open.spotify.com", "<svg viewBox=\"0 0 48 48\"><circle cx=\"24\" cy=\"24\" r=\"22\" fill=\"#1ed760\"/><g fill=\"none\" stroke=\"#000\" stroke-width=\"3.200\" stroke-linecap=\"round\"><path d=\"M12.500 19c7.500-2.200 16-1.600 23 2.500\"/><path d=\"M14 25.500c6.200-1.700 12.500-1.200 18 1.900\"/><path d=\"M15.500 31.500c5.200-1.200 10-.9 14.500 1.500\"/></g></svg>"], ["Instagram", "https://www.instagram.com"]];
const tileSvg = (n) => (TILES.find((t) => t[0] === n) || [])[2] || "";
$("#qapps").innerHTML = QAPPS.map(([n, u, svg]) => `<a data-u="${u}" title="${n}"><span class="lg">${svg || tileSvg(n)}</span></a>`).join("") + `<a data-view="links" title="More apps"><span class="plus">+</span></a>`;
$("#qapps").addEventListener("click", (e) => { const a = e.target.closest("a[data-u]"); if (a) openUrl(a.dataset.u); });
function renderLinks(cat) {
  const cats = ["All", ...new Set(LINKS.map((l) => l[2]))]; cat = cat || renderLinks.cat || "All"; renderLinks.cat = cat;
  $("#lCats").innerHTML = cats.map((c) => `<button class="${c === cat ? "on" : ""}" data-c="${c}">${c}</button>`).join("");
  $("#lGrid").innerHTML = LINKS.filter((l) => cat === "All" || l[2] === cat).map((l) => `<div class="gcard" data-u="${l[1]}"><div class="gart" style="background:linear-gradient(135deg,${l[3]},#0a0f12);font-size:34px;font-weight:700">${l[4]}</div><div class="gmeta"><b>${l[0]}</b><small>${l[2]}</small></div></div>`).join("");
}
$("#lCats").onclick = (e) => { const b = e.target.closest("button[data-c]"); if (b) renderLinks(b.dataset.c); };
$("#lGrid").onclick = (e) => { const c = e.target.closest("[data-u]"); if (c) openUrl(c.dataset.u); };

/* ---------- unified game library ---------- */
// jsDelivr logo failed: try the raw GitHub copy once, then leave the letter tile.
window.imgFail = (i) => { const m = i.src.match(/^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?\/(.*)$/); if (m) i.src = `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3] || "HEAD"}/${m[4]}`; else i.remove(); };
let GAMES = [], gcat = "All", gamePage = 1, playing = null, playingFrame = null;
const GAME_PAGE_SIZE = 60;
async function loadGames() {
  try {
    const r = await fetch("/api/games", { cache: "no-cache" });
    if (!r.ok) throw new Error("catalog HTTP " + r.status);
    const data = await r.json(); GAMES = (Array.isArray(data) ? data : []).filter((g) => !g.name.startsWith("[!]"));
    const rank = (g) => (g.image ? 0 : 2) + (/^[a-z]/i.test(g.name) ? 0 : 1); GAMES.sort((a, b) => rank(a) - rank(b));
    const good = (g) => (/jsdelivr|githubusercontent/.test(g.image || "") ? 0 : 1); GAMES.sort((a, b) => rank(a) - rank(b) || good(a) - good(b));
    const seen = new Set(); // same title twice: keep the copy with the most reliable logo
    GAMES = GAMES.filter((g) => { const k = g.name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "") || g.name; return !seen.has(k) && seen.add(k); }); for (const g of GAMES) g._s = (g.name + " " + (g.category || "") + " " + (g.description || "") + " " + (g.source || "")).toLowerCase();
  } catch (e) { GAMES = []; console.warn("[games] catalog load failed", e); }
}
/* ---------- Normal / Cloud toggle (saved on this device) ---------- */
// Cloud mode = the Achroma/Astra cloud library (catalog + proxied embed frame) from js/cloud.js
const cloudOn = () => store.get("cloudMode", false);
function renderCloud() { Cloud.render($("#gSearch").value); }
function applyMode() {
  const on = cloudOn();
  $$("#gMode button").forEach((b) => b.classList.toggle("on", (b.dataset.m === "cloud") === on));
  for (const s of ["#gCats", "#gGrid", "#gSort", ".game-library-foot"]) { const el = $(s); if (el) el.hidden = on; }
  $("#gCloud").hidden = !on; $("#gSearch").placeholder = on ? "Search cloud games…" : "Search games…";
  renderGames();
}
$("#gMode").onclick = (e) => { const b = e.target.closest("button[data-m]"); if (!b) return; store.set("cloudMode", b.dataset.m === "cloud"); gamePage = 1; applyMode(); };
const COLL = new Intl.Collator();
let catsFor = null, catList = [];
const favs = () => new Set(store.get("favs", [])), recents = () => store.get("recent", {});
const cover = (name) => {
  const h = hue(name), x = esc([...name.trim()][0] || "?");
  return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${h},85%,58%)"/><stop offset="1" stop-color="hsl(${(h + 70) % 360},80%,18%)"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><circle cx="320" cy="70" r="140" fill="#fff" opacity=".13"/><circle cx="50" cy="360" r="170" fill="#000" opacity=".2"/><text x="200" y="250" text-anchor="middle" font-family="system-ui,sans-serif" font-size="160" font-weight="800" fill="#fff">${x}</text></svg>`);
};
async function renderGames() {
  if (cloudOn()) return renderCloud();
  if (!GAMES.length) await loadGames();
  if (!GAMES.length) {
    $("#gCount").textContent = "";
    $("#gGrid").innerHTML = '<div class="gfail"><b>The game list didn’t load.</b><button class="btn" type="button" id="gRetry">Try again</button></div>';
    $("#gRetry").onclick = () => renderGames(); return;
  }
  if (catsFor !== GAMES) { catsFor = GAMES; catList = ["All", "Favorites", ...new Set(GAMES.map((g) => g.category || "Other"))]; }
  const cats = catList;
  if (!cats.includes(gcat)) gcat = "All";
  $("#gCats").innerHTML = cats.map((c) => `<button class="${c === gcat ? "on" : ""}" data-c="${esc(c)}">${esc(c.replace(" (links file)", ""))}</button>`).join("");
  const q = $("#gSearch").value.trim().toLowerCase(), f = favs(), r = recents(), sort = $("#gSort").value;
  let list = GAMES.filter((g) => (gcat === "All" || (gcat === "Favorites" ? f.has(g.id) : (g.category || "Other") === gcat)) && (!q || (g._s || "").includes(q)));
  if (sort !== "az" && sort !== "") list.sort(sort === "za" ? (a, b) => COLL.compare(b.name, a.name) : sort === "recent" ? (a, b) => (r[b.id] || 0) - (r[a.id] || 0) : (a, b) => COLL.compare(a.name, b.name));
  const visible = list.slice(0, gamePage * GAME_PAGE_SIZE);
  $("#gCount").textContent = `${list.length.toLocaleString()} games · ${GAMES.length.toLocaleString()} total · ${f.size} favorites`;
  $("#gGrid").innerHTML = visible.length ? visible.map((g) => `<div class="gcard" data-id="${esc(g.id)}" data-from="${String(g.url).startsWith("/") ? "Hosted here" : "Outside site"}"><div class="gart"><i>${esc([...g.name.trim()][0] || "?")}</i>${g.image ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(g.image)}" alt="" onerror="imgFail(this)">` : `<img alt="" src="${cover(g.name)}">`}</div><div class="star ${f.has(g.id) ? "on" : ""}" data-fav="${esc(g.id)}" role="button" aria-label="Toggle favorite">★</div><div class="gmeta"><b>${esc(g.name)}</b><small>${esc(g.category || "Other")} · ${esc(g.source || "Mathhacks")}</small></div></div>`).join("") : `<div class="empty">No games found.</div>`;
  const more = $("#gMore"); if (more) { more.hidden = visible.length >= list.length; more.textContent = `Load more (${Math.max(0, list.length - visible.length).toLocaleString()} remaining)`; }
}
$("#gCats").onclick = (e) => { const b = e.target.closest("button[data-c]"); if (b) { gcat = b.dataset.c; gamePage = 1; renderGames(); } };
let searchTimer = 0;
$("#gSearch").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { gamePage = 1; renderGames(); }, 90); };
$("#gSort").onchange = () => { gamePage = 1; renderGames(); };
$("#gMore").onclick = () => { gamePage++; renderGames(); };
function toggleFav(id) { const f = favs(); f.has(id) ? f.delete(id) : f.add(id); store.set("favs", [...f]); }
$("#gGrid").onclick = (e) => {
  const star = e.target.closest("[data-fav]"); if (star) { e.stopPropagation(); toggleFav(star.dataset.fav); return renderGames(); }
  const card = e.target.closest("[data-id]"); if (card) play(card.dataset.id);
};
// A fresh iframe per launch: no stale proxy state, and closing a game really stops its audio.
function freshPlayerFrame() {
  const old = $("#pFrame"), f = document.createElement("iframe");
  f.id = "pFrame"; f.allow = "fullscreen; gamepad; autoplay; clipboard-read; clipboard-write"; f.setAttribute("referrerpolicy", "no-referrer");
  old.replaceWith(f); return f;
}
let playToken = 0;
function setLoadStage(stages, active, state) {
  const el = $("#pStages"); if (!el) return;
  el.innerHTML = stages.map((s, i) => {
    let cls = "";
    if (i < active) cls = "ok";
    else if (i === active) cls = state || "on";
    return `<span class="${cls}">${s}</span>`;
  }).join("");
}
function showLoad(title, msg) {
  const box = $("#pLoad"); if (!box) return;
  box.hidden = false;
  $("#pLoadTitle").textContent = title;
  $("#pLoadMsg").textContent = msg || "";
  const retry = $("#pRetry"); if (retry) retry.hidden = true;
}
function hideLoad() { const box = $("#pLoad"); if (box) box.hidden = true; }
// Decide by address, not only the catalog flag: these hosts send .html as plain text (raw source on screen).
const PLAIN_HOSTS = /^((cdn|fastly|gcore|testingcf)\.jsdelivr\.net|raw\.githubusercontent\.com|gn-math\.dev)$/i;
function needsFetch(g) {
  if (g.fetchGame) return true;
  try { const u = new URL(g.url, location.href); return PLAIN_HOSTS.test(u.hostname) && /\.html?$/i.test(u.pathname); } catch { return false; }
}
async function play(id) {
  const g = GAMES.find((x) => x.id === id); if (!g || !g.url) return;
  playing = g; const token = ++playToken;
  const r = recents(); r[id] = Date.now(); store.set("recent", r);
  $("#pName").textContent = g.name + " · loading…";
  $("#player").hidden = false;
  $("#pFav").textContent = favs().has(id) ? "★" : "☆";
  const frameEl = freshPlayerFrame(); frameEl.title = g.name; playingFrame = null;
  const watch = () => { // call just before giving the frame its address
    const slow = setTimeout(() => {
      if (token !== playToken) return;
      showLoad(g.name, "This is taking longer than usual. Try again, or click here to see the game anyway.");
      const b = $("#pRetry"); if (b) { b.hidden = false; b.onclick = (e) => { e.stopPropagation(); play(id); }; }
      $("#pLoad").onclick = hideLoad;
    }, 15000);
    frameEl.addEventListener("load", () => { clearTimeout(slow); if (token === playToken) hideLoad(); }, { once: true });
  };
  const stages = g.url.startsWith("/")
    ? ["Open local game"]
    : ["Connect Halo Engine", "Open proxied game"];
  showLoad(g.name, "Preparing…");
  setLoadStage(stages, 0, "on");
  // Plain-text hosts: load the server's text/html copy, otherwise the source code shows.
  if (needsFetch(g)) {
    setLoadStage(stages, 0, "ok");
    watch();
    frameEl.src = "/api/gameframe?url=" + encodeURIComponent(g.url);
    $("#pName").textContent = g.name;
    return;
  }
  // Local / bundled games: instant, no tunnel needed.
  if (g.url.startsWith("/")) {
    setLoadStage(stages, 0, "ok");
    watch();
    frameEl.src = g.url;
    $("#pName").textContent = g.name;
    return;
  }
  try {
    setLoadStage(stages, 0, "on");
    await Engine.start();
    if (token !== playToken) return;
    setLoadStage(stages, 0, "ok");
    setLoadStage(stages, 1, "on");
    // Engine.start already brings transport up; brief status surface
    if (Engine.status !== "ready") throw new Error("Proxy engine did not become ready");
    setLoadStage(stages, 1, "ok");
    setLoadStage(stages, 2, "on");
    playingFrame = Engine.createFrame(frameEl);
    installFrameAdBlock(frameEl);
    if (g.fetchGame) Engine.serveDocument(g.url, "/api/gameframe?url=" + encodeURIComponent(g.url));
    setLoadStage(stages, 2, "ok");
    setLoadStage(stages, 3, "on");
    watch();
    playingFrame.go(g.url);
    $("#pName").textContent = g.name + " · PROXY";
  } catch (e) {
    if (token !== playToken) return;
    setLoadStage(stages, stages.length - 1, "err");
    $("#pLoadTitle").textContent = "Could not start";
    $("#pLoadMsg").textContent = (e && e.message) || "Proxy connection error";
    $("#pName").textContent = g.name + " · proxy unavailable";
    const retry = $("#pRetry");
    if (retry) {
      retry.hidden = false;
      retry.onclick = () => play(id);
    }
    toast("Proxy could not start: " + ((e && e.message) || "connection error"));
  }
}
function closePlayer() {
  playToken++; $("#player").hidden = true; playingFrame = null;
  freshPlayerFrame(); // drops the old document (and its sound) immediately
  if (view === "games") renderGames();
}
$("#pClose").onclick = closePlayer;
$("#pFav").onclick = () => { if (!playing) return; toggleFav(playing.id); $("#pFav").textContent = favs().has(playing.id) ? "★" : "☆"; };
$("#pFull").onclick = () => $("#pFrame").requestFullscreen?.();

/* ---------- settings / cloak / panic ---------- */
const CLOAKS = { classroom: ["Home", "#1e8e3e", "C"], drive: ["My Drive - Google Drive", "#1a73e8", "D"], docs: ["Untitled document - Google Docs", "#4285f4", "D"], canvas: ["Dashboard", "#e72429", "C"], schoology: ["Home | Schoology", "#0077c8", "S"] };
const iconUri = (c, l) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='${c}'/><text x='16' y='23' font-size='19' font-family='Arial' font-weight='700' text-anchor='middle' fill='white'>${l}</text></svg>`);
function applyCloak() { const k = store.get("cloak", ""); const c = CLOAKS[k]; document.title = c ? c[0] : "Math Hacks"; if (c) $("#favicon").href = iconUri(c[1], c[2]); }
function loadSettings() {
  $("#sEngine").value = store.get("engine", "https://duckduckgo.com/?q=%s");
  $("#sWisp").value = localStorage.getItem("halo.engine") || ""; $("#sCloak").value = store.get("cloak", ""); $("#sPanicKey").value = store.get("pkey", "`"); $("#sPanicUrl").value = store.get("purl", "https://classroom.google.com");
  const w = $("#sWall"); w.innerHTML = Object.entries(WALLS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("") + (store.get("img", null) ? `<option value="custom">My picture</option>` : ""); w.value = store.get("wall", "obsidian");
  $("#sLow").checked = store.get("low", false); $("#sHat").checked = store.get("hat", new Date().getMonth() === 11);
  $("#sAdBlock").checked = store.get("adblock", true);
}
$("#sApply").onclick = async () => {
  store.set("engine", $("#sEngine").value); const w = $("#sWisp").value.trim(); w ? localStorage.setItem("halo.engine", w) : localStorage.removeItem("halo.engine");
  toast("Halo backend setting saved");
};
$("#sCloak").onchange = (e) => { store.set("cloak", e.target.value); applyCloak(); };
$("#sPanicKey").onchange = (e) => store.set("pkey", e.target.value || "`"); $("#sPanicUrl").onchange = (e) => store.set("purl", e.target.value);
$("#sAdBlock").onchange = (e) => {
  store.set("adblock", e.target.checked);
  const frames = [...tabs.map(t => t.iframe), $("#cinemaFrame")].filter(Boolean);
  for (const frame of frames) {
    try {
      const doc = frame.contentDocument;
      doc?.documentElement?.classList.toggle("mh-adblock-enabled", e.target.checked);
      if (e.target.checked) doc?.querySelectorAll?.('[id^="google_ads"],[data-ad-slot],[data-ad-client],iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],iframe[src*="adnxs.com"],iframe[src*="taboola.com"]').forEach(el => el.remove());
    } catch {}
  }
  toast(e.target.checked ? "Ad blocker enabled" : "Ad blocker disabled");
};
$("#sWall").onchange = (e) => { store.set("wall", e.target.value); applyLook(); }; $("#sLow").onchange = (e) => { store.set("low", e.target.checked); applyLook(); }; $("#sHat").onchange = (e) => { store.set("hat", e.target.checked); applyLook(); };
$("#sClear").onclick = () => { if (confirm("Reset all halo data on this device?")) { Object.keys(localStorage).filter((k) => k.startsWith("halo.")).forEach((k) => localStorage.removeItem(k)); location.reload(); } };
const pick = () => $("#file").click(); $("#cUpload").onclick = pick; $("#sUpload").onclick = pick; $("#cWall").onclick = () => show("settings");
$("#cLow").onclick = () => { store.set("low", !store.get("low", false)); applyLook(); };
$("#file").onchange = (e) => {
  const f = e.target.files[0]; if (!f) return; const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { let s = Math.min(1, 3840 / img.width); const c = document.createElement("canvas"); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    let data = c.toDataURL("image/jpeg", .9);
    if (data.length > 4e6) { s = Math.min(1, 2560 / img.width); c.width = img.width * s; c.height = img.height * s; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); data = c.toDataURL("image/jpeg", .85); }
    store.set("img", data); store.set("wall", "custom"); applyLook(); toast("Wallpaper set"); URL.revokeObjectURL(url); }; img.src = url;
};
$("#cBlank").onclick = () => { const w = window.open("about:blank", "_blank"); if (!w) return toast("Allow pop-ups to use about:blank"); w.document.write(`<!DOCTYPE html><title>${esc(document.title)}</title><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style><iframe src="${location.href}"></iframe>`); w.document.close(); };
addEventListener("keydown", (e) => { const t = e.target; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable) return; if (e.key === store.get("pkey", "`")) location.replace(store.get("purl", "https://classroom.google.com")); });

/* ---------- online counter ---------- */
const uid = store.get("uid", null) || (() => { const v = Math.random().toString(36).slice(2); store.set("uid", v); return v; })();
const ping = () => fetch("/api/online?id=" + uid).then((r) => r.json()).then((d) => { $("#uc").textContent = d.count; const u2 = $("#uc2"); if (u2) u2.textContent = d.count; }).catch(() => {});
ping(); setInterval(ping, 20000);

const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }; // also used by cloud.js

/* ---------- collapse sidebar + shortcuts ---------- */
const setCollapsed = (c) => { document.body.classList.toggle("collapsed", c); store.set("collapsed", c); };
setCollapsed(store.get("collapsed", false));
$("#collapse").onclick = () => setCollapsed(!document.body.classList.contains("collapsed"));
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#player").hidden) return $("#pClose").click();
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
  if (((e.ctrlKey || e.metaKey) && e.key === "k") || (e.key === "/" && !typing)) { e.preventDefault(); show("home"); $("#q").focus(); }
});


/* ---------- HALO Diagnostics Center ---------- */
async function collectDiagnostics() {
  const report = {
    client_time: new Date().toISOString(),
    origin: location.origin,
    online: navigator.onLine,
    engine_status: Engine.status,
    engine_kind: Engine.kind || null,
    transport_pref: localStorage.getItem("halo.transport") || "libcurl",
    wisp_pref: localStorage.getItem("halo.engine") || null,
    sw_controller: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
    sw_scopes: [],
    healthz_ms: null,
    healthz_ok: false,
    server: null,
    tabs_open: (typeof tabs !== "undefined" ? tabs.length : 0),
    ua: navigator.userAgent.slice(0, 140),
  };
  if (navigator.serviceWorker) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      report.sw_scopes = regs.map((r) => r.scope);
    } catch (e) { report.sw_error = String(e.message || e); }
  }
  try {
    const t0 = performance.now();
    const hr = await fetch("/healthz", { cache: "no-store" });
    report.healthz_ms = Math.round(performance.now() - t0);
    report.healthz_ok = hr.ok;
  } catch (e) { report.healthz_error = String(e.message || e); }
  try {
    const r = await fetch("/api/diagnostics", { cache: "no-store" });
    report.server = await r.json();
  } catch (e) { report.server_error = String(e.message || e); }
  return report;
}

function renderDiagnostics(report) {
  const out = $("#diagOut"); if (out) out.textContent = JSON.stringify(report, null, 2);
  const cards = $("#diagCards");
  if (!cards) return;
  const engOk = report.engine_status === "ready";
  const swOk = report.sw_controller;
  const healthOk = report.healthz_ok;
  const srv = report.server || {};
  const mem = (srv.memory && srv.memory.rss_mb) != null ? srv.memory.rss_mb + " MB" : "—";
  const up = srv.uptime_seconds != null ? Math.floor(srv.uptime_seconds / 60) + " min" : "—";
  cards.innerHTML = `
    <div class="card"><h3>Proxy Engine</h3>
      <div class="diag-stat ${engOk ? "ok" : (report.engine_status === "idle" ? "warn" : "bad")}">${esc(report.engine_status || "unknown")}</div>
      <div class="diag-meta">Transport: ${esc(report.engine_kind || report.transport_pref || "—")}</div>
    </div>
    <div class="card"><h3>Service Worker</h3>
      <div class="diag-stat ${swOk ? "ok" : "warn"}">${swOk ? "Active" : "No controller"}</div>
      <div class="diag-meta">${report.sw_scopes.length ? esc(report.sw_scopes.join(", ")) : "No registrations"}</div>
    </div>
    <div class="card"><h3>Server Health</h3>
      <div class="diag-stat ${healthOk ? "ok" : "bad"}">${healthOk ? (report.healthz_ms + " ms") : "Unreachable"}</div>
      <div class="diag-meta">Uptime ${esc(String(up))} · RSS ${esc(String(mem))} · v${esc(srv.version || "?")}</div>
    </div>
    <div class="card"><h3>Features</h3>
      <div class="diag-meta">Cinema: ${srv.features && srv.features.cinema ? "yes" : "—"}</div>
      <div class="diag-meta">AI configured: ${srv.features && srv.features.ai_configured ? "yes" : "no"}</div>
      <div class="diag-meta">Behind Cloudflare: ${srv.features && srv.features.behind_cloudflare ? "yes" : "no"}</div>
      <div class="diag-meta">Open proxy tabs: ${report.tabs_open}</div>
    </div>
    <div class="card"><h3>Client</h3>
      <div class="diag-meta">Online: ${report.online ? "yes" : "no"}</div>
      <div class="diag-meta">${esc(report.ua)}</div>
    </div>`;
  const raw = $("#diagRaw");
  if (raw) raw.textContent = JSON.stringify(report, null, 2);
}

async function runDiagnostics() {
  const out = $("#diagOut"); if (out) out.textContent = "Running…";
  const cards = $("#diagCards");
  if (cards) cards.innerHTML = `<div class="card"><h3>Collecting…</h3><p class="muted">Querying engine, service worker and server</p></div>`;
  try {
    const report = await collectDiagnostics();
    renderDiagnostics(report);
  } catch (e) {
    if (cards) cards.innerHTML = `<div class="card"><h3>Diagnostics failed</h3><p class="muted">${esc(e.message || String(e))}</p></div>`;
  }
}

document.getElementById("diagRefresh")?.addEventListener("click", runDiagnostics);
document.getElementById("diagCopy")?.addEventListener("click", () => {
  const t = $("#diagRaw")?.textContent || "";
  navigator.clipboard?.writeText(t).then(() => toast("Report copied")).catch(() => toast("Copy failed"));
});
// Keep settings card button working if still present
document.getElementById("sDiag")?.addEventListener("click", runDiagnostics);
document.getElementById("sDiagCopy")?.addEventListener("click", () => {
  const t = $("#diagRaw")?.textContent || $("#diagOut")?.textContent || "";
  navigator.clipboard?.writeText(t).then(() => toast("Report copied")).catch(() => toast("Copy failed"));
});

if (["nature", null].includes(store.get("wall", null))) store.set("wall", "obsidian"); applyLook(); applyCloak(); show("home");
// Library folders (/library/<game>/) link here with #play=<game id>.
loadGames().then(() => { const m = /^#play=([A-Za-z0-9_.-]{1,80})$/.exec(location.hash); if (m && GAMES.some((g) => g.id === m[1])) { show("games"); play(m[1]); } });

$("#sTest").onclick = () => {
  const out = $("#sTestOut"), base = ($("#sWisp").value.trim() || location.origin).replace(/^http/, "ws").replace(/\/$/, "");
  const url = base + "/wisp/", t0 = performance.now(); let ws, done = false;
  const fin = (msg) => { if (done) return; done = true; out.textContent = msg; try { ws.close(); } catch {} };
  out.textContent = "Testing " + url + "…";
  try { ws = new WebSocket(url); } catch { return fin("That address isn't valid."); }
  ws.onopen = () => fin("Connected in " + Math.round(performance.now() - t0) + " ms");
  ws.onerror = () => fin("Couldn't connect. Check the address and that the server allows WebSockets.");
  setTimeout(() => fin("No response after 6 seconds."), 6000);
};
/* ---------- Wisp ping pill: time a real WebSocket handshake to the tunnel ---------- */
function wispPingOld() {
  const t0 = performance.now(); let done = false, ws;
  try { ws = new WebSocket(Engine.wispUrl()); } catch { return; }
  const fin = (ok) => { if (done) return; done = true; try { ws.close(); } catch {}
    const ms = Math.round(performance.now() - t0), el = $("#wms"), d = $("#wdot"); if (!el || !d) return;
    el.textContent = ok ? ms + "ms" : "offline"; d.className = "dot " + (ok ? "ok" : "err");
    const badge = $("#engine"); badge.classList.toggle("status-ready", ok); badge.classList.toggle("status-error", !ok); };
  ws.onopen = () => fin(true); ws.onerror = () => fin(false); setTimeout(() => fin(false), 6000);
}
wispPing(); setInterval(() => { if (!document.hidden) wispPing(); }, 60000);

// The proxy is served by this server now (no Wisp), so the status badge times a plain request.
async function wispPing() { const t = performance.now(); let ok = false; try { ok = (await fetch((localStorage.getItem("halo.engine") || "") + "/healthz", { cache: "no-store" })).ok; } catch {} $("#wms").textContent = ok ? Math.round(performance.now() - t) + " ms" : "offline"; $("#wdot").style.background = ok ? "#dadadb" : "#666669"; }
wispPing();

/* ---------- storefront: featured banner + shelves above the grid ---------- */
(() => {
  const PICKS = ["Slope", "Retro Bowl", "1v1.LOL", "Cookie Clicker", "Geometry Dash", "Subway Surfers", "Drift Hunters", "Run 3", "Moto X3M", "Basketball Stars", "A Dance of Fire and Ice", "Getaway Shootout", "Tunnel Rush", "Smash Karts", "Paper.io 2", "2048"];
  const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const box = document.createElement("div"); box.id = "gStore"; $("#gCats").before(box);
  const card = (g) => `<button class="sc" data-id="${esc(g.id)}"><i>${esc([...g.name][0] || "?")}</i>${g.image ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(g.image)}" alt="" onerror="imgFail(this)">` : ""}<b>${esc(g.name)}</b></button>`;
  const shelf = (title, list) => (list.length ? `<h3>${title}</h3><div class="shelf">${list.map(card).join("")}</div>` : "");
  let hero = null;
  function draw() {
    box.hidden = cloudOn() || !!$("#gSearch").value.trim() || gcat !== "All";
    if (box.hidden || !GAMES.length) return;
    const byName = new Map(); for (const g of GAMES) { const good = (u) => /jsdelivr|githubusercontent/.test(u || ""), k = key(g.name); if (g.image && (!byName.has(k) || (good(g.image) && !good(byName.get(k).image)))) byName.set(k, g); }
    const popular = PICKS.map((n) => byName.get(key(n))).filter(Boolean);
    const shown = popular.filter((g) => /jsdelivr|githubusercontent/.test(g.image)); const pool = shown.length ? shown : popular; hero ||= pool[Math.floor(Math.random() * pool.length)];
    const r = recents(), f = favs();
    box.innerHTML = (hero ? `<div class="feat"><img class="bgart" src="${esc(hero.image)}" alt="" referrerpolicy="no-referrer" onerror="imgFail(this)"><img class="art" src="${esc(hero.image)}" alt="" referrerpolicy="no-referrer" onerror="imgFail(this)"><div><h4>${esc(hero.name)}</h4><p>${esc((hero.category || "Game").replace(" (links file)", ""))}</p><button data-id="${esc(hero.id)}">▶ Play</button></div></div>` : "")
      + shelf("Jump back in", GAMES.filter((g) => r[g.id]).sort((a, b) => r[b.id] - r[a.id]).slice(0, 14))
      + shelf("Your favorites", GAMES.filter((g) => f.has(g.id)).slice(0, 14))
      + shelf("Popular picks", popular) + "<h3>All games</h3>";
  }
  box.onclick = (e) => { const b = e.target.closest("[data-id]"); if (b) play(b.dataset.id); };
  const base = renderGames;
  renderGames = async function () { await base(); draw(); };
})();
