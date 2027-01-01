/* Math Hacks OS: the desktop itself (boot, sign-in, windows, taskbar, menus, desktop files).
   Apps are pages inside windows; the ones made for this desktop live in apps.js. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, props = {}, ...kids) => { const { data, aria, style, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data) e.dataset[k] = data[k]; for (const k in aria) e.setAttribute("aria-" + k, aria[k]); if (style) e.style.cssText = style; e.append(...kids.filter((k) => k != null && k !== false)); return e; };
  const glyph = (n) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[n]}"/></svg>`; return t.content.firstChild; };
  const img = (src, cls = "") => el("img", { src, className: cls, alt: "", draggable: false });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const root = document.documentElement, BAR = 44, DOCK = 96, calm = matchMedia("(prefers-reduced-motion: reduce)"), SPRING = "cubic-bezier(.16,1,.3,1)";
  const move = (n, frames, ms, easing = SPRING) => (calm.matches || !n?.animate ? null : n.animate(frames, { duration: ms, easing }));

  /* ---------- preferences ---------- */
  const prefs = Object.assign({ setup: false, name: "Student", theme: "dark", accent: "#f5f5f7", wall: "onyx", lock: "obsidian", lockLook: "center", city: "", motion: "auto", bright: 100, night: false, quiet: false, vol: 100, mute: false, center: true, h24: false, sounds: true, icons: "m", showIcons: true, glass: true, board: true, cursor: "mac", buttons: "mac", cursorSize: 32, tz: "", snow: false, widgets: ["media", "game", "weather", "calendar"], widgetsAt: null,
    pins: ["browser", "files", "games", "tv", "music", "vm", "terminal", "settings"], desk: ["browser", "games"], pos: {}, spots: {}, recent: [], games: {}, web: {}, vms: [], startup: [], reopen: true, saver: "stars", saverMins: 5 }, read("mh_os", {}));
  if (prefs.setup === 2 && !prefs.v7) for (const a of ["manga"]) if (!prefs.desk.includes(a)) prefs.desk.push(a); prefs.v7 = 1; // new apps show up on desktops made with an earlier version
  if (prefs.setup === 2 && !prefs.v71) { if (prefs.wall === "tide") prefs.wall = "orbit"; if (String(prefs.widgets) === "reminders,calendar,clock,battery") prefs.widgets = ["weather", "calendar", "reminders"]; } prefs.v71 = 1; if (prefs.setup === 2 && !prefs.v74 && prefs.wall === "orbit" && prefs.accent === "#2f7df6") { prefs.wall = "midnight"; prefs.accent = "#f0d190"; } prefs.v74 = 1; if (prefs.setup === 2 && !prefs.v81 && prefs.wall === "bloom") prefs.wall = "horizon"; prefs.v81 = 1; if (!prefs.v8) { if (prefs.wall === "midnight" && prefs.accent === "#f0d190") { prefs.wall = "bloom"; prefs.accent = "#3d8bff"; if (!prefs.lock) prefs.lock = "midnight"; } if (prefs.setup === 2 && !prefs.pins.includes("cherry")) prefs.pins.splice(3, 0, "cherry"); } prefs.v8 = 1; // the new look, unless something else was chosen
  if (!prefs.v85) { if (/^(horizon|bloom)$/.test(prefs.wall)) { prefs.wall = "fusion"; if (/^#(3d8bff|2f7df6)$/.test(prefs.accent)) prefs.accent = "#5b7bff"; } if (prefs.lock === "midnight") prefs.lock = "fusion"; if (prefs.cursor === "system") prefs.cursor = "mac"; } prefs.v85 = 1; // Windows and a MacBook in one, and still pictures, which cost nothing
  if (!prefs.v86) { if (prefs.wall === "fusion") prefs.wall = "onyx"; if (prefs.lock === "fusion") prefs.lock = "obsidian"; if (prefs.accent === "#5b7bff") prefs.accent = "#f5f5f7"; if (/^weather,calendar,reminders$/.test(String(prefs.widgets))) prefs.widgets = ["media", "game", "weather", "calendar"]; if (String(prefs.desk) === "browser,games,tv,manga,wallpapers,vm") prefs.desk = ["browser", "games"]; } prefs.v86 = 1; // black and silver
  for (const k of ["pins", "desk", "startup"]) if (Array.isArray(prefs[k])) prefs[k] = prefs[k].filter((x) => x !== "ps5"); // an app that was only here for a day
  let wiped = false; const save = () => { if (!wiped) try { localStorage.setItem("mh_os", JSON.stringify(prefs)); save.bad = 0; } catch { if (!save.bad++) notify("Settings couldn't be saved", "This browser has no room left. Delete some files, or make a backup in Settings, Storage.", ICON.settings); } }; save.bad = 0;
  const site = Object.assign({ cloak: "none", panicKey: "`", redirectConfirm: false, idleLock: false }, read("cine_sys_config", {})); // shared with the classic desktop
  function set(key, value) { prefs[key] = value; save(); apply(key); }
  function setSite(key, value) { site[key] = value; localStorage.setItem("cine_sys_config", JSON.stringify(site)); cloak(); }

  const nowTz = () => { if (prefs.tz) try { return new Date(new Date().toLocaleString("en-US", { timeZone: prefs.tz })); } catch {} return new Date(); };

  /* ---------- pointer ---------- */
  const ARROW = "M3 2v18.500l4.800-4.300 2.900 6.700 3.300-1.400-2.900-6.600 6.400-.5z", HAND = "M9 11.500V4.600a1.600 1.600 0 0 1 3.200 0v5.200l5.300 1.100a2.300 2.300 0 0 1 1.800 2.600l-.7 4.700a4 4 0 0 1-4 3.400h-2.300a4.200 4.200 0 0 1-3.300-1.600l-4.300-5.500a1.500 1.500 0 0 1 2.100-2.100L9 14.200z";
  const INK = { white: ["#fff", "#16181d"], black: ["#16181d", "#fff"], accent: [null, "#fff"], dot: [null, "#fff"] };
  const DRAWN = window.POINTERS || {}, mineToo = (k) => !!INK[k] || !!DRAWN[k];
  function pointer(kind, hand) { const q = DRAWN[kind]; if (q) { const [svg, x, y] = hand ? q.h : q.a, k = prefs.cursorSize / 32; return { svg, x: Math.round(x * k), y: Math.round(y * k), box: 32 }; } const [f, s] = INK[kind] || INK.white, c = f || prefs.accent, z = prefs.cursorSize; if (kind === "dot") return { svg: `<circle cx="12" cy="12" r="${hand ? 7 : 5}" fill="${c}" stroke="${s}" stroke-width="2"/>`, x: z / 2, y: z / 2 }; return { svg: `<path d="${hand ? HAND : ARROW}" fill="${c}" stroke="${s}" stroke-width="1.500" stroke-linejoin="round"/>`, x: Math.round((hand ? 10.500 : 3) / 24 * z), y: Math.round((hand ? 3 : 2) / 24 * z) }; }
  const pointerCss = (hand) => { if (!mineToo(prefs.cursor)) return hand ? "pointer" : "default"; const p = pointer(prefs.cursor, hand), z = prefs.cursorSize; return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${z}" height="${z}" viewBox="0 0 ${p.box || 24} ${p.box || 24}">${p.svg}</svg>`)}") ${p.x} ${p.y}, ${hand ? "pointer" : "default"}`; };
  function cursorArt(kind) { const i = el("i", { className: "art" }); i.innerHTML = `<svg viewBox="0 0 ${DRAWN[kind] ? "32 32" : "24 24"}">${kind === "system" ? `<path d="${ARROW}" fill="none" stroke="currentColor" stroke-dasharray="2.500 2"/>` : pointer(kind).svg}</svg>`; return i; }
  function dressPointer(w) { try { const d = w.frame.contentDocument, own = /^(apps|vm)\.html/.test(w.app.url); d.getElementById("mhos-pointer")?.remove(); if (mineToo(prefs.cursor) && d.head) d.head.append(Object.assign(d.createElement("style"), { id: "mhos-pointer", textContent: `html${own ? ",button" : ""}{cursor:${pointerCss()}!important}${own ? "" : `a,button,[role=button],summary,label,select{cursor:${pointerCss(true)}!important}`}` })); } catch {} }

  /* ---------- apps ---------- */
  const own = (id, name, w, h, more) => ({ name, icon: ICON[id], url: "apps.html#" + id, w, h, ...more });
  const APPS = {
    browser: { name: "Browser", icon: ICON.browser, url: "browser.html", w: 1240, h: 744, many: true, over: true, words: "web internet" },
    files: own("files", "Finder", 980, 600, { icon: ICON.filesapp, many: true, words: "explorer folders documents" }),
    terminal: own("terminal", "Terminal", 820, 500, { many: true, words: "command shell console linux" }),
    settings: own("settings", "Settings", 980, 660, { words: "preferences control panel" }),
    games: { name: "Games", icon: ICON.games, url: "/play/", w: 1240, h: 760, dark: true, words: "play library ubg" },
    manga: { name: "Math Hacks Manga", icon: ICON.manga, url: "/manga/index.html", w: 1120, h: 740, dark: true, words: "comics books read fig cbz" },
    cinema: { name: "Movies", icon: ICON.cinema, url: "/cinema/", w: 1200, h: 740, dark: true, words: "cinema films series watch" },
    tv: { name: "TV", icon: ICON.tv, url: "/tv/", w: 1200, h: 740, words: "live channels" },
    music: { name: "Music", icon: ICON.music, url: "/music.html", w: 1080, h: 700, words: "songs" },
    ai: { name: "Math Hacks AI", icon: ICON.ai, url: "/ai/", w: 1080, h: 720, words: "assistant homework" },
    cherry: { name: "Cherry", icon: ICON.cherry, url: "/cherry/", w: 1080, h: 720, dark: true, words: "call friends video voice facetime phone message" },
    chat: { name: "Chat", icon: ICON.chat, url: "/?embed=1#app=chat", w: 1020, h: 700, words: "messages" },
    wallpapers: { name: "Wallpaper Engine", icon: ICON.wallpapers, url: "/wallpapers/Wallpaper-Engine-PRO.html", w: 1160, h: 720, words: "background theme" },
    vm: { name: "Virtual Machines", icon: ICON.vm, url: "vm.html", w: 1040, h: 700, words: "linux kolibri dos emulator" },
    editor: own("editor", "Notepad", 760, 540, { many: true, words: "text notes write" }),
    photos: own("photos", "Photos", 980, 660, { many: true, words: "pictures images viewer" }),
    reader: own("reader", "Reader", 940, 760, { icon: ICON.pdf, many: true, hidden: true, words: "pdf document" }),
    player: own("player", "Media Player", 860, 560, { many: true, words: "video audio movie" }),
    calculator: own("calculator", "Calculator", 340, 540, { many: true, words: "math" }),
    paint: own("paint", "Paint", 1040, 700, { many: true, words: "draw picture sketch" }),
    store: own("store", "App Store", 1080, 720, { words: "install download apps games uninstall" }),
    writer: own("writer", "Writer", 1080, 740, { url: "office.html#writer", many: true, words: "word document essay homework docs" }),
    sheets: own("sheets", "Sheets", 1140, 720, { url: "office.html#sheets", many: true, words: "excel spreadsheet table chart formula" }),
    camera: own("camera", "Camera", 860, 640, { url: "office.html#camera", words: "photo video webcam" }),
    shot: { name: "Screenshot", icon: ICON.shot, run: () => snip(), words: "snip capture screen" },
    clock: own("clock", "Clock", 460, 560, { words: "timer stopwatch world time" }),
    monitor: own("monitor", "Task Manager", 1000, 660, { words: "performance memory processes" }),
    cloud: { name: "Cloud Gaming", icon: ICON.cloud, url: "/cloud/", w: 1160, h: 720, words: "games stream" },
    linkgen: { name: "Link Gen", icon: ICON.linkgen, url: "/links.html", w: 720, h: 690, words: "link generator maker freedns afraid address name share url" },
    links: { name: "Links", icon: ICON.links, url: "/?embed=1#app=links", w: 1000, h: 660, words: "bookmarks" },
    sitesettings: { name: "Browser Settings", icon: ICON.sitesettings, url: "/?embed=1#app=settings", w: 1040, h: 700, words: "proxy ad blocker" },
    diag: { name: "Diagnostics", icon: ICON.diag, url: "/?embed=1#app=diag", w: 1000, h: 680, words: "status health" },
  };
  for (const [id, name] of [["2048", "2048"], ["blocks", "Blocks"], ["breakout", "Breakout"], ["flap", "Flap"], ["memory", "Memory"], ["minesweeper", "Minesweeper"], ["pong", "Pong"], ["snake", "Snake"]]) APPS["g_" + id] = { name, icon: ICON["g_" + id], url: `/games/${id}/`, w: 820, h: 640, words: "game" };
  /* Any library game can become an app with its own window and icon: prefs.games holds { id, name, icon }. */
  const gameApp = (g) => ({ name: g.name, icon: g.icon || ICON.games, url: "/play/?solo#play/" + encodeURIComponent(g.id), w: 1120, h: 700, dark: true, words: "game", game: true });
  for (const k in prefs.games) APPS["game:" + k] = gameApp(prefs.games[k]);
  /* Virtual machines and websites can be apps too: prefs.vms holds machine ids, prefs.web holds { id, name, url, icon }. */
  const vmIcon = (m) => { let h = 0; for (const c of m.name) h = (h * 47 + c.charCodeAt(0)) % 360; return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="s" x2="1" y2="1"><stop stop-color="hsl(${h} 70% 55%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360} 70% 26%)"/></linearGradient><linearGradient id="b" y2="1"><stop stop-color="#626c79"/><stop offset="1" stop-color="#282d35"/></linearGradient></defs><path d="M25 47h14l2 8H23z" fill="#3a414b"/><rect x="17" y="54" width="30" height="4" rx="2" fill="#7b8592"/><rect x="4" y="7" width="56" height="41" rx="5" fill="url(#b)"/><rect x="8" y="11" width="48" height="33" rx="2" fill="url(#s)"/><text x="32" y="36" font-family="Segoe UI,system-ui,sans-serif" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${m.name[0]}</text></svg>`); };
  for (const m of window.MACHINES || []) APPS["vm:" + m.id] = { name: m.name, icon: vmIcon(m), url: "vm.html?app#" + m.id, w: 1060, h: 790, game: true, vm: m, words: `virtual machine vm ${m.kind} ${m.web ? "browser " + m.web : ""}` };
  const webApp = (a) => ({ name: a.name, icon: a.icon, url: "browser.html?app=" + encodeURIComponent(a.name) + "#" + encodeURIComponent(a.url), w: 1160, h: 740, over: true, web: a, words: "website app" });
  for (const k in prefs.web) APPS["web:" + k] = webApp(prefs.web[k]);
  function addWeb(name, url) {
    const id = new URL(url).hostname.replace(/^www\./, "") + "-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20); prefs.web[id] = { id, name, url, icon: letterIcon(name) }; const app = APPS["web:" + id] = webApp(prefs.web[id]); save();
    const u = new URL(url); bake("/p/https/" + u.host + "/favicon.ico").then((icon) => { if (icon && prefs.web[id]) { prefs.web[id].icon = app.icon = icon; save(); drawDesk(); drawBar(); } }); return "web:" + id;
  }
  const isIn = (id) => (id.startsWith("vm:") ? prefs.vms.includes(id.slice(3)) : id.startsWith("web:") ? !!prefs.web[id.slice(4)] : id.startsWith("game:") ? prefs.desk.includes(id) || prefs.pins.includes(id) : true);
  function remove(id) { // uninstall
    wins.filter((w) => w.id === id).forEach(close); for (const k of ["pins", "desk", "startup"]) prefs[k] = prefs[k].filter((x) => x !== id); prefs.recent = prefs.recent.filter((r) => r.v !== id);
    if (id.startsWith("vm:")) prefs.vms = prefs.vms.filter((x) => x !== id.slice(3)); if (id.startsWith("web:")) { delete prefs.web[id.slice(4)]; delete APPS[id]; } if (id.startsWith("game:")) { delete prefs.games[id.slice(5)]; delete APPS[id]; } delete prefs.spots[id]; save(); drawDesk(); drawBar();
  }
  function bake(url) { return new Promise((done) => { if (!url) return done(""); const i = new Image(); i.crossOrigin = "anonymous"; i.referrerPolicy = "no-referrer"; i.onerror = () => done(""); i.onload = () => { try { const c = el("canvas", { width: 96, height: 96 }), g = c.getContext("2d"), k = 96 / Math.min(i.width, i.height); g.beginPath(); g.roundRect(2, 2, 92, 92, 21); g.clip(); g.imageSmoothingQuality = "high"; g.drawImage(i, 48 - i.width * k / 2, 48 - i.height * k / 2, i.width * k, i.height * k); done(c.toDataURL("image/webp", .88)); } catch { done(""); } }; i.src = url; }); }
  const letterIcon = (name) => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="hsl(${h} 50% 46%)"/><stop offset="1" stop-color="hsl(${(h + 38) % 360} 55% 24%)"/></linearGradient></defs><rect x="2" y="2" width="92" height="92" rx="21" fill="url(#a)"/><text x="48" y="64" font-family="Segoe UI,system-ui,sans-serif" font-size="44" font-weight="600" fill="#fff" text-anchor="middle">${(/[a-z0-9]/i.exec(name) || ["?"])[0].toUpperCase()}</text></svg>`); };
  function install(g) {
    const id = "game:" + g.id; if (APPS[id]) return id; prefs.games[g.id] = { id: g.id, name: g.name, icon: g.image || letterIcon(g.name) }; APPS[id] = gameApp(prefs.games[g.id]);
    const keep = new Set([...prefs.pins, ...prefs.desk, ...prefs.recent.map((r) => r.v), ...wins.map((w) => w.id), id]), old = Object.keys(prefs.games).filter((k) => !keep.has("game:" + k)); for (const k of old.slice(0, Math.max(0, Object.keys(prefs.games).length - 40))) { delete prefs.games[k]; delete APPS["game:" + k]; delete prefs.spots["game:" + k]; } save();
    bake(g.image).then((icon) => { if (!prefs.games[g.id]) return; icon ||= letterIcon(g.name); prefs.games[g.id].icon = APPS[id].icon = icon; save(); $$(`#apps [data-app="${CSS.escape(id)}"] img`).forEach((i) => { i.src = icon; }); wins.filter((w) => w.id === id).forEach((w) => w.el.querySelectorAll("header img,.splash img").forEach((i) => { i.src = icon; })); if (prefs.desk.includes(id)) drawDesk(); }); return id;
  }
  const hasGame = (g, where) => prefs[where].includes("game:" + g.id);
  function addGame(g, where) { const id = install(g), on = prefs[where].includes(id); set(where, on ? prefs[where].filter((x) => x !== id) : [...prefs[where], id]); if (!on) notify(where === "desk" ? "Added to your desktop" : "Pinned to the dock", g.name, APPS[id].icon); }
  prefs.pins = prefs.pins.filter((id) => APPS[id]); prefs.desk = prefs.desk.filter((id) => APPS[id]);
  const usedApp = (id) => remember({ t: "app", v: id }), usedFile = (path) => remember({ t: "file", v: path });
  function remember(x) { prefs.recent = [{ ...x, at: Date.now() }, ...prefs.recent.filter((r) => r.v !== x.v)].slice(0, 16); save(); }

  /* ---------- wallpapers ---------- */
  const WALLS = { onyx: { name: "Onyx", url: "wallpapers/onyx.webp", accent: "#f5f5f7" }, obsidian: { name: "Obsidian", url: "wallpapers/obsidian.webp", accent: "#f5f5f7" }, graphite: { name: "Graphite", url: "wallpapers/graphite.webp", accent: "#f5f5f7" }, fusion: { name: "Fusion", url: "wallpapers/fusion.webp", accent: "#5b7bff" }, violet: { name: "Violet", url: "wallpapers/violet.webp", accent: "#7c5cff" }, tidal: { name: "Tidal", url: "wallpapers/tidal.webp", accent: "#1f9fd6" }, sunset: { name: "Sunset", url: "wallpapers/sunset.webp", accent: "#ff4d86" }, steel: { name: "Steel", url: "wallpapers/steel.webp", accent: "#3d8bff" }, horizon: { name: "Horizon", url: "wallpapers/horizon.jpg", live: "horizon", accent: "#3d8bff" }, bloom: { name: "Bloom", url: "wallpapers/bloom.jpg", live: "bloom", accent: "#3d8bff" }, midnight: { name: "Midnight", url: "wallpapers/midnight.jpg", live: "midnight", accent: "#f0d190" }, orbit: { name: "Orbit", url: "wallpapers/orbit.jpg", live: "orbit", accent: "#2f7df6" }, silk: { name: "Silk", url: "wallpapers/silk.jpg", live: "silk", accent: "#5b6cf5" }, aurora: { name: "Aurora", url: "wallpapers/aurora.jpg", live: "aurora", accent: "#0f9d8a" }, glass: { name: "Glass", url: "wallpapers/glass.jpg", live: "glass", accent: "#2f7df6" }, meadow: { name: "Meadow", url: "wallpapers/meadow.jpg", accent: "#3f8f2e" }, tide: { name: "Tide", url: "wallpapers/tide.jpg", accent: "#2f7df6" }, dusk: { name: "Dusk", url: "wallpapers/dusk.jpg", accent: "#9a7bd6" }, ember: { name: "Ember", url: "wallpapers/ember.jpg", accent: "#e0406f" }, fern: { name: "Fern", url: "wallpapers/fern.jpg", accent: "#1fa67f" }, dunes: { name: "Dunes", url: "/img/obsidian.jpg", accent: "#7d8794" } };
  for (const [name, f] of [["Black Hole", "BlackHole.mp4"], ["Green Leaves", "green.mp4"], ["Rainy City", "RainyCity.mp4"], ["Supra Drift", "Supra.PNG"], ["Desktop Lines", "Desktop.mp4"], ["Snow Fox", "SnowFox.mp4"], ["Cozy Fox", "CozyFox.mp4"], ["Moonlight", "Minecraft01.mp4"], ["Snake Skeleton", "default.mp4"], ["F-1 Formula", "F-1.mp4"], ["Gojo vs Sukuna", "Gojo-Sukuna.mp4"], ["Sukuna Fire", "sukuna-fire.mp4"], ["Yuji 52", "Yuji52.mp4"], ["Gojo", "Gojo.mp4"], ["Yuta", "Yuta.mp4"], ["Skello", "Skello.MP4"], ["Monkey", "Monkey.mp4"], ["Brother", "Brother.mp4"], ["Hunt Showdown", "33A56.mp4"], ["Hunt Showdown 2", "Hunt.mp4"], ["Minecraft 02", "Minecraft02.mp4"], ["Minecraft 03", "Minecraft03.mp4"], ["Math Hacks 55", "55Cine.PNG"], ["99 Med", "99Med.mp4"], ["45E33", "45E33.mp4"]]) WALLS[f] = { name, url: "Videos/" + f, moving: /mp4$/i.test(f), still: /mp4$/i.test(f) ? "wallpapers/still/" + f.replace(/\.\w+$/, ".jpg") : "" };
  const custom = read("mh_custom_wp", {});
  for (const k in custom) if (/^https?:\/\//.test(custom[k]?.url || "")) WALLS[k] = { name: custom[k].name || k, url: custom[k].url, custom: true, moving: /\.(mp4|webm|mov)([?#]|$)/i.test(custom[k].url) };
  async function wallSource(id) { if (id.startsWith("file:")) { const p = id.slice(5); return { url: await FS.url(p), moving: FS.kind(FS.base(p), FS.node(p)) === "video" }; } return WALLS[id] || WALLS.orbit; }
  /* Glass: a small, blurred copy of the wallpaper that windows, the dock and widgets are painted with (shell.css). */
  const tiny = el("canvas", { width: 128, height: 72 }), dot = el("canvas", { width: 26, height: 15 }); let bright = .25;
  function glass(n) {
    try {
      const W = n.videoWidth || n.naturalWidth || n.width, H = n.videoHeight || n.naturalHeight || n.height, s = Math.max(innerWidth / W, innerHeight / H), w = innerWidth / s, h = innerHeight / s, a = dot.getContext("2d"), g = tiny.getContext("2d", { willReadFrequently: true });
      a.imageSmoothingQuality = g.imageSmoothingQuality = "high"; a.drawImage(n, (W - w) / 2, (H - h) / 2, w, h, 0, 0, 26, 15); g.filter = "blur(5px) saturate(1.45)"; g.drawImage(dot, -12, -7, 152, 86);
      const d = g.getImageData(0, 0, 128, 72).data; let sum = 0; for (let i = 0; i < d.length; i += 64) sum += d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; bright = sum / (d.length / 64) / 255;
      root.style.setProperty("--wallimg", `url(${tiny.toDataURL("image/jpeg", .9)})`); root.classList.add("tinted");
    } catch { root.classList.remove("tinted"); } // a picture from another website can't be read; plain colours then
    shade();
  }
  // Text stays readable: bright pictures get a stronger tint under dark windows, dark ones under light windows.
  function shade() { const dark = prefs.theme !== "light", far = dark ? bright : 1 - bright; root.style.setProperty("--ta", (dark ? .68 + .24 * far : .74 + .16 * far).toFixed(3)); root.style.setProperty("--ba", (dark ? .46 + .3 * far : .58 + .2 * far).toFixed(3)); root.style.setProperty("--pa", (dark ? .56 + .32 * far : .78 + .16 * far).toFixed(3)); }
  (() => { const c = el("canvas", { width: 96, height: 96 }), g = c.getContext("2d"), d = g.createImageData(96, 96); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 7; } g.putImageData(d, 0, 0); root.style.setProperty("--noise", `url(${c.toDataURL()})`); })();
  // The moving wallpaper rests under a full-size window, while something is being played, and on battery.
  const resting = () => { const f = front(); return prefs.motion === "never" || (prefs.motion !== "always" && !!battery && !battery.charging) || (!!f && ($("#lock").hidden && (f.max || f.app.game || f.app.vm || /^(games|cloud|vm|tv)$/.test(f.id)))); };
  const calmWall = () => { const r = resting(), v = $("#wall video"); LIVEWALL.rest(r); if (v && !v.dataset.off !== !r) { v.dataset.off = r ? 1 : ""; r ? v.pause() : v.play().catch(() => {}); } };
  setInterval(() => { if (document.hidden || resting()) return; const n = $("#wall .in:last-child"); if (n?.localName === "canvas") LIVEWALL.copy(glass); else if (n?.localName === "video" && n.readyState > 1) glass(n); }, 15000);
  // Wallpapers from other websites come through Halo, so the glass can take their colours; straight from the website if that fails.
  async function paint(box, id) {
    if (box.dataset.id === id) return; box.dataset.id = id; const desk = box.id === "wall", w = await wallSource(id); if (box.dataset.id !== id) return;
    const old = [...box.children], swap = (n) => { n.classList.add("in"); setTimeout(() => old.forEach((o) => o.remove()), 700); if (desk) n.localName === "canvas" ? LIVEWALL.copy(glass) : glass(n); };
    if (desk) { if (w.live) { const c = el("canvas", { className: "wall" }); box.append(c); if (LIVEWALL.show(c, w.live, prefs.accent)) { calmWall(); requestAnimationFrame(() => swap(c)); return; } c.remove(); } LIVEWALL.off(); }
    const own = w.url || WALLS.orbit.url, far = /^https?:/.test(own), src = far ? "/p/" + own.replace("://", "/") : own, n = w.moving ? el("video", { src, muted: true, loop: true, autoplay: true, playsInline: true }) : img(src); n.className = "wall";
    n[w.moving ? "onloadeddata" : "onload"] = () => swap(n); n.onerror = () => { if (far && n.getAttribute("src") === src) return void (n.src = own); n.remove(); if (box.dataset.id !== id || id === "tide") return; box.dataset.id = ""; paint(box, "tide"); if (box.id === "wall") notify("That wallpaper didn't load", "Its website may be blocking it. Pick another one.", ICON.wallpapers); }; box.append(n); n.play?.().catch(() => {});
  }

  function apply(key) {
    root.classList.toggle("light", prefs.theme === "light"); root.classList.toggle("flat", !prefs.glass); root.classList.toggle("winbtn", prefs.buttons === "win");
    const ink = prefs.accent === "#f5f5f7" && prefs.theme === "light" ? "#17171b" : prefs.accent; root.style.setProperty("--accent", ink); LIVEWALL.tint(ink); shade(); // white on white can't be seen
    const [r, g, b] = ink.match(/\w\w/g).map((x) => parseInt(x, 16)); root.style.setProperty("--on-accent", r * .299 + g * .587 + b * .114 > 165 ? "#10131a" : "#fff");
    if (!key || key === "wall" || key === "lock") { paint($("#wall"), prefs.wall); $("#lock").classList.toggle("same", !prefs.lock); if (prefs.lock) paint($("#lockwall"), prefs.lock); } if (key === "motion") calmWall();
    $("#shade").style.opacity = (100 - prefs.bright) / 100; $("#warm").hidden = !prefs.night;
    document.body.classList.toggle("centered", prefs.center); $("#btn-board").hidden = !prefs.board; if (key === "h24" || key === "board") LIVE.chip();
    if (!key || ["cursor", "cursorSize", "accent"].includes(key)) { root.style.setProperty("--cur", pointerCss()); root.style.setProperty("--hand", pointerCss(true)); wins.forEach(dressPointer); }
    if (!key || key === "snow") snow(); if (!key || ["widgets", "h24", "tz"].includes(key)) drawWidgets();
    if (["icons", "showIcons", "desk"].includes(key)) drawDesk();
    if (key === "pins") drawBar();
    if (key === "h24" || key === "tz") tick(true); if (key === "vol" || key === "mute") media(); drawTray();
  }

  /* ---------- sounds: short tones, no files ---------- */
  let audio = null;
  function chime(kind) {
    if (!prefs.sounds || prefs.mute || !prefs.vol) return;
    try {
      audio ||= new AudioContext(); if (audio.state === "suspended") audio.resume();
      const notes = { start: [[392, 0], [523.300, .11], [659.300, .22], [784, .34]], note: [[880, 0], [1174.700, .09]], error: [[311, 0], [233, .12]], trash: [[240, 0], [180, .05]], lock: [[587, 0], [440, .1]] }[kind] || [];
      for (const [f, at] of notes) { const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + at + .01; o.type = "sine"; o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.09 * prefs.vol / 100, t + .02); v.gain.exponentialRampToValueAtTime(.0004, t + (kind === "start" ? .9 : .28)); o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 1); }
    } catch {}
  }

  /* ---------- notifications ---------- */
  let notes = [];
  function notify(title, body = "", icon = ICON.settings, act) {
    const n = { title, body, icon, act, at: nowTz() }; notes = [n, ...notes].slice(0, 30); drawTray(); if (!$("#cal").hidden) drawCal();
    if (prefs.quiet) return; chime("note");
    const t = el("div", { className: "toast" }, img(icon), el("div", {}, el("b", { textContent: title }), el("p", { textContent: body })), button("close", "Dismiss", (e) => { e.stopPropagation(); gone(); }));
    const gone = () => { t.classList.add("out"); setTimeout(() => t.remove(), 220); };
    t.onclick = () => { gone(); act?.(); }; $("#toasts").append(t); setTimeout(gone, 5500);
  }
  const button = (g, label, onclick, cls = "") => el("button", { type: "button", className: cls, title: label, onclick, aria: { label } }, glyph(g));

  /* ---------- menus ---------- */
  function closeMenus() { $$(".menu").forEach((m) => m.remove()); }
  function menu(items, x, y, parent) {
    if (!parent) closeMenus();
    const m = el("div", { className: "menu acrylic" }); m.setAttribute("role", "menu"); let sub = null, timer = 0;
    const fold = () => { sub?.remove(); sub = null; };
    for (const it of items) {
      if (!it) { m.append(el("hr")); continue; }
      const b = el("button", { type: "button", disabled: !!it.off }, it.icon ? (GLYPH[it.icon] ? glyph(it.icon) : img(it.icon)) : el("i"), el("span", { textContent: it.label }), it.on ? glyph("check") : it.sub ? glyph("next") : it.hint ? el("kbd", { textContent: it.hint }) : null);
      b.setAttribute("role", "menuitem"); if (it.danger) b.classList.add("danger");
      const unfold = () => { fold(); const r = b.getBoundingClientRect(); sub = menu(it.sub, r.right - 4, r.top - 5, r); };
      b.onpointerenter = () => { clearTimeout(timer); timer = setTimeout(it.sub ? unfold : fold, 160); };
      b.onclick = (e) => { e.stopPropagation(); if (it.sub) return unfold(); closeMenus(); it.fn?.(); }; m.append(b);
    }
    document.body.append(m); const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = clamp(parent && x + w > innerWidth - 8 ? parent.left - w + 4 : x, 8, Math.max(8, innerWidth - w - 8)) + "px"; m.style.top = clamp(y, 8, Math.max(8, innerHeight - h - 8)) + "px";
    const rm = m.remove.bind(m); m.remove = () => { fold(); rm(); };
    return m;
  }

  /* ---------- windows ---------- */
  let room = 0, rooms = 1, wins = [], top = 10, serial = 0, viewing = false;
  const area = () => ({ w: innerWidth, h: innerHeight - BAR }), phone = () => innerWidth < 720;
  const front = () => wins.filter((w) => !w.min && w.room === room).sort((a, b) => b.z - a.z)[0] || null;
  const place = (w, r) => { const s = w.el.style; Object.assign(s, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" }); s.setProperty("--x", r.x + "px"); s.setProperty("--y", r.y + "px"); };
  // Windows glide to their new size instead of jumping.
  function glide(w, change) { const a = w.el.getBoundingClientRect(); change(); if (viewing || w.min || w.el.classList.contains("moving")) return; const b = w.el.getBoundingClientRect(); if (a.width && b.width) move(w.el, [{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px) scale(${a.width / b.width},${a.height / b.height})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], 280); }
  const rect = (w) => ({ x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight });
  function sync() { { const f = front(); $("#app-name").textContent = f ? f.app.name : "Finder"; document.body.classList.toggle("full", !!f && (!!f.max || !!f.snap || phone())); } remind(); calmWall(); const f = front(); for (const w of wins) w.el.classList.toggle("front", w === f); drawBar(); }
  function focus(w, inner = true) { if (!w) return sync(); if (w.room !== room) enter(w.room); w.min = false; w.el.classList.remove("min"); w.el.style.zIndex = w.z = ++top; sync(); if (inner) try { w.frame.contentWindow.focus(); } catch {} }
  const address = (app, arg) => app.url + (arg ? (app.url.includes("#") ? ":" : "#") + encodeURIComponent(arg) : "");
  /* Open windows are written down, so they come back after a restart. */
  let back = false; const remind = () => { clearTimeout(remind.t); if (back) remind.t = setTimeout(note, 500); };
  function note() { if (!wiped) localStorage.setItem("mhos.open", JSON.stringify([...wins].sort((a, b) => a.z - b.z).map((w) => ({ id: w.id, arg: w.arg, min: w.min, at: w.max || w.snap ? null : rect(w), max: !!w.max })))); }
  async function reopen() {
    if (back) return; back = true; const old = prefs.reopen ? read("mhos.open", []) : [], seen = new Set();
    for (const o of old.slice(-8)) { if (!APPS[o.id] || /^(vm|game):/.test(o.id)) continue; const w = open(o.id, o.arg); if (!w) continue; seen.add(o.id); if (o.max) maximize(w, true); else if (o.at && !phone()) { const a = area(); place(w, { w: Math.min(o.at.w, a.w), h: Math.min(o.at.h, a.h), x: clamp(o.at.x, 0, Math.max(0, a.w - 120)), y: clamp(o.at.y, 0, Math.max(0, a.h - 60)) }); } if (o.min) minimize(w); await wait(120); }
    for (const id of prefs.startup) if (APPS[id] && !seen.has(id)) { open(id); await wait(120); }
    if (old.some((o) => /^(vm|game):/.test(o.id))) notify("Some windows stayed closed", "Games and machines don't restart on their own.", ICON.settings);
  }
  addEventListener("pagehide", () => { if (back) note(); });
  function open(id, arg) {
    const app = APPS[id]; if (!app) return null; if (app.run) { flyout(null); app.run(); return null; }
    flyout(null); taskView(false); usedApp(id); if (arg && /^\//.test(arg) && !FS.isDir(FS.node(arg))) usedFile(arg);
    const same = (!app.many || (arg && id !== "files")) && wins.find((w) => w.id === id && (w.arg || "") === (app.many ? arg : w.arg || ""));
    if (same) { focus(same); if (arg && !app.many) same.frame.src = address(app, arg); return same; }
    const a = area(), s = prefs.spots[id], W = Math.min(s?.w || app.w, a.w - 16), H = Math.min(s?.h || app.h, a.h - 16), n = wins.filter((w) => w.id === id).length, c = (serial % 6) * 26 - 60;
    const w = { id, app, arg, room, n: ++serial, title: app.name, z: 0, at: Date.now() };
    w.frame = el("iframe", { title: app.name, allow: "fullscreen; autoplay; gamepad; microphone; camera; display-capture; clipboard-read; clipboard-write; encrypted-media; picture-in-picture" });
    w.name = el("span", { textContent: app.name });
    const max = button("full", "Maximize", () => maximize(w), "max"), head = w.head = el("header", {}, ...(app.over ? [w.strip = el("div", { className: "strip" })] : [img(app.icon), w.name]), el("div", { className: "ctl" }, button("close", "Minimize", () => minimize(w), "mini"), max, button("close", "Close", () => close(w), "x")), app.over ? "" : (w.tiler = el("button", { type: "button", className: "tiler", title: "Snap layouts", aria: { label: "Snap layouts" }, onclick: () => layouts(w, w.tiler) }, el("i"), el("i"), el("i"))));
    w.splash = el("div", { className: "splash" }, img(app.icon));
    w.el = el("section", { className: "win" + (app.over ? " over" : "") + (app.dark ? " dark" : "") + (/^(apps|office|browser)\.html|^\/ai\//.test(app.url) ? " own" : "") }, el("div", { className: "under" }), head, el("div", { className: "body" }, w.frame, w.splash), ...["n", "e", "s", "w", "ne", "nw", "se", "sw"].map((d) => el("div", { className: "grip " + d, onpointerdown: (e) => resize(w, e, d) })));
    w.el.setAttribute("role", "dialog"); w.el.setAttribute("aria-label", app.name);
    place(w, { w: W, h: H, x: s && !n ? clamp(s.x, 0, a.w - W) : Math.max(0, (a.w - W) / 2 + c), y: s && !n ? clamp(s.y, 0, a.h - H) : Math.max(0, (a.h - H) / 2 + c * .7) });
    w.el.addEventListener("pointerdown", () => { if (!viewing && front() !== w) focus(w, false); }, true);
    head.onpointerdown = (e) => { if (e.button === 0 && !e.target.closest("button")) drag(w, e); };
    head.ondblclick = (e) => { if (!e.target.closest("button")) maximize(w); };
    head.oncontextmenu = (e) => { e.preventDefault(); menu([{ label: "Restore", off: !w.max, fn: () => maximize(w, false) }, { label: "Minimize", fn: () => minimize(w) }, { label: "Maximize", off: w.max, fn: () => maximize(w, true) }, null, { label: "Move to desktop", icon: "monitor", sub: Array.from({ length: Math.min(6, rooms + 1) }, (_, n) => ({ label: n === rooms ? "New desktop" : "Desktop " + (n + 1), fn: () => { if (n === rooms) rooms++; sendTo(w, n); } })) }, { label: "Close", icon: "close", hint: "Alt+Q", fn: () => close(w) }], e.clientX, e.clientY); };
    let hover = 0; max.onpointerenter = () => { hover = setTimeout(() => layouts(w, max), 380); }; max.onpointerleave = () => clearTimeout(hover); if (w.tiler) { w.tiler.onpointerenter = () => { hover = setTimeout(() => layouts(w, w.tiler), 160); }; w.tiler.onpointerleave = () => clearTimeout(hover); }
    w.frame.addEventListener("load", () => { try { if (w.frame.contentWindow?.location.href === "about:blank") return; } catch {} w.came = true; w.el.querySelector(".oops")?.remove(); try { const d = w.frame.contentDocument; if (!d || !d.body || /^(Not found|Error|\d{3} .*)$/i.test(d.title)) failed(w, "didn't open"); } catch {} w.splash.classList.add("out"); setTimeout(() => w.splash.remove(), 260); hook(w); });
    setTimeout(() => w.splash.classList.add("out"), 6000); setTimeout(() => wins.includes(w) && !w.came && failed(w, "is taking a long time"), 25000);
    w.frame.src = address(app, arg);
    $("#wins").append(w.el); wins.push(w); if (s?.max || phone()) maximize(w, true); focus(w, false); move($(`#apps [data-app="${CSS.escape(id)}"] img`), [{ translate: "0 0" }, { translate: "0 -8px", offset: .28 }, { translate: "0 0", offset: .56 }, { translate: "0 -3px", offset: .76 }, { translate: "0 0" }], 520, "ease-out");
    return w;
  }
  // An app that doesn't come says so, and can be tried again, instead of leaving an empty window.
  function failed(w, how) { if (w.el.querySelector(".oops")) return; const box = el("div", { className: "oops" }, img(w.app.icon), el("b", { textContent: w.app.name + " " + how }), el("p", { textContent: navigator.onLine ? "Your files and settings are safe. Try again in a moment." : "You're offline. Connect to the internet and try again." }), el("div", {}, el("button", { type: "button", textContent: "Try again", onclick: () => { box.remove(); w.came = false; w.frame.src = address(w.app, w.arg); setTimeout(() => wins.includes(w) && !w.came && failed(w, how), 25000); } }), el("button", { type: "button", textContent: "Close", onclick: () => close(w) }))); box.setAttribute("role", "alert"); w.el.querySelector(".body").append(box); }
  // Everything this desktop keeps, in one file: settings, files, bookmarks, chats' key. And back.
  async function backup() { const local = {}; for (const k of Object.keys(localStorage)) local[k] = localStorage.getItem(k); const text = JSON.stringify({ what: "mathhacks-backup", v: 1, at: Date.now(), local, files: await FS.dump() }), a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: "math-hacks-backup-" + new Date().toISOString().slice(0, 10) + ".json" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); notify("Backup saved", "Keep that file to yourself: it has your settings, files and your Cherry identity.", ICON.settings); return text.length; }
  async function restore(file) { let j; try { j = JSON.parse(await file.text()); } catch {} if (j?.what !== "mathhacks-backup" || typeof j.local !== "object" || !j.local?.mh_os || typeof j.files !== "object") return ask("That isn't a backup", "Choose a file named math-hacks-backup, made in Settings, Storage.", "OK"); if (!(await ask("Put this backup back?", "From " + new Date(j.at).toLocaleString() + ". It replaces the settings and files that are here now.", "Replace"))) return; const old = Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])), had = await FS.dump(); wiped = true; try { await FS.load(j.files); localStorage.clear(); for (const [k, v] of Object.entries(j.local)) localStorage.setItem(k, String(v)); location.reload(); } catch (e) { localStorage.clear(); for (const [k, v] of Object.entries(old)) localStorage.setItem(k, v); await FS.load(had).catch(() => {}); wiped = false; ask("The backup couldn't be put back", "Nothing was changed. " + (e.message || ""), "OK"); } }
  // Same-site pages tell us about clicks and keys inside them, so focus, shortcuts and idle time work everywhere.
  function hook(w) {
    try {
      dressPointer(w); tint(w); const d = w.frame.contentDocument; if (!d || d.__mhos) return; Object.defineProperty(d, "__mhos", { value: true }); LIVE.watch(d);
      if (w.id === "cloud" || w.id === "wallpapers") d.documentElement.style.colorScheme = "dark"; // these pages are dark but have light scrollbars
      d.addEventListener("pointerdown", () => { active(); closeMenus(); flyout(null); if (front() !== w) focus(w, false); }, true);
      d.addEventListener("pointermove", active, { passive: true }); d.addEventListener("keydown", (e) => { active(); shortcuts(e); }, true); d.addEventListener("keyup", keyup, true);
    } catch {}
  }
  // Pages from the site have their own colours, so their title bar takes the page's.
  function tint(w) {
    if (w.app.over || /^apps\.html/.test(w.app.url)) return; const d = w.frame.contentDocument, solid = (n) => { const c = n && getComputedStyle(n).backgroundColor; return c && !/^(transparent|rgba\(.*, 0\))$/.test(c) ? c : ""; }, c = d.querySelector("meta[name=theme-color]")?.content || solid(d.body) || solid(d.documentElement); if (!c) return;
    const g = el("canvas", { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true }); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const [r, v, b] = g.getImageData(0, 0, 1, 1).data; w.tone = `rgb(${r},${v},${b})`; w.head.style.background = w.tone; const light = r * .299 + v * .587 + b * .114 > 150; w.el.classList.toggle("dark", !light); w.el.classList.toggle("pale", light);
  }
  // An app that draws its own title bar says which part of it moves the window.
  function grab(src, left, right, height, more = []) { const w = winOf(src); if (!w?.strip) return; Object.assign(w.strip.style, { left: Math.max(0, left) + "px", right: Math.max(0, right) + "px", height: height + "px" }); w.more ||= []; while (w.more.length < more.length) { const e = el("div", { className: "strip" }); w.strip.after(e); w.more.push(e); } w.more.forEach((e, i) => { const m = more[i]; e.hidden = !m; if (m) Object.assign(e.style, { left: m[0] + "px", right: Math.max(0, m[1]) + "px", height: m[2] + "px" }); }); }
  const spot = (w) => { if (w.el.isConnected && !w.snap) { const g = w.max ? w.back || rect(w) : rect(w); prefs.spots[w.id] = { ...g, max: !!w.max && !phone() }; save(); } };
  function close(w) { if (!wins.includes(w)) return; spot(w); wins = wins.filter((x) => x !== w); w.el.classList.add("closing"); setTimeout(() => { w.frame.src = "about:blank"; w.el.remove(); }, 140); if (viewing) { viewing = false; taskView(wins.some((x) => !x.min)); if (!viewing) $("#tvback").hidden = true; } const f = front(); f ? focus(f) : sync(); }
  function minimize(w) {
    const b = $(`#apps [data-app="${CSS.escape(w.id)}"]`), r = w.el.getBoundingClientRect(), t = b?.getBoundingClientRect();
    if (t) w.el.style.setProperty("--to", `translate(${t.x + t.width / 2 - r.x - r.width / 2}px,${t.y + t.height / 2 - r.y - r.height / 2}px) scale(.06)`);
    w.min = true; w.el.classList.add("min"); const f = front(); f ? focus(f) : (sync(), $("#desk").focus({ preventScroll: true }));
  }
  function maximize(w, on = !w.max) { if (on === !!w.max) return; glide(w, () => { if (on && !w.snap) w.back = rect(w); w.max = on; w.snap = null; w.el.classList.toggle("max", on); w.el.classList.remove("snapped"); if (!on && w.back) place(w, w.back); }); spot(w); sync(); }
  function snap(w, z) { glide(w, () => { if (!w.snap && !w.max) w.back = rect(w); w.max = false; w.el.classList.remove("max"); w.el.classList.add("snapped"); w.snap = z; fit(w); }); focus(w, false); }
  function fit(w) { const a = area(), [x, y, W, H] = w.snap; place(w, { x: Math.round(x * a.w), y: Math.round(y * a.h), w: Math.round(W * a.w), h: Math.round(H * a.h) }); }
  function loose(w) { if (!w.snap) return; w.snap = null; w.el.classList.remove("snapped"); if (w.back) place(w, { ...rect(w), w: w.back.w, h: w.back.h }); }
  function follow(move, done) {
    document.body.classList.add("dragging"); const end = (e) => { removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); document.body.classList.remove("dragging"); done?.(e); };
    addEventListener("pointermove", move); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  }
  const HALF = { left: [0, 0, .5, 1], right: [.5, 0, .5, 1] };
  function zoneAt(x, y) { const a = area(), l = x < 8, r = x > a.w - 8, t = y < BAR + 5; if (l || r) { const X = l ? 0 : .5; return y < a.h * .2 ? [X, 0, .5, .5] : y > a.h * .8 ? [X, .5, .5, .5] : [X, 0, .5, 1]; } return t ? "max" : null; }
  function ghost(z) { const g = $("#ghost"); g.hidden = !z; if (!z) return; const a = area(), [x, y, W, H] = z === "max" ? [0, 0, 1, 1] : z; Object.assign(g.style, { left: x * a.w + 8 + "px", top: BAR + y * a.h + 8 + "px", width: W * a.w - 16 + "px", height: H * a.h - 16 + "px" }); }
  function drag(w, e) {
    let g = rect(w), moved = false, zone = null; const sx = e.clientX, sy = e.clientY;
    follow((m) => {
      if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 5) return;
      if (!moved) { moved = true; w.el.classList.add("moving"); const part = (sx - g.x) / g.w; if (w.max || w.snap) { w.max ? maximize(w, false) : loose(w); g = rect(w); g.x = sx - g.w * part; g.y = Math.max(0, sy - BAR - 18); } }
      const a = area(); place(w, { ...g, x: clamp(g.x + m.clientX - sx, 100 - g.w, a.w - 100), y: clamp(g.y + m.clientY - sy, 0, a.h - 36) });
      zone = zoneAt(m.clientX, m.clientY); ghost(zone);
    }, () => { w.el.classList.remove("moving"); ghost(null); if (!moved) return; if (zone === "max") { w.back = g; w.max = false; maximize(w, true); w.back = g; } else if (zone) { w.back = g; w.snap = zone; snap(w, zone); assist(w); } else spot(w); });
  }
  function resize(w, e, d) {
    e.preventDefault(); e.stopPropagation(); focus(w, false); const g = rect(w), sx = e.clientX, sy = e.clientY, a = area(); if (w.snap) { w.snap = null; w.el.classList.remove("snapped"); } w.el.classList.add("moving");
    follow((m) => {
      const dx = m.clientX - sx, dy = m.clientY - sy, r = { ...g };
      if (d.includes("e")) r.w = Math.max(320, g.w + dx); if (d.includes("s")) r.h = clamp(g.h + dy, 200, a.h - g.y);
      if (d.includes("w")) { r.w = Math.max(320, g.w - dx); r.x = g.x + g.w - r.w; } if (d.includes("n")) { r.h = clamp(g.h - dy, 200, g.y + g.h); r.y = g.y + g.h - r.h; }
      place(w, r);
    }, () => { w.el.classList.remove("moving"); spot(w); });
  }
  // Pointing at Maximize offers ready-made layouts.
  function layouts(w, at) {
    $("#layouts")?.remove(); const T = 1 / 3, box = el("div", { id: "layouts", className: "acrylic" });
    for (const set of [[HALF.left, HALF.right], [[0, 0, T * 2, 1], [T * 2, 0, T, 1]], [[0, 0, T, 1], [T, 0, T, 1], [T * 2, 0, T, 1]], [[0, 0, .5, 1], [.5, 0, .5, .5], [.5, .5, .5, .5]], [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]], [[0, 0, T / 1.330, 1], [T / 1.330, 0, 1 - 2 * T / 1.330, 1], [1 - T / 1.330, 0, T / 1.330, 1]]])
      box.append(el("div", {}, ...set.map((z) => el("button", { type: "button", aria: { label: "Snap here" }, style: `left:${z[0] * 100}%;top:${z[1] * 100}%;width:${z[2] * 100}%;height:${z[3] * 100}%`, onclick: () => { box.remove(); snap(w, z); assist(w); } }, el("i")))));
    document.body.append(box); const r = at.getBoundingClientRect(); box.style.left = clamp(r.right - box.offsetWidth + 60, 8, innerWidth - box.offsetWidth - 8) + "px"; box.style.top = r.bottom + 2 + "px";
    let t = 0; const leave = () => { t = setTimeout(() => box.remove(), 260); }; box.onpointerenter = () => clearTimeout(t); box.onpointerleave = leave; at.addEventListener("pointerleave", leave, { once: true });
  }
  // After snapping to one half, offer the other windows for the other half.
  function assist(w) {
    $("#assist")?.remove(); const other = w.snap && w.snap[2] === .5 && w.snap[3] === 1 ? (w.snap[0] ? HALF.left : HALF.right) : null, rest = wins.filter((x) => x !== w && !x.min && !x.snap); if (!other || !rest.length || phone()) return;
    const a = area(), box = el("div", { id: "assist", className: "acrylic", style: `left:${other[0] * a.w}px;width:${a.w / 2}px;height:${a.h}px;z-index:${top - 1}`, onclick: () => box.remove() }, ...rest.sort((p, q) => q.z - p.z).slice(0, 6).map((x) => el("button", { type: "button", onclick: (e) => { e.stopPropagation(); box.remove(); snap(x, other); } }, img(x.app.icon), el("span", { textContent: x.title }))));
    $("#wins").append(box);
  }
  function taskView(on = !viewing) {
    if (on === viewing && !(on && viewing)) return; const list = wins.filter((w) => !w.min && w.room === room).sort((a, b) => a.n - b.n);
    viewing = on; $("#tvback").hidden = !on; document.body.classList.toggle("viewing", on); for (const w of wins) w.el.style.removeProperty("--view"); $("#rooms")?.remove(); if (!on) return;
    flyout(null); drawRooms(); const a0 = area(), a = { w: a0.w, h: a0.h - 118 }, cols = Math.ceil(Math.sqrt(list.length * a.w / a.h / 1.550)), rows = Math.ceil(list.length / cols), cw = (a.w - 80) / cols, ch = (a.h - 90) / rows;
    list.forEach((w, i) => { const g = rect(w), row = Math.floor(i / cols), inRow = row === rows - 1 ? list.length - row * cols : cols, s = Math.min((cw - 40) / g.w, (ch - 40) / g.h, 1); w.el.style.setProperty("--view", `translate(${a.w / 2 + (i % cols - (inRow - 1) / 2) * cw - g.x - g.w / 2}px,${45 + (row + .5) * ch - g.y - g.h / 2}px) scale(${s})`); });
  }
  $("#wins").addEventListener("pointerdown", (e) => { if (!viewing) return; const w = wins.find((x) => x.el.contains(e.target)); if (!w) return; e.preventDefault(); e.stopPropagation(); if (e.target.closest(".x")) close(w); else { taskView(false); focus(w); } }, true);
  /* several desktops */
  function enter(n) { if (n === room) return; const v = viewing; if (v) taskView(false); room = clamp(n, 0, rooms - 1); for (const w of wins) w.el.classList.toggle("away", w.room !== room); const f = front(); f ? focus(f, !v) : sync(); if (v) taskView(true); else { const t = el("div", { id: "roomtip", className: "acrylic", textContent: "Desktop " + (room + 1) }); $("#roomtip")?.remove(); document.body.append(t); setTimeout(() => t.remove(), 900); } }
  function sendTo(w, n) { w.room = n; w.el.classList.toggle("away", n !== room); if (viewing) { taskView(false); taskView(true); } const f = front(); f ? focus(f, false) : sync(); }
  function dropRoom(n) { for (const w of wins) if (w.room >= n && w.room > 0) w.room--; rooms--; const v = viewing; if (v) taskView(false); room = clamp(room >= n ? room - 1 : room, 0, rooms - 1); for (const w of wins) w.el.classList.toggle("away", w.room !== room); sync(); if (v) taskView(true); }
  function drawRooms() {
    const wall = getComputedStyle($("#wall")).backgroundImage; document.body.append(el("div", { id: "rooms", className: "acrylic" }, ...Array.from({ length: rooms }, (_, n) => { const mine = wins.filter((w) => w.room === n && !w.min); return el("div", { className: "room" + (n === room ? " on" : "") }, el("button", { type: "button", onclick: () => { enter(n); taskView(false); } }, el("span", { textContent: "Desktop " + (n + 1) }), el("i", { style: wall !== "none" ? "background-image:" + wall : "" }, ...mine.slice(0, 6).map((w) => img(w.app.icon)))), rooms > 1 ? button("close", "Close desktop " + (n + 1), (e) => { e.stopPropagation(); dropRoom(n); }, "x") : null); }), rooms < 6 ? el("button", { type: "button", className: "add", onclick: () => { rooms++; enter(rooms - 1); } }, glyph("plus"), el("span", { textContent: "New desktop" })) : null));
  }
  /* Alt+Tab: works everywhere as Alt+`, and as Alt+Tab in fullscreen */
  let tabs = null; function flip(back) { if (!tabs) { const l = [...wins].sort((a, b) => b.z - a.z); if (!l.length) return; tabs = { l, i: 0, box: el("div", { id: "flip", className: "acrylic" }) }; tabs.box.append(...l.slice(0, 12).map((w) => el("div", { onclick: () => { tabs.i = l.indexOf(w); flipEnd(); } }, el("header", {}, img(w.app.icon), el("span", { textContent: w.title })), shotOf(w, 200, 118)))); document.body.append(tabs.box); } const n = tabs.box.children.length; tabs.i = (tabs.i + (back ? n - 1 : 1)) % n; [...tabs.box.children].forEach((b, i) => b.classList.toggle("on", i === tabs.i)); }
  function flipEnd() { if (!tabs) return; const w = tabs.l[tabs.i]; tabs.box.remove(); tabs = null; if (wins.includes(w)) focus(w); }
  let solo = false; function keyup(e) { if (e.key === "Alt") flipEnd(); if (e.key === "Meta") { if (solo) flyout($("#start").hidden ? "start" : null); solo = false; } }
  addEventListener("keyup", keyup); document.addEventListener("fullscreenchange", () => { if (document.fullscreenElement) navigator.keyboard?.lock?.(["AltLeft", "Tab", "MetaLeft", "MetaRight"]).catch(() => {}); else navigator.keyboard?.unlock?.(); });
  /* screenshots */
  async function snip() {
    let s; try { s = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "browser" }, preferCurrentTab: true }); } catch { return notify("No screenshot taken", "Your browser asks before a page can see the screen. Choose this tab, then Share.", ICON.shot); }
    const v = el("video", { muted: true, srcObject: s }); await v.play(); await wait(350); const c = el("canvas", { width: v.videoWidth, height: v.videoHeight }); c.getContext("2d").drawImage(v, 0, 0); s.getTracks().forEach((t) => t.stop());
    const cut = el("i"), box = el("div", { id: "snip" }, c, cut, el("p", { className: "acrylic", textContent: "Drag to choose an area, or click to keep it all. Esc cancels." })); document.body.append(box); const quit = (e) => { if (e.key === "Escape") { e.stopPropagation(); box.remove(); removeEventListener("keydown", quit, true); } }; addEventListener("keydown", quit, true);
    box.onpointerdown = (e) => { const X = e.clientX, Y = e.clientY; let r = null; follow((m) => { r = { x: Math.min(X, m.clientX), y: Math.min(Y, m.clientY), w: Math.abs(m.clientX - X), h: Math.abs(m.clientY - Y) }; Object.assign(cut.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" }); }, async () => { box.remove(); removeEventListener("keydown", quit, true); if (!r || r.w < 8 || r.h < 8) r = { x: 0, y: 0, w: innerWidth, h: innerHeight }; const k = c.width / innerWidth, q = c.height / innerHeight, o = el("canvas", { width: r.w * k, height: r.h * q }); o.getContext("2d").drawImage(c, -r.x * k, -r.y * q); const b = await new Promise((d) => o.toBlob(d)), p = await FS.add(FS.HOME + "/Pictures", new File([b], `Screenshot ${new Date().toLocaleString("sv").replace(/:/g, ".")}.png`, { type: "image/png" })).catch(() => null); navigator.clipboard?.write?.([new ClipboardItem({ "image/png": b })]).catch(() => {}); notify(p ? "Screenshot saved" : "Couldn't save it", p ? "It's in Pictures." : "Storage is full.", ICON.shot); if (p) open("photos", p); }); };
  }
  let shown = null;
  function showDesktop() { const o = wins.filter((w) => !w.min && w.room === room); if (o.length) { shown = o.sort((a, b) => a.z - b.z); o.forEach(minimize); } else if (shown) { shown.filter((w) => wins.includes(w)).forEach((w) => focus(w, false)); shown = null; } }

  /* ---------- taskbar ---------- */
  const bar = $("#bar"), appsBox = $("#apps");
  function drawBar() {
    const now = front(), ids = [...prefs.pins, ...new Set(wins.map((w) => w.id).filter((id) => !prefs.pins.includes(id)))], have = new Map([...appsBox.children].map((b) => [b.dataset.app, b]));
    appsBox.replaceChildren(...ids.map((id) => {
      let b = have.get(id); if (!b) { b = el("button", { type: "button", data: { app: id }, aria: { label: APPS[id].name } }, img(APPS[id].icon)); b.onclick = () => { if (b.dataset.moved) return delete b.dataset.moved; press(id); }; b.onpointerdown = (e) => slide(e, b); b.oncontextmenu = (e) => { e.preventDefault(); peekOff(); jump(id, b); }; b.onauxclick = (e) => { if (e.button === 1) open(id); }; }
      const mine = wins.filter((w) => w.id === id); b.classList.toggle("run", !!mine.length); b.classList.toggle("many", mine.length > 1); b.classList.toggle("now", now?.id === id); return b;
    })); dock.classList.toggle("tight", ids.length * 52 + 300 > innerWidth - 560);
  }
  function slide(e, b) { // pinned apps can be dragged into another order
    if (e.button || !prefs.pins.includes(b.dataset.app)) return; const x = e.clientX, box = b.getBoundingClientRect(); let on = false;
    follow((m) => {
      if (!on && Math.abs(m.clientX - x) < 7) return; if (!on) { on = true; peekOff(); b.classList.add("slide"); } const mates = [...appsBox.children].filter((k) => prefs.pins.includes(k.dataset.app)), mid = box.x + m.clientX - x + box.width / 2, from = mates.indexOf(b);
      const to = clamp(mates.filter((k) => k !== b).filter((k) => { const r = k.getBoundingClientRect(); return r.x + r.width / 2 < mid; }).length, 0, mates.length - 1); if (to !== from) { const rest = mates.filter((k) => k !== b); rest.splice(to, 0, b); appsBox.prepend(...rest); prefs.pins = rest.map((k) => k.dataset.app); } b.style.translate = ""; b.style.translate = m.clientX - x - (b.getBoundingClientRect().x - box.x) + "px 0";
    }, () => { if (!on) return; b.classList.remove("slide"); b.style.translate = ""; b.dataset.moved = 1; setTimeout(() => delete b.dataset.moved, 60); save(); });
  }
  function press(id) { peekOff(); const mine = wins.filter((w) => w.id === id), now = front(); if (viewing) taskView(false); if (!mine.length) open(id); else if (mine.length === 1) now === mine[0] ? minimize(now) : focus(mine[0]); else focus(now?.id === id ? mine.sort((a, b) => a.z - b.z)[0] : mine.sort((a, b) => b.z - a.z)[0]); }
  function jump(id, b) {
    const r = b.getBoundingClientRect(), mine = wins.filter((w) => w.id === id), pinned = prefs.pins.includes(id), files = id === "files" ? [["Desktop", "/Desktop"], ["Documents", "/Documents"], ["Downloads", "/Downloads"], ["Pictures", "/Pictures"]].map(([n, p]) => ({ label: n, icon: FS.info(FS.HOME + p).icon && ICON[FS.info(FS.HOME + p).icon], fn: () => open("files", FS.HOME + p) })) : [];
    const m = menu([...files, files.length ? null : undefined, { label: APPS[id].name, icon: APPS[id].icon, fn: () => (APPS[id].many || !mine.length ? open(id) : focus(mine[0])) }, { label: pinned ? "Remove from dock" : "Keep in dock", icon: "pin", fn: () => set("pins", pinned ? prefs.pins.filter((x) => x !== id) : [...prefs.pins, id]) }, mine.length ? { label: mine.length > 1 ? "Close all windows" : "Close window", icon: "close", fn: () => mine.forEach(close) } : undefined].filter((x) => x !== undefined), 0, 0);
    m.style.left = clamp(r.x + r.width / 2 - m.offsetWidth / 2, 8, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = innerHeight - DOCK - m.offsetHeight - 6 + "px";
  }
  const shotOf = (w, W = 208, H = 118) => { const p = LIVE.preview(w, W, H); return el("div", { className: "preview" + (w.app.dark ? " dark" : "") + (p ? " real" : ""), style: w.tone ? `background:${w.tone}` : "" }, ...(p ? [p] : [el("i"), img(w.app.icon)])); };
  let peekTimer = 0; const peek = $("#peek");
  const peekOff = () => { clearTimeout(peekTimer); peek.hidden = true; fade(null); }, fade = (w) => { document.body.classList.toggle("glimpse", !!w); for (const x of wins) x.el.classList.toggle("lit", x === w); };
  const dock = $("#dock"); $("#btn-start img").src = ICON.launch; $("#dock-trash").onclick = () => open("files", "trash:"); $("#dock-trash").oncontextmenu = (e) => { e.preventDefault(); menu([{ label: "Open", icon: "open", fn: () => open("files", "trash:") }, { label: "Empty Trash", icon: "trash", off: !FS.bin().length, danger: true, fn: emptyTrash }], e.clientX - 60, innerHeight - DOCK - 90); };
  // Icons grow towards the pointer, the nearest most.
  dock.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || calm.matches || prefs.motion === "never") return; for (const b of dock.querySelectorAll("#mid>button,#apps>button")) { const r = b.getBoundingClientRect(), d = Math.abs(e.clientX - r.x - r.width / 2); b.style.setProperty("--k", d > 130 ? 0 : (Math.cos(d / 130 * Math.PI) + 1) / 2); } }); dock.addEventListener("pointerleave", () => { for (const b of dock.querySelectorAll("button")) b.style.removeProperty("--k"); document.body.classList.remove("dockup"); });
  $("#edge").onpointerenter = $("#edge").onclick = () => document.body.classList.add("dockup"); addEventListener("pointerdown", (e) => { if (!e.target.closest?.("#dock,#edge")) document.body.classList.remove("dockup"); }, true);
  // The menu bar: what the window in front can do, places to go, and help.
  const under = (b, list) => { document.body.dataset.mb = b.matches(".mb") ? 1 : ""; const r = b.getBoundingClientRect(); flyout(null); menu(list, r.x, r.bottom + 5); };
  const tell = (cmd) => { const w = front(), d = w?.frame.contentDocument; try { w.frame.contentWindow.focus(); d.execCommand(cmd); } catch {} };
  const MENUS = {
    file: () => { const w = front(); return [{ label: "New Finder window", icon: ICON.filesapp, fn: () => open("files") }, { label: "New browser window", icon: ICON.browser, fn: () => open("browser") }, { label: "New text document", icon: ICON.file, fn: () => open("editor") }, null, { label: "Close window", hint: "Alt+Q", off: !w, fn: () => close(w) }, { label: "Close all windows", off: !wins.length, fn: () => [...wins].forEach(close) }]; },
    edit: () => { const w = front(); return [["Undo", "undo", "Ctrl+Z"], ["Redo", "redo", "Ctrl+Y"], null, ["Cut", "cut", "Ctrl+X"], ["Copy", "copy", "Ctrl+C"], ["Select all", "selectAll", "Ctrl+A"]].map((x) => x && { label: x[0], hint: x[2], off: !w, fn: () => tell(x[1]) }).concat(null, { label: "Emoji", hint: "Alt+.", fn: () => pickerAt("emoji") }); },
    window: () => { const w = front(); return [{ label: "Minimize", off: !w, fn: () => minimize(w) }, { label: w?.max ? "Restore" : "Fill the screen", off: !w, fn: () => maximize(w) }, { label: "Left half", off: !w, fn: () => { snap(w, HALF.left); assist(w); } }, { label: "Right half", off: !w, fn: () => { snap(w, HALF.right); assist(w); } }, null, ...wins.slice().sort((a, b) => a.n - b.n).slice(0, 9).map((x) => ({ label: x.title.slice(0, 40), icon: x.app.icon, on: x === w, fn: () => focus(x) })), wins.length ? null : undefined, { label: "Close", icon: "close", hint: "Alt+Q", off: !w, fn: () => close(w) }].filter((x) => x !== undefined); },
    view: () => [{ label: "Open windows", hint: "Alt+W", fn: () => taskView() }, { label: "Show desktop", icon: "monitor", hint: "Alt+D", fn: showDesktop }, { label: "Widgets", hint: "Alt+B", fn: () => flyout("board") }, null, { label: "Dark mode", on: prefs.theme === "dark", fn: () => set("theme", prefs.theme === "dark" ? "light" : "dark") }, { label: "Night light", on: prefs.night, fn: () => set("night", !prefs.night) }, { label: "Desktop icons", on: prefs.showIcons, fn: () => set("showIcons", !prefs.showIcons) }, null, { label: "Fullscreen", icon: "full", fn: () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {}) }],
    go: () => [["Desktop", "/Desktop", "desktop"], ["Documents", "/Documents", "documents"], ["Downloads", "/Downloads", "downloads"], ["Pictures", "/Pictures", "pictures"]].map(([n, p, i]) => ({ label: n, icon: ICON[i], fn: () => open("files", FS.HOME + p) })).concat(null, ["browser", "games", "cherry", "settings"].map((k) => ({ label: APPS[k].name, icon: APPS[k].icon, fn: () => open(k) })), null, { label: "Run", icon: "run", hint: "Alt+R", fn: run }),
    help: () => [{ label: "Take the tour", fn: () => SETUP.tour() }, { label: "Search everything", icon: "search", hint: "Ctrl+Space", fn: () => flyout("start") }, { label: "Emoji", hint: "Alt+.", fn: () => pickerAt("emoji") }, { label: "Clipboard", hint: "Alt+V", fn: () => pickerAt("clips") }, null, { label: "Diagnostics", icon: ICON.diag, fn: () => open("diag") }],
  };
  for (const b of $$("#bar .mb")) { b.onclick = (e) => { e.stopPropagation(); under(b, MENUS[b.dataset.menu]()); }; b.onpointerenter = () => { if ($$(".menu").length && document.body.dataset.mb) under(b, MENUS[b.dataset.menu]()); }; }
  $("#app-name").onclick = (e) => { e.stopPropagation(); const w = front(); under($("#app-name"), w ? [{ label: "New window", off: !w.app.many, fn: () => open(w.id) }, { label: "Volume and settings", icon: "gear", fn: () => flyout("quick") }, null, { label: "Close " + w.app.name, icon: "close", hint: "Alt+Q", fn: () => close(w) }] : [{ label: "Change wallpaper", fn: () => open("settings", "look") }, { label: "Settings", icon: "gear", fn: () => open("settings") }]); };
  $("#btn-menu").onclick = (e) => { e.stopPropagation(); under($("#btn-menu"), [{ label: "About this MathBook", icon: "info", fn: () => open("settings", "about") }, null, { label: "Settings", icon: "gear", fn: () => open("settings") }, { label: "App Store", icon: ICON.store, fn: () => open("store") }, { label: "Task Manager", icon: ICON.monitor, fn: () => open("monitor") }, null, { label: "Lock", icon: "lock", hint: "Alt+L", fn: lock }, { label: "Sleep", icon: "moon", fn: sleep }, { label: "Restart", icon: "restart", fn: () => off("Restarting") }, { label: "Shut down", icon: "power", fn: () => off("Shutting down") }, null, { label: "Leave to Math Hacks", fn: () => { location.href = "/"; } }]); };
  dock.addEventListener("pointerover", (e) => {
    const b = e.target.closest("button"); if (!b || e.pointerType === "touch") return; clearTimeout(peekTimer); const id = b.dataset.app, mine = wins.filter((w) => w.id === id), label = b.getAttribute("aria-label");
    peekTimer = setTimeout(() => {
      peek.className = "acrylic" + (mine.length ? " cards" : ""); peek.replaceChildren(...(mine.length ? mine.map((w) => el("div", { className: "card", onclick: () => { peekOff(); focus(w); }, onpointerenter: () => fade(w), onpointerleave: () => fade(null) }, el("div", {}, img(w.app.icon), el("span", { textContent: w.title }), button("close", "Close " + w.title, (x) => { x.stopPropagation(); close(w); peekOff(); })), shotOf(w))) : [el("span", { textContent: label })]));
      peek.hidden = false; const r = b.getBoundingClientRect(); peek.style.left = clamp(r.x + r.width / 2 - peek.offsetWidth / 2, 8, innerWidth - peek.offsetWidth - 8) + "px";
    }, peek.hidden ? 420 : 90);
  });
  dock.addEventListener("pointerleave", () => { clearTimeout(peekTimer); peekTimer = setTimeout(peekOff, 220); }); peek.addEventListener("pointerenter", () => clearTimeout(peekTimer)); peek.addEventListener("pointerleave", () => { peekTimer = setTimeout(peekOff, 160); });
  dock.oncontextmenu = (e) => { e.preventDefault(); if (e.target.closest("#apps button")) return; menu([{ label: "Task Manager", icon: ICON.monitor, fn: () => open("monitor") }, { label: "Show desktop", icon: "monitor", hint: "Alt+D", fn: showDesktop }, null, { label: "Dock settings", icon: "gear", fn: () => open("settings", "taskbar") }], e.clientX, innerHeight - DOCK - 130); };

  let battery = null; navigator.getBattery?.().then((b) => { battery = b; b.onlevelchange = b.onchargingchange = () => { drawTray(); calmWall(); }; drawTray(); calmWall(); }).catch(() => {});
  function drawTray() {
    const q = $("#tray-quick"), bat = battery && el("i", { className: "bat" + (battery.charging ? " chg" : battery.level < .2 ? " low" : "") }, el("b", { style: `width:${battery.level * 100}%` }));
    $("#lock-state").replaceChildren(...[glyph(navigator.onLine ? "wifi" : "nowifi"), bat?.cloneNode(true)].filter(Boolean)); q.replaceChildren(...[glyph(navigator.onLine ? "wifi" : "nowifi"), glyph(prefs.mute || !prefs.vol ? "mute" : "sound"), bat].filter(Boolean));
    const c = $("#tray-bell"); c.replaceChildren(...(prefs.quiet ? [glyph("belloff")] : notes.length ? [el("em", { textContent: notes.length })] : [])); c.hidden = !prefs.quiet && !notes.length;
  }
  addEventListener("online", drawTray); addEventListener("offline", drawTray);
  let lastTick = "";
  const time = (d = nowTz()) => d.toLocaleTimeString([], prefs.h24 ? { hour: "2-digit", minute: "2-digit", hour12: false } : { hour: "numeric", minute: "2-digit" });
  function tick(force) { const d = nowTz(), t = time(d); if (t === lastTick && !force) return; lastTick = t; $("#tray-clock").replaceChildren(el("span", { textContent: t }), el("span", { textContent: d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }).replace(",", "") })); const [hh, mm] = t.replace(/\s?[AP]M$/i, "").split(":"), TONES = ["#c9e58a", "#c3ab93", "#eab98a", "#a9c8ea", "#dba6c4", "#8fd9c3"]; $("#lock-time").replaceChildren(el("b", { textContent: hh }), el("i", { textContent: ":" }), el("b", { textContent: mm, style: "color:" + TONES[d.getMinutes() % 6] })); $("#lock-time").setAttribute("aria-label", t); $("#lock-date").textContent = d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }); if (!$("#lock").hidden) lockCards(); }
  function drawMonth() { // the calendar beside the clock
    const d = nowTz(), y = d.getFullYear(), m = d.getMonth(), n = new Date(y, m + 1, 0).getDate(), c = PLACES.find(prefs.tz || PLACES.here(), prefs.city); $("#lock-cal").replaceChildren(el("header", {}, el("b", { textContent: d.toLocaleDateString([], { month: "long" }) }), el("small", { textContent: y })), el("div", { className: "month" }, ...["S", "M", "T", "W", "T", "F", "S"].map((x) => el("i", { textContent: x })), ...Array(new Date(y, m, 1).getDay()).fill().map(() => el("span")), ...Array.from({ length: n }, (_, i) => el("b", { textContent: i + 1, className: i + 1 === d.getDate() ? "on" : "" }))), el("footer", {}, el("span", {}, PLACES.flag(c.code), prefs.city || c.name), el("small", { textContent: prefs.h24 ? "24H" : "12H" })));
  }
  function lockCards() { // the weather and the next reminder
    const wx = LIVE.glance(0), next = todo.filter((x) => x.at > Date.now() && !x.done).sort((a, b) => a.at - b.at)[0];
    drawMonth(); $("#lock-cards").replaceChildren(...[wx && el("section", {}, ...wx), next && el("section", {}, el("header", {}, el("b", { textContent: "Reminder" }), el("small", { textContent: new Date(next.at).toDateString() === new Date().toDateString() ? time(new Date(nowTz().getTime() + next.at - Date.now())) : new Date(next.at).toLocaleDateString([], { weekday: "short" }) })), el("p", { textContent: ACC.locked() ? "You have a reminder" : next.t }))].filter(Boolean));
  }
  setInterval(tick, 1000);

  /* ---------- flyouts ---------- */
  const FLY = { board: () => LIVE.board($("#board")), picker: () => LIVE.picker($("#picker")), start: drawStart, quick: drawQuick, cal: () => { month = nowTz(); drawCal(); } };
  function flyout(name) {
    closeMenus(); peekOff();
    for (const id in FLY) { const f = $("#" + id), on = id === name && f.hidden; if (on) { FLY[id](); f.hidden = false; f.classList.remove("out"); if (id === "start") $("#find").focus(); } else if (!f.hidden) { f.classList.add("out"); setTimeout(() => { if (f.classList.contains("out")) f.hidden = true; }, 120); } }
    for (const [id, b] of [["board", "#btn-board"], ["start", "#btn-start"], ["quick", "#tray-quick"], ["cal", "#tray-clock"]]) $(b).setAttribute("aria-expanded", id === name && !$("#" + id).classList.contains("out"));
  }
  for (const [b, id] of [["#btn-board", "board"], ["#btn-start", "start"], ["#btn-search", "start"], ["#tray-quick", "quick"], ["#tray-clock", "cal"], ["#tray-bell", "cal"]]) $(b).onclick = (e) => { e.stopPropagation(); if (viewing) taskView(false); flyout($("#" + id).hidden || $("#" + id).classList.contains("out") ? id : null); };
  $("#btn-spot").onclick = (e) => { e.stopPropagation(); flyout($("#start").hidden ? "start" : null); }; $("#top-me").onclick = (e) => { e.stopPropagation(); under($("#top-me"), [{ label: "Account settings", icon: "user", fn: () => open("settings", "account") }, { label: "Wallpaper and look", icon: "picture", fn: () => open("settings", "look") }, null, { label: "Lock", icon: "lock", hint: "Alt+L", fn: lock }, { label: "Restart", icon: "restart", fn: () => off("Restarting") }, { label: "Shut down", icon: "power", fn: () => off("Shutting down") }]); }; $("#btn-task").onclick = () => taskView(); $("#peekdesk").onclick = showDesktop; $("#tvback").onclick = () => taskView(false);
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest) return; if (!e.target.closest(".menu")) closeMenus(); if (!e.target.closest(".flyout,#bar,#dock,.menu,#toasts")) flyout(null); if (!e.target.closest("#layouts")) $("#layouts")?.remove(); }, true);

  const PAGES = [["Display", "display", "brightness night light"], ["Sound", "sound", "volume"], ["Personalization", "look", "wallpaper theme dark light accent color background"], ["Dock", "taskbar", "icons center clock"], ["Account", "account", "name"], ["Protection", "safety", "security check virus phishing engine"], ["Privacy", "privacy", "tab cloak panic key lock"], ["Apps", "apps", "uninstall startup reopen windows"], ["Screen saver", "saver", "idle"], ["Storage", "storage", "files space reset"], ["About", "about", "system version"]];
  let allApps = false;
  function drawStart(q = "") {
    const s = $("#start-body"), row = (icon, name, sub, fn, more) => el("button", { type: "button", className: "row", onclick: fn, oncontextmenu: more }, icon, el("span", {}, el("b", { textContent: name }), sub ? el("small", { textContent: sub }) : null));
    const appMenu = (id) => (e) => { e.preventDefault(); const p = prefs.pins.includes(id), d = prefs.desk.includes(id); menu([{ label: "Open", icon: "open", fn: () => open(id) }, null, { label: p ? "Remove from dock" : "Keep in dock", icon: "pin", fn: () => set("pins", p ? prefs.pins.filter((x) => x !== id) : [...prefs.pins, id]) }, { label: d ? "Remove from desktop" : "Add to desktop", icon: "monitor", fn: () => set("desk", d ? prefs.desk.filter((x) => x !== id) : [...prefs.desk, id]) }], e.clientX, e.clientY); };
    const fileRow = (f, sub) => row(img(ICON[f.icon]), f.name, sub, () => openFile(f.path)); q = q.trim().toLowerCase();
    if (q) {
      const score = ([, a]) => (a.name.toLowerCase().startsWith(q) ? 0 : a.name.toLowerCase().includes(q) ? 1 : 2), apps = Object.entries(APPS).filter(([, a]) => (a.name + " " + (a.words || "")).toLowerCase().includes(q)).sort((a, b) => score(a) - score(b)).slice(0, 6), files = FS.find(q).slice(0, 5), found = gameHits(q), pages = PAGES.filter((p) => (p[0] + " " + p[2]).toLowerCase().includes(q)).slice(0, 4), web = $("#find").value.trim();
      s.className = "results"; s.replaceChildren(...[["Apps", apps.map(([id, a]) => row(img(a.icon), a.name, "App", () => open(id), appMenu(id)))], ["Games", found.map((g) => row(Object.assign(img(g.image || letterIcon(g.name), "cover"), { referrerPolicy: "no-referrer", onerror() { this.onerror = null; this.src = letterIcon(g.name); } }), g.name, g.genre || "Game", () => open(install(g)), gameMenu(g)))], ["Files", files.map((f) => fileRow(f, f.path.replace(FS.HOME, "Home")))], ["Settings", pages.map(([n, id]) => row(img(ICON.settings), n, "Settings", () => open("settings", id)))], ["Web", [row(glyph("search"), web, "Search the web", () => open("browser", web))]]].filter(([, r]) => r.length).flatMap(([t, r]) => [el("h3", { textContent: t }), ...r]));
      s.querySelector(".row")?.classList.add("best"); return;
    }
    const tile = (id) => el("button", { type: "button", className: "tile", onclick: () => open(id), oncontextmenu: appMenu(id) }, img(APPS[id].icon), el("span", { textContent: APPS[id].name }));
    const head = (t, label, fn) => el("header", {}, el("h3", { textContent: t }), label ? el("button", { type: "button", onclick: fn }, label) : null);
    if (allApps) { s.className = "all"; const ids = Object.keys(APPS).filter((id) => !APPS[id].hidden && (!APPS[id].game || isIn(id))).sort((a, b) => APPS[a].name.localeCompare(APPS[b].name)); let letter = ""; s.replaceChildren(head("All apps", "Back", (e) => { e.stopPropagation(); allApps = false; drawStart(); }), ...ids.flatMap((id) => { const l = /\d/.test(APPS[id].name[0]) ? "#" : APPS[id].name[0].toUpperCase(), r = row(img(APPS[id].icon), APPS[id].name, "", () => open(id), appMenu(id)); return l === letter ? [r] : ((letter = l), [el("h3", { textContent: l }), r]); })); return; }
    const main = [...new Set([...prefs.pins, "cherry", "chat", "ai", "cinema", "manga", "cloud", "store", "photos", "camera", "writer", "sheets", "editor", "paint", "calculator", "clock", "player", "wallpapers", "vm", "monitor", "links", ...Object.keys(APPS)])].filter((id) => APPS[id] && !APPS[id].hidden && (!APPS[id].game || isIn(id))), ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "Just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
    const recent = prefs.recent.filter((r) => (r.t === "app" ? APPS[r.v] && !main.slice(0, 6).includes(r.v) : FS.node(r.v) !== undefined)).slice(0, 6);
    s.className = "home"; s.replaceChildren(head("Apps", "All apps", (e) => { e.stopPropagation(); allApps = true; drawStart(); s.scrollTop = 0; }), el("div", { className: "tiles" }, ...main.slice(0, 30).map(tile)), head("Recent"), el("div", { className: "recent" }, ...(recent.length ? recent.map((r) => (r.t === "app" ? row(img(APPS[r.v].icon), APPS[r.v].name, ago(r.at), () => open(r.v)) : fileRow(FS.info(r.v), ago(r.at)))) : [el("p", { textContent: "Apps and files you open will show up here." })])));
  }
  // The games library is read the first time something is searched for.
  let library = null, asking = null;
  function gameHits(q) {
    if (q.length < 2) return []; if (!library) { asking ||= fetch("/api/games").then((r) => r.json()).then((l) => { library = l.filter((g) => !g.quiet && !g.cloud && !String(g.url).startsWith("/")); for (const g of library) g._n = g.name.toLowerCase().replace(/[^a-z0-9]+/g, ""); if (!$("#start").hidden && $("#find").value.trim()) drawStart($("#find").value); }).catch(() => { asking = null; }); return []; }
    const k = q.replace(/[^a-z0-9]+/g, ""); if (!k) return []; return library.filter((g) => g._n.includes(k)).sort((a, b) => b._n.startsWith(k) - a._n.startsWith(k) || b.pop - a.pop).slice(0, 5);
  }
  const gameMenu = (g) => (e) => { e.preventDefault(); menu([{ label: "Play", icon: "play", fn: () => open(install(g)) }, null, { label: hasGame(g, "pins") ? "Remove from dock" : "Keep in dock", icon: "pin", fn: () => addGame(g, "pins") }, { label: hasGame(g, "desk") ? "Remove from desktop" : "Add to desktop", icon: "monitor", fn: () => addGame(g, "desk") }], e.clientX, e.clientY); };
  $("#find").oninput = (e) => { allApps = false; drawStart(e.target.value); }; $("#find").onkeydown = (e) => { const rows = $$("#start-body .row"), i = rows.findIndex((r) => r.classList.contains("best")); if (e.key === "Enter") rows[Math.max(0, i)]?.click(); if (/^Arrow(Up|Down)$/.test(e.key) && rows.length) { e.preventDefault(); rows[i]?.classList.remove("best"); const n = rows[clamp(i + (e.key === "ArrowDown" ? 1 : -1), 0, rows.length - 1)]; n.classList.add("best"); n.scrollIntoView({ block: "nearest" }); } };
  $("#me").onclick = (e) => { e.stopPropagation(); const r = $("#me").getBoundingClientRect(); menu([{ label: "Change account settings", icon: "user", fn: () => open("settings", "account") }, { label: "Lock", icon: "lock", hint: "Alt+L", fn: lock }], r.x, r.y - 92); };
  $("#start").addEventListener("click", (e) => { if (!e.target.closest("button,label,input")) flyout(null); });
  $("#power").onclick = (e) => { e.stopPropagation(); const r = $("#power").getBoundingClientRect(); menu([{ label: "Sleep", icon: "moon", fn: sleep }, { label: "Shut down", icon: "power", fn: () => off("Shutting down") }, { label: "Restart", icon: "restart", fn: () => off("Restarting") }, null, { label: "Leave to Math Hacks", icon: "exit", fn: () => { location.href = "/"; } }], r.right - 200, r.y - 170); };

  /* quick settings */
  let playing = [], mixing = false;
  const mix = (id, v) => { prefs.mix = { ...prefs.mix, [id]: v }; save(); media(); };
  function mixRows() {
    const ids = [...new Set(wins.map((w) => w.id))], bar = (id) => { const i = el("input", { type: "range", min: 0, max: 100, value: prefs.mix?.[id] ?? 100, title: APPS[id].name, aria: { label: APPS[id].name + " volume" }, oninput: () => { mix(id, +i.value); i.style.setProperty("--v", i.value + "%"); } }); i.style.setProperty("--v", i.value + "%"); return el("label", {}, img(APPS[id].icon), i); };
    return el("div", { className: "mix" }, ...(ids.length ? ids.map(bar) : [el("p", { textContent: "Open an app and it gets its own volume here." })]));
  }
  function drawQuick() {
    const tile = (g, name, on, fn) => el("button", { type: "button", aria: { pressed: !!on }, onclick: async (e) => { e.stopPropagation(); await fn(); drawQuick(); } }, glyph(g), el("span", { textContent: name })), slide = (g, label, key, min) => { const i = el("input", { type: "range", min, max: 100, value: prefs[key], aria: { label }, oninput: (e) => { if (key === "vol") prefs.mute = false; set(key, +e.target.value); i.style.setProperty("--v", (i.value - min) / (100 - min) * 100 + "%"); }, onchange: () => key === "vol" && chime("note") }); i.style.setProperty("--v", (i.value - min) / (100 - min) * 100 + "%"); return el("label", {}, key === "vol" ? button(prefs.mute ? "mute" : "sound", "Mute", (e) => { e.stopPropagation(); e.preventDefault(); set("mute", !prefs.mute); drawQuick(); }) : glyph(g), i); };
    const p = playing[0];
    $("#quick").replaceChildren(...[p && el("div", { className: "now" }, img(p.win.app.icon), el("div", {}, el("b", { textContent: p.win.title }), el("small", { textContent: p.el.paused ? "Paused" : "Playing" })), button(p.el.paused ? "play" : "pause", p.el.paused ? "Play" : "Pause", (e) => { e.stopPropagation(); p.el.paused ? p.el.play() : p.el.pause(); setTimeout(drawQuick, 60); })),
      el("div", { className: "tiles" }, tile(navigator.onLine ? "wifi" : "nowifi", navigator.onLine ? "Connected" : "Offline", navigator.onLine, () => {}), tile("theme", "Dark mode", prefs.theme === "dark", () => set("theme", prefs.theme === "dark" ? "light" : "dark")), tile("moon", "Night light", prefs.night, () => set("night", !prefs.night)), tile("belloff", "Do not disturb", prefs.quiet, () => set("quiet", !prefs.quiet)), tile("full", "Fullscreen", document.fullscreenElement, () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {})), tile("lock", "Lock", false, () => { flyout(null); lock(); })),
      slide("sun", "Brightness", "bright", 35), (() => { const s = slide("sound", "Volume", "vol", 0), b = button("mixer", "Volume of each app", (e) => { e.stopPropagation(); e.preventDefault(); mixing = !mixing; drawQuick(); }); b.setAttribute("aria-expanded", mixing); s.append(b); return s; })(), mixing ? mixRows() : null,
      el("footer", {}, el("span", { textContent: battery ? `${Math.round(battery.level * 100)}%${battery.charging ? " charging" : ""}` : "" }), button("gear", "All settings", () => open("settings")))].filter(Boolean));
  }

  /* Run: an app, a file, a website, or a command people know from other computers */
  const KNOWN = { cmd: "terminal", powershell: "terminal", bash: "terminal", wt: "terminal", explorer: "files", notepad: "editor", calc: "calculator", mspaint: "paint", taskmgr: "monitor", control: "settings", "ms-settings:": "settings", msinfo32: "settings:about", winver: "settings:about", sndvol: "settings:sound", desk: "settings:display", chrome: "browser", edge: "browser", msedge: "browser", firefox: "browser", iexplore: "browser", word: "writer", winword: "writer", excel: "sheets", wmplayer: "player", snippingtool: "shot", appwiz: "settings:apps", regedit: "", shutdown: "!off", logoff: "!lock", lock: "!lock" };
  async function run() {
    flyout(null); const past = read("mhos.run", []), v = await ask("Run", "Type the name of an app, a folder, a website or a command, and Math Hacks OS opens it.", "OK", past[0] || ""); if (!v) return;
    const word = v.toLowerCase().replace(/\.(exe|msc|cpl)$/, ""), known = KNOWN[word], name = Object.keys(APPS).find((id) => id === word || APPS[id].name.toLowerCase() === word), path = FS.resolve(v.replace(/^c:\\?/i, "/").replace(/\\/g, "/")); let ok = true;
    if (known === "!off") off("Shutting down"); else if (known === "!lock") lock(); else if (known) { const [id, page] = known.split(":"); open(id, page); } else if (name) open(name); else if (/^https?:\/\//i.test(v) || /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(v)) open("browser", v); else if (/^[~/]|^c:/i.test(v) && FS.node(path) !== undefined) openFile(path); else ok = false;
    if (ok) localStorage.setItem("mhos.run", JSON.stringify([v, ...past.filter((x) => x !== v)].slice(0, 20))); else notify("Can't find “" + v.slice(0, 60) + "”", "Check the name and try again.", ICON.run);
  }
  // Right-click on Start, or Alt+X
  function quickMenu() {
    flyout(null); const m = menu([{ label: "Installed apps", icon: "apps", fn: () => open("settings", "apps") }, { label: "Task Manager", icon: "cpu", fn: () => open("monitor") }, { label: "Settings", icon: "gear", fn: () => open("settings") }, { label: "Files", icon: "folder", hint: "Alt+E", fn: () => open("files") }, { label: "Terminal", icon: "term", fn: () => open("terminal") }, null, { label: "Search", icon: "search", hint: "Ctrl+Space", fn: () => flyout("start") }, { label: "Run", icon: "run", hint: "Alt+R", fn: run }, null, { label: "Power", icon: "power", sub: [{ label: "Lock", icon: "lock", fn: lock }, { label: "Sleep", icon: "moon", fn: sleep }, { label: "Shut down", icon: "power", fn: () => off("Shutting down") }, { label: "Restart", icon: "restart", fn: () => off("Restarting") }] }, { label: "Desktop", icon: "monitor", hint: "Alt+D", fn: showDesktop }], 0, 0), r = $("#btn-start").getBoundingClientRect();
    m.style.left = clamp(r.x - 6, 8, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = r.y - m.offsetHeight - 14 + "px";
  }
  $("#btn-start").oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); quickMenu(); };
  // The volume slider reaches audio and video inside this site's own windows. At 100% nothing is touched.
  // Each app has its own volume too (the mixer), on top of the computer's. Websites live on another address
  // (js/engine.js): they're asked to change it themselves.
  const VIEW = (() => { const v = decodeURIComponent(/(?:^|; )__pd_view=([^;]*)/.exec(document.cookie)?.[1] || ""); return !v ? "" : /^\d+$/.test(v) ? location.protocol + "//" + location.hostname + ":" + v : v; })(), sent = new WeakMap();
  const mixOf = (id) => { const m = prefs.mix?.[id]; return m === undefined ? 1 : m / 100; };
  function media() {
    playing = [];
    for (const w of wins) { const v = (prefs.mute ? 0 : prefs.vol / 100) * mixOf(w.id); (function walk(win, depth) { try { for (const m of win.document.querySelectorAll("audio,video")) { if (m.__set === undefined || Math.abs(m.volume - m.__set) > .005) m.__base = m.volume; if (v < 1 || m.__set !== undefined) { const want = m.__base * v; m.volume = want; m.__set = m.volume; } if (m.currentSrc && !m.muted && (!m.paused || m.__on) && m.duration > 3) { m.__on = true; playing.push({ win: w, el: m, name: win.document.title || w.title }); } } if (depth < 3) for (let i = 0; i < win.length; i++) walk(win[i], depth + 1); } catch { if (VIEW && (v !== 1 || (sent.has(win) && sent.get(win) !== 1))) { sent.set(win, v); try { win.postMessage({ __pd: "do", what: "volume", v }, VIEW); } catch {} } } })(w.frame.contentWindow, 0); }
    playing.sort((a, b) => a.el.paused - b.el.paused); { const p = playing.find((x) => !x.el.paused), n = $("#notch"); n.classList.toggle("live", !!p); if (p && n.dataset.t !== p.name) { n.dataset.t = p.name; $("span", n).textContent = p.name; } n.onclick = p ? () => focus(p.win) : null; const k = playing.map((x) => x.name + x.el.paused).join("|"); if (k !== media.k) { media.k = k; if (prefs.widgets.includes("media")) drawWidgets(); } }
  }
  setInterval(() => { if (!document.hidden && wins.length) media(); }, 1200);

  /* calendar + notifications */
  let month = new Date();
  function drawCal() {
    const now = nowTz(), y = month.getFullYear(), m = month.getMonth(), first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay()), grid = el("div", { className: "days" }, ...["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => el("i", { textContent: d }))), turn = (n) => (e) => { e.stopPropagation(); month = new Date(y, m + n, 1); drawCal(); };
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); grid.append(el("b", { textContent: d.getDate(), className: (d.getMonth() === m ? "" : "dim ") + (d.toDateString() === now.toDateString() ? "today" : "") })); }
    $("#cal").replaceChildren(el("section", { className: "notes" }, el("header", {}, el("h3", { textContent: "Notifications" }), notes.length ? el("button", { type: "button", onclick: (e) => { e.stopPropagation(); notes = []; drawTray(); drawCal(); } }, "Clear all") : null), ...(notes.length ? notes.slice(0, 6).map((n) => el("button", { type: "button", className: "note", onclick: () => { flyout(null); n.act?.(); } }, img(n.icon), el("span", {}, el("b", { textContent: n.title }), el("small", { textContent: n.body })), el("time", { textContent: time(n.at) }))) : [el("p", { textContent: "No new notifications" })])),
      el("section", {}, el("header", {}, el("h3", { textContent: month.toLocaleDateString([], { month: "long", year: "numeric" }) }), button("up", "Previous month", turn(-1)), button("down", "Next month", turn(1))), grid));
  }

  /* ---------- desktop files and shortcuts ---------- */
  const desk = $("#desk"), HERE = FS.HOME + "/Desktop"; let items = [], picked = new Set(), anchor = null;
  const CELL = { s: [82, 88], m: [98, 112], l: [124, 142] };
  function drawDesk() {
    const [cw, ch] = CELL[prefs.icons], rows = Math.max(1, Math.floor((innerHeight - BAR - DOCK - 12) / ch)), cols = Math.max(1, Math.floor((innerWidth - 12) / cw)), taken = new Set(), full = FS.bin().length;
    $("#dock-trash img").src = ICON[full ? "trashfull" : "trash"]; items = prefs.showIcons ? [{ key: "pc", name: "This PC", icon: "pc" }, { key: "trash", name: "Trash", icon: full ? "trashfull" : "trash" }, ...prefs.desk.map((id) => ({ key: "app:" + id, app: id, name: APPS[id].name, src: APPS[id].icon })), ...FS.list(HERE).map((f) => ({ key: "file:" + f.name, file: f, name: f.name, icon: f.icon }))] : [];
    picked = new Set([...picked].filter((k) => items.some((i) => i.key === k)));
    const later = []; for (const it of items) { const p = prefs.pos[it.key]; if (p && p[0] < cols && p[1] < rows && !taken.has(p.join())) { it.at = p; taken.add(p.join()); } else later.push(it); }
    let n = 0; for (const it of later) { while (taken.has([Math.floor(n / rows), n % rows].join())) n++; it.at = [Math.floor(n / rows), n % rows]; taken.add(it.at.join()); }
    desk.className = "size-" + prefs.icons; desk.replaceChildren(el("div", { id: "band", hidden: true }), ...items.map((it) => {
      const pic = img(it.src || ICON[it.icon]), d = el("div", { className: "icon" + (picked.has(it.key) ? " picked" : ""), data: { key: it.key }, style: `left:${10 + it.at[0] * cw}px;top:${6 + it.at[1] * ch}px;width:${cw - 6}px;height:${ch - 6}px` }, pic, el("span", { textContent: it.name })); it.el = d;
      if (it.file?.kind === "image") FS.url(it.file.path).then((u) => { if (u) { pic.src = u; pic.className = "thumb"; pic.onerror = () => { pic.className = ""; pic.src = ICON.image; }; } });
      d.ondblclick = () => openItem(it); return d;
    }));
  }
  const find = (k) => items.find((i) => i.key === k), chosen = () => items.filter((i) => picked.has(i.key));
  const mark = () => items.forEach((i) => i.el.classList.toggle("picked", picked.has(i.key)));
  const openItem = (it) => (it.app ? open(it.app) : it.key === "pc" ? open("files", "pc:") : it.key === "trash" ? open("files", "trash:") : openFile(it.file.path));
  function openFile(path) { const n = FS.node(path); if (n === undefined) return notify("File not found", FS.base(path) + " was moved or deleted.", ICON.file); if (FS.isDir(n)) return open("files", path); const k = FS.kind(FS.base(path), n); if (k === "image") return open("photos", path); if (k === "audio" || k === "video") return open("player", path); if (k === "text") return open("editor", path); if (k === "doc") return open("writer", path); if (k === "table") return open("sheets", path); if (k === "comic") return open("manga", path); if (k === "pdf") return open("reader", path); usedFile(path); notify("Can't open this file", `There's no app here for ${FS.base(path)}.`, ICON.file); }
  function trash(list) { const files = list.filter((i) => i.file), apps = list.filter((i) => i.app).map((i) => i.app); files.forEach((i) => FS.trash(i.file.path)); if (apps.length) set("desk", prefs.desk.filter((id) => !apps.includes(id))); if (files.length) chime("trash"); picked.clear(); drawDesk(); }
  function rename(it) {
    if (!it?.file) return; const s = $("span", it.el), i = el("input", { value: it.name, spellcheck: false, aria: { label: "New name" } }); s.replaceWith(i); i.focus(); const dot = it.name.lastIndexOf("."); i.setSelectionRange(0, dot > 0 && !it.file.dir ? dot : it.name.length); let over = false;
    const end = (ok) => { if (over) return; over = true; const v = i.value.trim(); if (ok && v && v !== it.name) { if (!FS.rename(it.file.path, v)) notify("Can't rename", "That name is taken or can't be used.", ICON.file); else { prefs.pos["file:" + v] = it.at; delete prefs.pos[it.key]; picked = new Set(["file:" + v]); save(); } } drawDesk(); desk.focus(); };
    i.onblur = () => end(true); i.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); }; i.onpointerdown = (e) => e.stopPropagation();
  }
  function make(kind, at) { const name = FS.unique(HERE, kind === "folder" ? "New folder" : "New text document.txt"); if (at) { prefs.pos["file:" + name] = at; save(); } if (!FS.write(FS.join(HERE, name), kind === "folder" ? {} : "")) return; picked = new Set(["file:" + name]); drawDesk(); rename(find("file:" + name)); }
  const cellAt = (x, y) => { const [cw, ch] = CELL[prefs.icons]; return [clamp(Math.floor((x - 10) / cw), 0, Math.floor((innerWidth - 12) / cw) - 1), clamp(Math.floor((y - BAR - 6) / ch), 0, Math.max(0, Math.floor((innerHeight - BAR - DOCK - 12) / ch) - 1))]; };
  desk.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input")) return; const it = find(e.target.closest(".icon")?.dataset.key), multi = e.ctrlKey || e.metaKey; desk.focus({ preventScroll: true });
    if (it) { if (multi) { picked.has(it.key) ? picked.delete(it.key) : picked.add(it.key); } else if (!picked.has(it.key)) picked = new Set([it.key]); anchor = it.key; mark(); } else if (!multi) { picked.clear(); mark(); }
    if (e.button) return; const sx = e.clientX, sy = e.clientY; let moved = false, over = null; const band = $("#band"), before = new Set(picked);
    follow((m) => {
      const dx = m.clientX - sx, dy = m.clientY - sy; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
      if (!it) { const l = Math.min(sx, m.clientX), t = Math.min(sy, m.clientY), r = Math.max(sx, m.clientX), b = Math.max(sy, m.clientY); band.hidden = false; band.style.cssText = `left:${l}px;top:${t - BAR}px;width:${r - l}px;height:${b - t}px`; picked = new Set(before); for (const x of items) { const q = x.el.getBoundingClientRect(); if (q.left < r && q.right > l && q.top < b && q.bottom > t) picked.add(x.key); } return mark(); }
      for (const x of chosen()) { x.el.classList.add("lift"); x.el.style.transform = `translate(${dx}px,${dy}px)`; }
      const under = find(document.elementsFromPoint(m.clientX, m.clientY).map((n) => n.closest?.(".icon:not(.lift)")).find(Boolean)?.dataset.key); over?.el.classList.remove("into"); over = under && (under.key === "trash" || under.file?.dir) ? under : null; over?.el.classList.add("into");
    }, (m) => {
      band.hidden = true; if (!it) return; if (!moved) { if (!multi && picked.size > 1) { picked = new Set([it.key]); mark(); } return; }
      const list = chosen(); if (over?.key === "trash") return trash(list.filter((x) => x.file || x.app)); if (over) { list.forEach((x) => x.file && FS.move(x.file.path, over.file.path)); return drawDesk(); }
      const from = cellAt(sx, sy), to = cellAt(m.clientX, m.clientY), d = [to[0] - from[0], to[1] - from[1]], still = new Set(items.filter((x) => !picked.has(x.key)).map((x) => x.at.join()));
      for (const x of items) if (!prefs.pos[x.key]) prefs.pos[x.key] = x.at;
      for (const x of list) { const p = [Math.max(0, x.at[0] + d[0]), Math.max(0, x.at[1] + d[1])]; if (!still.has(p.join())) prefs.pos[x.key] = p; } save(); drawDesk();
    });
  });
  desk.addEventListener("contextmenu", (e) => {
    e.preventDefault(); if (e.target.closest("input")) return; const it = find(e.target.closest(".icon")?.dataset.key), at = cellAt(e.clientX, e.clientY);
    if (it) {
      if (!picked.has(it.key)) { picked = new Set([it.key]); mark(); } const list = chosen(), files = list.filter((x) => x.file);
      if (it.key === "pc") return menu([{ label: "Open", icon: "open", fn: () => openItem(it) }, null, { label: "Task Manager", icon: ICON.monitor, fn: () => open("monitor") }, { label: "About this PC", icon: "info", fn: () => open("settings", "about") }], e.clientX, e.clientY);
      if (it.key === "trash") return menu([{ label: "Open", icon: "open", fn: () => openItem(it) }, { label: "Empty Trash", icon: "trash", off: !FS.bin().length, danger: true, fn: emptyTrash }], e.clientX, e.clientY);
      return menu([{ label: "Open", icon: "open", hint: "Enter", fn: () => list.forEach(openItem) }, it.file && it.file.kind === "image" && { label: "Set as wallpaper", icon: "picture", fn: () => set("wall", "file:" + it.file.path) }, null, it.file && { label: "Cut", icon: "cut", hint: "Ctrl+X", fn: () => FS.clip({ cut: true, paths: files.map((x) => x.file.path) }) }, it.file && { label: "Copy", icon: "copy", hint: "Ctrl+C", fn: () => FS.clip({ paths: files.map((x) => x.file.path) }) }, it.file && { label: "Rename", icon: "rename", hint: "F2", fn: () => rename(it) }, it.app && { label: prefs.pins.includes(it.app) ? "Remove from dock" : "Keep in dock", icon: "pin", fn: () => set("pins", prefs.pins.includes(it.app) ? prefs.pins.filter((x) => x !== it.app) : [...prefs.pins, it.app]) }, null, { label: it.app ? "Remove from desktop" : "Delete", icon: "trash", hint: "Del", danger: true, fn: () => trash(list) }].filter((x) => x !== undefined && x !== false && (x !== null || true)).filter((x, i, a) => !(x === null && a[i - 1] === null)), e.clientX, e.clientY);
    }
    const size = (k, n) => ({ label: n, on: prefs.icons === k, fn: () => set("icons", k) }), order = (f) => () => { items.sort(f); prefs.pos = {}; const [, ch] = CELL[prefs.icons], rows = Math.max(1, Math.floor((innerHeight - BAR - DOCK - 12) / ch)); items.forEach((x, i) => { prefs.pos[x.key] = [Math.floor(i / rows), i % rows]; }); save(); drawDesk(); }, byName = (a, b) => a.name.localeCompare(b.name), type = (x) => (x.key === "pc" ? -1 : x.key === "trash" ? 0 : x.app ? 1 : x.file.dir ? 2 : 3);
    menu([{ label: "View", icon: "view", sub: [size("l", "Large icons"), size("m", "Medium icons"), size("s", "Small icons"), null, { label: "Show desktop icons", on: prefs.showIcons, fn: () => set("showIcons", !prefs.showIcons) }] }, { label: "Widgets", icon: "apps", sub: Object.entries(WIDGETS).map(([k, [n]]) => ({ label: n, on: prefs.widgets.includes(k), fn: () => toggleWidget(k) })) }, { label: "Sort by", icon: "sort", sub: [{ label: "Name", fn: order(byName) }, { label: "Type", fn: order((a, b) => type(a) - type(b) || byName(a, b)) }, { label: "Date changed", fn: order((a, b) => (b.file?.time || 0) - (a.file?.time || 0)) }] }, { label: "Refresh", icon: "restart", fn: () => { desk.classList.add("blink"); setTimeout(drawDesk, 90); } }, null, { label: "Paste", icon: "paste", hint: "Ctrl+V", off: !FS.clip(), fn: paste }, { label: "New", icon: "plus", sub: [{ label: "Folder", icon: ICON.folder, fn: () => make("folder", at) }, { label: "Text document", icon: ICON.text, fn: () => make("text", at) }] }, { label: "Add files from this computer", icon: "upload", fn: upload }, null, { label: "Open in Terminal", icon: "term", fn: () => open("terminal", HERE) }, { label: "Display settings", icon: "monitor", fn: () => open("settings", "display") }, { label: "Personalize", icon: "picture", fn: () => open("settings", "look") }], e.clientX, e.clientY);
  });
  const paste = async () => { const c = FS.clip(); if (c?.paths.some(DISKS.is)) { const files = []; for (const p of c.paths) try { files.push(DISKS.is(p) ? await DISKS.file(p) : await FS.file(p)); } catch {} return bring(files.filter(Boolean)); } const d = FS.paste(HERE); picked = new Set(d.map((p) => "file:" + FS.base(p))); drawDesk(); };
  function emptyTrash() { ask("Empty Trash?", `${FS.bin().length} item${FS.bin().length === 1 ? "" : "s"} will be deleted for good.`, "Empty Trash").then((ok) => { if (ok) { FS.purge(); chime("trash"); } }); }
  async function bring(files) { let n = 0; for (const f of files) { try { if (await FS.add(HERE, f)) n++; } catch {} } if (n) notify(n === 1 ? "File added" : `${n} files added`, "Saved to your desktop.", ICON.desktop, () => open("files", HERE)); else if (files.length) notify("Couldn't add that", "There may not be enough space left in this browser.", ICON.file); }
  function upload() { const i = el("input", { type: "file", multiple: true }); i.onchange = () => bring([...i.files]); i.click(); }
  desk.ondragover = (e) => { if (/Files|text\/x-mhos/.test([...e.dataTransfer.types].join())) { e.preventDefault(); desk.classList.add("drop"); } }; desk.ondragleave = () => desk.classList.remove("drop"); desk.ondrop = (e) => { e.preventDefault(); desk.classList.remove("drop"); const own = e.dataTransfer.getData("text/x-mhos"); if (own) JSON.parse(own).forEach((p) => FS.move(p, HERE)); else bring([...e.dataTransfer.files]); };
  desk.addEventListener("keydown", (e) => {
    if (e.target.closest("input")) return; const list = chosen(), k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (k === "enter") list.forEach(openItem); else if (k === "delete") trash(list.filter((x) => x.file || x.app)); else if (k === "f2") rename(list[0]); else if (k === "f5") drawDesk(); else if (ctrl && k === "a") { picked = new Set(items.map((i) => i.key)); mark(); } else if (ctrl && (k === "c" || k === "x")) { const p = list.filter((x) => x.file).map((x) => x.file.path); if (p.length) FS.clip({ cut: k === "x", paths: p }); } else if (ctrl && k === "v") paste();
    else if (/^arrow/.test(k) && items.length) { const c = find(anchor) || items[0], [dx, dy] = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] }[k], n = items.filter((i) => (dx ? Math.sign(i.at[0] - c.at[0]) === dx : i.at[0] === c.at[0] && Math.sign(i.at[1] - c.at[1]) === dy)).sort((a, b) => Math.hypot(a.at[0] - c.at[0], a.at[1] - c.at[1]) - Math.hypot(b.at[0] - c.at[0], b.at[1] - c.at[1]))[0] || c; anchor = n.key; picked = new Set([n.key]); mark(); }
    else return; e.preventDefault();
  });
  FS.onChange(() => { if (!$(".icon input")) drawDesk(); });

  /* ---------- dialogs ---------- */
  function ask(title, body, yes = "OK", value) {
    return new Promise((done) => {
      const input = value === undefined ? null : el("input", { value, spellcheck: false, aria: { label: title } }), d = el("dialog", { className: "dialog" }, el("form", { method: "dialog", onsubmit: (e) => { e.preventDefault(); end(input ? input.value.trim() : true); } }, el("h2", { textContent: title }), body ? el("p", { textContent: body }) : null, input, el("footer", {}, el("button", { type: "submit", className: "go", textContent: yes }), el("button", { type: "button", textContent: "Cancel", onclick: () => end(null) }))));
      const end = (v) => { d.close(); d.remove(); done(v); }; d.oncancel = (e) => { e.preventDefault(); end(null); }; document.body.append(d); d.showModal(); if (input) { input.focus(); const dot = title === "Run" ? 0 : value.lastIndexOf("."); input.setSelectionRange(0, dot > 0 ? dot : value.length); } if (yes !== "OK" && !input) chime("error");
    });
  }

  /* ---------- lock, sign-in, power ---------- */
  let idle = Date.now(); const active = () => { idle = Date.now(); };
  for (const ev of ["pointermove", "pointerdown", "keydown"]) addEventListener(ev, active, { passive: true });
  setInterval(() => { if (site.idleLock && Date.now() - idle > 180000 && $("#lock").hidden && $("#boot").hidden && !playing.some((p) => !p.el.paused)) lock(); }, 5000);
  const COVERED = ["#desk", "#widgets", "#wins", "#bar", "#dock", "#edge", "#start", "#quick", "#cal", "#board", "#picker", "#peek", "#toasts"], shield = (on) => { document.body.classList.toggle("locked", on); COVERED.forEach((s) => { $(s).inert = on; }); }; // nothing behind the lock screen can be clicked or tabbed to
  const ring = () => el("div", { className: "ring" }, img("/img/mathhacks-logo.svg", ""));
  const spinner = () => el("div", { className: "spin" }, ...Array.from({ length: 6 }, () => el("i")));
  const hello = () => { const h = nowTz().getHours(); return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
  const face = () => { const c = PLACES.find(prefs.tz || PLACES.here(), prefs.city); return [el("div", { className: "whois" }, ACC.avatar(prefs.name), el("div", {}, el("h2", { textContent: hello() + ", " + (prefs.name || "Student") }), el("small", {}, PLACES.flag(c.code), prefs.city || c.name)))]; };
  // Three layouts for the lock screen. The clock, picture and box glide from one to the next.
  const LOOKS = ["center", "stack", "board"]; function lockLook(k = prefs.lockLook) { if (!LOOKS.includes(k)) k = "center"; const go = () => { $("#lock").dataset.look = k; }; if (k !== $("#lock").dataset.look && !$("#lock").hidden && document.startViewTransition && prefs.motion !== "never" && !matchMedia("(prefers-reduced-motion: reduce)").matches) { const t = document.startViewTransition(go); for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => {}); } else go(); if (prefs.lockLook !== k) set("lockLook", k); }
  function lockTools() { const q = $("#lock-quiet"); q.setAttribute("aria-pressed", prefs.quiet); q.title = prefs.quiet ? "Do not disturb is on" : "Do not disturb"; $("#lock-muted").hidden = !prefs.quiet; }
  function lock(first) { flyout(null); taskView(false); $$(".dialog,#tour").forEach((d) => d.remove()); tick(true); if ($("#lock").hidden && first !== true) chime("lock"); shield(true); clearInterval(counting); const l = $("#lock"); l.className = ""; l.classList.toggle("same", !prefs.lock); l.hidden = false; lockCards(); lockLook(); lockTools(); calmWall(); $("#lockwall video")?.play().catch(() => {}); drawTray(); reveal(); }
  let counting = 0, trying = false;
  function reveal(how, typed = "") {
    const l = $("#lock"), a = ACC.get(), kind = ACC.locked() ? how || a.open : "none", box = $("#signin"), say = el("p", { className: "say" }); say.setAttribute("role", "alert"); l.classList.add("open"); clearInterval(counting); box.className = "";
    if (kind === "none") { const go = el("button", { type: "button", className: "cream", onclick: () => welcome() }, "Sign in"); box.replaceChildren(...face(), go); return void setTimeout(() => go.focus(), 60); }
    let input = null, control;
    const pause = () => { const left = () => Math.ceil(ACC.waiting() / 1000), off = (on) => { if (input) input.disabled = on; else control.style.pointerEvents = on ? "none" : ""; }, show = () => { const s = left(); if (s > 0) { say.textContent = `Too many tries. Wait ${s >= 60 ? Math.ceil(s / 60) + " min" : s + " s"}.`; off(true); } else { clearInterval(counting); say.textContent = ""; off(false); input?.focus(); } }; clearInterval(counting); counting = setInterval(show, 500); show(); };
    const attempt = async (v) => {
      if (!v || trying || ACC.waiting()) return; trying = true; box.classList.add("busy"); let ok = false; try { ok = await ACC.check(kind, v); } finally { trying = false; box.classList.remove("busy"); }
      if (ok) return welcome(); if (input) { input.value = ""; input.focus(); } else { control.mark(false); setTimeout(control.reset, 600); }
      box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); chime("error"); const hint = ACC.get().hint; if (ACC.waiting()) pause(); else say.textContent = { password: "That password isn't right.", pin: "That PIN isn't right.", pattern: "That pattern isn't right." }[kind] + (kind === "password" && hint ? " Hint: " + hint : "");
    };
    if (kind === "pattern") control = ACC.pattern(attempt);
    else {
      const s = ACC.secret({ placeholder: kind === "pin" ? "PIN" : "Password", ...(kind === "pin" ? { inputMode: "numeric", maxLength: 8 } : {}), autocomplete: "off" }); input = s.input; input.setAttribute("aria-label", kind === "pin" ? "PIN" : "Password"); input.value = typed;
      control = el("form", { onsubmit: (e) => { e.preventDefault(); attempt(input.value); } }, s, button("next", "Sign in", () => control.requestSubmit(), "arrow"));
      input.addEventListener("input", () => { if (kind === "pin" && input.value.length === a.quick.n) attempt(input.value); });
      for (const t of ["keydown", "keyup"]) input.addEventListener(t, (e) => { if (!e.getModifierState || ACC.waiting()) return; const on = kind === "password" && e.getModifierState("CapsLock"); if (on) say.textContent = "Caps Lock is on."; else if (say.textContent === "Caps Lock is on.") say.textContent = ""; });
    }
    const other = a.quick && a.pw ? (kind === "password" ? a.open : "password") : "", names = { password: "Use my password", pin: "Use my PIN", pattern: "Use my pattern" };
    box.replaceChildren(...face(), control, say, el("div", { className: "alts" }, other ? el("button", { type: "button", textContent: names[other], onclick: () => reveal(other) }) : null, kind === "password" || !a.pw ? el("button", { type: "button", textContent: "I forgot my " + { password: "password", pin: "PIN", pattern: "pattern" }[kind], onclick: forgot }) : null));
    if (ACC.waiting()) pause(); else setTimeout(() => (input || control).focus(), 60);
  }
  async function forgot() {
    const h = ACC.get().hint; if (!(await ask("Forgot how to get in?", (h ? `Your hint is “${h}”. ` : "") + "Nobody can look it up for you, because it was never sent anywhere. The only other way in is to erase this computer and set it up again.", "Erase and start over"))) return;
    if (await ask("Erase this computer?", "Your account, files, reminders and settings in this browser are deleted for good. This can't be undone.", "Erase everything")) wipe();
  }
  function wipe() { wiped = true; for (const k of Object.keys(localStorage)) if (/^(mh_os|mh_account|mh_custom_wp|mhos\..*)$/.test(k)) localStorage.removeItem(k); indexedDB.deleteDatabase("mhos"); indexedDB.deleteDatabase("mh-machines"); DISKS.wipe(); cover(spinner(), el("p", { textContent: "Erasing this computer" })); setTimeout(() => location.reload(), 1800); }
  async function welcome() { clearInterval(counting); $("#signin").replaceChildren(...face(), el("p", { className: "wel" }, spinner(), "Welcome")); await wait(220); chime("start"); shield(false); $("#lock").classList.add("gone"); document.body.classList.add("in"); await wait(300); $("#lock").hidden = true; calmWall(); $("#signin").replaceChildren(); desk.focus({ preventScroll: true }); reopen(); const h = /^#open=(\w+)$/.exec(location.hash); if (h && Object.hasOwn(APPS, h[1]) && !wins.length) open(h[1]); }
  $("#lock").onclick = (e) => { if (!e.target.closest("button,input,.pattern")) ($("#signin input") || $("#signin .cream") || $("#signin .pattern"))?.focus(); };
  $("#lock-look").onclick = () => lockLook(LOOKS[(LOOKS.indexOf(prefs.lockLook) + 1) % 3]); $("#lock-quiet").onclick = () => { set("quiet", !prefs.quiet); lockTools(); drawTray(); }; $("#lock-restart").onclick = () => off("Restarting");
  $("#lock").onkeydown = (e) => { if (e.target.closest("#lock-tray")) return; const i = $("#signin input"); if (i && e.target !== i && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey && !e.target.closest("button")) { e.preventDefault(); i.value += e.key; i.focus(); i.dispatchEvent(new Event("input")); } else if (i && e.key === "Escape") i.value = ""; };
  $("#lock-power").onclick = (e) => { e.stopPropagation(); const b = $("#lock-power").getBoundingClientRect(); menu([{ label: "Sleep", icon: "moon", fn: sleep }, { label: "Shut down", icon: "power", fn: () => off("Shutting down") }, { label: "Restart", icon: "restart", fn: () => off("Restarting") }], b.right - 220, b.y - 112); };
  function cover(...kids) { const b = $("#boot"); b.className = ""; b.hidden = false; b.replaceChildren(...kids); return b; }
  function sleep() { flyout(null); const b = cover(); setTimeout(() => { b.onclick = document.onkeydown = () => { b.onclick = document.onkeydown = null; b.hidden = true; lock(); }; }, 400); lock(); }
  async function off(text) { flyout(null); try { sessionStorage.removeItem("mhos.on"); } catch {} cover(ring(), el("p", { textContent: text })); for (const w of [...wins]) spot(w); await wait(1500); if (text === "Restarting") return location.reload(); const b = cover(); await wait(700); b.append(button("power", "Start", () => location.reload(), "poweron"), el("p", { textContent: "Math Hacks OS is off" })); }
  // The self-test shows when the computer is really turned on, not when the page is just refreshed.
  const cold = () => { try { const on = sessionStorage.getItem("mhos.on"); sessionStorage.setItem("mhos.on", "1"); return !on; } catch { return false; } };
  async function boot() {
    shield(true); let skip; const on = cold(); if (on) { const b = cover(); if (await LIVE.post(b) === "setup") await LIVE.firmware(b); LIVE.beep(); } const b = cover(), wall = [...document.querySelectorAll("#wall img,#lockwall img")].filter((i) => i.src && !i.complete).map((i) => i.decode()), turning = IGNITE.start(b, { quick: !on, parts: [document.fonts?.ready, document.readyState === "complete" ? 1 : new Promise((r) => addEventListener("load", r, { once: true })), ...wall] }); let deep = false; const f2 = (e) => { if (e.key === "F2") { e.preventDefault(); deep = true; skip(); } }; const f3 = (e) => { if (!/^(F\d+|Shift|Control|Alt|Meta|Tab)$/.test(e.key)) skip(); }; addEventListener("keydown", f2, true); addEventListener("keydown", f3); await Promise.race([turning, new Promise((r) => { skip = b.onclick = r; })]); removeEventListener("keydown", f3); b.onclick = null; removeEventListener("keydown", f2, true); if (deep) { await LIVE.firmware(b); return boot(); }
    if (prefs.setup !== 2) { turning.end(); return setup(b); } lock0(); await IGNITE.through(b); turning.end();
  }
  const lock0 = () => { lock(true); };
  // First run: set up the computer and an account (setup.js).
  async function setup(b) {
    document.body.classList.add("setup"); const finish = await SETUP.run(b, { prefs, set, setSite, WALLS, cursorArt, nowTz }); cover(ring(), el("p", { textContent: "Getting things ready" })); let saved = true;
    await Promise.all([finish().catch(() => { ACC.clear(); saved = false; }), wait(1900)]); set("setup", 2); who(); document.body.classList.remove("setup"); b.classList.add("gone"); chime("start"); shield(false); document.body.classList.add("in"); await wait(420); b.hidden = true; desk.focus(); back = true;
    if (!saved) notify("Your password wasn't saved", "Add one in Settings, under Account.", ICON.settings);
    const go = await choose("Welcome to Math Hacks OS", "Games, TV and the browser are in your dock. Press Ctrl+Space to search everything, and right-click the desktop to make it yours.", [["Close", ""], ["Open Games", "games"], ["Take the tour", "tour", true]]); if (go === "tour") SETUP.tour(); else if (go) open(go);
  }
  function choose(title, body, list) { return new Promise((done) => { const end = (v) => { d.close(); d.remove(); done(v); }, d = el("dialog", { className: "dialog" }, el("form", { method: "dialog", onsubmit: (e) => e.preventDefault() }, el("h2", { textContent: title }), el("p", { textContent: body }), el("footer", { className: "n" + list.length }, ...list.map(([t, v, main]) => el("button", { type: "button", className: main ? "go" : "", textContent: t, onclick: () => end(v) }))))); d.oncancel = (e) => { e.preventDefault(); end(""); }; document.body.append(d); d.showModal(); d.querySelector(".go")?.focus(); }); }

  /* changing the password, PIN or pattern (Settings, Account) */
  function sheet(title, body, kids, yes, submit) {
    return new Promise((done) => {
      const err = el("small", { className: "err" }), go = el("button", { type: "submit", className: "go", textContent: yes }), end = (v) => { d.close(); d.remove(); done(v); }; err.setAttribute("role", "alert");
      const d = el("dialog", { className: "dialog" }, el("form", { method: "dialog", noValidate: true, onsubmit: async (e) => { e.preventDefault(); if (go.disabled) return; go.disabled = true; let m; try { m = await submit(); } catch { m = "That didn't work. Try again."; } go.disabled = false; if (m === true) end(true); else err.textContent = m; } }, el("h2", { textContent: title }), body ? el("p", { textContent: body }) : null, ...kids, err, el("footer", {}, go, el("button", { type: "button", textContent: "Cancel", onclick: () => end(false) }))));
      d.oncancel = (e) => { e.preventDefault(); end(false); }; document.body.append(d); d.showModal(); d.querySelector("input")?.focus();
    });
  }
  const line = (t, c) => el("label", { className: "field" }, el("span", { textContent: t }), c), secret = (more) => ACC.secret(more), right = async (s) => (ACC.waiting() ? `Too many tries. Wait ${Math.ceil(ACC.waiting() / 1000)} s.` : (await ACC.check("password", s.input.value)) ? "" : "Your current password isn't right.");
  function changePassword() {
    const had = !!ACC.get().pw, now = secret(), a = secret({ autocomplete: "new-password" }), b = secret({ autocomplete: "new-password" }), hint = el("input", { value: ACC.get().hint || "", maxLength: 60 });
    return sheet(had ? "Change your password" : "Create a password", "At least 8 characters. Don't reuse one from another account.", [had ? line("Current password", now) : null, line("New password", a), line("Confirm new password", b), line("Hint (anyone at the lock screen can see it)", hint)], had ? "Change" : "Create", async () => {
      const v = a.input.value, h = hint.value.trim(), m = ACC.problem.password(v, prefs.name) || (v !== b.input.value ? "The new passwords don't match." : h && h.toLowerCase().includes(v.toLowerCase()) ? "The hint gives the password away." : "") || (had ? await right(now) : ""); if (m) return m;
      await ACC.setPassword(v); ACC.put({ hint: h }); if (!had) await ACC.setOpen("password"); notify(had ? "Password changed" : "Password created", "Use it the next time you sign in.", ICON.settings); return true;
    });
  }
  async function changeOpen(kind) {
    if (kind !== "none" && !ACC.get().pw && !(await changePassword())) return false; if (kind === "none" && !ACC.get().pw) { ACC.clear(); return true; } const now = secret();
    if (kind === "password" || kind === "none") { if (kind === "password" && ACC.get().open === "password") return true; return sheet(kind === "none" ? "Remove your password?" : "Use your password", kind === "none" ? "Anyone using this browser will be able to open this desktop." : "Your PIN or pattern is removed.", [line("Current password", now)], kind === "none" ? "Remove" : "Use password", async () => { const m = await right(now); if (m) return m; if (kind === "none") ACC.clear(); else await ACC.setOpen("password"); return true; }); }
    if (kind === "pin") { const o = { inputMode: "numeric", maxLength: 8 }, a = secret(o), b = secret(o); return sheet("Set up a PIN", "4 to 8 numbers. Your password still works too.", [line("Current password", now), line("New PIN", a), line("Confirm PIN", b)], "Save PIN", async () => { const m = ACC.problem.pin(a.input.value) || (a.input.value !== b.input.value ? "The PINs don't match." : "") || (await right(now)); if (m) return m; await ACC.setOpen("pin", a.input.value); return true; }); }
    let first = "", final = ""; const say = el("p", { textContent: "Draw your pattern" }), pad = ACC.pattern((v) => { const m = ACC.problem.pattern(v); final = ""; if (!first) { if (m) { say.textContent = m; pad.mark(false); return setTimeout(pad.reset, 700); } first = v; say.textContent = "Draw it again to confirm"; return setTimeout(pad.reset, 450); } if (v !== first) { first = ""; say.textContent = "Those didn't match. Draw a new one."; pad.mark(false); return setTimeout(pad.reset, 700); } final = v; first = ""; pad.mark(true); say.textContent = "Pattern ready"; });
    return sheet("Set up a pattern", "Your password still works too.", [line("Current password", now), say, pad], "Save pattern", async () => { if (!final) return "Draw the same pattern twice first."; const m = await right(now); if (m) return m; await ACC.setOpen("pattern", final); return true; });
  }

  /* ---------- widgets ---------- */
  // Letters for the day, drawn as strokes on a 10 by 14 grid.
  const STROKES = { A: "M0 14L5 1L8 8M3 9L10 14", D: "M0 1H10V6L3 14M3 5V14", E: "M10 1H1V14H10M1 7H8", F: "M0 1H10M2 7H9M3 1V14", H: "M1 1V14M9 1V14M0 7H10", I: "M0 1H10M5 1V13M0 13H10", M: "M0 14V1L5 8L10 1V14", N: "M1 14V1L9 14V1", O: "M0 1H10V14H1V5", R: "M0 1H10L4 8M3 1V14M5 8L10 14", S: "M10 1H2L1 6H10L7 14H0", T: "M0 1H10M5 1V9L2 14", U: "M1 1V10L4 14H10V1", W: "M0 1L2 14L5 6L8 14L10 1", Y: "M1 1L5 7M10 1L3 14" };
  function drawDay() { const d = nowTz().toLocaleDateString("en-US", { weekday: "long" }).toUpperCase(), box = $("#day"); if (box.dataset.d === d) return; box.dataset.d = d; box.replaceChildren(...[...d].map((c) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 10 15"><path d="${STROKES[c]}"/></svg>`; return t.content.firstChild; })); }
  const lastGame = () => prefs.recent.map((r) => r.v).find((v) => /^game:/.test(v) && APPS[v]);
  const WIDGETS = { media: ["Now playing", () => { const p = playing.find((x) => !x.el.paused) || playing[0], art = el("img", { src: p?.win.app.icon || ICON.music, alt: "" }), b = el("button", { type: "button", className: "tap", aria: { label: p && !p.el.paused ? "Pause" : "Play" }, onclick: (e) => { e.stopPropagation(); if (!p) return open("music"); p.el.paused ? p.el.play().catch(() => {}) : p.el.pause(); setTimeout(drawWidgets, 150); } }, glyph(p && !p.el.paused ? "pause" : "play")); return [art, el("div", {}, el("b", { textContent: p ? p.name : "Nothing playing" }), el("small", { textContent: p ? p.win.app.name : "Open Music" })), b]; }, () => { const p = playing.find((x) => !x.el.paused) || playing[0]; p ? focus(p.win) : open("music"); }], game: ["Last game", () => { const id = lastGame(), a = APPS[id]; return [el("img", { src: a?.icon || ICON.games, alt: "" }), el("div", {}, el("b", { textContent: a?.name || "No game yet" }), el("small", { textContent: a ? "Play again" : "Open Games" })), el("span", { className: "tap" }, glyph("play"))]; }, () => open(lastGame() || "games")], weather: ["Weather", () => LIVE.glance(6) || [el("header", {}, el("b", { textContent: "Weather" })), el("small", { textContent: navigator.onLine ? "Getting the weather" : "You're offline" })]], reminders: ["Reminders", reminders], calendar: ["Calendar", () => { const d = nowTz(), y = d.getFullYear(), m = d.getMonth(); return [el("header", {}, el("b", { textContent: d.toLocaleDateString([], { month: "long", year: "numeric" }) })), el("div", { className: "days" }, ...["S", "M", "T", "W", "T", "F", "S"].map((x) => el("i", { textContent: x })), ...Array.from({ length: new Date(y, m, 1).getDay() }, () => el("span")), ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => el("b", { textContent: i + 1, className: i + 1 === d.getDate() ? "today" : "" })))]; }], clock: ["Clock", () => { const d = nowTz(); return [el("small", { textContent: d.toLocaleDateString([], { weekday: "long" }) }), el("strong", { textContent: time(d).replace(/\s?[AP]M$/i, "") }), el("small", { textContent: d.toLocaleDateString([], { month: "long", day: "numeric" }) })]; }], battery: ["Battery", () => { const p = battery ? Math.round(battery.level * 100) : null, ring = el("div", { className: "ring", style: `--p:${p ?? 0};--rc:${p !== null && p < 20 && !battery.charging ? "#e5483a" : "#35b56a"}` }, el("b", { textContent: p === null ? "–" : p + "%" })); return [ring, el("small", { textContent: p === null ? "Not shared by this browser" : battery.charging ? "Charging" : "On battery" })]; }] };
  const toggleWidget = (k) => window.OS.set("widgets", prefs.widgets.includes(k) ? prefs.widgets.filter((x) => x !== k) : [...prefs.widgets, k]);
  let todo = read("mhos.todo", []); const keep = () => { if (!wiped) localStorage.setItem("mhos.todo", JSON.stringify(todo)); drawWidgets(); };
  // "Math homework at 5pm", "Stretch in 20 min"
  function parse(text) {
    let m = /^(.+?)\s+in\s+(\d{1,3})\s*(m|min|mins|minutes?|h|hr|hrs|hours?)\.?$/i.exec(text); if (m) return { t: m[1], at: Date.now() + m[2] * (/^h/i.test(m[3]) ? 3600000 : 60000) };
    m = /^(.+?)\s+(?:at|@)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\.?$/i.exec(text); if (!m || +m[2] > 23 || +(m[3] || 0) > 59 || (m[4] && (+m[2] < 1 || +m[2] > 12))) return { t: text, at: 0 };
    const h = +m[2], now = nowTz(), hours = m[4] ? [(h % 12) + (/pm/i.test(m[4]) ? 12 : 0)] : h > 0 && h < 12 ? [h, h + 12] : [h], ms = hours.flatMap((x) => [0, 1].map((day) => { const d = new Date(now); d.setDate(d.getDate() + day); d.setHours(x, +(m[3] || 0), 0, 0); return d - now; })).filter((x) => x > 0); return { t: m[1], at: Date.now() + Math.min(...ms) };
  }
  function reminders() {
    const add = el("input", { placeholder: "Add a reminder", maxLength: 120, spellcheck: false, aria: { label: "Add a reminder" } }), left = todo.filter((x) => !x.done).length;
    return [el("header", {}, el("b", { textContent: "Reminders" }), el("small", { textContent: left || "" })), el("ul", {}, ...(todo.length ? todo.map((x) => el("li", { className: x.done ? "off" : "" }, el("button", { type: "button", className: "tick", aria: { pressed: !!x.done, label: (x.done ? "Not done: " : "Done: ") + x.t }, onclick: () => { x.done = !x.done; keep(); } }, x.done ? glyph("check") : null), el("span", {}, x.t, x.at && !x.done ? el("small", { textContent: new Date(x.at).toDateString() === new Date().toDateString() ? time(new Date(nowTz().getTime() + x.at - Date.now())) : new Date(x.at).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) }) : null), button("close", "Remove " + x.t, () => { todo = todo.filter((y) => y !== x); keep(); }, "rm"))) : [el("li", { className: "none", textContent: "All done" })])), el("form", { onsubmit: (e) => { e.preventDefault(); const v = add.value.trim(); if (!v) return; todo.push({ ...parse(v), done: false }); add.value = ""; add.blur(); keep(); $(".widget.reminders input").focus(); } }, add)];
  }
  function drawWidgets() { drawDay();
    const box = $("#widgets"); if (box.contains(document.activeElement) && document.activeElement.value) return; const list = prefs.widgets.filter((k) => WIDGETS[k]); box.style.cssText = prefs.widgetsAt ? `left:${clamp(prefs.widgetsAt[0], 0, innerWidth - 372)}px;top:${clamp(prefs.widgetsAt[1], 0, innerHeight - 200)}px;right:auto` : "";
    box.replaceChildren(...list.map((k) => el("section", { className: "widget acrylic " + k, aria: { label: WIDGETS[k][0] }, onclick: WIDGETS[k][2] || null, oncontextmenu: (e) => { e.preventDefault(); e.stopPropagation(); menu([{ label: "Remove " + WIDGETS[k][0].toLowerCase(), icon: "close", fn: () => toggleWidget(k) }, { label: "Move back to the corner", icon: "restore", off: !prefs.widgetsAt, fn: () => { prefs.widgetsAt = null; save(); drawWidgets(); } }], e.clientX, e.clientY); } }, ...WIDGETS[k][1]())));
  }
  $("#widgets").addEventListener("pointerdown", (e) => { if (e.button || !e.target.closest(".widget") || e.target.closest("input,button")) return; const b = $("#widgets"), g = b.getBoundingClientRect(), sx = e.clientX, sy = e.clientY; let moved = false; follow((m) => { if (!moved && Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return; moved = true; b.style.cssText = `left:${clamp(g.x + m.clientX - sx, 0, innerWidth - g.width)}px;top:${clamp(g.y + m.clientY - sy, 0, innerHeight - BAR - 60)}px;right:auto`; }, () => { if (!moved) return; const p = b.getBoundingClientRect(); prefs.widgetsAt = [Math.round(p.x), Math.round(p.y)]; save(); }); });
  setInterval(() => { const now = Date.now(); let due = false; if ($("#lock").hidden && $("#boot").hidden) for (const x of todo) if (x.at && !x.done && !x.told && x.at <= now) { x.told = due = true; notify("Reminder", x.t, ICON.reminder); } if (due) keep(); }, 5000);
  let minute = ""; setInterval(() => { const t = time(); if (t !== minute) { minute = t; if (!document.hidden) drawWidgets(); } }, 2000); document.addEventListener("visibilitychange", () => { if (!document.hidden) drawWidgets(); });

  /* falling snow, behind the windows */
  let flakes = 0;
  function snow() {
    cancelAnimationFrame(flakes); let c = $("#snow"); if (!prefs.snow || matchMedia("(prefers-reduced-motion: reduce)").matches) return void c?.remove(); if (!c) { c = el("canvas", { id: "snow" }); $("#widgets").before(c); } const g = c.getContext("2d"), all = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.600, s: .02 + Math.random() * .05, w: Math.random() * 6 })); let last = 0;
    (function draw(t) { flakes = requestAnimationFrame(draw); if (document.hidden || t - last < 30) return; const dt = Math.min(.1, (t - last) / 1000); last = t; if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; } g.clearRect(0, 0, c.width, c.height); g.fillStyle = "rgba(255,255,255,.85)"; g.beginPath(); for (const f of all) { f.y += f.s * dt * f.r * .6; f.x += Math.sin(t / 1600 + f.w) * .00025; if (f.y > 1.020) { f.y = -.02; f.x = Math.random(); } g.moveTo(f.x * c.width + f.r, f.y * c.height); g.arc(f.x * c.width, f.y * c.height, f.r, 0, 6.300); } g.fill(); })(0);
  }

  /* ---------- screen saver ---------- */
  let saving = 0;
  function saver(kind = prefs.saver) {
    if (kind === "none" || $("#saver")) return; const c = el("canvas"), box = el("div", { id: "saver" }, c), g = c.getContext("2d"), t0 = performance.now(); document.body.append(box); let W, H, last = 0;
    const size = () => { W = c.width = innerWidth; H = c.height = innerHeight; g.fillStyle = "#000"; g.fillRect(0, 0, W, H); }; size(); addEventListener("resize", size);
    const R = Math.random, stars = Array.from({ length: 420 }, () => [R() * 2 - 1, R() * 2 - 1, R()]), balls = Array.from({ length: 9 }, () => ({ x: R(), y: R(), a: (R() - .5) * .12, b: (R() - .5) * .12, r: .05 + R() * .07, h: R() * 360 })), pts = Array.from({ length: 2 }, (_, k) => Array.from({ length: 4 }, () => ({ x: R(), y: R(), a: (.1 + R() * .15) * (R() < .5 ? -1 : 1), b: (.1 + R() * .15) * (R() < .5 ? -1 : 1), h: k * 140 }))), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move = (p, dt) => { p.x += p.a * dt; p.y += p.b * dt; if (p.x < 0 || p.x > 1) { p.a = -p.a; p.x = clamp(p.x, 0, 1); } if (p.y < 0 || p.y > 1) { p.b = -p.b; p.y = clamp(p.y, 0, 1); } };
    const frame = (t) => { saving = requestAnimationFrame(frame); const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; if (kind === "clock" || still) { const sway = still ? 0 : t / 9000; g.fillStyle = "#000"; g.fillRect(0, 0, W, H); g.fillStyle = "#d9deea"; g.textAlign = "center"; g.font = `300 ${Math.min(W / 5, 190)}px "Segoe UI Variable Display","Segoe UI",system-ui`; const x = W / 2 + Math.sin(sway) * W * .12, y = H / 2 + Math.cos(sway * 1.3) * H * .12; g.fillText(time(), x, y); g.font = '400 24px "Segoe UI",system-ui'; g.fillStyle = "#8b93a5"; g.fillText(nowTz().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }), x, y + 52); return; }
      if (kind === "stars") { g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 0, W, H); g.lineCap = "round"; for (const s of stars) { const z = s[2]; s[2] -= dt * .22; if (s[2] <= .02) { s[0] = R() * 2 - 1; s[1] = R() * 2 - 1; s[2] = 1; continue; } const k = W * .5, X = W / 2 + s[0] / s[2] * k * .5, Y = H / 2 + s[1] / s[2] * k * .5; g.strokeStyle = `rgba(225,235,255,${1 - s[2]})`; g.lineWidth = (1 - s[2]) * 3 + .3; g.beginPath(); g.moveTo(W / 2 + s[0] / z * k * .5, H / 2 + s[1] / z * k * .5); g.lineTo(X, Y); g.stroke(); } }
      else if (kind === "ribbons") { g.fillStyle = "rgba(0,0,0,.03)"; g.fillRect(0, 0, W, H); for (const p of pts) { p.forEach((q) => move(q, dt)); g.strokeStyle = `hsl(${(p[0].h + t / 60) % 360} 85% 62%)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(p[0].x * W, p[0].y * H); g.bezierCurveTo(p[1].x * W, p[1].y * H, p[2].x * W, p[2].y * H, p[3].x * W, p[3].y * H); g.stroke(); } }
      else { g.globalCompositeOperation = "source-over"; g.fillStyle = "#05060a"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter"; for (const b of balls) { move(b, dt); const r = b.r * W, x = b.x * W, y = b.y * H, q = g.createRadialGradient(x - r * .3, y - r * .35, r * .05, x, y, r); q.addColorStop(0, "rgba(255,255,255,.75)"); q.addColorStop(.25, `hsla(${b.h + t / 90} 90% 65% / .22)`); q.addColorStop(.9, `hsla(${b.h + 60 + t / 90} 90% 60% / .3)`); q.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.globalCompositeOperation = "source-over"; } };
    saving = requestAnimationFrame(frame); const end = (e) => { if (performance.now() - t0 < 700) return; e?.preventDefault?.(); cancelAnimationFrame(saving); box.remove(); removeEventListener("resize", size); for (const v of ["pointermove", "pointerdown", "keydown"]) removeEventListener(v, end, true); idle = Date.now(); }; for (const v of ["pointermove", "pointerdown", "keydown"]) addEventListener(v, end, true);
  }
  // Only when nothing but the desktop's own apps is open, so it never covers a game, a video or a machine.
  setInterval(() => { if (prefs.saver !== "none" && Date.now() - idle > prefs.saverMins * 60000 && !document.hidden && $("#boot").hidden && wins.every((w) => w.min || (/^apps\.html/.test(w.app.url) && w.id !== "player")) && !playing.some((p) => !p.el.paused)) saver(); }, 5000);

  /* ---------- keyboard ---------- */
  const pickerAt = (tab) => { const p = $("#picker"), open = !p.hidden && LIVE.picker.tab === tab; LIVE.picker.tab = tab; if (!p.hidden && !open) return LIVE.picker(p, tab); flyout(open ? null : "picker"); };
  function shortcuts(e) {
    if (site.panicKey && e.key?.toLowerCase() === site.panicKey.toLowerCase() && !e.target.closest?.("input,textarea,[contenteditable]") && !e.ctrlKey && !e.altKey) { leaving = true; location.href = "https://www.google.com"; return; }
    if (!$("#lock").hidden || !$("#boot").hidden) return; const w = front(), k = e.code;
    if (e.key === "Meta") { solo = true; return; } if (e.metaKey) solo = false;
    if ((e.ctrlKey && (e.metaKey || e.altKey)) && /^Arrow(Left|Right)$/.test(k)) { enter(clamp(room + (k === "ArrowLeft" ? -1 : 1), 0, rooms - 1)); return e.preventDefault(); }
    if (e.altKey && !e.ctrlKey && (k === "Backquote" || k === "Tab")) { flip(e.shiftKey); return e.preventDefault(); } if (e.altKey && !e.ctrlKey && k === "KeyS") { snip(); return e.preventDefault(); }
    if (e.metaKey && !e.ctrlKey && !e.altKey && document.fullscreenElement) { const m = { KeyE: () => open("files"), KeyR: run, KeyX: quickMenu, KeyD: showDesktop, KeyL: lock, KeyV: () => pickerAt("clips"), Period: () => pickerAt("emoji"), KeyW: () => flyout("board"), KeyI: () => open("settings"), Tab: () => taskView(), ArrowLeft: () => w && snap(w, HALF.left), ArrowRight: () => w && snap(w, HALF.right), ArrowUp: () => w && maximize(w, true), ArrowDown: () => w && minimize(w) }[k]; if (m) { m(); return e.preventDefault(); } }
    if (e.ctrlKey && k === "Space") flyout($("#start").hidden ? "start" : null); else if (e.key === "Escape") { closeMenus(); flyout(null); taskView(false); $("#assist")?.remove(); return; }
    else if (!e.altKey || e.ctrlKey) return; else if (k === "KeyV") pickerAt("clips"); else if (k === "Period") pickerAt("emoji"); else if (k === "KeyB") flyout($("#board").hidden ? "board" : null); else if (k === "KeyW") taskView(); else if (k === "KeyD") showDesktop(); else if (k === "KeyE") open("files"); else if (k === "KeyR") run(); else if (k === "KeyX") quickMenu(); else if (k === "KeyL") lock(); else if (k === "KeyQ" && w) close(w); else if (k === "ArrowLeft" && w) { snap(w, HALF.left); assist(w); } else if (k === "ArrowRight" && w) { snap(w, HALF.right); assist(w); } else if (k === "ArrowUp" && w) maximize(w, true); else if (k === "ArrowDown" && w) (w.max ? maximize(w, false) : minimize(w)); else return;
    e.preventDefault();
  }
  addEventListener("keydown", shortcuts);
  addEventListener("resize", () => { taskView(false); for (const w of wins) { if (w.snap) fit(w); else if (!w.max) { const a = area(), g = rect(w); place(w, { w: Math.min(g.w, a.w), h: Math.min(g.h, a.h), x: clamp(g.x, 0, Math.max(0, a.w - 120)), y: clamp(g.y, 0, Math.max(0, a.h - 60)) }); } } drawDesk(); drawWidgets(); drawBar(); const n = $("#wall .in:last-child"); if (n) n.localName === "canvas" ? LIVEWALL.copy(glass) : glass(n); });

  /* ---------- tab name, leaving, messages from apps ---------- */
  // A website in a window can't send the whole desktop somewhere else; what it wanted opens in the browser instead.
  let leaving = false; if (VIEW && window === top && window.navigation) navigation.addEventListener("navigate", (e) => { let u; try { u = new URL(e.destination.url); } catch { return; } if (!e.cancelable || leaving || u.origin === location.origin) return; e.preventDefault(); const p = /^\/p\/(https?)\/(.+)$/.exec(u.origin === VIEW ? u.pathname + u.search + u.hash : ""); open("browser", p ? p[1] + "://" + p[2] : u.href); });
  const CLOAKS = { none: ["Math Hacks OS", "/img/mathhacks-logo.svg"], google: ["Google", "https://www.google.com/favicon.ico"], drive: ["My Drive - Google Drive", "https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png"], canvas: ["Dashboard", "https://du11hjcvx0uqb.cloudfront.net/br/dist/images/favicon-e10d657a73.ico"], classroom: ["Classes", "https://ssl.gstatic.com/classroom/favicon.png"] };
  function cloak() { const [t, i] = CLOAKS[site.cloak] || CLOAKS.none; document.title = t; $("link[rel=icon]").href = i; }
  addEventListener("beforeunload", (e) => { if (site.redirectConfirm) { e.preventDefault(); e.returnValue = ""; } });
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.data) return; const d = e.data;
    if (d.type === "NOTI") return notify(String(d.title || "Notification"), String(d.body || ""));
    if (d.type !== "CHANGE_WALLPAPER") return; const o = d.wallpaperObj || {}, url = String(d.url || o.url || d.wallpaperUrl || ""), key = String(d.wallpaperKey || o.id || "").slice(0, 200); if (!/^https?:\/\//.test(url) || !key) return;
    const name = String(o.name || d.wallpaperName || key).slice(0, 120); custom[key] = { id: key, name, url, locked: false }; localStorage.setItem("mh_custom_wp", JSON.stringify(custom)); WALLS[key] = { name, url, custom: true, moving: /\.(mp4|webm|mov)([?#]|$)/i.test(url) };
    const t = String(d.target || "both").toLowerCase(); if (t.startsWith("lock")) set("lock", key); else { if (/^(home|desk)/.test(t) && !prefs.lock) prefs.lock = prefs.wall; if (t === "both") prefs.lock = ""; set("wall", key); } if (!WALLS[key].moving) { const i = new Image(); i.onload = () => notify("Wallpaper changed", name, ICON.wallpapers); i.src = url; } else notify("Wallpaper changed", name, ICON.wallpapers);
  });

  function who() { $("#top-me").replaceChildren(ACC.avatar(prefs.name), el("span", { textContent: prefs.name })); $("#me").replaceChildren(ACC.avatar(prefs.name), el("span", { textContent: prefs.name })); }
  /* what the apps in windows can ask for */
  const winOf = (src) => wins.find((w) => w.frame.contentWindow === src);
  navigator.storage?.persist?.().catch(() => {}); // asks the browser not to clear this by itself
  window.OS = { backup, restore, run, mix, drawWidgets, saver, addWeb, isIn, remove, installGame: install, relayout: () => { drawDesk(); drawBar(); }, APPS, WALLS, prefs, site, grab, addGame, hasGame, openGame: (g) => open(install(g)), set, setSite, open, openFile, notify, ask, emptyTrash, chime, lock, cursorArt, nowTz, changePassword, changeOpen, forgot, WIDGETS, toggleWidget, flyout, wins: () => wins.map((w) => ({ n: w.n, id: w.id, title: w.title, icon: w.app.icon, min: w.min, front: w === front(), at: w.at, frame: w.frame })), focus: (n) => focus(wins.find((w) => w.n === n)), end: (n) => close(wins.find((w) => w.n === n)),
    title(src, t) { const w = winOf(src); if (w) { w.title = t; w.name.textContent = t; w.el.setAttribute("aria-label", t); } }, close(src) { const w = winOf(src); if (w) close(w); },
    menu(src, list, x, y) { const r = winOf(src)?.frame.getBoundingClientRect() || { x: 0, y: 0 }; menu(list, r.x + x, r.y + y); }, forget(k) { delete custom[k]; delete WALLS[k]; localStorage.setItem("mh_custom_wp", JSON.stringify(custom)); if (prefs.wall === k) set("wall", "orbit"); if (prefs.lock === k) set("lock", ""); } };

  document.addEventListener("contextmenu", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
  setTimeout(() => CherryRing((arg) => { const w = wins.find((x) => x.id === "cherry"); if (w) { focus(w); w.frame.contentWindow.location.hash = arg; } else { const n = open("cherry"); if (n) n.frame.src = "/cherry/#" + arg; } }), 900); apply(); cloak(); tick(true); drawDesk(); drawBar(); who(); const set0 = set; window.OS.set = (k, v) => { set0(k, v); if (k === "name") who(); }; window.OS.face = who; LIVE.start(); boot().then(who);
})();
