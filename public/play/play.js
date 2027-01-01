/* Games: start screen, home, library, cloud, game pages and the player. The moving background and the sounds are in fx/.
   /play/            the whole app          /play/?solo#play/<id>   one game in its own window
   Used inside the site (#v-games), inside desktop windows, or on its own. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, props = {}, ...kids) => { const { data, aria, style, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data) e.dataset[k] = data[k]; for (const k in aria) e.setAttribute("aria-" + k, aria[k]); if (style) e.style.cssText = style; e.append(...kids.filter((k) => k != null && k !== false)); return e; };
  const PATHS = { play: "M7 4.500v15l12-7.500z", star: "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z", dots: "M5 12h.01M12 12h.01M19 12h.01", grid: "M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z", back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", reload: "M20 11a8 8 0 1 0-2 6M20 5v6h-6", full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", pop: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5", fix: "M14.500 6.500a4 4 0 0 0-5 5L4 17v3h3l5.500-5.500a4 4 0 0 0 5-5L15 12l-3-3z", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01", pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7", sound: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.300 4.300 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11", desk: "M3 5h18v11H3zM9 20h6M12 16v4", copy: "M8 8h12v12H8zM4 16V4h12", pad: "M7 8h10a4.500 4.500 0 0 1 4.400 5.300l-.7 3.600a2.300 2.300 0 0 1-4.200.8L15 15.500H9l-1.500 2.200a2.300 2.300 0 0 1-4.200-.8l-.7-3.600A4.500 4.500 0 0 1 7 8zM8 10.500v3M6.500 12h3M15.500 11h.01M17.500 13h.01", dice: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.500 8.500h.01M15.500 15.500h.01M12 12h.01", home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2" };
  const glyph = (n) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`; return t.content.firstChild; };
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("halo." + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("halo." + k, JSON.stringify(v)); } catch {} } };
  const OS = (() => { try { return parent !== window && parent.OS ? parent.OS : null; } catch { return null; } })();
  const SOLO = /[?&]solo\b/.test(location.search), SITE = !OS && /[?&]site\b/.test(location.search) && parent !== window, page = $("#page"), sheet = $("#sheet"), player = $("#player"), find = $("#find input");
  if (OS?.grab) document.body.classList.add("os"); if (SOLO) document.body.classList.add("solo"); if (SITE) document.body.classList.add("site"); // the site's dock floats over the left edge
  const quietDock = (v) => { if (SITE) try { parent.siteMode(v); } catch {} };
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200); };

  /* ---------- moving background, ripples and sounds (fx/): everything still works without them ---------- */
  const look = { sounds: true, music: false, intro: true, moving: true, theme: 0, ...store.get("look", {}) }; let FX = null, SND = null;
  const sfx = (n, ...a) => SND?.play(n, ...a), middle = (n) => { const r = n?.getBoundingClientRect?.(); return r?.width ? [Math.min(1, Math.max(0, (r.left + r.width / 2) / innerWidth)), Math.min(1, Math.max(0, (r.top + r.height / 2) / innerHeight))] : [.5, .5]; };
  // The living world behind a game (fx/worlds.js). There is one canvas for it, and it moves to where it is needed.
  let W = null, world = null, turnW = 0; const wcv = $("#world"), worlds = import("/play/fx/worlds.js?v=1").then((m) => { if (m.canPaint() && (world = m.makeWorld(wcv))) W = m; else document.body.classList.add("noworld"); }).catch(() => document.body.classList.add("noworld")), iconOf = (g) => via(g.image || "");
  async function showWorld(g, host, push = 0) {
    await worlds; const mine = ++turnW; if (!world) return false; const c = g ? await W.colours(iconOf(g), g.name) : W.BRAND; if (mine !== turnW) return true; if (host && wcv.parentNode !== host) host.prepend(wcv); else if (!host) wcv.parentNode !== document.body && $("#art").after(wcv);
    FX?.runRoom(false); world.set(g ? W.placeOf(g) : "silk", c, g ? hue(g.name) : 3); world.push(push); wcv.classList.add("in"); if (look.moving) world.run(true); else world.still(); document.body.style.setProperty("--tint", c.A.map((v) => Math.round(v * 255)).join(" ")); return true;
  }
  function hideWorld() { turnW++; if (wcv.parentNode !== document.body) $("#art").after(wcv); if (!wcv.classList.contains("in")) return; wcv.classList.remove("in"); world?.push(0); setTimeout(() => wcv.classList.contains("in") || world?.run(false), 800); if (!now) FX?.runRoom(look.moving); }
  const runnerOf = import("/play/fx/runner.js?v=1").catch(() => null);
  const effects = SOLO ? import("/play/fx/stage.js?v=1").then((m) => { FX = m; }).catch(() => {}) : Promise.all([import("/play/fx/stage.js?v=1").then((m) => { m.makeArt($("#art")); if (m.makeRoom($("#room"), look.theme)) m.runRoom(look.moving); FX = m; }).catch(() => { document.body.classList.add("nofx"); }), import("/play/fx/sound.js?v=1").then((m) => { SND = m; m.setSounds(look.sounds); }).catch(() => {})]);
  let HALO = false; const via = (u) => (HALO && /^https:\/\//.test(u || "") ? "/p/" + u.replace("://", "/") : u || ""); // pictures and games come through this site's own engine

  /* ---------- the library ---------- */
  let games = [], byId = new Map(), route = "home", genre = "All", sort = "pop";
  const favs = () => store.get("favs", []), recent = () => store.get("recent", {}), times = () => store.get("time", {});
  const fold = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  async function load() {
    const r = await fetch("/api/games"); if (!r.ok) throw new Error("HTTP " + r.status);
    HALO = r.headers.get("x-halo") === "1"; if (HALO && !/(?:^|; )__pd_sid=/.test(document.cookie)) document.cookie = "__pd_sid=" + (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now()) + "; path=/; max-age=31536000; samesite=lax";
    games = await r.json(); byId = new Map();
    for (const g of games) { g._n = fold(g.name); g._t = g._n.replace(/ /g, ""); for (const id of [g.id, ...(g.aka || [])]) byId.set(id, g); }
    for (const v of vms) byId.set(v.id, v); TROPHIES.use(byId);
  }
  const shown = () => games.filter((g) => !g.cloud && !g.quiet), top = (list, n) => [...list].sort((a, b) => (b.pop || 0) - (a.pop || 0)).slice(0, n);
  const fav = (g) => favs().some((id) => byId.get(id) === g), toggleFav = (g) => { const f = favs(), on = fav(g); store.set("favs", on ? f.filter((id) => byId.get(id) !== g) : [...f, g.id]); sfx(on ? "off" : "star"); toast(on ? "Removed from favorites" : "Added to favorites"); return !on; };
  const played = () => { const r = recent(); return Object.keys(r).sort((a, b) => r[b] - r[a]).map((id) => byId.get(id)).filter((g, i, a) => g && a.indexOf(g) === i); };
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? "Just now" : m < 60 ? `${m} minutes ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 2880 ? "Yesterday" : `${Math.round(m / 1440)} days ago`; };
  const span = (s) => (s < 60 ? "Under a minute" : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`);

  const SHORT = { fnf: "friday night funkin", fnaf: "five nights at freddys", btd: "bloons td", gta: "grand theft auto", pvz: "plants vs zombies", mc: "minecraft", cs: "counter strike", sm64: "super mario 64", bball: "basketball", ddlc: "doki doki", yt: "" };
  function near(a, b, max) { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; let low = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); low = Math.min(low, c[j]); } if (low > max) return false; p = c; } return p[b.length] <= max; }
  function search(text) {
    const q = fold(text), long = fold(SHORT[q] || ""), run = (Q) => {
      const words = Q.split(" ").filter(Boolean), tight = Q.replace(/ /g, ""); if (!tight) return [];
      return [...games, ...vms].map((g) => {
        const n = " " + g._n, t = g._t;
        const s = t === tight ? 1000 : t.startsWith(tight) ? 800 - (t.length - tight.length) : words.every((w) => n.includes(" " + w)) ? 600 : t.includes(tight) ? 450 : words.every((w) => n.includes(w)) ? 350 : g.genre && fold(g.genre).startsWith(Q) ? 200 : 0;
        return s && [g, s + Math.min(1000, g.pop || 0) / 8 - (g.cloud ? 90 : 0)];
      }).filter(Boolean);
    };
    let hits = [...run(q), ...(long ? run(long) : [])];
    if (hits.length < 4 && q.length > 3) { const t = q.replace(/ /g, ""), max = t.length > 7 ? 2 : 1; for (const g of games) if (near(t, g._t.slice(0, t.length), max)) hits.push([g, 100 + (g.pop || 0) / 20]); } // typos
    hits.sort((a, b) => b[1] - a[1]); return [...new Set(hits.map((h) => h[0]))];
  }

  /* ---------- pictures ---------- */
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const shotOf = (g) => (g.pic ? g.pic : g.shot ? `/img/games/${g.shot}.webp` : "");
  const artOf = (g) => (!g.name || g === HUB ? ["", false] : (g.art || g.pic) && shotOf(g) ? [shotOf(g), true] : g.image ? [via(g.image), false] : [shotOf(g), true]); // what fills the screen for a game, and whether it is a wide picture
  function cover(g, tag = "span") {
    const c = el(tag, { className: "cover" }), plain = () => { c.classList.add("gen"); c.style.setProperty("--h", hue(g.name)); c.replaceChildren(el("span", { textContent: g.name })); };
    if (!g.image) return plain(), c;
    const i = el("img", { alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", draggable: false }); let again = false;
    i.onerror = () => { const m = /^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?\/(.*)$/.exec(i.src); if (m && !again) { again = true; i.src = `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3] || "HEAD"}/${m[4]}`; } else plain(); };
    i.src = via(g.image); c.append(i); return c;
  }
  // A game as a thick slab of glass. It turns with the pointer.
  function boxed(g, cls = "") {
    const c = el("div", { className: "slab " + cls, style: "--n:" + hue(g.name) }, el("div", { className: "turn" }, ...Array.from({ length: 11 }, (_, i) => el("i", { style: "--z:" + i })), cover(g), el("b", { className: "glare" })), el("i", { className: "floor" }));
    worlds.then(async () => { if (!W) return; const k = await W.colours(iconOf(g), g.name); c.style.setProperty("--c1", W.css(k.A)); c.style.setProperty("--c2", W.css(k.C)); c.style.setProperty("--c3", W.css(k.D)); });
    c.onpointermove = (e) => { if (e.pointerType !== "mouse") return; const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; c.style.setProperty("--ty", (x - .5) * 40 + "deg"); c.style.setProperty("--tx", (y - .5) * -30 + "deg"); c.style.setProperty("--gx", x * 100 + "%"); c.style.setProperty("--gy", y * 100 + "%"); }; c.onpointerleave = () => { for (const k of ["--ty", "--tx", "--gx", "--gy"]) c.style.removeProperty(k); }; return c;
  }
  // The chosen game's picture behind everything; without one, the lit room.
  let onArt = null, artAt = [.2, .25];
  function paintArt(g, from) { onArt = g || null; if (from) artAt = from; if (document.body.classList.contains("starting")) return; // the start screen has a picture of its own
    if (!FX) return void effects.then(() => FX && onArt === (g || null) && paintArt(g)); const [src, wide] = g ? artOf(g) : [""]; if (g && !wide && !document.body.classList.contains("noworld")) { FX.show("", false, artAt); FX.show.last = null; return void showWorld(g === HUB ? null : g); } hideWorld(); FX.show(src || "", !!wide, artAt); FX.show.last = () => paintArt(onArt); }

  const readied = new Set(); function ready4(g) { if (!g || isVM(g) || readied.has(g.id)) return; const u = copies(g)[store.get("copy", {})[g.id] || 0]; if (!u || u.startsWith("/")) return; readied.add(g.id); if (HALO) fetch("/__pd/preload", { method: "POST", body: u, keepalive: true }).catch(() => {}); else if (viaServer(u)) fetch("/api/gameframe?url=" + encodeURIComponent(u), { priority: "low" }).catch(() => {}); else Engine.preload(u); }
  { let rest = 0; const aim = (e) => { const c = e.target.closest?.("[data-id]"); if (c) ready4(byId.get(c.dataset.id)); }; addEventListener("pointerover", (e) => { clearTimeout(rest); if (e.pointerType === "mouse") rest = setTimeout(aim, 140, e); }, { passive: true }); addEventListener("pointerdown", aim, { passive: true, capture: true }); addEventListener("focusin", aim); }
  // the card under the pointer leans towards it
  { let lean = null; addEventListener("pointermove", (e) => { const c = e.pointerType === "mouse" && e.target.closest?.(".card .hit"); if (lean && lean !== c) for (const k of ["--rx", "--ry", "--mx", "--my"]) lean.style.removeProperty(k); lean = c; if (!c) return; const r = $(".cover", c).getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; if (y > 1.3) return; c.style.setProperty("--ry", ((x - .5) * 15).toFixed(1) + "deg"); c.style.setProperty("--rx", ((.5 - y) * 15).toFixed(1) + "deg"); c.style.setProperty("--mx", x * 100 + "%"); c.style.setProperty("--my", y * 100 + "%"); }, { passive: true }); }
  /* ---------- menus ---------- */
  const closeMenu = () => $$(".menu").forEach((m) => m.remove());
  function menu(items, x, y) {
    items = items.filter((i) => i !== undefined && i !== false); closeMenu();
    if (OS) return OS.menu(window, items.map((i) => i && { label: i.label, fn: i.fn, icon: { play: "play", star: "check", pin: "pin", desk: "monitor", pop: "open", info: "info" }[i.icon] }), x, y);
    const m = el("div", { className: "menu" }, ...items.map((i) => (i ? el("button", { type: "button", onclick: () => { closeMenu(); i.fn(); } }, glyph(i.icon), i.label) : el("hr")))); m.setAttribute("role", "menu");
    document.body.append(m); m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + "px"; m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + "px"; $("button", m).focus();
  }
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".menu")) closeMenu(); }, true);
  addEventListener("contextmenu", (e) => { const c = e.target.closest("[data-id]"); if (e.target.closest("input")) return; e.preventDefault(); if (c) gameMenu(byId.get(c.dataset.id), e.clientX, e.clientY); });
  const gameMenu = (g, x, y) => menu([
    { label: "Play", icon: "play", fn: () => play(g) }, OS?.openGame && { label: "Play in its own window", icon: "pop", fn: () => OS.openGame(g) }, { label: "About this game", icon: "info", fn: () => about(g) }, null,
    { label: fav(g) ? "Remove from favorites" : "Add to favorites", icon: "star", fn: () => { toggleFav(g); if (route !== "library" || genre === "Favorites") draw(); } },
    OS?.addGame && { label: OS.hasGame(g, "desk") ? "Remove from desktop" : "Add to desktop", icon: "desk", fn: () => OS.addGame(g, "desk") }, OS?.addGame && { label: OS.hasGame(g, "pins") ? "Unpin from taskbar" : "Pin to taskbar", icon: "pin", fn: () => OS.addGame(g, "pins") },
  ], x, y);

  function card(g, wide, sub) {
    const c = cover(g); if (wide && g.shot) c.replaceChildren(el("img", { src: shotOf(g), alt: "", loading: "lazy", className: "" }));
    else if (g.shot) { let s = null; c.addEventListener("pointerenter", () => { if (!s) { s = el("img", { className: "shot", alt: "" }); s.onload = () => s.classList.add("in"); s.src = shotOf(g); c.append(s); } }); }
    return el("div", { className: "card", data: { id: g.id } }, el("button", { type: "button", className: "hit", data: { nav: "" }, title: g.name, onclick: (e) => play(g, e.currentTarget) }, c, el("span", { className: "name", textContent: g.name }), sub ? el("span", { className: "sub", textContent: sub === true ? g.genre || "" : sub }) : null),
      el("button", { type: "button", className: "more", tabIndex: -1, aria: { label: "More for " + g.name }, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); gameMenu(g, r.left, r.bottom + 6); } }, glyph("dots")));
  }
  function shelf(name, list, { wide, all, each } = {}) {
    if (!list.length) return null; const row = el("div", { className: "rowx" + (wide ? " wide" : "") + (each ? " own" : "") }, ...list.map((g, i) => (each ? each(g, i) : card(g, wide))));
    const go = (d) => row.scrollBy({ left: d * row.clientWidth * .85, behavior: "smooth" }), l = el("button", { type: "button", className: "push l", tabIndex: -1, disabled: true, aria: { label: "Back" }, onclick: () => go(-1) }, glyph("back")), r = el("button", { type: "button", className: "push r", tabIndex: -1, aria: { label: "More" }, onclick: () => go(1) }, glyph("next"));
    row.addEventListener("scroll", () => { l.disabled = row.scrollLeft < 8; r.disabled = row.scrollLeft + row.clientWidth > row.scrollWidth - 8; }, { passive: true });
    return el("section", { className: "shelf" }, el("header", {}, el("h2", { textContent: name }), all ? el("button", { type: "button", data: { nav: "" }, textContent: "See all", onclick: () => (all === "machines" ? go_("machines") : go_("library", all)) }) : null), row, l, r);
  }

  /* ---------- kinds of games ---------- */
  const KIND = { Driving: ["road", "M5 16l1.500-5.500A2 2 0 0 1 8.400 9h7.200a2 2 0 0 1 1.900 1.500L19 16M4 16h16v3H4zM7.500 19v1.500M16.500 19v1.500"], Shooter: ["arena", "M12 4v4M12 16v4M4 12h4M16 12h4M12 5.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM12 12h.01"], Sports: ["stadium", "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500v17M6 6c2.500 2.500 2.500 9.500 0 12M18 6c-2.500 2.500-2.500 9.500 0 12"], Platformer: ["hills", "M3 20h7v-5h5v-5h6M8 9l3-5 3 5zM11 9v2"], Puzzle: ["cubes", "M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12v9M12 12L4 7.500"], Horror: ["dread", "M6 20v-9a6 6 0 0 1 12 0v9l-2-1.500L14 20l-2-1.500L10 20l-2-1.500zM9.500 11h.01M14.500 11h.01"], Multiplayer: ["globe", "M8.500 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.500-5 5.500-5s5.500 2 5.500 5M16 11a2.500 2.500 0 1 0 0-5M17 14c2.500.3 4 2 4 4.500"], "RPG & story": ["aurora", "M14.500 4H20v5.500L10 19.500l-5.500-5.500zM4 17l3 3M6.500 12l5.500 5.500"], Fighting: ["clash", "M7 12V7.500a1.500 1.500 0 0 1 3 0V7a1.500 1.500 0 0 1 3 0 1.500 1.500 0 0 1 3 .5 1.500 1.500 0 0 1 3 .5v5c0 4-2.500 7-6 7s-5-1.500-7-5l-1.500-2.500a1.500 1.500 0 0 1 2.500-1.500z"], Simulation: ["clouds", "M4 20V10l5-3v13M9 20V4h7v16M16 20v-9h4v9M11.500 8h2M11.500 12h2M11.500 16h2M3 20h18"], Strategy: ["globe", "M8 20h9M9 20c0-4 1-5 1-7.500-2 .5-4 .5-5-.5 1-4 3.500-7.500 8-7.500 4 0 5.500 3.500 5.500 8 0 3.500-1.500 4.500-1.500 7.500M12 9h.01"], Music: ["waves", "M9 18V6l11-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM20 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z"], "Idle & clicker": ["coins", "M9 11V5.500a1.500 1.500 0 0 1 3 0V11l5 1.200a2 2 0 0 1 1.500 2.300L17.500 20h-7L6 14.500a1.500 1.500 0 0 1 2.300-1.900zM5 4L3.500 2.500M10.500 2V.5M16 4l1.500-1.500"], Arcade: ["warp", "M12 20v-9M12 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM5 20h14v-3H5z"], "Two players": ["clash", "M7 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19c0-3 2-5 5-5s5 2 5 5M12 19c0-3 2-5 5-5s5 2 5 5"], "Retro consoles": ["warp", "M5 4h14v16H5zM8 7h8v6H8zM9 17h2M10 16v2M15 16.500h.01"], Favorites: ["silk", PATHS.star], "Recently played": ["silk", PATHS.clock], All: ["silk", PATHS.grid], "Tested and running": ["silk", "M5 12.500l4.500 4.500L19 7"] };
  const placePic = (n) => `/play/fx/places/${(KIND[n] || KIND.All)[0]}.webp`, kindGlyph = (n) => { const g = glyph("grid"); $("path", g).setAttribute("d", (KIND[n] || KIND.All)[1]); return g; };
  // a door into every kind of game, with the three best known ones in front of it
  function doors() {
    const count = {}; for (const g of shown()) if (g.genre) (count[g.genre] ||= []).push(g); const names = ["Driving", "Shooter", "Sports", "Horror", "Puzzle", "Platformer", "RPG & story", "Multiplayer", "Fighting", "Music", "Simulation", "Strategy", "Idle & clicker", "Arcade"].filter((n) => count[n]?.length > 3);
    return shelf("Pick a world", names, { each: (n) => el("button", { type: "button", className: "door", data: { nav: "" }, onclick: () => go_("library", n) }, el("img", { className: "place", src: placePic(n), alt: "", loading: "lazy", draggable: false }), el("span", { className: "trio", aria: { hidden: true } }, ...top(count[n].filter((g) => g.image), 3).map((g) => cover(g))), el("b", { textContent: n }), el("small", { textContent: count[n].length.toLocaleString() + " games" })) });
  }
  // what you played last, with how far you got
  function resume(g) {
    const t = times()[g.id], c = el("button", { type: "button", className: "resume", data: { nav: "", id: g.id }, title: g.name, onclick: (e) => play(g, e.currentTarget) }, cover(g), el("span", {}, el("b", { textContent: g.name }), el("small", { textContent: [t > 59 && span(t), ago(recent()[g.id])].filter(Boolean).join(", ") })), el("i", {}, glyph("play")));
    worlds.then(async () => { if (!W) return; const k = await W.colours(iconOf(g), g.name); c.style.setProperty("--c1", W.css(k.A, .78)); c.style.setProperty("--c3", W.css(k.D)); }); return c;
  }
  const ranked = (g, i) => { const c = card(g); c.classList.add("rank10"); c.prepend(el("span", { className: "num", textContent: i + 1, aria: { hidden: true } })); return c; };

  /* ---------- home ---------- */
  const facts = (g) => [g.genre, g.two && "Two players", g.console && "Retro console", times()[g.id] > 59 && span(times()[g.id]) + " played"].filter(Boolean);
  const starBtn = (g, cls = "round") => { const b = el("button", { type: "button", className: cls, data: { nav: "" }, title: "Favorite", aria: { pressed: fav(g), label: "Favorite" }, onclick: () => b.setAttribute("aria-pressed", toggleFav(g)) }, glyph("star")); return b; };
  const info = (g, h = "h1") => el("div", { className: "info" }, el(h, { textContent: g.name, className: g.name.length > 24 ? "long" : "" }), el("div", { className: "meta" }, ...facts(g).map((t) => el("span", { textContent: t }))), el("div", { className: "acts" }, el("button", { type: "button", className: "play", data: { nav: "" }, onclick: (e) => play(g, e.currentTarget) }, glyph("play"), "Play"), starBtn(g), el("button", { type: "button", className: "round", data: { nav: "" }, title: "More", aria: { label: "More" }, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); gameMenu(g, r.left, r.top - 230); } }, glyph("dots"))));
  // small cards under a game: what you did in it, and what it looks like
  const tileCard = (icon, name, value, fn, cls = "") => el(fn ? "button" : "div", { className: "fact " + cls, ...(fn ? { type: "button", onclick: fn, data: { nav: "" } } : {}) }, el("small", {}, icon ? glyph(icon) : null, name), el("b", { textContent: value }));
  function cards(g) {
    const r = recent()[g.id], t = times()[g.id], box = el("div", { className: "facts2" }, tileCard("clock", "Time played", t ? span(t) : "Not played yet"), r ? tileCard("reload", "Last played", ago(r)) : null, trophyCard(), tileCard("next", "More", "About this game", () => about(g)));
    if (g.shot) box.prepend(el("button", { type: "button", className: "fact peek", data: { nav: "" }, aria: { label: "What it looks like" }, onclick: () => about(g) }, el("img", { src: shotOf(g), alt: "", loading: "lazy", draggable: false }), el("small", { textContent: "In the game" }))); return box;
  }
  const cupOf = (tier) => { const t = document.createElement("template"); t.innerHTML = TROPHIES.cup(tier); return t.content.firstChild; };
  function trophyCard() { const l = TROPHIES.level(), b = tileCard("", "Trophies", `${l.earned} of ${l.of}`, () => go_("trophies"), "cups"); b.prepend(cupOf("gold")); b.append(el("i", { className: "meter" }, el("u", { style: `width:${l.earned / l.of * 100}%` }))); return b; }
  const HUB = { id: "hub", name: "Welcome" }; let picked = null, padName = "";
  const me = () => { try { return OS?.prefs.name || JSON.parse(localStorage.getItem("mh_os") || "{}").name || localStorage.getItem("mh_name")?.replace(/^"|"$/g, "") || ""; } catch { return ""; } };
  const mark = () => el("img", { className: "mark", src: "/img/mathhacks-logo.svg", alt: "" });
  function hub() { // the first tile: you, at a glance
    const l = played().filter((g) => !g.cloud), g = l[0], total = Object.values(times()).reduce((a, b) => a + b, 0), most = Object.entries(times()).sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)).find(Boolean), h = new Date().getHours(), hi = h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    return el("div", { className: "info hub" }, el("h1", { textContent: hi + (me() ? ", " + me() : "") }), el("div", { className: "hubs" },
      g ? el("button", { type: "button", className: "hubcard big", data: { nav: "", id: g.id }, onclick: (e) => play(g, e.currentTarget) }, el("img", { src: shotOf(g) || via(g.image), alt: "", draggable: false }), el("span", {}, el("small", { textContent: "Carry on with" }), el("b", { textContent: g.name }))) : el("button", { type: "button", className: "hubcard big", data: { nav: "" }, onclick: () => go_("library", "Tested and running") }, el("img", { src: shotOf(top(shown().filter((x) => x.art), 1)[0] || {}) || "", alt: "", draggable: false }), el("span", {}, el("small", { textContent: "New here?" }), el("b", { textContent: "Start with the tested games" }))),
      el("div", { className: "hubcard stats" }, el("p", {}, el("b", { textContent: shown().length.toLocaleString() }), "games"), el("p", {}, el("b", { textContent: total > 59 ? span(total) : "0 min" }), "played"), el("p", {}, el("b", { textContent: String(favs().length) }), "favorites"), most ? el("small", { textContent: "Most played: " + most.name }) : el("small", { textContent: "Your play time is counted here" })),
      el("button", { type: "button", className: "hubcard", data: { nav: "" }, onclick: surprise }, glyph("dice"), el("b", { textContent: "Surprise me" }), el("small", { textContent: "Opens a random good one" })),
      el("div", { className: "hubcard pad" }, glyph("pad"), el("b", { textContent: padName ? "Controller connected" : "No controller" }), el("small", { textContent: padName || "Plug one in and press a button" }))));
  }
  function home() {
    const best = shown(), first = [...new Set([...played().filter((g) => !g.cloud).slice(0, 5), ...favs().map((id) => byId.get(id)).filter(Boolean).slice(0, 4), ...top(best.filter((g) => g.image && g.ok), 18)])].slice(0, 15), all = [HUB, ...first];
    if (!all.includes(picked)) picked = played().length ? first[0] : first.find((g) => g.art) || first[0]; const tiles = el("div", { className: "tiles" }), slot = el("div", { className: "slot" }), stand = el("div", { className: "stand" });
    const choose = (g, b, quiet) => {
      const same = picked === g && slot.firstChild; picked = g; $$(".tile", tiles).forEach((x) => x.classList.toggle("on", x === b)); if (same) return; if (!quiet) sfx("move", (middle(b)[0] - .5) * 1.2);
      stand.replaceChildren(...(g === HUB || artOf(g)[1] ? [] : [Object.assign(boxed(g), { onclick: () => play(g, stand) })])); slot.replaceChildren(...(g === HUB ? [hub()] : [info(g), cards(g)])); paintArt(g, middle(b));
    };
    all.forEach((g, i) => {
      const b = el("button", { type: "button", className: "tile" + (g === HUB ? " all" : ""), title: g.name, style: "--i:" + i, data: g === HUB ? { nav: "" } : { nav: "", id: g.id }, aria: { label: g.name } }, g === HUB ? mark() : cover(g), el("span", { className: "label", textContent: g.name })); let t = 0, touch = false;
      b.onpointerenter = (e) => { if (e.pointerType === "mouse") t = setTimeout(() => choose(g, b), 110); }; b.onpointerleave = () => clearTimeout(t); b.onpointerdown = (e) => { touch = e.pointerType !== "mouse" && picked !== g; };
      b.onfocus = () => { if (document.body.classList.contains("keys")) choose(g, b); }; b.onclick = () => (touch || g === HUB ? choose(g, b) : play(g, b)); tiles.append(b);
    });
    tiles.append(el("button", { type: "button", className: "tile all", title: "Library", style: "--i:" + all.length, data: { nav: "" }, aria: { label: "Open the library" }, onclick: () => go_("library") }, glyph("grid"), el("span", { className: "label", textContent: "Library" })));
    const of = (n) => top(best.filter((g) => g.genre === n && g.image), 24), seen = new Set(first), wide = [...top(best.filter((g) => g.art), 14), ...top(best.filter((g) => g.shot && !g.art && !seen.has(g)), 10)], going = played().filter((g) => !g.cloud).slice(0, 12);
    page.replaceChildren(...[el("section", { className: "hero" }, tiles, stand, slot), going.length > 1 ? shelf("Jump back in", going, { each: resume }) : null, shelf("The ten most played", top(best.filter((g) => g.image), 10), { each: ranked }), spotlight(best), shelf("Popular", wide.length > 4 ? wide : top(best.filter((g) => g.image && !seen.has(g)), 24), { wide: wide.length > 4 }), doors(), shelf("Two players, one keyboard", top(best.filter((g) => g.two && g.image), 24), { all: "Two players" }),
      ...["Driving", "Shooter", "Sports", "Platformer", "Horror", "Puzzle"].map((n) => shelf(n, of(n), { all: n })), shelf("Virtual machines", vms, { wide: true, all: "machines" }), shelf("Retro consoles", top(best.filter((g) => g.console && g.image), 24), { all: "Retro consoles" }), ...["Multiplayer", "Idle & clicker", "Simulation", "Strategy", "Fighting", "Music", "RPG & story", "Arcade"].map((n) => shelf(n, of(n), { all: n })), shelf("Built in, works without internet", games.filter((g) => String(g.url).startsWith("/games/") && !/halo-os/.test(g.id)))].filter(Boolean));
    choose(picked, $$(".tile", tiles)[all.indexOf(picked)], true);
    // the top picture moves on by itself until someone takes over
    clearInterval(home.t); if (!matchMedia("(prefers-reduced-motion: reduce)").matches) { let n = all.indexOf(picked); const quit = () => clearInterval(home.t); tiles.addEventListener("pointerenter", quit, { once: true }); slot.addEventListener("pointerenter", quit, { once: true }); home.t = setInterval(() => { if (!tiles.isConnected || document.body.classList.contains("keys")) return quit(); if (document.hidden || now || !sheet.hidden || !$("#intro").hidden || page.scrollTop > innerHeight * .4) return; n = n % (all.length - 1) + 1; const b = $$(".tile", tiles)[n]; choose(all[n], b, true); tiles.scrollTo({ left: Math.max(0, b.offsetLeft - tiles.clientWidth * .35), behavior: "smooth" }); }, 9000); }
  }

  /* ---------- library ---------- */
  const PICK = { "Tested and running": (g) => g.ok, All: () => true, Favorites: (g) => fav(g), "Recently played": (g) => recent()[g.id], "Two players": (g) => g.two, "Retro consoles": (g) => g.console };
  let more = null;
  function grid(list, sub) {
    more?.disconnect(); const box = el("div", { className: "grid" }), end = el("div", { style: "height:1px" }); let n = 0;
    const add = () => { box.append(...list.slice(n, n + 72).map((g) => card(g, false, sub))); n += 72; if (n >= list.length) more?.disconnect(); };
    more = new IntersectionObserver((e) => { if (e[0].isIntersecting) add(); }, { root: page, rootMargin: "900px" }); add(); if (n < list.length) more.observe(end); return [box, end];
  }
  const nothing = (t, d, label, fn) => el("div", { className: "none" }, el("b", { textContent: t }), d, label ? el("div", {}, el("button", { type: "button", textContent: label, onclick: fn })) : null);
  // One game big on top of its shelf: another one each time, from the best known ones that have a real picture.
  function stage(list) {
    const good = list.filter((g) => g.shot && (g.art || g.pic)).slice(0, 14);
    if (KIND[genre] && !/^(All|Tested and running|Favorites|Recently played)$/.test(genre) && list.length > 2) return el("div", { className: "banner place" }, el("img", { className: "gback", src: placePic(genre), alt: "" }), el("div", { className: "gin" }, el("h1", { textContent: genre, className: genre.length > 11 ? "long" : "" }), el("small", { textContent: list.length.toLocaleString() + " games" }), el("div", { className: "acts" }, el("button", { type: "button", className: "play", data: { nav: "" }, onclick: (e) => { const l = list.filter((g) => g.image && !g.quiet).slice(0, 60); play(l[Math.floor(Math.random() * l.length)] || list[0], e.currentTarget); } }, glyph("play"), "Play a random one"))), el("div", { className: "fan", aria: { hidden: true } }, ...list.filter((g) => g.image).slice(0, 3).map((g) => cover(g))));
    if (good.length < 2) return ""; let n = Math.floor(Math.random() * good.length); const box = el("div", { className: "banner" }), show = () => { const g = good[n % good.length]; box.replaceChildren(el("img", { className: "gback", src: shotOf(g), alt: "" }), el("div", { className: "gin" }, el("small", { textContent: genre === "All" ? "Worth a try" : "Popular in " + genre }), el("h2", { textContent: g.name, className: g.name.length > 16 ? "long" : "" }), el("div", { className: "acts" }, el("button", { type: "button", className: "play", data: { nav: "" }, onclick: (e) => play(g, e.currentTarget) }, glyph("play"), "Play"), starBtn(g), el("button", { type: "button", className: "round", data: { nav: "" }, title: "Another one", aria: { label: "Another one" }, onclick: () => { n++; show(); } }, glyph("next")))), el("div", { className: "gface" }, cover(g))); }; show(); return box;
  }
  // One game with a great picture across the page, a new one every eight seconds; the small pictures choose.
  function spotlight(list) {
    const l = top(list.filter((g) => g.art), 20).sort(() => Math.random() - .5).slice(0, 6); if (l.length < 3) return null; let n = 0, t = 0; const fit = (e) => { try { const c = el("canvas", { width: 32, height: 18 }), x = c.getContext("2d"); x.drawImage(e.target, 0, 0, 32, 18); const d = x.getImageData(0, 3, 1, 12).data; if (d.every((v, i) => i % 4 === 3 || v < 14)) e.target.classList.add("bars"); } catch {} }, pics = l.map((g, i) => el("img", { src: shotOf(g), alt: "", draggable: false, loading: i ? "lazy" : "eager", onload: fit })), text = el("div", { className: "sptext" }), dots = l.map((g, i) => el("button", { type: "button", data: { nav: "" }, title: g.name, aria: { label: g.name }, onclick: () => go(i) }, el("img", { src: shotOf(g), alt: "", draggable: false }), el("i"))), box = el("section", { className: "spotl" }, ...pics, el("div", { className: "spshade" }), text, el("div", { className: "spdots" }, ...dots));
    const go = (i) => { n = i; const g = l[n]; pics.forEach((p, k) => p.classList.toggle("on", k === n)); dots.forEach((d, k) => d.classList.toggle("on", k === n)); text.replaceChildren(el("small", { textContent: [g.genre, g.two && "Two players"].filter(Boolean).join(", ") }), el("h2", { textContent: g.name, className: g.name.length > 15 ? "long" : "" }), el("div", { className: "acts" }, el("button", { type: "button", className: "play", data: { nav: "" }, onclick: (e) => play(g, e.currentTarget) }, glyph("play"), "Play"), starBtn(g))); clearTimeout(t); t = setTimeout(next, 8000); }, next = () => { if (!box.isConnected) return; if (document.hidden || now || box.matches(":hover")) return void (t = setTimeout(next, 2500)); go((n + 1) % l.length); }; go(0); return box;
  }
  function library() {
    const all = games.filter((g) => !g.cloud), count = {}; for (const g of all) if (!g.quiet && g.genre) count[g.genre] = (count[g.genre] || 0) + 1;
    const names = Object.keys(count).sort((a, b) => count[b] - count[a]), test = PICK[genre] || ((g) => g.genre === genre && !g.quiet); if (!PICK[genre] && !count[genre]) genre = "All";
    let list = all.filter(test); const r = recent(), t = times();
    list = genre === "Recently played" ? played().filter((g) => !g.cloud) : sort === "az" ? list.sort((a, b) => a._n.localeCompare(b._n)) : sort === "time" ? list.sort((a, b) => (t[b.id] || 0) - (t[a.id] || 0) || b.pop - a.pop) : sort === "recent" ? list.sort((a, b) => (r[b.id] || 0) - (r[a.id] || 0) || b.pop - a.pop) : list.sort((a, b) => (b.quiet ? 0 : b.pop) - (a.quiet ? 0 : a.pop));
    const btn = (n, c) => el("button", { type: "button", className: n === genre ? "on" : "", style: "--h:" + hue(n + "x"), data: { nav: "" }, onclick: () => go_("library", n) }, el("i", {}, kindGlyph(n)), el("span", { textContent: n }), c ? el("small", { textContent: c.toLocaleString() }) : null);
    const pick = el("select", { aria: { label: "Sort" }, onchange: () => { sort = pick.value; library(); } }, ...[["pop", "Popular first"], ["az", "A to Z"], ["recent", "Recently played"], ["time", "Most played"]].map(([v, n]) => el("option", { value: v, textContent: n, selected: v === sort })));
    const empty = genre === "Favorites" ? nothing("No favorites yet", "Press the star on any game to keep it here.") : nothing("Nothing here yet", "Games you play will show up here.", "Browse all games", () => go_("library", "All"));
    const top1 = stage(list) || el("i", { hidden: true }); page.replaceChildren(el("div", { className: "lib" }, el("div", { className: "genres" }, btn("All", all.length), btn("Favorites"), btn("Recently played"), el("hr"), btn("Two players", all.filter((g) => g.two).length), btn("Retro consoles", all.filter((g) => g.console).length), el("hr"), ...names.map((n) => btn(n, count[n]))),
      el("section", {}, top1, el("div", { className: "libhead" }, $(".place", top1) || top1.classList?.contains("place") ? el("span") : el("div", {}, el("h1", { textContent: genre === "All" ? "All games" : genre }), el("p", { textContent: `${list.length.toLocaleString()} game${list.length === 1 ? "" : "s"}` })), pick), ...(list.length ? grid(list, genre === "All" || !count[genre]) : [empty]))));
    $(".genres .on")?.scrollIntoView({ block: "nearest", inline: "center" });
  }
  function results(q) {
    const list = search(q); page.replaceChildren(el("div", { style: "padding:88px var(--pad) 40px" }, el("div", { className: "libhead" }, el("div", {}, el("h1", { textContent: `“${q}”` }), el("p", { textContent: list.length ? `${list.length.toLocaleString()} game${list.length === 1 ? "" : "s"}. Enter plays the first one.` : "" }))), ...(list.length ? grid(list, true) : [nothing("No games match that", "Check the spelling or try one word from the title.", "Browse all games", () => go_("library", "All"))])));
    page.scrollTop = 0; paintArt(list[0]); return list;
  }

  /* ---------- cloud ---------- */
  let clouds = null;
  async function cloud() {
    const head = (kids) => page.replaceChildren(el("div", { style: "padding:88px var(--pad) 40px" }, el("div", { className: "libhead" }, el("h1", { textContent: "Cloud games" })), el("p", { className: "note", textContent: "These run on other companies' servers and are streamed to you, so they need a fast connection. Some ask for an account or make you wait in a queue." }), ...kids));
    if (!clouds) { head([el("p", { textContent: "Loading…" })]); try { const j = await (await fetch("/api/astra/games")).json(); clouds = (j.games || []).filter((g) => g?.id && g.name).map((g) => ({ id: "cloud-" + g.id, name: g.name, image: g.image, url: "https://astra-education.top/embed/achroma/" + encodeURIComponent(g.id), genre: "Cloud", cloud: 1 })); } catch { clouds = null; } if (route !== "cloud") return; }
    const list = [...(clouds || []), ...games.filter((g) => g.cloud)]; for (const g of clouds || []) { g._n = fold(g.name); g._t = g._n.replace(/ /g, ""); byId.set(g.id, g); }
    head(list.length ? grid(list) : [nothing("The cloud list didn't load", "Its server may be down.", "Try again", cloud)]);
  }

  /* ---------- virtual machines ---------- */
  const isVM = (g) => String(g?.id).startsWith("vm-");
  const vms = (window.MACHINES || []).map((m) => ({ id: "vm-" + m.id, name: m.name, image: m.shot, shot: 1, pic: m.shot, url: "/desktop/vm.html?solo#" + m.id, genre: "Virtual machine", about: m.about, web: m.web, kind: m.kind, pop: 60, _n: fold(m.name + " " + m.kind + (m.web ? " browser" : "")), _t: fold(m.name).replace(/ /g, "") }));
  function machines() {
    const box = (t, d, l) => (l.length ? el("section", { className: "vmset" }, el("h2", { textContent: t }), d ? el("p", { className: "note", textContent: d }) : null, el("div", { className: "grid vm" }, ...l.map((g) => card(g, true, g.web ? g.web + " inside" : g.about)))) : null);
    page.replaceChildren(el("div", { style: "padding:88px var(--pad) 40px" }, el("div", { className: "libhead" }, el("h1", { textContent: "Virtual machines" })), el("p", { className: "note", textContent: "Whole computers with their own operating system, running inside this page. Save one and it opens right where you left it." }),
      ...[box("With a web browser", "Real browsers on emulated hardware, so pages open slowly. For everyday browsing, use the Browser app.", vms.filter((g) => g.web)), box("Desktops", "", vms.filter((g) => !g.web && g.kind === "Desktop")), box("Linux and Unix", "", vms.filter((g) => !g.web && /Linux|Unix/.test(g.kind))), box("Retro", "", vms.filter((g) => !g.web && g.kind === "Retro"))].filter(Boolean)));
  }

  /* ---------- game page ---------- */
  let last = null;
  function about(g, dice) {
    last ||= document.activeElement; sfx("open"); const [pic, wide] = artOf(g), alike = top(shown().filter((x) => x !== g && x.genre === g.genre && x.image), 60).sort((a, b) => hue(a.id + g.id) - hue(b.id + g.id)).slice(0, 18), r = recent()[g.id], t = times()[g.id];
    const rows = [["Last played", r ? ago(r) : "Not yet"], ["Time played", t ? span(t) : "None yet"], ["Genre", g.genre || "Not sorted"], ["Copies", String(g.url).startsWith("/") ? "Built in" : `${1 + (g.alts || []).length} available`]], box = boxed(g, "small");
    const i = info(g, "h2"); $("h2", i).style.cssText = "font:800 clamp(36px,6vw,92px)/.92 var(--big);letter-spacing:-.05em"; if (dice) $(".acts", i).append(el("button", { type: "button", className: "round", style: "width:auto;border-radius:26px;padding:0 22px", data: { nav: "" }, textContent: "Pick another", onclick: surprise }));
    sheet.replaceChildren(...[el("div", { className: "pic" }), el("button", { type: "button", className: "leave", data: { nav: "" }, onclick: leave }, glyph("back"), "Back"), el("div", { className: "in" }, box, i), el("dl", { className: "facts" }, ...rows.map(([k, v]) => el("div", {}, el("dt", { textContent: k }), el("dd", { textContent: v })))), shelf("More like this", alike)].filter(Boolean));
    const frame = $(".pic", sheet); if (pic) (FX ? FX.scene(pic, wide) : Promise.resolve(null)).then((c) => { if (frame.isConnected) { const k = c || el("img", { src: pic, alt: "", className: wide ? "" : "wash" }); frame.append(k); } });
    sheet.hidden = false; sheet.scrollTop = 0; sheet.setAttribute("aria-label", g.name); $(".play", sheet).focus({ preventScroll: true });
  }
  function leave() { if (sheet.hidden) return; sfx("back"); sheet.className = ""; sheet.hidden = true; sheet.replaceChildren(); last?.focus?.({ preventScroll: true }); last = null; }
  function surprise() { surprise.on = true; const l = shown().filter((g) => g.image && g.pop > 25); about(l[Math.floor(Math.random() * l.length)], true); }

  /* ---------- trophies ---------- */
  function trophies() {
    const l = TROPHIES.level(), list = TROPHIES.all(), order = { platinum: 0, gold: 1, silver: 2, bronze: 3 }, tally = ["platinum", "gold", "silver", "bronze"].map((t) => el("span", {}, cupOf(t), String(list.filter((x) => x.tier === t && x.at).length)));
    page.replaceChildren(el("div", { className: "wall" }, el("header", { className: "rank" }, el("div", { className: "lvl", style: "--p:" + l.part }, el("b", { textContent: l.level }), el("small", { textContent: "Level" })), el("div", {}, el("h1", { textContent: l.earned ? `${l.earned} of ${l.of} trophies` : "Your trophies" }), el("p", { textContent: l.earned ? "Kept on this device. Play on to earn the rest." : "Play anything and the first one is yours." }), el("div", { className: "tally" }, ...tally))),
      el("div", { className: "cupgrid" }, ...[...list].sort((a, b) => !!b.at - !!a.at || b.at - a.at || b.n / b.of - a.n / a.of || order[a.tier] - order[b.tier]).map((t) => el("article", { className: "trophy " + t.tier + (t.at ? " got" : "") }, cupOf(t.tier), el("div", {}, el("b", { textContent: t.name }), el("span", { textContent: t.how }), t.at ? el("small", { textContent: "Earned " + new Date(t.at).toLocaleDateString([], { month: "long", day: "numeric" }) }) : el("small", { textContent: `${t.n} of ${t.of}${t.unit ? " " + t.unit : ""}` }), t.at ? null : el("i", { className: "meter" }, el("u", { style: `width:${t.n / t.of * 100}%` }))))))));
  }
  const line = []; let showing = 0; // one trophy at a time, top right
  function award() { line.push(...TROPHIES.check()); if (!showing && line.length) next(); }
  function next() { if (!$("#intro").hidden) { showing = 1; return void setTimeout(next, 1200); } const t = line.shift(), w = $("#won"); if (!t) { showing = 0; return; } showing = 1; w.replaceChildren(el("div", { className: "trophy got " + t.tier }, cupOf(t.tier), el("div", {}, el("small", { textContent: "Trophy earned" }), el("b", { textContent: t.name }), el("span", { textContent: t.how })))); w.className = "on"; sfx("trophy"); setTimeout(() => { w.className = ""; setTimeout(next, 500); }, 4600); }

  /* ---------- settings of this library ---------- */
  const THEMES = [["Gold", "#e0a95a"], ["Slate", "#8fa3c8"], ["Rose", "#e08aa0"], ["Deep blue", "#3b4fe0"], ["Silver", "#c9ccd2"]];
  function settings() {
    last ||= document.activeElement; sfx("open"); const keep = () => store.set("look", look);
    const row = (k, name, about, after) => { const b = el("button", { type: "button", className: "opt", data: { nav: "" }, onclick: () => { look[k] = !look[k]; b.setAttribute("aria-checked", look[k]); keep(); after?.(look[k]); sfx(look[k] ? "on" : "off"); } }, el("span", {}, el("b", { textContent: name }), el("small", { textContent: about })), el("i")); b.setAttribute("role", "switch"); b.setAttribute("aria-checked", look[k]); return b; };
    const colors = el("div", { className: "opt colors" }, el("span", {}, el("b", { textContent: "Room light" }), el("small", { textContent: "The colour behind the library" })), el("div", {}, ...THEMES.map(([n, c], i) => el("button", { type: "button", title: n, data: { nav: "" }, aria: { label: n, pressed: look.theme === i }, style: "--c:" + c, onclick: (e) => { look.theme = i; keep(); FX?.setTheme(i); $$(".colors button", sheet).forEach((x, j) => x.setAttribute("aria-pressed", j === i)); sfx("select"); } }))));
    sheet.className = "set"; sheet.replaceChildren(el("button", { type: "button", className: "leave", data: { nav: "" }, onclick: leave }, glyph("back"), "Back"), el("div", { className: "setbox" }, el("h2", { textContent: "Settings" }), row("sounds", "Sounds", "Soft clicks as you move and choose", (v) => SND?.setSounds(v)), row("music", "Music", "Slow, quiet, and never the same twice", (v) => SND?.setMusic(v && !now)), row("moving", "Moving background", "Turn it off if this computer feels slow", (v) => FX?.runRoom(v)), row("intro", "Start screen", "Shown the first time you open Games in a visit"), colors));
    sheet.hidden = false; sheet.setAttribute("aria-label", "Settings"); $(".opt", sheet).focus({ preventScroll: true });
  }

  /* ---------- start screen ---------- */
  let introOff = null;
  function intro() {
    const box = $("#intro"), name = me(); const ring = top(shown().filter((g) => g.image), 26); box.replaceChildren(el("div", { className: "ring", aria: { hidden: true } }, el("div", {}, ...ring.map((g, i) => { const c = cover(g); c.style.setProperty("--k", i / ring.length); return c; }))), el("div", { className: "press" }, el("p", { textContent: padName ? "Press any button" : "Click or press any key" }), el("span", { className: "orb" }, el("img", { src: "/img/mathhacks-logo.svg", alt: "" })))); box.className = "";
    document.body.classList.add("starting"); box.hidden = false; showWorld(null); return new Promise((done) => {
      let gone = false; const go = async (e) => {
        if (gone) return; if (e?.type === "keydown") { if (/^(Shift|Control|Alt|Meta|Tab|CapsLock|F\d+)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); } gone = true; introOff = null; removeEventListener("keydown", go, true); removeEventListener("pointerdown", go, true); sfx("start"); if (look.music) SND?.setMusic(true);
        const letter = el("span", { className: "face", textContent: (name || "P")[0].toUpperCase(), style: "--h:" + hue(name || "Player") }); box.classList.add("two"); box.append(el("div", { className: "hello" }, letter, el("h1", { textContent: name ? "Welcome back, " + name : "Welcome" }))); await new Promise((r) => setTimeout(r, 1500));
        box.classList.add("out"); document.body.classList.remove("starting"); paintArt(onArt); document.body.classList.add("arrive"); setTimeout(() => { box.hidden = true; box.replaceChildren(); }, 650); setTimeout(() => document.body.classList.remove("arrive"), 1600); if (e?.type === "keydown" || e === "pad") { document.body.classList.add("keys"); setTimeout(() => $(".tile.on")?.focus({ preventScroll: true }), 80); } done();
      }; introOff = go; addEventListener("keydown", go, true); addEventListener("pointerdown", go, true);
    });
  }

  /* ---------- player ---------- */
  let now = null, clock = 0;
  const PLAIN = /^((cdn|fastly|gcore|testingcf)\.jsdelivr\.net|raw\.githubusercontent\.com|gn-math\.dev)$/i; // these send pages as plain text
  const viaServer = (u) => { try { const x = new URL(u, location.href); return PLAIN.test(x.hostname) && /\.html?$/i.test(x.pathname); } catch { return false; } };
  const copies = (g) => [g.url, ...(g.alts || [])];
  function play(g, from) {
    if (!g) return; const src = !SOLO && from?.isConnected && !matchMedia("(prefers-reduced-motion: reduce)").matches && document.startViewTransition && !now && (from.matches(".cover") ? from : $(".cover", from) || $(".stand .cover") || $(".tile.on .cover")), at = middle(from || document.activeElement); if (!src) return begin(g, at);
    src.style.viewTransitionName = "thegame"; const t = document.startViewTransition(() => { src.style.viewTransitionName = ""; begin(g, at); const c = $(".lcard .cover", player); if (c) { c.style.viewTransitionName = "thegame"; c.closest(".lcard").style.animation = "none"; } }); for (const x of [t.ready, t.updateCallbackDone]) x.catch(() => {}); t.finished.catch(() => {}).then(() => { const c = $(".lcard .cover", player); if (c) c.style.viewTransitionName = ""; });
  }
  function begin(g, at) {
    stop(true); if (!sheet.hidden) { sheet.hidden = true; sheet.replaceChildren(); last = null; } find.blur(); if (!SOLO) sfx("launch"); SND?.setMusic(false); const s = now = { g, from: at, at: Math.min(store.get("copy", {})[g.id] || 0, copies(g).length - 1), secs: 0, timers: [], was: recent()[g.id] }, r = recent(); r[g.id] = Date.now(); store.set("recent", r);
    const B = (icon, label, fn, text) => el("button", { type: "button", title: label, aria: { label }, onclick: fn }, icon ? glyph(icon) : null, text ? el("span", { className: "txt", textContent: text }) : null);
    if (surprise.on) { TROPHIES.flag("dice"); surprise.on = false; } if (isVM(g)) TROPHIES.flag("vm"); if (s.was && Date.now() - s.was > 7 * 864e5) TROPHIES.flag("back"); TROPHIES.today(); setTimeout(() => now === s && award(), 6000); quietDock(true);
    s.time = el("time", { textContent: "0:00" }); s.stage = el("div", { className: "pstage" }); const star = starBtn(g, "");
    player.replaceChildren(el("header", { className: "pbar" }, SOLO ? null : B("back", "Back to games", () => stop(), "Games"), el("div", { className: "who" }, cover(g), el("b", { textContent: g.name }), s.time), el("span", { className: "gap" }), B("grid", "Game menu (Alt+G)", () => centre(true), "Menu"), copies(g).length > 1 || !String(g.url).startsWith("/") ? B("fix", "Not working?", (e) => trouble(e.currentTarget), "Not working?") : null, star, B("reload", "Restart", () => start(s)), OS?.openGame && !SOLO ? B("pop", "Move to its own window", () => { stop(); OS.openGame(g); }) : null, B("full", "Fullscreen", wideOpen)), s.stage);
    player.hidden = false; player.classList.add("solid"); document.body.classList.add("playing"); FX?.runRoom(false); document.title = g.name; OS?.title(window, SOLO ? g.name : "Games"); grab();
    clearInterval(clock); clock = setInterval(() => { if (now !== s || document.hidden || !document.hasFocus()) return; s.secs++; s.time.textContent = `${Math.floor(s.secs / 60)}:${String(s.secs % 60).padStart(2, "0")}`; if (s.secs % 5 === 0) { const t = times(); t[g.id] = (t[g.id] || 0) + 5; store.set("time", t); if (s.secs % 30 === 0) award(); } if (s.secs === 90 && s.at) { const c = store.get("copy", {}); c[g.id] = s.at; store.set("copy", c); } }, 1000);
    start(s);
  }
  // A title that arrives letter by letter; words stay whole.
  const letters = (name) => { let i = 0; const h = el("h2", { className: name.length > 30 ? "xlong" : name.length > 15 ? "long" : "", aria: { label: name } }); h.append(...name.split(" ").flatMap((w, n) => [n ? " " : "", el("span", { className: "w", aria: { hidden: true } }, ...[...w].map((c) => el("span", { textContent: c, style: "--i:" + i++ })))])); return h; };
  const TIPS = ["Alt+G opens the game menu while you play", "Keys do nothing? Click the game once", "The star keeps a game in your favorites", "What you save in a game stays in this browser", "If a game doesn't work, try another copy from the bar on top", "A controller works here too", "Press the dice for a random good one"];
  function start(s) {
    if (isVM(s.g) && s.frame?.contentWindow?.VM) return s.frame.contentWindow.VM.start(s.g.id.slice(3)); // it restarts itself
    const g = s.g, u = copies(g)[s.at], left = copies(g).length - 1 - s.at, token = s.token = {}, born = performance.now(); s.timers.forEach(clearTimeout); s.timers = [];
    s.clean?.(); const n = copies(g).length, [pic, wide] = artOf(g), say = el("p", { className: "say" }), steps = el("div", { className: "steps", aria: { hidden: true } }, el("i"), el("i"), el("i")), ask = el("div", { className: "ask" }), cv = el("canvas", { className: "lpic" }), run = el("canvas", { className: "lrun" }), tip = el("span"), jumps = el("span", { className: "jumps" });
    const load = el("div", { className: "load" + (wide ? " wide" : "") }, cv, el("div", { className: "lshade" }), el("div", { className: "lmain" }, el("div", { className: "lcard" }, cover(g)), el("div", { className: "ltext" }, el("small", { textContent: s.at ? `Copy ${s.at + 1} of ${n}` : facts(g).filter((x) => !/played$/.test(x)).join(", ") || "Game" }), letters(g.name), el("div", { className: "lline" }, steps, say), ask)), run, el("div", { className: "lfoot" }, tip, jumps));
    const f = s.frame = el("iframe", { title: g.name, allow: "fullscreen; gamepad; autoplay; clipboard-read; clipboard-write; encrypted-media" }); f.setAttribute("referrerpolicy", "no-referrer"); s.stage.replaceChildren(f, load); s.fx?.end(); s.fx = null; load.style.setProperty("--fx", s.from[0] * 100 + "%"); load.style.setProperty("--fy", s.from[1] * 100 + "%");
    // behind it: the game's own wide picture, or the world that fits it, in the colours of its picture
    if (wide) effects.then(() => FX?.launch(cv, pic, wide, s.from)).then((x) => { if (!x) return cv.remove(); if (s.token !== token || !load.isConnected) x.end(); else s.fx = x; }); else showWorld(g, load, .35).then((ok) => { if (!ok && W === null && load.isConnected) load.classList.add("plain"); });
    let runner = null, over = false, words = "Connecting"; Promise.all([runnerOf, worlds.then(() => W ? W.colours(iconOf(g), g.name) : null)]).then(([m, c]) => { if (!m || over || !run.isConnected) return; runner = m.makeRunner(run, { face: iconOf(g), tint: c?.A || [.4, .45, .6], light: c?.C || [1, 1, 1], best: store.get("hops", 0), onScore: (n, best) => { jumps.textContent = n ? `${n} in a row${n === best && n > 3 ? ", your best" : ""}` : best ? "Your best: " + best : "Jump!"; if (best > store.get("hops", 0)) store.set("hops", best); } }); });
    jumps.textContent = matchMedia("(hover:none)").matches ? "Tap to jump" : "Space to jump"; let tn = Math.floor(Math.random() * TIPS.length); const nextTip = () => { tip.textContent = TIPS[tn++ % TIPS.length]; tip.style.animation = "none"; void tip.offsetWidth; tip.style.animation = ""; }; nextTip(); const tips = setInterval(nextTip, 5200);
    const at = (i, t) => { words = t; say.textContent = t; [...steps.children].forEach((x, k) => { x.className = k < i ? "done" : k === i ? "on" : ""; }); }; at(0, "Connecting");
    s.hop = () => { if (!over) runner?.jump(); }; const hop = (e) => { if (over || cc.hidden === false) return; if (e.type === "keydown") { if (!/^(Space|ArrowUp)$/.test(e.code) || e.target.closest?.("input,button")) return; e.preventDefault(); e.stopPropagation(); } else if (e.target.closest("button")) return; s.hop(); }; addEventListener("keydown", hop, true); load.addEventListener("pointerdown", hop);
    player.classList.add("opening"); s.clean = () => { player.classList.remove("opening"); over = true; s.clean = s.hop = null; clearInterval(tips); removeEventListener("keydown", hop, true); runner?.end(); s.fx?.end(); s.fx = null; if (load.contains(wcv)) { wcv.classList.remove("in"); world?.run(false); $("#art").after(wcv); } load.remove(); };
    const live = () => now === s && s.token === token, later = (ms, fn) => s.timers.push(setTimeout(() => live() && fn(), ms)), show = () => {
      if (over) return; over = true; volume(s); at(3, "Ready"); world?.push(1.4); runner?.go(); setTimeout(() => { if (!load.isConnected) return; const b = load.getBoundingClientRect(), p = runner?.spot() || [b.width / 2, b.height / 2]; load.style.setProperty("--x", p[0] + "px"); load.style.setProperty("--y", (runner ? b.height - run.clientHeight + p[1] : p[1]) + "px"); load.style.setProperty("--far", Math.ceil(Math.hypot(b.width, b.height)) + "px"); load.classList.add("out"); player.classList.remove("opening"); if (live() && !find.matches(":focus")) f.contentWindow?.focus(); setTimeout(() => s.token === token && s.clean?.(), 950); }, 240); };
    const weigh = () => { if (over) return; if (u.startsWith("/")) { let n = 0, b = 0; try { for (const r of f.contentWindow.performance.getEntriesByType("resource")) { n++; b += r.encodedBodySize || r.transferSize || 0; } } catch {} s.got(n, b); } else Engine.tell(f, "look", { id: s.weigh = "weigh" + Math.random() }); later(650, weigh); }; s.got = (n, b) => { if (!over && b > 6e4) say.textContent = `${words}, ${(b / 1e6).toFixed(b < 1e6 ? 2 : 1)} MB so far`; }; later(900, weigh);
    const fail = (why) => { if (s.at + 1 < n) { s.at++; return start(s); } if (!load.isConnected) { s.stage.append(load); } over = true; runner?.end(); load.classList.remove("out"); load.classList.add("bad"); say.textContent = why; ask.replaceChildren(el("button", { type: "button", textContent: "Try again", onclick: () => { s.at = 0; start(s); } }), SOLO ? "" : el("button", { type: "button", textContent: "Pick another game", onclick: () => stop() })); };
    s.ask = ""; s.broke = (why) => { if (live()) { s.timers.forEach(clearTimeout); fail(why); } };
    f.addEventListener("load", () => {
      if (!live() || !f.dataset.sent) return; at(2, "Starting"); let text = "", empty = false; try { text = f.contentDocument.body?.innerText.slice(0, 200) || ""; } catch {}
      if (/could not be loaded|not in the catalog|Blocked host|Couldn't find the requested|Can't reach this site|AVG Web Shield/i.test(text)) return fail("Its website isn't answering. Try again later.");
      if (Engine.view) Engine.tell(f, "start"); else try { const b = f.contentDocument.querySelector("#startButton"); if (b && /^\s*play\s*$/i.test(b.textContent)) b.click(); } catch {} // emulator pages put one more Play button in the way
      setTimeout(() => live() && show(), Math.max(250, (SOLO ? 1100 : 1900) - (performance.now() - born)));
      if (Engine.view && !u.startsWith("/")) later(12000, () => { s.ask = String(Math.random()); Engine.tell(f, "look", { id: s.ask }); later(1500, () => { if (s.ask) offer(s, "Nothing on screen?"); }); });
      else later(12000, () => { try { const d = f.contentDocument; empty = !d.querySelector("canvas,video,iframe,object,embed,svg,img,ruffle-player,ruffle-embed,ruffle-object") && (d.body?.innerText || "").trim().length < 3; } catch {} if (empty) offer(s, "Nothing on screen?"); });
    });
    later(11000, () => { if (!over) { clearInterval(tips); tip.textContent = "Big games can take a minute the first time"; } });
    later(20000, () => { if (!over) ask.replaceChildren(...[left ? el("button", { type: "button", textContent: "Try another copy", onclick: () => { s.at++; start(s); } }) : null, el("button", { type: "button", textContent: "Show it anyway", onclick: show })].filter(Boolean)); });
    const go = () => at(1, "Loading");
    if (u.startsWith("/")) { f.dataset.sent = 1; f.src = u; go(); }
    else if (HALO) { f.dataset.sent = 1; f.src = /^https:\/\//.test(u) ? Engine.haloUrl(u) : u; go(); }
    else if (viaServer(u)) { f.dataset.sent = 1; f.src = "/api/gameframe?url=" + encodeURIComponent(u); go(); }
    else Engine.start().then(() => { if (live()) { f.dataset.sent = 1; Engine.createFrame(f).go(u); go(); } }).catch(() => live() && fail("The proxy didn't start. Reload the page and try again."));
  }
  // What a game's page says from its own address (js/engine.js): it couldn't load, or whether there's anything to see.
  Engine.hear?.((m, f) => { const s = now; if (!s || s.frame !== f) return; if (m.__pd === "error") s.broke?.("Its website isn't answering. Try again later."); if (m.__pd === "look" && m.id === s.weigh) s.got?.(m.files || 0, m.bytes || 0); if (m.__pd === "look" && m.id === s.ask) { s.ask = ""; if (!m.things && String(m.text || "").length < 3) offer(s, "Nothing on screen?"); } });
  function offer(s, text) { $(".fix", s.stage)?.remove(); const more = s.at + 1 < copies(s.g).length, box = el("div", { className: "fix" }, text, el("button", { type: "button", textContent: more ? "Try another copy" : "Restart", onclick: () => { if (more) s.at++; start(s); } }), el("button", { type: "button", textContent: "Dismiss", onclick: () => box.remove() })); s.stage.append(box); }
  function trouble(b) {
    const s = now, n = copies(s.g).length, r = b.getBoundingClientRect(), u = copies(s.g)[s.at];
    menu([n > 1 && { label: `Try another copy (${s.at + 1} of ${n} now)`, icon: "copy", fn: () => { s.at = (s.at + 1) % n; start(s); } }, { label: "Restart the game", icon: "reload", fn: () => start(s) }], r.left, r.bottom + 6);
  }
  function stop(quiet) {
    if (!now) return; if (!quiet) sfx("back"); now.clean?.(); now.fx?.end(); now.timers.forEach(clearTimeout); if (!SOLO && look.moving) FX?.runRoom(true); if (!SOLO && !quiet && look.music) SND?.setMusic(true); clearInterval(clock); if (now.frame) now.frame.src = "about:blank"; now = null; centre(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); quietDock(false); award(); player.hidden = true; player.replaceChildren(); document.body.classList.remove("playing"); document.title = "Games";
    if (!quiet) { if (SOLO) return OS?.close(window); OS?.title(window, "Games"); draw(); grab(); }
  }

  const wideOpen = () => (document.fullscreenElement ? document.exitFullscreen() : player.requestFullscreen?.())?.catch?.(() => {});
  // How loud this game is: its own setting, kept per game. Games on the pages' address are asked, the others are reached directly.
  const loud = (g) => store.get("loud", {})[g.id] ?? 100;
  function volume(s = now) { if (!s?.frame) return; const v = loud(s.g) / 100; if (Engine.view) Engine.tell(s.frame, "volume", { v }); (function walk(w, d) { try { for (const m of w.document.querySelectorAll("audio,video")) { if (m.__own === undefined || Math.abs(m.volume - m.__own * (m.__was ?? 1)) > .01) m.__own = m.volume; m.volume = Math.min(1, m.__own * v); m.__was = v; } if (d < 3) for (let i = 0; i < w.length; i++) walk(w[i], d + 1); } catch {} })(s.frame.contentWindow, 0); }
  // The menu over a running game: Alt+G, the button on top, or the middle button of a controller.
  const cc = $("#cc");
  function centre(on = cc.hidden) {
    if (!on || !now) { if (cc.hidden) return; cc.hidden = true; cc.replaceChildren(); document.body.append(cc); if (now) now.frame?.contentWindow?.focus(); return; } const s = now, g = s.g, n = copies(g).length; sfx("open"); if (document.fullscreenElement === player) player.append(cc); // only what is inside the fullscreen part can be seen
    const big = (icon, name, about, fn, cls = "") => el("button", { type: "button", className: "act " + cls, data: { nav: "" }, onclick: () => { fn(); } }, glyph(icon), el("b", { textContent: name }), el("small", { textContent: about })), shutAnd = (fn) => () => { centre(false); fn(); }, vol = el("input", { type: "range", min: 0, max: 100, value: loud(g), aria: { label: "Volume of this game" }, oninput: () => { const l = store.get("loud", {}); l[g.id] = +vol.value; store.set("loud", l); volume(s); vol.style.setProperty("--v", vol.value + "%"); } }); vol.style.setProperty("--v", vol.value + "%");
    const others = played().filter((x) => x !== g && !x.cloud).slice(0, 9), star = big("star", fav(g) ? "In your favorites" : "Favorite", fav(g) ? "Press to remove it" : "Keep it at hand", () => { toggleFav(g); centre(false); centre(true); }, fav(g) ? "lit" : "");
    cc.replaceChildren(el("div", { className: "shade", onclick: () => centre(false) }), el("div", { className: "board" }, el("header", {}, cover(g), el("div", {}, el("h2", { textContent: g.name }), el("p", { textContent: [`${s.time.textContent} this time`, times()[g.id] > 59 && span(times()[g.id]) + " in all"].filter(Boolean).join(" · ") })), el("label", { className: "vol" }, glyph("sound"), vol), trophyCard()),
      el("div", { className: "actsx" }, big("play", "Keep playing", "Back to the game", () => centre(false), "main"), big("reload", "Restart", "From the beginning", shutAnd(() => start(s))), big("full", document.fullscreenElement ? "Leave fullscreen" : "Fullscreen", "Nothing but the game", shutAnd(wideOpen)), n > 1 ? big("fix", "Not working?", `Try copy ${(s.at + 1) % n + 1} of ${n}`, shutAnd(() => { s.at = (s.at + 1) % n; start(s); })) : null, star, big("back", "Quit", SOLO ? "Close this game" : "Back to your games", shutAnd(() => stop()))),
      others.length ? el("div", { className: "switch" }, el("h3", { textContent: "Switch to" }), el("div", {}, ...others.map((x) => el("button", { type: "button", data: { nav: "" }, title: x.name, onclick: () => { centre(false); play(x); } }, cover(x), el("span", { textContent: x.name }))))) : null)); cc.hidden = false; $(".act", cc).focus({ preventScroll: true });
  }
  addEventListener("keydown", (e) => { if (e.altKey && e.code === "KeyG" && now) { e.preventDefault(); centre(); } else if (e.key === "Escape" && !cc.hidden) { e.preventDefault(); e.stopPropagation(); centre(false); } }, true);

  /* ---------- moving around ---------- */
  const TABS = ["home", "library", "cloud", "machines", "trophies"];
  function go_(r, g) { sfx("tab"); route = r; if (g) genre = g; else if (r === "library") genre = "All"; find.value = ""; page.scrollTop = 0; draw(); grab(); }
  function draw() {
    $$("#top [data-go]").forEach((b) => b.classList.toggle("on", b.dataset.go === route && !find.value.trim())); more?.disconnect();
    const y = page.scrollTop; if (find.value.trim()) results(find.value.trim()); else if (route === "library") { paintArt(null); library(); } else if (route === "cloud") { paintArt(null); cloud(); } else if (route === "machines") { paintArt(null); machines(); } else if (route === "trophies") { paintArt(null); trophies(); } else home(); page.scrollTop = y; dim();
  }
  const dim = () => { const low = page.scrollTop > innerHeight * .3 || route !== "home" || !!find.value.trim(); document.body.classList.toggle("low", low); if (world && !now && wcv.classList.contains("in") && look.moving && sheet.hidden) world.run(page.scrollTop < innerHeight * .7); $("#top").classList.toggle("solid", page.scrollTop > 40); };
  page.addEventListener("scroll", dim, { passive: true });
  $("#top").onclick = (e) => { const b = e.target.closest("[data-go]"); if (b) go_(b.dataset.go); }; $("#dice").onclick = surprise; $("#gear").onclick = settings;
  let typing = 0; find.oninput = () => { clearTimeout(typing); typing = setTimeout(() => { if (find.value.trim()) { draw(); page.scrollTop = 0; } else draw(); }, 70); };
  find.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" && find.value.trim()) { const g = search(find.value)[0]; if (g) play(g); } if (e.key === "Escape") { find.value = ""; find.blur(); draw(); } if (e.key === "ArrowDown") { e.preventDefault(); document.body.classList.add("keys"); $("#page .hit")?.focus(); } };
  // tells the desktop which part of the top bar can drag the window
  function grab() { if (!OS?.grab) return; const bar = now ? $(".pbar", player) : $("#top"), gap = bar && $(".gap", bar); if (!gap) return; const r = gap.getBoundingClientRect(); OS.grab(window, r.left, innerWidth - r.right, bar.offsetHeight); }
  addEventListener("resize", grab);

  function step(dx, dy) {
    document.body.classList.add("keys"); const scope = !cc.hidden ? cc : sheet.hidden ? document : sheet, all = $$("[data-nav]", scope).filter((n) => n.offsetParent !== null || n === find), cur = document.activeElement; if (!all.includes(cur)) return ($(".tile.on", scope) || $(".hit", scope) || all[0])?.focus();
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best = null, score = 1e9;
    for (const n of all) { if (n === cur) continue; const b = n.getBoundingClientRect(), x = b.left + b.width / 2 - ax, y = b.top + b.height / 2 - ay, ahead = dx ? x * dx : y * dy, side = Math.abs(dx ? y : x); if (ahead < 6 || (dx && side > a.height * .8)) continue; const v = ahead + side * (dx ? 3 : 1.2); if (v < score) { score = v; best = n; } }
    if (!best) return sfx("bump"); { if (!best.classList.contains("tile")) sfx("move", (middle(best)[0] - .5) * 1.2); best.focus({ preventScroll: true }); best.scrollIntoView({ block: best.closest(".hero") ? "end" : "center", inline: "nearest", behavior: "smooth" }); if (best.closest(".hero")) page.scrollTo({ top: 0, behavior: "smooth" }); }
  }
  addEventListener("pointermove", (e) => { if (e.movementX || e.movementY) document.body.classList.remove("keys", "pad"); }, { passive: true });
  document.addEventListener("click", (e) => { const b = e.target.closest?.(".genres button,.chips button,.round,.shelf>header button,.ask button"); if (b && !b.closest("#top")) sfx("select"); }, true);
  const HINTS = { keys: [["Enter", "Select"], ["Esc", "Back"], ["F", "Favorite"], ["M", "Options"], ["/", "Search"]], pad: [["A", "Select"], ["B", "Back"], ["Y", "Favorite"], ["X", "Options"], ["LB RB", "Tabs"]] };
  const hint = (k) => { if (hint.k === k) return; hint.k = k; $("#hints").replaceChildren(...HINTS[k].map(([a, b]) => el("span", {}, ...a.split(" ").map((x) => el("kbd", { textContent: x })), b))); }; hint("keys");
  const under = () => { const c = document.activeElement, id = c?.closest("[data-id]")?.dataset.id; return byId.get(id) || (route === "home" && picked !== HUB && !find.value ? picked : null); };
  const options = () => { const g = under(); if (!g) return; const r = (document.activeElement.closest("[data-id]") || $(".tile.on") || document.body).getBoundingClientRect(); sfx("open"); gameMenu(g, r.left + 20, Math.min(innerHeight - 260, r.top + r.height * .6)); };
  const swapFav = () => { const g = under(); if (g) { toggleFav(g); $$(".round[aria-pressed]").forEach((b) => b.setAttribute("aria-pressed", fav(g))); } };
  addEventListener("keydown", (e) => {
    if ((now && cc.hidden) || e.ctrlKey || e.altKey || e.metaKey || e.target.closest("input,select,.menu")) return; const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { hint("keys"); step(...d); } else if (e.key === "Escape") { closeMenu(); sheet.hidden ? page.scrollTo({ top: 0, behavior: "smooth" }) : leave(); } else if (/^[fm]$/i.test(e.key) && document.body.classList.contains("keys")) { hint("keys"); /f/i.test(e.key) ? swapFav() : options(); } else if (e.key === "/" || (/^[a-z0-9]$/i.test(e.key) && sheet.hidden)) { if (e.key === "/") e.preventDefault(); find.focus(); return; } else return; e.preventDefault();
  });
  let held = {}, polling = 0; // game controller: read only while one is connected
  function poll() {
    const p = [...navigator.getGamepads()].find(Boolean); if (!p) { polling = 0; return; } polling = requestAnimationFrame(poll); if (document.hidden) return; const t = performance.now(), b = (i) => p.buttons[i]?.pressed; if (now) { if (b(16) && !held.home) centre(); held.home = b(16) ? 1 : 0; if (cc.hidden) { const a = b(0); if (a && !held.a) now.hop?.(); held.a = a ? 1e12 : 0; return; } }
    const down = { l: b(14) || p.axes[0] < -.6, r: b(15) || p.axes[0] > .6, u: b(12) || p.axes[1] < -.6, d: b(13) || p.axes[1] > .6, a: b(0), b: b(1), y: b(3), x: b(2) || b(9), lb: b(4), rb: b(5) };
    for (const k in down) { if (!down[k]) { held[k] = 0; continue; } const first = !held[k]; if (!first && (!"lrud".includes(k) || t < held[k])) continue; if (introOff) { held[k] = 1e12; introOff("pad"); continue; } document.body.classList.add("keys", "pad"); hint("pad"); p.vibrationActuator?.playEffect?.("dual-rumble", { duration: "ab".includes(k) ? 35 : 12, weakMagnitude: "ab".includes(k) ? .5 : .22, strongMagnitude: 0 }).catch?.(() => {}); held[k] = t + (first ? 360 : 120); const cur = document.activeElement; ({ l: () => step(-1, 0), r: () => step(1, 0), u: () => step(0, -1), d: () => step(0, 1), a: () => cur?.click(), b: () => (!cc.hidden ? centre(false) : sheet.hidden ? page.scrollTo({ top: 0, behavior: "smooth" }) : leave()), y: swapFav, x: options, lb: () => sheet.hidden && go_(TABS[Math.max(0, TABS.indexOf(route) - 1)]), rb: () => sheet.hidden && go_(TABS[Math.min(TABS.length - 1, TABS.indexOf(route) + 1)]) })[k](); }
  }
  const hubNow = () => { if (route === "home" && picked === HUB && $(".slot")) $(".slot").replaceChildren(hub()); };
  addEventListener("gamepaddisconnected", () => { padName = ""; hubNow(); });
  addEventListener("gamepadconnected", (e) => { padName = e.gamepad.id.replace(/\s*\(.*$/, "").slice(0, 40); hubNow(); toast("Controller connected"); if (!polling) polling = requestAnimationFrame(poll); });

  addEventListener("load", () => $('select[aria-label="Proxy engine"]')?.remove()); // engine.js adds a picker; the site's settings already have one
  const open = (hash) => { const m = /^#?(play|game|library|machines|trophies)\/(.+)$/.exec(decodeURIComponent(hash)); if (!m) return false; if (m[1] === "machines" || m[1] === "trophies") { go_(m[1]); return true; } if (m[1] === "library") { go_("library", m[2]); return true; } const g = byId.get(m[2]); if (!g) return false; m[1] === "play" ? play(g) : about(g); return true; };
  window.Games = { closeMachine: () => (now && isVM(now.g) ? (stop(), true) : false), play: (id) => ready.then(() => play(byId.get(id))), open: (h) => ready.then(() => open(h)), search: (t) => ready.then(() => { stop(true); leave(); find.value = t; draw(); }), home: () => ready.then(() => { stop(true); leave(); go_("home"); }) };
  function dressTop() { const n = me(), w = $("#who"); w.textContent = (n || "P")[0].toUpperCase(); w.style.setProperty("--h", hue(n || "Player")); const c = $("#clock"), t = () => { c.textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }; t(); clearInterval(dressTop.t); dressTop.t = setInterval(t, 5000); }
  const boot = async () => { try { await load(); } catch { page.replaceChildren(el("div", { style: "padding-top:120px" }, nothing("The game list didn't load", "Check your connection.", "Try again", boot))); return; } const linked = location.hash.length > 1; let fresh = false; try { fresh = !sessionStorage.mhIntro; sessionStorage.mhIntro = 1; } catch {} if (!SOLO) { dressTop(); draw(); setTimeout(award, 2500); if (look.intro && fresh && !linked) intro(); else $("#intro").hidden = true; } if (!open(location.hash) && SOLO) { document.body.classList.remove("solo"); draw(); toast("That game isn't in the library any more"); } grab(); };
  const ready = boot(); document.fonts?.ready.then(grab);
})();
