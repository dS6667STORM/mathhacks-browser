/* Math Hacks: pages, open websites and settings. The front page itself is js/home.js, the proxy js/engine.js, chat js/chat.js. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = {
  get: (k, d) => { try { const v = localStorage.getItem("halo." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("halo." + k, JSON.stringify(v)); } catch {} },
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2600); }

/* ---------- pages ---------- */
// Pages that are whole apps of their own load the first time they are opened. The third part is what they can be asked to do.
const APPS = { games: ["#gameFrame", "/play/?site", "Games"], ai: ["#aiFrame", "/ai/", "AIPage"], music: ["#musicFrame", "/music.html"], tv: ["#tvFrame", "/tv/"], cloud: ["#cloudFrame", "/cloud/"], manga: ["#mangaFrame", "/manga/index.html"] };
let view = "home", active = "home"; // active: "home", or the id of the open website in front
function show(v, cat) {
  if (v === "links") v = "apps"; if (v === "search") { show("home"); return $("#q").focus(); } if (v === "diag") { show("settings"); $("#healthCard").scrollIntoView(); return runDiagnostics(); } if (!$("#v-" + v)) v = "home";
  const was = view; view = v; active = "home"; document.body.dataset.page = v; document.body.classList.remove("browsing", "playing", "peek");
  $$(".view").forEach((e) => (e.hidden = e.id !== "v-" + v)); $$("#frames iframe").forEach((f) => f.classList.remove("on")); if (APPS[v]) inFrame(v); if (v === "apps") renderApps(cat); if (v === "settings") loadSettings();
  if (v === "chat") window.Chat?.open(); else window.Chat?.close(); $("#q").value = ""; renderTabs(); dispatchEvent(new CustomEvent("page", { detail: { page: v, was } }));
}
document.addEventListener("click", (e) => { const a = e.target.closest("[data-view]"); if (a) show(a.dataset.view, a.dataset.cat); });
// Opens an app and, once it has loaded, runs fn with what it can do.
function inFrame(name, fn) { const [id, src, api] = APPS[name], f = $(id), go = () => fn?.(f.contentWindow[api]); if (f.dataset.on && api && f.contentWindow[api]) return go(); if (fn) f.addEventListener("load", go, { once: true }); if (!f.dataset.on) { f.dataset.on = 1; f.src = src; } }
function play(id) { show("games"); inFrame("games", (g) => g.open("play/" + id)); }
// The games page tells when a game starts, so the dock can get out of its way.
window.siteMode = (playing) => { document.body.classList.toggle("playing", !!playing && view === "games"); document.body.classList.remove("peek"); };

/* ---------- open websites ---------- */
const tabs = []; let tid = 0;
const normalize = (raw) => {
  raw = String(raw || "").trim(); if (!raw) return null; if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return raw;
  if (/^[^\s]+\.[a-z]{2,}(:\d+)?([\/?#].*)?$/i.test(raw) || /^localhost(:\d+)?/.test(raw)) return "https://" + raw;
  return store.get("search", "https://www.bing.com/search?q=%s").replace("%s", encodeURIComponent(raw));
};
const isAddress = (raw) => { const u = normalize(raw); return !!u && !u.startsWith(store.get("search", "https://www.bing.com/search?q=%s").split("%s")[0]); };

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

const busy = (on) => $("#lead").classList.toggle("on", on);
async function openUrl(raw, opts = {}) {
  const url = normalize(raw); if (!url) return; busy(true);
  try { await Engine.start(); } catch (e) { busy(false); return toast("Halo didn't start. Reload the page and try again."); }
  const iframe = document.createElement("iframe"); iframe.allow = "fullscreen; autoplay; clipboard-write; encrypted-media; gamepad; publickey-credentials-get *; storage-access";
  iframe.setAttribute("referrerpolicy", "no-referrer"); // our own address is not the page that asked
  const ready = Engine.take(url); if (ready) ready.setAttribute("referrerpolicy", "no-referrer"); else $("#frames").appendChild(iframe);
  const shown = ready || iframe, frame = Engine.createFrame(shown); installFrameAdBlock(shown); shown.addEventListener("load", () => busy(false), { once: true }); setTimeout(busy, 2600, false);
  const t = { id: ++tid, url, title: Engine.state(shown)?.title || new URL(url).hostname.replace(/^www\./, ""), iframe: shown, frame };
  tabs.push(t); if (!ready) frame.go(url); activate(t.id); t.timer = setInterval(() => pollTab(t), 800);
}
// What the search bar does with its text: the page in front goes there, otherwise a new one opens.
function goTo(raw) { const t = tabs.find((x) => x.id === active), u = normalize(raw); if (!u) return; if (t) { t.url = u; t.frame.go(u); $("#q").blur(); } else openUrl(u); }
Engine.hear?.((m, f) => { const t = tabs.find((x) => x.iframe === f); if (!t) return; if (m.__pd === "open") return openUrl(String(m.url || "")); if (m.__pd === "signin") return googleSignIn(t.url); if (m.__pd !== "key" && m.__pd !== "down") pollTab(t); });
// Google only accepts sign-ins on a site's own address, so the site itself is offered in a normal tab.
function googleSignIn(url) { if (confirm("Google only accepts sign-ins on a site's own address, so its button can't work in here.\n\nOpen " + new URL(url).hostname + " in a normal tab?")) window.open(url, "_blank", "noopener"); }
// The engine reads which site the page in front shows, for requests that don't say which page they came from.
function tellSite(t) { try { document.cookie = "__pd_last=" + encodeURIComponent(new URL(t.url).origin) + "; path=/; samesite=lax"; } catch {} }
function pollTab(t) {
  if (document.hidden) return; if (active !== t.id && (t.skip = ((t.skip || 0) + 1) % 5)) return; // pages behind: every 5th time
  const i = Engine.inspect(t.frame); let dirty = false;
  if (i.url && i.url !== t.url) { t.url = i.url; dirty = true; if (active === t.id) { if (document.activeElement !== $("#q")) $("#q").value = t.url; tellSite(t); } }
  if (i.title && i.title !== t.title) { t.title = i.title; dirty = true; } if (dirty) renderTabs();
}
function activate(id) {
  const t = tabs.find((x) => x.id === id); if (!t) return show("home"); active = id; window.Chat?.close();
  $$(".view").forEach((e) => (e.hidden = true)); document.body.classList.add("browsing"); document.body.classList.remove("playing", "stuck"); document.body.dataset.page = "web";
  tabs.forEach((x) => x.iframe.classList.toggle("on", x === t)); $("#q").value = t.url; $("#q").blur(); tellSite(t); renderTabs(); dispatchEvent(new CustomEvent("page", { detail: { page: "web" } }));
}
function closeTab(id) {
  const i = tabs.findIndex((x) => x.id === id); if (i < 0) return; const [t] = tabs.splice(i, 1); clearInterval(t.timer); t.iframe.src = "about:blank"; t.iframe.remove();
  if (active === id) tabs.length ? activate(tabs[Math.max(0, i - 1)].id) : show("home"); else renderTabs();
}
const glyph = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, X = "M6 6l12 12M18 6L6 18", GLOBE = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", PLUS = "M12 5v14M5 12h14";
const siteIcon = (u) => { try { return "/p/https/" + new URL(u).host + "/favicon.ico"; } catch { return ""; } };
function renderTabs() {
  const box = $("#tabs"), on = tabs.length > 0 && document.body.classList.contains("browsing"); box.hidden = !on; document.body.classList.toggle("tabbed", on); $("#toTabs").hidden = !tabs.length; $("#tabCount").textContent = tabs.length;
  box.replaceChildren(...tabs.map((t) => {
    const d = document.createElement("div"); d.className = "tab" + (active === t.id ? " on" : ""); d.setAttribute("role", "tab"); d.setAttribute("aria-selected", active === t.id); d.tabIndex = 0; d.title = t.title; d.innerHTML = `<img src="${esc(siteIcon(t.url))}" alt=""><span>${esc(t.title)}</span><button type="button" aria-label="Close ${esc(t.title)}">${glyph(X)}</button>`;
    d.querySelector("img").onerror = (e) => { e.target.outerHTML = glyph(GLOBE); }; d.onclick = (e) => (e.target.closest("button") ? closeTab(t.id) : activate(t.id)); d.onauxclick = (e) => { if (e.button === 1) closeTab(t.id); }; d.onkeydown = (e) => { if (e.key === "Enter") activate(t.id); }; return d;
  }), Object.assign(document.createElement("button"), { type: "button", className: "tab plus", title: "New page", innerHTML: glyph(PLUS), onclick: () => { show("home"); $("#q").focus(); } }));
}
$("#toTabs").onclick = () => tabs.length && activate((tabs.find((t) => t.id === active) || tabs[tabs.length - 1]).id);
const front = () => tabs.find((x) => x.id === active);
$("#tbBack").onclick = () => front()?.frame.back(); $("#tbFwd").onclick = () => front()?.frame.forward(); $("#tbReload").onclick = () => front()?.frame.reload(); $("#tbFull").onclick = () => front()?.iframe.requestFullscreen?.();
// A head start: pointing at a site loads its page, typing an address opens the connection.
{
  let rest = 0, typing = 0; const aim = (e) => { const el = e.target.closest?.("[data-u]"), url = el && normalize(el.dataset.u); if (!url) return; Engine.preload(url); if (e.type === "pointerover") rest = setTimeout(() => Engine.warm(url, $("#frames"), { allow: "fullscreen; autoplay; clipboard-write; encrypted-media; gamepad" }), 110); };
  document.addEventListener("pointerover", (e) => { clearTimeout(rest); if (e.pointerType === "mouse") rest = setTimeout(aim, 60, e); }, { passive: true }); document.addEventListener("pointerdown", aim, { passive: true }); document.addEventListener("focusin", aim);
  $("#q").addEventListener("focus", () => { if (/duckduckgo/.test(store.get("search", ""))) Engine.warmSearch(); }); $("#q").addEventListener("input", (e) => { clearTimeout(typing); typing = setTimeout(() => { const url = normalize(e.target.value); if (url) Engine.preconnect(url); }, 250); });
}
Engine.onStatus((s, d) => { if (s === "error") toast("Halo: " + (d && d.message)); });
Engine.start().catch(() => {}); // ready before the first click

/* ---------- apps ---------- */
const LOGO = {
  YouTube: '<svg viewBox="0 0 24 24"><rect x="1.500" y="5" width="21" height="14.500" rx="4.200" fill="#fff"/><path d="m10 9 5.500 3.250L10 15.500z" fill="#ff0033"/></svg>', Roblox: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M6 2l16 4-4 16L2 18zm5 8-1 3 3 1 1-3z"/></svg>', Spotify: '<svg viewBox="0 0 24 24"><path d="M5 9q7-2.300 14 1.200M6 13q6-1.600 11.500 1.200M7 16.600q4.600-1 8.800 1" fill="none" stroke="#062b12" stroke-width="2" stroke-linecap="round"/></svg>',
  Twitch: '<svg viewBox="0 0 24 24"><path d="M4.500 3h16v11l-4.500 4.500h-4L9 21.500v-3H4.500zM11.500 7.500v5m4.500-5v5" fill="none" stroke="#fff" stroke-width="2.200"/></svg>', TikTok: '<svg viewBox="0 0 48 48"><g fill="none" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"><path id="n" d="M27 10v19.5a6 6 0 1 1-6-6" stroke="#25f4ee" transform="translate(-1.6,-1.2)"/><path d="M27 10c.8 5 4 8 9 8.4" stroke="#25f4ee" transform="translate(-1.6,-1.2)"/><path d="M27 10v19.5a6 6 0 1 1-6-6" stroke="#fe2c55" transform="translate(1.6,1.2)"/><path d="M27 10c.8 5 4 8 9 8.4" stroke="#fe2c55" transform="translate(1.6,1.2)"/><path d="M27 10v19.5a6 6 0 1 1-6-6" stroke="#fff"/><path d="M27 10c.8 5 4 8 9 8.4" stroke="#fff"/></g></svg>', Google: '<svg viewBox="0 0 48 48"><g fill="none" stroke-width="7"><circle cx="24" cy="24" r="14" stroke="#ea4335" stroke-dasharray="28.1 88" transform="rotate(200 24 24)"/><circle cx="24" cy="24" r="14" stroke="#fbbc05" stroke-dasharray="17.1 88" transform="rotate(130 24 24)"/><circle cx="24" cy="24" r="14" stroke="#34a853" stroke-dasharray="17.1 88" transform="rotate(60 24 24)"/><circle cx="24" cy="24" r="14" stroke="#4285f4" stroke-dasharray="14.7 88" transform="rotate(0 24 24)"/></g><rect x="24" y="20.500" width="16.500" height="7" fill="#4285f4"/></svg>',
  GitHub: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2a10 10 0 0 0-3.200 19.500c.5.1.7-.2.7-.5v-1.700c-2.800.6-3.400-1.300-3.400-1.300-.5-1.200-1.100-1.500-1.100-1.500-.9-.6.1-.6.1-.6 1 .1 1.500 1 1.500 1 .9 1.500 2.300 1.100 2.900.8.100-.6.400-1.100.600-1.300-2.200-.300-4.600-1.100-4.600-5 0-1.100.400-2 1-2.700-.1-.3-.4-1.300.1-2.700 0 0 .8-.3 2.700 1a9.400 9.400 0 0 1 5 0c1.900-1.300 2.700-1 2.700-1 .5 1.400.2 2.400.1 2.700.6.700 1 1.600 1 2.700 0 3.900-2.400 4.700-4.600 5 .4.300.7.900.7 1.900V21c0 .300.200.600.700.500A10 10 0 0 0 12 2z"/></svg>',
  Discord: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M19.300 5.300A17 17 0 0 0 15 4l-.6 1.200a16 16 0 0 0-4.800 0L9 4a17 17 0 0 0-4.300 1.300C2 9.300 1.300 13.200 1.600 17A17 17 0 0 0 6.900 19.700l1.100-1.800a11 11 0 0 1-1.700-.8l.4-.3a12 12 0 0 0 10.600 0l.4.300a11 11 0 0 1-1.700.8l1.100 1.800a17 17 0 0 0 5.300-2.700c.4-4.400-.8-8.200-3.100-11.700zM8.500 14.700c-1 0-1.900-1-1.900-2.100s.8-2.100 1.900-2.100 1.900 1 1.900 2.100-.8 2.100-1.900 2.100zm7 0c-1 0-1.900-1-1.900-2.100s.8-2.100 1.900-2.100 1.900 1 1.900 2.100-.8 2.100-1.900 2.100z"/></svg>',
};
const SITES = [["YouTube", "https://www.youtube.com", "Watch", "#ff0033"], ["TikTok", "https://www.tiktok.com", "Watch", "#111318"], ["Roblox", "https://www.roblox.com", "Play", "#2b57ff"], ["Spotify", "https://open.spotify.com", "Listen", "#1ed760"], ["Twitch", "https://www.twitch.tv", "Watch", "#8b45ff"], ["Discord", "https://discord.com/app", "Talk", "#5865f2"], ["Google", "https://www.google.com", "Tools", "#ffffff"], ["GitHub", "https://github.com", "Tools", "#24292f"], ["Netflix", "https://www.netflix.com", "Watch", "#c40812", "N"], ["Disney+", "https://www.disneyplus.com", "Watch", "#1240ab", "D+"], ["Hulu", "https://www.hulu.com", "Watch", "#13a55c", "hulu"], ["GeForce Now", "https://play.geforcenow.com", "Play", "#5c9a00", "G"], ["ChatGPT", "https://chatgpt.com", "AI", "#0f8f72", "G"], ["Claude", "https://claude.ai", "AI", "#d2704c", "C"], ["Gemini", "https://gemini.google.com", "AI", "#3f6df0", "✦"], ["Perplexity", "https://www.perplexity.ai", "AI", "#1c7d89", "P"], ["Reddit", "https://www.reddit.com", "Talk", "#ff4500", "r/"], ["X", "https://x.com", "Talk", "#15171c", "X"], ["Instagram", "https://www.instagram.com", "Talk", "#d62e7c", "Ig"], ["SoundCloud", "https://soundcloud.com", "Listen", "#ff5500", "S"], ["Apple Music", "https://music.apple.com", "Listen", "#fa2d48", "♫"], ["Wikipedia", "https://www.wikipedia.org", "Tools", "#4a4f5c", "W"], ["Desmos", "https://www.desmos.com/calculator", "Tools", "#2e8f4d", "∑"], ["Khan Academy", "https://www.khanacademy.org", "Tools", "#12a37a", "K"], ["Scratch", "https://scratch.mit.edu", "Play", "#e8871e", "S"]];
const mark = (s) => LOGO[s[0]] || esc(s[4] || s[0][0]);
function renderApps(cat = "All") {
  const cats = ["All", ...new Set(SITES.map((s) => s[2]))]; $("#lCats").innerHTML = cats.map((c) => `<button type="button" class="${c === cat ? "on" : ""}" data-c="${c}">${c}</button>`).join("");
  $("#lGrid").innerHTML = SITES.filter((s) => cat === "All" || s[2] === cat).map((s) => `<button type="button" class="site" data-u="${s[1]}" style="--c:${s[3]}"><i>${mark(s)}</i><span><b>${esc(s[0])}</b><small>${s[2]}</small></span></button>`).join("");
}
$("#lCats").onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) renderApps(b.dataset.c); }; $("#lGrid").onclick = (e) => { const c = e.target.closest("[data-u]"); if (c) openUrl(c.dataset.u); };

/* ---------- the games list ---------- */
let GAMES = [], HALO = false;
const via = (u) => (HALO && /^https:\/\//.test(u || "") ? "/p/" + u.replace("://", "/") : u || ""); // pictures come through this site's own engine
window.imgFail = (i) => { const m = /cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?\/(.*)$/.exec(i.src); if (m && !i.dataset.again) { i.dataset.again = 1; i.src = via(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3] || "HEAD"}/${m[4]}`); } else i.dispatchEvent(new Event("gone", { bubbles: true })); };
const recents = () => store.get("recent", {});
async function loadGames() { try { const r = await fetch("/api/games", { cache: "no-cache" }); if (!r.ok) throw new Error("HTTP " + r.status); HALO = r.headers.get("x-halo") === "1"; GAMES = await r.json(); } catch (e) { GAMES = []; console.warn("[games] the list didn't load", e); } }

/* ---------- settings ---------- */
const CLOAKS = { classroom: ["Home", "#1e8e3e", "C"], drive: ["My Drive - Google Drive", "#1a73e8", "D"], docs: ["Untitled document - Google Docs", "#4285f4", "D"], canvas: ["Dashboard", "#e72429", "C"], schoology: ["Home | Schoology", "#0077c8", "S"] };
const iconUri = (c, l) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='${c}'/><text x='16' y='23' font-size='19' font-family='Arial' font-weight='700' text-anchor='middle' fill='white'>${l}</text></svg>`);
function applyCloak() { const k = store.get("cloak", ""); const c = CLOAKS[k]; document.title = c ? c[0] : "Math Hacks"; if (c) $("#favicon").href = iconUri(c[1], c[2]); }
function applyLook() { document.body.classList.toggle("low", store.get("low", false)); document.body.classList.toggle("nohat", !store.get("hat", new Date().getMonth() === 11)); }
function loadSettings() {
  $("#sEngine").value = store.get("search", "https://www.bing.com/search?q=%s"); $("#sWisp").value = localStorage.getItem("halo.engine") || ""; $("#sCloak").value = store.get("cloak", ""); $("#sPanicKey").value = store.get("pkey", "`"); $("#sPanicUrl").value = store.get("purl", "https://classroom.google.com");
  $("#sLow").checked = store.get("low", false); $("#sHat").checked = store.get("hat", new Date().getMonth() === 11); $("#sAdBlock").checked = store.get("adblock", true);
}
$("#sEngine").onchange = (e) => store.set("search", e.target.value); $("#sCloak").onchange = (e) => { store.set("cloak", e.target.value); applyCloak(); }; $("#sPanicKey").onchange = (e) => store.set("pkey", e.target.value || "`"); $("#sPanicUrl").onchange = (e) => store.set("purl", e.target.value);
$("#sLow").onchange = (e) => { store.set("low", e.target.checked); applyLook(); }; $("#sHat").onchange = (e) => { store.set("hat", e.target.checked); applyLook(); };
$("#sApply").onclick = () => { const w = $("#sWisp").value.trim(); w ? localStorage.setItem("halo.engine", w) : localStorage.removeItem("halo.engine"); toast("Saved. Reload the page to use it."); };
$("#sAdBlock").onchange = (e) => { store.set("adblock", e.target.checked); for (const t of tabs) try { t.iframe.contentDocument?.documentElement?.classList.toggle("mh-adblock-enabled", e.target.checked); } catch {} toast(e.target.checked ? "Ads and trackers are blocked" : "Ads are allowed"); };
$("#sClear").onclick = () => { if (confirm("Forget your apps, tabs, favorites and settings on this device?")) { Object.keys(localStorage).filter((k) => k.startsWith("halo.") || k === "lm-apps").forEach((k) => localStorage.removeItem(k)); location.reload(); } };
$("#cBlank").onclick = () => { const w = window.open("about:blank", "_blank"); if (!w) return toast("Allow pop-ups to use this"); w.document.write(`<!DOCTYPE html><title>${esc(document.title)}</title><style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style><iframe src="${location.href}"></iframe>`); w.document.close(); };
addEventListener("keydown", (e) => { const t = e.target; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable) return; if (e.key === store.get("pkey", "`")) { Engine.leaving = true; location.replace(store.get("purl", "https://classroom.google.com")); } });

/* ---------- who is here ---------- */
const uid = store.get("uid", null) || (() => { const v = Math.random().toString(36).slice(2); store.set("uid", v); return v; })();
const ping = () => fetch("/api/online?id=" + uid).then((r) => r.json()).then((d) => { $("#uc").textContent = d.count + (d.count === 1 ? " person here" : " people here"); dispatchEvent(new CustomEvent("people", { detail: d.count })); }).catch(() => {});
ping(); setInterval(ping, 20000);

/* ---------- checks ---------- */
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
async function runDiagnostics() { const out = $("#diagOut"); out.hidden = false; out.textContent = "Checking"; try { out.textContent = JSON.stringify(await collectDiagnostics(), null, 2); $("#sDiagCopy").hidden = false; } catch (e) { out.textContent = "The check didn't finish: " + (e.message || e); } }
$("#sDiag").onclick = runDiagnostics; $("#sDiagCopy").onclick = () => navigator.clipboard?.writeText($("#diagOut").textContent).then(() => toast("Report copied")).catch(() => toast("Couldn't copy it"));
$("#sTest").onclick = async () => { const out = $("#sTestOut"), base = ($("#sWisp").value.trim() || location.origin).replace(/\/$/, ""), t = performance.now(); out.textContent = "Testing"; try { const r = await fetch(base + "/healthz", { cache: "no-store", signal: AbortSignal.timeout(6000) }); out.textContent = r.ok ? `It answers, in ${Math.round(performance.now() - t)} ms.` : "It answered with an error (" + r.status + ")."; } catch { out.textContent = "No answer. Check the address."; } };
async function speed() { const t = performance.now(); let ok = false; try { ok = (await fetch((localStorage.getItem("halo.engine") || "") + "/healthz", { cache: "no-store" })).ok; } catch {} $("#wms").textContent = ok ? Math.round(performance.now() - t) + " ms" : "Offline"; }
speed(); setInterval(() => { if (!document.hidden) speed(); }, 60000);

/* ---------- start ---------- */
applyLook(); applyCloak();
// Inside a desktop window: /?embed=1#app=chat
if (/[?&]embed=1\b/.test(location.search) && window.top !== window) { document.body.classList.add("embed"); const m = /^#app=(games|ai|chat|links|settings|music|diag)$/.exec(location.hash); if (m) addEventListener("DOMContentLoaded", () => show(m[1])); }
// Library folders (/library/<game>/) link here with #play=<game id>.
loadGames().then(() => { dispatchEvent(new Event("games-ready")); const m = /^#play=([A-Za-z0-9_.-]{1,80})$/.exec(location.hash); if (m) play(m[1]); });
