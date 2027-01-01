/* Math Hacks: pages, open websites and settings. The front page itself is js/home.js, the proxy js/engine.js, chat js/chat.js. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = {
  get: (k, d) => { try { const v = localStorage.getItem("halo." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("halo." + k, JSON.stringify(v)); return true; } catch { return false; } },
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// toast("Saved") or toast("Tab closed", { text: "Undo", fn })
function toast(msg, act) { const t = $("#toast"); t.replaceChildren(msg); if (act) t.append(Object.assign(document.createElement("button"), { type: "button", textContent: act.text, onclick: () => { t.classList.remove("on"); act.fn(); } })); t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), act ? 6000 : 2600); }
const make = (tag, props = {}, ...kids) => { const { data, aria, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data) e.dataset[k] = data[k]; for (const k in aria) e.setAttribute("aria-" + k, aria[k]); e.append(...kids.flat().filter((k) => k != null && k !== false)); return e; };
const glyph = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, draw = (d) => { const t = document.createElement("template"); t.innerHTML = glyph(d); return t.content.firstChild; };
const X = "M6 6l12 12M18 6L6 18", GLOBE = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", PLUS = "M12 5v14M5 12h14", AGAIN = "M20 11a8 8 0 1 0-2 6M20 5v6h-6", STAR = "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z";

/* ---------- pages ---------- */
// Pages that are whole apps of their own load the first time they are opened. The third part is what they can be asked to do.
const APPS = { games: ["#gameFrame", "/play/?site", "Games"], ai: ["#aiFrame", "/ai/", "AIPage"], music: ["#musicFrame", "/music.html"], tv: ["#tvFrame", "/tv/"], cloud: ["#cloudFrame", "/cloud/"], manga: ["#mangaFrame", "/manga/index.html"], cinema: ["#cinemaFrame", "/cinema/"], cherry: ["#cherryFrame", "/cherry/"] };
let view = "home", active = "home"; // active: "home", or the id of the open website in front
function show(v, cat) {
  if (v === "links") v = "apps"; if (v === "search") { show("home"); return $("#q").focus(); } if (v === "diag") { show("settings"); $("#healthCard").scrollIntoView(); return runDiagnostics(); } if (!$("#v-" + v)) v = "home";
  const was = view; view = v; active = "home"; document.body.dataset.page = v; document.body.classList.remove("browsing", "playing", "peek", "whole"); closeMenu();
  $$(".view").forEach((e) => (e.hidden = e.id !== "v-" + v)); for (const t of tabs) t.iframe?.classList.remove("on"); cover(null); note(null); if (APPS[v]) inFrame(v); if (v === "apps") renderApps(cat); if (v === "library") Library.draw(cat); if (v === "settings") loadSettings();
  if (v === "chat") window.Chat?.open(); else window.Chat?.close(); $("#q").value = ""; renderTabs(); saveTabs(); dispatchEvent(new CustomEvent("page", { detail: { page: v, was } }));
}
document.addEventListener("click", (e) => { const a = e.target.closest("[data-view]"); if (a) show(a.dataset.view, a.dataset.cat); });
// Opens an app and, once it has loaded, runs fn with what it can do. Until then its place says it is loading, and if it
// doesn't come, that it didn't, with a way to try again.
function inFrame(name, fn) {
  const [id, src, api] = APPS[name], f = $(id), box = f.parentElement, go = () => fn?.(f.contentWindow[api]); if (f.dataset.on === "ready") { if (fn) api && f.contentWindow[api] ? go() : 0; return; } if (fn) (f._then ||= []).push(fn); if (f.dataset.on) return;
  let slow = 0, eye = 0; const wait = $(".wait", box) || box.appendChild(make("div", { className: "wait" })), title = f.title;
  const load = () => { f.dataset.on = "loading"; wait.hidden = false; wait.setAttribute("role", "status"); wait.replaceChildren(make("i", { className: "spin" }), make("b", { textContent: "Opening " + title })); clearTimeout(slow); slow = setTimeout(() => failed(title + " is taking a long time."), 25000); f.src = src; clearInterval(eye); eye = setInterval(look, 150); };
  // Ready is when it can be used, not when its last picture has come.
  const look = () => { try { const d = f.contentDocument; if (d.URL === "about:blank" || d.readyState === "loading" || !d.body.childElementCount || BAD.test(d.title) || (api && !f.contentWindow[api])) return; done(); } catch {} }, BAD = /^(4|5)\d\d |^(Error|Not found)$/;
  const done = () => { clearTimeout(slow); clearInterval(eye); f.dataset.on = "ready"; wait.hidden = true; for (const g of f._then?.splice(0) || []) g(f.contentWindow[api]); };
  const failed = (text) => { clearTimeout(slow); clearInterval(eye); f.dataset.on = "loading"; wait.hidden = false; wait.replaceChildren(make("b", { textContent: text }), make("p", { textContent: navigator.onLine ? "It may be a slow connection, or this server is busy." : "You're offline. Connect to the internet and try again." }), make("button", { type: "button", className: "btn", textContent: "Try again", onclick: load })); };
  f.onload = () => { if (!f.getAttribute("src") || f.dataset.on === "ready") return; let ok = false; try { ok = !!f.contentDocument?.body?.childElementCount && !BAD.test(f.contentDocument.title); } catch {} ok ? done() : failed(title + " didn't open."); }; load();
}
function play(id) { show("games"); inFrame("games", (g) => g.open("play/" + id)); }
// The games page tells when a game starts, so the dock can get out of its way.
window.siteMode = (playing) => { document.body.classList.toggle("playing", !!playing && view === "games"); document.body.classList.remove("peek"); };

/* ---------- addresses ---------- */
const SEARCH = "https://www.bing.com/search?q=%s", searchUrl = () => { const s = store.get("search", SEARCH); return typeof s === "string" && /^https?:\/\/.+%s/.test(s) ? s : SEARCH; };
// An address, or a search for the words. Only web pages: "javascript:" and the like are searched for, never run.
const normalize = (raw) => {
  raw = String(raw || "").trim(); if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) try { return new URL(raw).href; } catch { return searchUrl().replace("%s", encodeURIComponent(raw)); }
  if (/^[^\s\/?#@]+\.[a-z]{2,}(:\d+)?([\/?#].*)?$/i.test(raw) || /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(:\d+)?([\/?#].*)?$/.test(raw)) try { return new URL("https://" + raw).href; } catch {}
  return searchUrl().replace("%s", encodeURIComponent(raw));
};
const isAddress = (raw) => { const u = normalize(raw); return !!u && !u.startsWith(searchUrl().split("%s")[0]); };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return String(u); } };

/* ---------- bookmarks and history (the desktop's browser uses the same lists) ---------- */
const Library = (() => {
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { toast("This browser has no room left to save that"); } };
  const past = () => { const l = read("mh_browser_history", []); return Array.isArray(l) ? l.filter((p) => p && /^https?:/.test(p.u || "")) : []; }, marks = () => { const l = read("mh_browser_marks", null); return Array.isArray(l) ? l.filter((m) => Array.isArray(m) && /^https?:/.test(m[1] || "")) : []; };
  let tab = "marks", late = 0;
  function visit(u, title) { if (!/^https?:/.test(u || "") || store.get("nohistory", false)) return; clearTimeout(late); late = setTimeout(() => write("mh_browser_history", [{ u, t: String(title || hostOf(u)).slice(0, 200), at: Date.now() }, ...past().filter((p) => p.u !== u)].slice(0, 400)), 500); }
  const has = (u) => marks().some((m) => m[1] === u);
  function toggle(u, title) { const l = marks(), on = l.some((m) => m[1] === u); write("mh_browser_marks", on ? l.filter((m) => m[1] !== u) : [...l, [String(title || hostOf(u)).slice(0, 60), u]]); return !on; }
  const row = (u, title, sub, off) => { const pic = siteIcon(u); return make("div", { className: "item" }, make("button", { type: "button", className: "open", data: { u }, onclick: () => openUrl(u) }, pic, make("span", {}, make("b", { textContent: title }), make("small", { textContent: sub }))), make("button", { type: "button", className: "off", aria: { label: "Remove " + title }, onclick: () => { off(); paint(); } }, draw(X))); };
  function paint() {
    const q = $("#libFind").value.trim().toLowerCase(), hit = (a, b) => !q || (a + " " + b).toLowerCase().includes(q), box = $("#libList"), empty = (t, s) => make("div", { className: "none" }, make("b", { textContent: t }), make("p", { textContent: s })); $$("#libTabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === tab)); $("#libClear").hidden = tab !== "past" || !past().length;
    if (tab === "marks") { const l = marks().filter((m) => hit(m[0], m[1])); return box.replaceChildren(...(l.length ? l.map((m) => row(m[1], m[0], hostOf(m[1]), () => write("mh_browser_marks", marks().filter((x) => x[1] !== m[1])))) : [q ? empty("Nothing found", "Try another word.") : empty("No bookmarks yet", "Open a website and press the star next to its address.")])); }
    const l = past().filter((p) => hit(p.t, p.u)), out = []; let day = ""; for (const p of l.slice(0, 300)) { const d = new Date(p.at).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }); if (d !== day) out.push(make("h3", { textContent: (day = d) })); out.push(row(p.u, p.t, hostOf(p.u) + ", " + new Date(p.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), () => write("mh_browser_history", past().filter((x) => x.u !== p.u)))); }
    box.replaceChildren(...(out.length ? out : [q ? empty("Nothing found", "Try another word.") : empty("No history yet", "Websites you open are listed here. The list stays on this device.")]));
  }
  $("#libFind").oninput = paint; $("#libTabs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; paint(); } }; $("#libClear").onclick = () => { if (confirm("Clear the whole history on this device?")) { write("mh_browser_history", []); paint(); } };
  return { visit, has, toggle, past, marks, draw(which) { if (which) tab = which; $("#libFind").value = ""; paint(); } };
})();

/* ---------- open websites ---------- */
const tabs = [], gone = []; let tid = 0;
const FRAME = "fullscreen; autoplay; clipboard-read; clipboard-write; encrypted-media; gamepad; picture-in-picture; publickey-credentials-get *; storage-access";
const front = () => tabs.find((x) => x.id === active);
// How many websites stay loaded. The ones used longest ago sleep and load again when you come back: a tablet closes the
// whole page when it runs out of memory.
const LIVE = matchMedia("(pointer:coarse)").matches || (navigator.deviceMemory || 8) <= 4 ? 3 : 9;
const AD_HOST_SUFFIXES = [
  "doubleclick.net","googlesyndication.com","googleadservices.com","googletagservices.com",
  "adservice.google.com","adnxs.com","adsrvr.org","taboola.com","outbrain.com","criteo.com",
  "exoclick.com","popads.net","popcash.net","adsterra.com","propellerads.com","zedo.com",
  "rubiconproject.com","openx.net","pubmatic.com","casalemedia.com","sharethrough.com",
  "scorecardresearch.com","hotjar.com","mixpanel.com","segment.io","analytics.google.com",
  "googletagmanager.com","quantserve.com","adform.net","smartadserver.com","trafficjunky.net"
];
// Halo leaves ads out on the server. Pages from the other engines get this instead.
function installFrameAdBlock(iframe) {
  iframe.addEventListener("load", () => {
    if (Engine.id === "halo" || !store.get("adblock", true)) return;
    try {
      const w = iframe.contentWindow, d = iframe.contentDocument; if (!d?.documentElement || w.__mhAds) return; w.__mhAds = true;
      const bad = (raw) => { try { const h = new URL(String(raw), w.location.href).hostname.toLowerCase(); return AD_HOST_SUFFIXES.some((s) => h === s || h.endsWith("." + s)); } catch { return false; } }, hide = '[id^="google_ads"],[data-ad-slot],[data-ad-client],iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],iframe[src*="adnxs.com"],iframe[src*="taboola.com"]';
      const s = d.createElement("style"); s.textContent = hide + "{display:none!important}"; (d.head || d.documentElement).append(s);
      const go = (n) => { if (n.nodeType !== 1) return; if (n.matches(hide) || (/^(SCRIPT|IFRAME)$/.test(n.tagName) && bad(n.src))) n.remove(); }, eye = new w.MutationObserver((l) => { for (const r of l) for (const n of r.addedNodes) go(n); }); eye.observe(d.documentElement, { childList: true, subtree: true }); w.addEventListener("pagehide", () => eye.disconnect(), { once: true });
    } catch {}
  });
}
const busy = (on) => $("#lead").classList.toggle("on", !!on);
let keepT = 0; const saveTabs = () => { clearTimeout(keepT); keepT = setTimeout(() => { store.set("tabs", tabs.slice(-30).map((t) => [t.url, t.title])); try { sessionStorage.setItem("halo.front", active === "home" ? "" : String(tabs.findIndex((t) => t.id === active))); } catch {} }, 250); };
const newTab = (url, title) => { const t = { id: ++tid, url, title: title || hostOf(url), iframe: null, frame: null, asleep: true, busy: false, used: Date.now(), zoom: 1 }; tabs.push(t); return t; };
// Gives a page its frame: the one that was already loading while you pointed at the link, or a new one.
function dress(t, ready) { const f = ready || make("iframe", { allow: FRAME }); f.setAttribute("referrerpolicy", "no-referrer"); f.title = "Website"; t.iframe = f; t.frame = Engine.createFrame(f); t.asleep = false; if (!ready) $("#frames").append(f); installFrameAdBlock(f); f.addEventListener("load", () => { if (t.iframe === f && Engine.id !== "halo") { settle(t); read(t); } }); setZoom(t, t.zoom); }
const settle = (t) => { clearTimeout(t.slowT); t.busy = t.slow = false; if (t.id === active) { busy(false); buttons(t); cover(t); } renderTabs(); };
// A video in YouTube's own player, through this site, when YouTube's pages turn this server away. It is a page like any other.
function film(t, url, src) {
  drop(t); t.url = url; t.film = true; t.asleep = t.busy = t.slow = t.fresh = false; t.error = null; const f = t.iframe = make("iframe", { src, title: "YouTube", allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", allowFullscreen: true }); f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin"); $("#frames").append(f); Engine.filmFails(f, () => { if (t.iframe === f) f.src = Engine.playerOf(url); }); Library.visit(url, t.title);
  Engine.nameOf(url).then((n) => { if (n && t.iframe === f) { t.title = n; Library.visit(url, n); renderTabs(); saveTabs(); } }); if (t.id === active) { f.classList.add("on"); $("#q").value = url; busy(false); buttons(t); cover(t); note(null); } renderTabs(); saveTabs(); if (!film.said) { film.said = true; toast("YouTube turns this server away, so videos use its own player"); }
}
function load(t, url, sure) {
  if (!sure && Engine.videoOf(url) && Engine.status !== "ready") { if (t.waits === url) return; t.waits = t.url = url; t.asleep = false; return void Engine.start().catch(() => {}).then(() => { t.waits = ""; if (tabs.includes(t) && t.url === url) load(t, url, true); }); } const src = Engine.filmOf(url); if (src) return film(t, url, src); if (t.film) { drop(t); t.film = false; }
  if (!t.iframe) dress(t); t.url = url; t.error = null; t.busy = true; t.slow = false; t.fresh = !Engine.state(t.iframe); t.help?.(); t.help = null; clearTimeout(t.slowT); t.slowT = setTimeout(() => { if (!t.busy) return; t.slow = true; if (t.id === active) note({ text: "This page is taking a long time.", button: "Stop", fn: () => halt(t), more: "Keep waiting" }); }, 15000);
  if (t.id === active) { busy(true); $("#q").value = url; buttons(t); cover(t); note(null); } t.frame.go(url); renderTabs(); saveTabs();
}
const halt = (t) => { t.frame?.stop(); if (t.fresh) t.error = { title: "Stopped", detail: "The page hadn't started to show yet." }; settle(t); note(null); };
function openUrl(raw, opts = {}) {
  const url = normalize(raw); if (!url) return; const ready = Engine.filmOf(url) ? null : Engine.take(url), t = newTab(url); if (ready) { dress(t, ready); const s = Engine.state(ready); t.title = s?.title || t.title; t.busy = !s?.ready; }
  if (opts.behind) { if (!ready) t.asleep = true; renderTabs(); saveTabs(); toast("Opened behind this page"); return t; } activate(t.id); if (!ready && !t.iframe) load(t, url); else if (ready) { settle(t); arrived(t); } return t;
}
// What the search bar does with its text: the page in front goes there, otherwise a new one opens.
function goTo(raw) { const t = front(), u = normalize(raw); if (!u) return; if (t) { load(t, u); $("#q").blur(); } else openUrl(u); }
function arrived(t) { Library.visit(t.url, t.title); t.help?.(); const src = Engine.filmOf(t.url); if (src) return film(t, t.url, src); t.last = t.url;
  t.help = Engine.help(t.url, t.iframe, (h) => (h.film ? film(t, t.url, h.film) : t.id === active) && !h.film && note({ text: h.text, button: h.button, fn: () => load(t, h.url), more: "Not now" })); }
Engine.hear((m, f) => {
  if (m.__pd === "open") return void openUrl(String(m.url || "")); const t = tabs.find((x) => x.iframe === f); if (!t || t.film) return;
  if (m.__pd === "signin") return googleSignIn(t.url); if (m.__pd === "loading") { t.busy = true; clearTimeout(t.slowT); t.slowT = setTimeout(settle, 20000, t); if (t.id === active) { busy(true); buttons(t); } return renderTabs(); }
  if (m.__pd === "error") { if (m.engine) t.error = { title: m.title, detail: m.detail, engine: true }; t.fresh = false; t.title = m.engine ? t.title : String(m.title || t.title).slice(0, 80); return settle(t); }
  if (/^(ready|nav|title)$/.test(m.__pd)) { const was = t.url; read(t); t.fresh = false; if (m.__pd === "ready") settle(t); else if (t.id === active) { cover(t); buttons(t); } if (m.__pd !== "title" || t.url !== was) arrived(t); }
});
// Google only accepts sign-ins on a site's own address, so the site itself is offered in a normal tab.
function googleSignIn(url) { note({ text: "Google only accepts sign-ins on a site's own address, so its button can't work in here.", button: "Open " + hostOf(url) + " in a normal tab", fn: () => window.open(url, "_blank", "noopener"), more: "Stay here" }); }
// The engine reads which site the page in front shows, for requests that don't say which page they came from.
function tellSite(t) { try { document.cookie = "__pd_last=" + encodeURIComponent(new URL(t.url).origin) + "; path=/; samesite=lax" + (location.protocol === "https:" ? "; secure" : ""); } catch {} }
function read(t) {
  if (!t.frame) return; const i = Engine.inspect(t.frame); let dirty = false; if (i.url && i.url !== t.url) { t.url = i.url; dirty = true; if (active === t.id) { if (document.activeElement !== $("#q")) $("#q").value = t.url; tellSite(t); } }
  if (i.title && i.title !== t.title) { t.title = i.title; dirty = true; } if (dirty) { renderTabs(); saveTabs(); if (t.id === active) buttons(t); }
}
// Halo's pages report by themselves. The other engines are asked now and then.
setInterval(() => { if (document.hidden) return; const t = front(); if (!t) return; if (Engine.id !== "halo" || !Engine.view) read(t); if (!t.busy) return; const file = Engine.download(); if (!file) return; toast("Downloading " + file); note(null); if (t.fresh) { t.fresh = false; t.error = { title: "Downloading " + file, detail: "It goes to your computer's downloads." }; } settle(t); }, 500);
function activate(id) {
  const t = tabs.find((x) => x.id === id); if (!t) return show("home"); active = id; t.used = Date.now(); window.Chat?.close(); closeMenu(); note(null);
  $$(".view").forEach((e) => (e.hidden = true)); document.body.classList.add("browsing"); document.body.classList.remove("playing", "stuck", "whole"); document.body.dataset.page = "web"; if (t.asleep) load(t, t.url);
  tabs.forEach((x) => x.iframe?.classList.toggle("on", x === t)); $("#q").value = t.url; $("#q").blur(); tellSite(t); busy(t.busy); buttons(t); cover(t); renderTabs(); saveTabs(); rest(); dispatchEvent(new CustomEvent("page", { detail: { page: "web" } }));
}
// Puts the websites used longest ago to sleep, except ones that are playing something.
function rest(most = LIVE) {
  const awake = tabs.filter((t) => t.iframe && !t.film && t.id !== active).sort((a, b) => a.used - b.used); let over = awake.length + 1 - most;
  for (const t of awake) { if (over-- <= 0) break; const f = t.iframe, id = "rest" + t.id + Date.now(), nap = () => { un(); if (t.iframe !== f || t.id === active) return; sleep(t); }, un = Engine.hear((m, g) => { if (g === f && m.id === id) { un(); clearTimeout(w); if (!m.sound) nap(); } }), w = setTimeout(nap, 700); Engine.tell(f, "look", { id }); }
}
const drop = (t) => { clearTimeout(t.slowT); t.help?.(); t.help = null; if (t.iframe) { t.iframe.src = "about:blank"; t.iframe.remove(); } t.iframe = t.frame = null; t.busy = t.slow = false; };
function sleep(t) { drop(t); t.asleep = true; renderTabs(); }
document.addEventListener("visibilitychange", () => { if (document.hidden && LIVE < 5) rest(2); });
function closeTab(id) {
  const i = tabs.findIndex((x) => x.id === id); if (i < 0) return; const [t] = tabs.splice(i, 1); drop(t); gone.push([t.url, t.title, i]); if (gone.length > 20) gone.shift();
  if (active === id) tabs.length ? activate(tabs[Math.min(i, tabs.length - 1)].id) : show("home"); else { renderTabs(); saveTabs(); } toast("Page closed", { text: "Undo", fn: reopen });
}
function reopen() { const g = gone.pop(); if (!g) return toast("Nothing to bring back"); const t = newTab(g[0], g[1]); tabs.splice(tabs.indexOf(t), 1); tabs.splice(Math.min(g[2], tabs.length), 0, t); activate(t.id); }
function closeAll() { const all = tabs.splice(0); all.forEach((t, i) => { drop(t); gone.push([t.url, t.title, i]); }); show("home"); if (all.length) toast(all.length + (all.length === 1 ? " page closed" : " pages closed")); }

/* ---------- what stands in the place of a page: loading, asleep, didn't open ---------- */
function cover(t) {
  const c = $("#cover"); c.replaceChildren(); c.className = ""; c.hidden = true; if (!t || t.id !== active) return; const say = (cls, ...k) => { c.hidden = false; c.className = cls; c.append(...k.filter(Boolean)); }, btn = (text, fn, ghost) => make("button", { type: "button", className: "btn" + (ghost ? " ghost" : ""), textContent: text, onclick: fn });
  if (t.error) return say("bad", make("b", { textContent: t.error.title }), make("p", { textContent: t.error.detail || "" }), make("div", {}, btn("Try again", () => { t.error = null; if (t.asleep || !t.iframe) dress(t); (Engine.status === "off" ? Engine.restart() : Promise.resolve()).catch(() => {}); load(t, t.url); }), t.error.engine && btn("Check the connection", () => { show("settings"); $("#healthCard").scrollIntoView(); }, true)));
  if (t.busy && t.fresh) say("load", make("i", { className: "spin" }), make("b", { textContent: "Opening " + hostOf(t.url) }));
}
// A line under the bar: note({ text, button, fn, more }), note(null) takes it away.
function note(n) { const b = $("#note"); b.replaceChildren(); b.hidden = !n; document.body.classList.toggle("noted", !!n); if (!n) return; b.append(make("span", { textContent: n.text }), make("button", { type: "button", className: "yes", textContent: n.button, onclick: () => { note(null); n.fn(); } }), make("button", { type: "button", textContent: n.more || "Close", onclick: () => note(null) })); }

/* ---------- the bar ---------- */
const siteIcon = (u) => { const i = make("img", { className: "fav", alt: "", loading: "lazy", decoding: "async" }), h = hostOf(u); i.onerror = () => { siteIcon.none.add(h); i.replaceWith(draw(GLOBE)); }; if (siteIcon.none.has(h) || !/^https?:/.test(u)) return draw(GLOBE); try { i.src = "/p/https/" + new URL(u).host + "/favicon.ico"; } catch { return draw(GLOBE); } return i; }; siteIcon.none = new Set();
function buttons(t) { const s = t?.iframe && Engine.state(t.iframe); $("#tbBack").disabled = s?.back === false; $("#tbFwd").disabled = s?.forward === false; const r = $("#tbReload"), n = t?.busy ? "Stop" : "Reload"; if (r.title !== n) { r.title = n; r.setAttribute("aria-label", n); r.replaceChildren(draw(t?.busy ? X : AGAIN)); } const on = !!t && Library.has(t.url); $("#tbStar").setAttribute("aria-pressed", on); $("#tbStar").title = on ? "Remove this bookmark" : "Bookmark this page"; }
function renderTabs() {
  const box = $("#tabs"), on = tabs.length > 0 && document.body.classList.contains("browsing"); box.hidden = !on; document.body.classList.toggle("tabbed", on); $("#toTabs").hidden = !tabs.length; $("#tabCount").textContent = tabs.length; $("#toTabs").title = tabs.length + (tabs.length === 1 ? " open page" : " open pages");
  const list = tabs.map((t) => {
    if (!t.node) { t.node = make("div", { className: "tab", tabIndex: 0, data: { id: t.id }, onclick: (e) => (e.target.closest("button") ? closeTab(t.id) : activate(t.id)), onauxclick: (e) => { if (e.button === 1) closeTab(t.id); }, oncontextmenu: (e) => { e.preventDefault(); openMenu(e.currentTarget, tabMenu(t)); } }); t.node.setAttribute("role", "tab"); }
    const sig = [t.title, hostOf(t.url), t.busy, t.asleep].join("|"); if (t.sig !== sig) { t.sig = sig; t.node.title = t.title + (t.asleep ? "\nAsleep. It loads again when you open it." : ""); t.node.classList.toggle("nap", t.asleep); t.node.replaceChildren(t.busy ? make("i", { className: "spin" }) : siteIcon(t.url), make("span", { textContent: t.title }), make("button", { type: "button", tabIndex: -1, aria: { label: "Close " + t.title } }, draw(X))); }
    const sel = active === t.id; t.node.classList.toggle("on", sel); t.node.setAttribute("aria-selected", sel); t.node.tabIndex = sel ? 0 : -1; return t.node;
  }); renderTabs.plus ||= make("button", { type: "button", className: "tab plus", title: "New page (Alt+T)", aria: { label: "New page" }, onclick: newPage }, draw(PLUS)); list.push(renderTabs.plus);
  if (list.length !== box.children.length || list.some((n, i) => box.children[i] !== n)) box.replaceChildren(...list); if (on) front()?.node?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
$("#tabs").addEventListener("keydown", (e) => { const n = e.target.closest(".tab[data-id]"), i = tabs.findIndex((t) => t.node === n); if (i < 0) return; const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (to !== undefined && tabs[to]) { e.preventDefault(); tabs[to].node.focus(); } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(tabs[i].id); } else if (e.key === "Delete") { e.preventDefault(); closeTab(tabs[i].id); } });
const newPage = () => { show("home"); $("#q").focus(); };
const openTabs = () => { if (!tabs.length) return; if (innerWidth <= 720) return openMenu($("#toTabs"), [...tabs.map((t) => [t.title, () => activate(t.id), hostOf(t.url)]), null, ["New page", newPage], ["Close every page", closeAll]]); activate((front() || [...tabs].sort((a, b) => b.used - a.used)[0]).id); };
$("#toTabs").onclick = (e) => { e.stopPropagation(); openTabs(); };
$("#tbBack").onclick = () => { const t = front(); t?.film ? load(t, t.last || "https://www.youtube.com/") : t?.frame?.back(); }; $("#tbFwd").onclick = () => front()?.frame?.forward();
$("#tbReload").onclick = () => { const t = front(); if (!t) return; if (t.busy) return halt(t); if (t.error || !t.iframe || !Engine.state(t.iframe)) return load(t, t.url); t.frame.reload(); };
$("#tbStar").onclick = () => { const t = front(); if (!t) return; const on = Library.toggle(t.url, t.title); buttons(t); toast(on ? "Bookmarked" : "Bookmark removed"); };
const setZoom = (t, z) => { t.zoom = Math.max(.5, Math.min(2.5, Math.round(z * 10) / 10)); const f = t.iframe; if (!f) return; const k = t.zoom; f.style.transformOrigin = "0 0"; f.style.scale = k === 1 ? "" : k; f.style.setProperty("--z", k); };
const copy = (text, done) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(done), () => toast("Couldn't copy it"));
// Phones have no fullscreen for a part of a page: there everything around the website steps aside instead.
function whole() { const t = front(); if (!t?.iframe) return; const f = $("#cover iframe") || t.iframe, go = f.requestFullscreen || f.webkitRequestFullscreen, near = () => { document.body.classList.add("whole"); note(null); }; if (!go) return near(); try { Promise.resolve(go.call(f)).catch(near); } catch { near(); } }
$("#tbFull").onclick = whole; $("#unwhole").onclick = () => document.body.classList.remove("whole");

/* ---------- menus ---------- */
// openMenu(button, [["Name", fn, "right side"], null for a line, ...])
function openMenu(by, items) {
  const m = $("#menu"), again = !m.hidden && m._by === by; closeMenu(); if (again) return; m._by = by; m.replaceChildren(...items.filter((i) => i !== false).map((i) => (i ? make("button", { type: "button", onclick: () => { closeMenu(); i[1](); } }, make("span", { textContent: i[0] }), i[2] && make("small", { textContent: i[2] })) : make("hr")))); m.hidden = false; by.setAttribute("aria-expanded", "true");
  const r = by.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.right - w > 10 ? r.right - w : r.left)) + "px"; m.style.top = (r.bottom + 8 + h > innerHeight - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8) + "px"; m.querySelector("button")?.focus({ preventScroll: true });
}
function closeMenu(back) { const m = $("#menu"); if (m.hidden) return; m.hidden = true; m._by?.setAttribute("aria-expanded", "false"); if (back) m._by?.focus(); }
$("#menu").addEventListener("keydown", (e) => { const l = $$("#menu button"), i = l.indexOf(document.activeElement); if (e.key === "Escape") { e.stopPropagation(); closeMenu(true); } else if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); l[(i + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length].focus(); } });
addEventListener("pointerdown", (e) => { if (!e.target.closest?.("#menu") && !$("#menu")._by?.contains(e.target)) closeMenu(); }, true);
const tabMenu = (t) => [["Reload", () => { activate(t.id); $("#tbReload").click(); }], [Library.has(t.url) ? "Remove bookmark" : "Bookmark", () => { Library.toggle(t.url, t.title); if (front()) buttons(front()); }], ["Copy address", () => copy(t.url, "Address copied")], null, ["Close", () => closeTab(t.id)], tabs.length > 1 && ["Close the others", () => { for (const x of [...tabs]) if (x !== t) { tabs.splice(tabs.indexOf(x), 1); drop(x); gone.push([x.url, x.title, 0]); } activate(t.id); }], gone.length > 0 && ["Reopen closed page", reopen, "Alt+Shift+T"]];
$("#tbMore").onclick = () => { const t = front(); openMenu($("#tbMore"), [["New page", newPage, "Alt+T"], gone.length > 0 && ["Reopen closed page", reopen, "Alt+Shift+T"], null, ["Bookmarks", () => show("library", "marks")], ["History", () => show("library", "past")], t && null, t && ["Zoom in", () => setZoom(t, t.zoom + .1), Math.round(t.zoom * 100) + "%"], t && ["Zoom out", () => setZoom(t, t.zoom - .1)], t && t.zoom !== 1 && ["Actual size", () => setZoom(t, 1)], t && null, t && ["Fullscreen", whole], t && ["Copy address", () => copy(t.url, "Address copied")], t && ["Open in a normal tab", () => window.open(t.url, "_blank", "noopener")], null, ["Settings", () => show("settings")]]); };
// Shortcuts. They also work while a website has the keyboard: Halo passes on keys held with Alt.
addEventListener("keydown", (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || document.body.classList.contains("embed")) return; const k = e.code, t = front(), n = /^Digit([1-9])$/.exec(k);
  if (k === "KeyT") e.shiftKey ? reopen() : newPage(); else if (k === "KeyW" && t) closeTab(t.id); else if (k === "KeyR" && t) $("#tbReload").click(); else if (k === "KeyL") { if (!t) show("home"); $("#q").focus(); $("#q").select(); } else if (n && tabs[n[1] - 1]) activate(tabs[n[1] - 1].id); else return; e.preventDefault();
});
// A head start: pointing at a site loads its page, typing an address opens the connection.
{
  let rest = 0, typing = 0; const aim = (e) => { const el = e.target.closest?.("[data-u]"), url = el && normalize(el.dataset.u); if (!url) return; Engine.preload(url); if (e.type === "pointerover") rest = setTimeout(() => Engine.warm(url, $("#frames"), { allow: FRAME }), 110); };
  document.addEventListener("pointerover", (e) => { clearTimeout(rest); if (e.pointerType === "mouse") rest = setTimeout(aim, 60, e); }, { passive: true }); document.addEventListener("pointerdown", aim, { passive: true }); document.addEventListener("focusin", aim);
  $("#q").addEventListener("focus", () => { if (/duckduckgo/.test(store.get("search", ""))) Engine.warmSearch(); }); $("#q").addEventListener("input", (e) => { clearTimeout(typing); typing = setTimeout(() => { const url = normalize(e.target.value); if (url) Engine.preconnect(url); }, 250); });
}

/* ---------- apps ---------- */
const LOGO = {
  YouTube: '<svg viewBox="0 0 24 24"><rect x="1.500" y="5" width="21" height="14.500" rx="4.200" fill="#fff"/><path d="m10 9 5.500 3.250L10 15.500z" fill="#ff0033"/></svg>', Roblox: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M6 2l16 4-4 16L2 18zm5 8-1 3 3 1 1-3z"/></svg>', Spotify: '<svg viewBox="0 0 24 24"><path d="M5 9q7-2.300 14 1.200M6 13q6-1.600 11.500 1.200M7 16.600q4.600-1 8.800 1" fill="none" stroke="#062b12" stroke-width="2" stroke-linecap="round"/></svg>',
  Twitch: '<svg viewBox="0 0 24 24"><path d="M4.500 3h16v11l-4.500 4.500h-4L9 21.500v-3H4.500zM11.500 7.500v5m4.500-5v5" fill="none" stroke="#fff" stroke-width="2.200"/></svg>', TikTok: '<svg viewBox="0 0 48 48"><g fill="none" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"><path id="n" d="M27 10v19.5a6 6 0 1 1-6-6" stroke="#25f4ee" transform="translate(-1.6,-1.2)"/><path d="M27 10c.8 5 4 8 9 8.4" stroke="#25f4ee" transform="translate(-1.6,-1.2)"/><path d="M27 10v19.5a6 6 0 1 1-6-6" stroke="#fe2c55" transform="translate(1.6,1.2)"/><path d="M27 10c.8 5 4 8 9 8.4" stroke="#fe2c55" transform="translate(1.6,1.2)"/><path d="M27 10v19.5a6 6 0 1 1-6-6" stroke="#fff"/><path d="M27 10c.8 5 4 8 9 8.4" stroke="#fff"/></g></svg>', Google: '<svg viewBox="0 0 48 48"><g fill="none" stroke-width="7"><circle cx="24" cy="24" r="14" stroke="#ea4335" stroke-dasharray="28.1 88" transform="rotate(200 24 24)"/><circle cx="24" cy="24" r="14" stroke="#fbbc05" stroke-dasharray="17.1 88" transform="rotate(130 24 24)"/><circle cx="24" cy="24" r="14" stroke="#34a853" stroke-dasharray="17.1 88" transform="rotate(60 24 24)"/><circle cx="24" cy="24" r="14" stroke="#4285f4" stroke-dasharray="14.7 88" transform="rotate(0 24 24)"/></g><rect x="24" y="20.500" width="16.500" height="7" fill="#4285f4"/></svg>',
  GitHub: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 2a10 10 0 0 0-3.200 19.500c.5.1.7-.2.7-.5v-1.700c-2.800.6-3.400-1.300-3.400-1.300-.5-1.200-1.100-1.500-1.100-1.500-.9-.6.1-.6.1-.6 1 .1 1.500 1 1.500 1 .9 1.500 2.300 1.100 2.900.8.100-.6.400-1.100.600-1.300-2.200-.300-4.600-1.100-4.600-5 0-1.100.400-2 1-2.700-.1-.3-.4-1.300.1-2.700 0 0 .8-.3 2.700 1a9.400 9.400 0 0 1 5 0c1.900-1.300 2.700-1 2.700-1 .5 1.400.2 2.400.1 2.700.6.700 1 1.600 1 2.700 0 3.900-2.400 4.700-4.600 5 .4.300.7.900.7 1.900V21c0 .300.200.600.700.500A10 10 0 0 0 12 2z"/></svg>',
  Discord: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M19.300 5.300A17 17 0 0 0 15 4l-.6 1.200a16 16 0 0 0-4.800 0L9 4a17 17 0 0 0-4.300 1.300C2 9.300 1.300 13.200 1.600 17A17 17 0 0 0 6.900 19.700l1.100-1.800a11 11 0 0 1-1.700-.8l.4-.3a12 12 0 0 0 10.600 0l.4.300a11 11 0 0 1-1.700.8l1.100 1.800a17 17 0 0 0 5.300-2.700c.4-4.400-.8-8.200-3.100-11.700zM8.500 14.700c-1 0-1.900-1-1.900-2.100s.8-2.100 1.900-2.100 1.900 1 1.900 2.100-.8 2.100-1.900 2.100zm7 0c-1 0-1.900-1-1.900-2.100s.8-2.100 1.900-2.100 1.900 1 1.900 2.100-.8 2.100-1.900 2.100z"/></svg>',
};
const SITES = [["YouTube", "https://www.youtube.com", "Watch", "#ff0033"], ["TikTok", "https://www.tiktok.com", "Watch", "#111318"], ["Roblox", "https://www.roblox.com", "Play", "#2b57ff"], ["Spotify", "https://open.spotify.com", "Listen", "#1ed760"], ["Twitch", "https://www.twitch.tv", "Watch", "#8b45ff"], ["Discord", "https://discord.com/app", "Talk", "#5865f2"], ["Google", "https://www.google.com", "Tools", "#ffffff"], ["GitHub", "https://github.com", "Tools", "#24292f"], ["Netflix", "https://www.netflix.com", "Watch", "#c40812", "N"], ["Disney+", "https://www.disneyplus.com", "Watch", "#1240ab", "D+"], ["Hulu", "https://www.hulu.com", "Watch", "#13a55c", "hulu"], ["GeForce Now", "https://play.geforcenow.com", "Play", "#5c9a00", "G"], ["ChatGPT", "https://chatgpt.com", "AI", "#0f8f72", "G"], ["Claude", "https://claude.ai", "AI", "#d2704c", "C"], ["Gemini", "https://gemini.google.com", "AI", "#3f6df0", "✦"], ["Perplexity", "https://www.perplexity.ai", "AI", "#1c7d89", "P"], ["Reddit", "https://www.reddit.com", "Talk", "#ff4500", "r/"], ["X", "https://x.com", "Talk", "#15171c", "X"], ["Instagram", "https://www.instagram.com", "Talk", "#d62e7c", "Ig"], ["SoundCloud", "https://soundcloud.com", "Listen", "#ff5500", "S"], ["Apple Music", "https://music.apple.com", "Listen", "#fa2d48", "♫"], ["Wikipedia", "https://www.wikipedia.org", "Tools", "#4a4f5c", "W"], ["Desmos", "https://www.desmos.com/calculator", "Tools", "#2e8f4d", "∑"], ["Khan Academy", "https://www.khanacademy.org", "Tools", "#12a37a", "K"], ["Scratch", "https://scratch.mit.edu", "Play", "#e8871e", "S"]];
// Roblox only runs on its own address, so its button leads to the page that starts it there.
const openSite = (u) => (u === "https://www.roblox.com" ? show("cloud") : openUrl(u));
const mark = (s) => LOGO[s[0]] || esc(s[4] || s[0][0]);
function renderApps(cat = "All") {
  const cats = ["All", ...new Set(SITES.map((s) => s[2]))]; $("#lCats").replaceChildren(...cats.map((c) => make("button", { type: "button", className: c === cat ? "on" : "", textContent: c, data: { c }, aria: { pressed: c === cat } })));
  $("#lGrid").innerHTML = SITES.filter((s) => cat === "All" || s[2] === cat).map((s) => `<button type="button" class="site" data-u="${s[1]}" style="--c:${s[3]}"><i>${mark(s)}</i><span><b>${esc(s[0])}</b><small>${s[2]}</small></span></button>`).join("");
}
$("#lCats").onclick = (e) => { const b = e.target.closest("[data-c]"); if (b) renderApps(b.dataset.c); }; $("#lGrid").onclick = (e) => { const c = e.target.closest("[data-u]"); if (c) openSite(c.dataset.u); };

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
const tick = (id, key, def, fn) => { $(id).onchange = (e) => { if (!store.set(key, e.target.checked)) toast("This browser doesn't let sites save settings"); fn?.(e.target.checked); }; return () => { $(id).checked = store.get(key, def); }; };
const ticks = [tick("#sLow", "low", false, applyLook), tick("#sHat", "hat", new Date().getMonth() === 11, applyLook), tick("#sAdBlock", "adblock", true, (on) => { Engine.shield(on); toast(on ? "Ads and trackers are blocked on the next page you open" : "Ads are allowed on the next page you open"); }), tick("#sNoHistory", "nohistory", false, (on) => toast(on ? "New pages aren't added to the history" : "New pages are added to the history")), tick("#sRestore", "restore", true)];
function loadSettings() { ticks.forEach((f) => f()); $("#sEngine").value = searchUrl(); if (!$("#sEngine").value) $("#sEngine").value = SEARCH; $("#sKind").value = Engine.picked; $("#sWisp").value = localStorage.getItem("mh.wisp") || ""; $("#sCloak").value = store.get("cloak", ""); $("#sPanicKey").value = store.get("pkey", "`"); $("#sPanicUrl").value = store.get("purl", "https://classroom.google.com"); connection(); }
$("#sEngine").onchange = (e) => store.set("search", e.target.value); $("#sCloak").onchange = (e) => { store.set("cloak", e.target.value); applyCloak(); }; $("#sPanicKey").onchange = (e) => store.set("pkey", e.target.value || "`"); $("#sPanicUrl").onchange = (e) => { const v = e.target.value.trim(), u = v && normalize(v); if (v && !isAddress(v)) { toast("That isn't a web address"); return void (e.target.value = store.get("purl", "https://classroom.google.com")); } store.set("purl", u || "https://classroom.google.com"); e.target.value = u || "https://classroom.google.com"; };
$("#sClear").onclick = () => { if (confirm("Forget your apps, open pages, favorites, bookmarks, history and settings on this device?")) { Object.keys(localStorage).filter((k) => /^(halo\.|lm-apps$|mh\.|mh_browser)/.test(k)).forEach((k) => localStorage.removeItem(k)); location.reload(); } };
$("#cBlank").onclick = () => { const w = window.open("about:blank", "_blank"); if (!w) return toast("Allow pop-ups to use this"); const d = w.document; d.title = document.title; d.body.style.cssText = "margin:0;height:100vh;overflow:hidden"; const f = d.createElement("iframe"); f.src = location.href; f.allow = "fullscreen; autoplay; gamepad; clipboard-write"; f.style.cssText = "border:0;width:100%;height:100%;display:block"; d.body.append(f); };
addEventListener("keydown", (e) => { const t = e.target; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === store.get("pkey", "`")) { Engine.leaving = true; const u = store.get("purl", ""); location.replace(/^https?:\/\//.test(u) ? u : "https://classroom.google.com"); } });

/* ---------- the connection ---------- */
// The state shown is the engine's own (Engine.status), and the time is of an answer that just came.
let probe = 0;
async function connection() {
  const b = $("#wms"), s = Engine.status, me = ++probe, set = (state, text) => { b.dataset.s = state; b.textContent = text; }; $("#sConnect").textContent = s === "off" ? "Connect" : "Disconnect"; $("#sConnect").disabled = s === "starting"; $("#sName").textContent = Engine.kind; const w = $("#sWhy"); w.textContent = ""; $("#sRelay").hidden = $("#sKind").value === "halo" && Engine.id === "halo";
  if (Engine.picked === "halo" && Engine.id !== "halo") w.textContent = "This server has no Halo, so " + Engine.kind + " does the work."; else if (Engine.near) w.replaceChildren("Your network blocks the address websites normally open on, so they share this site's address. ", make("button", { type: "button", className: "link", textContent: "Try again", onclick: Engine.noNear }));
  if (s === "off") return set("off", "Disconnected"); if (s === "starting" || s === "idle") return set("wait", "Connecting"); if (s === "error") { w.textContent = Engine.why; return set("bad", "Not connected"); } set("wait", "Checking");
  try { const ms = await Engine.check(); if (me === probe) set("ok", "Connected, " + ms + " ms"); } catch (e) { if (me !== probe) return; w.textContent = e.message; set("bad", "Not answering"); }
}
Engine.onStatus((s, d) => { document.body.dataset.link = s; if (view === "settings" && active === "home") connection(); if (s === "error" && !front()) toast(Engine.kind + ": " + d.message); });
$("#sConnect").onclick = async () => { if (Engine.status === "off") { sessionStorage.removeItem("halo.off"); await Engine.restart().catch(() => {}); return connection(); } sessionStorage.setItem("halo.off", "1"); for (const t of tabs) if (!t.asleep) sleep(t); await Engine.stop(); connection(); toast("Disconnected. Open pages are asleep until you connect again."); };
$("#sKind").append(...Object.entries(Engine.NAMES).map(([k, n]) => new Option(k === "halo" ? n + " (recommended)" : n, k)));
$("#sKind").onchange = async (e) => { const k = e.target.value; if (k !== "halo") try { $("#sWhy").textContent = "Checking the relay"; await Engine.testRelay(); } catch (x) { $("#sWhy").textContent = Engine.NAMES[k] + " can't work right now. " + x.message; e.target.value = Engine.picked; return; } saveTabs(); setTimeout(Engine.use, 300, k); };
$("#sApply").onclick = async () => { const v = $("#sWisp").value.trim(), out = $("#sTestOut"); if (!v) { localStorage.removeItem("mh.wisp"); out.textContent = "Using this server's own relay."; } else { if (!/^wss?:\/\/[^\s]+$/i.test(v)) return void (out.textContent = "A relay address starts with wss://"); out.textContent = "Trying it"; try { const ms = await Engine.testRelay(v.replace(/\/?$/, "/")); localStorage.setItem("mh.wisp", v); out.textContent = "It answers in " + ms + " ms. Saved."; } catch (e) { return void (out.textContent = "Not saved. " + e.message); } } if (Engine.id !== "halo") Engine.restart().catch(() => {}); };
$("#sTest").onclick = connection; if (sessionStorage.getItem("halo.off")) Engine.stop(); else Engine.start().catch(() => {}); // ready before the first click
addEventListener("online", () => { if (Engine.status === "error") Engine.restart().catch(() => {}); document.body.classList.remove("offline"); }); addEventListener("offline", () => { document.body.classList.add("offline"); toast("You're offline"); });

/* ---------- who is here ---------- */
const uid = store.get("uid", null) || (() => { const v = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(36)).join("").slice(0, 16); store.set("uid", v); return v; })();
const ping = () => { if (!document.hidden) fetch("/api/online?id=" + uid).then((r) => r.json()).then((d) => { $("#uc").textContent = d.count + (d.count === 1 ? " person here" : " people here"); dispatchEvent(new CustomEvent("people", { detail: d.count })); }).catch(() => {}); };
ping(); setInterval(ping, 25000);

/* ---------- checks ---------- */
async function collectDiagnostics() {
  const report = {
    client_time: new Date().toISOString(),
    origin: location.origin,
    online: navigator.onLine,
    engine_status: Engine.status,
    engine_kind: Engine.kind || null,
    engine_why: Engine.why || null,
    websites_apart: !!Engine.view,
    relay: Engine.id === "halo" ? "not used by Halo" : Engine.wispUrl() === Engine.ownRelay ? "this server" : "your own",
    sw_controller: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
    sw_scopes: [],
    healthz_ms: null,
    healthz_ok: false,
    server: null,
    tabs_open: tabs.length,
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
async function runDiagnostics() { const out = $("#diagOut"); out.hidden = false; out.textContent = "Checking"; try { const r = await collectDiagnostics(); try { r.engine_ms = await Engine.check(); } catch (e) { r.engine_ms = null; r.engine_check = e.message; } out.textContent = JSON.stringify(r, null, 2); $("#sDiagCopy").hidden = false; } catch (e) { out.textContent = "The check didn't finish: " + (e.message || e); } }
$("#sDiag").onclick = runDiagnostics; $("#sDiagCopy").onclick = () => copy($("#diagOut").textContent, "Report copied");

/* ---------- start ---------- */
// Only when every script is here: on a slow network the one that rings comes last.
if (window.top === window) document.addEventListener("DOMContentLoaded", () => setTimeout(() => window.CherryRing?.((arg) => { const f = $("#cherryFrame"); show("cherry"); if (f.dataset.on === "ready") f.contentWindow.location.hash = arg; else f.src = "/cherry/#" + arg; }), 900));
applyLook(); applyCloak();
// The pages that were open last time come back asleep; after a reload the one in front opens right away.
if (store.get("restore", true) && !/[?&]embed=1\b/.test(location.search)) { for (const s of store.get("tabs", [])) if (Array.isArray(s) && /^https?:/.test(s[0] || "")) newTab(s[0], s[1]); const at = sessionStorage.getItem("halo.front"); renderTabs(); if (at && tabs[+at]) addEventListener("DOMContentLoaded", () => activate(tabs[+at].id), { once: true }); }
// Inside a desktop window: /?embed=1#app=chat
if (/[?&]embed=1\b/.test(location.search) && window.top !== window) { document.body.classList.add("embed"); const m = /^#app=(games|ai|chat|links|settings|music|diag)$/.exec(location.hash); if (m) addEventListener("DOMContentLoaded", () => show(m[1])); }
// Library folders (/library/<game>/) link here with #play=<game id>, home screen shortcuts with #go=<page>.
loadGames().then(() => { dispatchEvent(new Event("games-ready")); const m = /^#play=([A-Za-z0-9_.-]{1,80})$/.exec(location.hash); if (m) play(m[1]); }); { const m = /^#go=(\w+)$/.exec(location.hash); if (m) addEventListener("DOMContentLoaded", () => show(m[1])); }
