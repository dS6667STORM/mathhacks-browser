/* The front page: games on show, rows, big cards, the search bar, the dock, and the light behind everything.
   Uses app.js (pages, GAMES, play, openUrl), the desktop's icons (icons.js) and its living wallpapers (wall.js). */
(() => {
  "use strict";
  const el = (tag, props = {}, ...kids) => { const { data, aria, style, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data) e.dataset[k] = data[k]; for (const k in aria) e.setAttribute("aria-" + k, aria[k]); if (style) e.style.cssText = style; e.append(...kids.flat().filter((k) => k != null && k !== false)); return e; };
  const ic = (d) => { const t = document.createElement("template"); t.innerHTML = glyph(d); return t.content.firstChild; };
  const S = { play: "M7 4.500v15l12-7.500z", star: "M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.8z", back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", send: "M12 19V5M6 11l6-6 6 6", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.500 4.500", dice: "M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01", clock: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7.500V12l3 2" };
  const root = document.documentElement, embed = document.body.classList.contains("embed"), calm = matchMedia("(prefers-reduced-motion: reduce)"), still = () => calm.matches || store.get("low", false), home = $("#v-home"), hero = $("#hero"), deck = $("#deck"), back = $("#back");
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }, fold = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const favs = () => store.get("favs", []), shot = (g) => `/img/games/${g.shot}.webp`, facts = (g) => [g.genre, g.two && "Two players", g.console && "Retro console"].filter(Boolean);

  /* ---------- the light: a small copy of the picture on show, spread over the page, and its strongest colour ---------- */
  const tiny = el("canvas", { width: 48, height: 27 }); let layer = 0; back.append(el("i"), el("i"));
  // Made soft here, once, in small steps. A blur on something as big as the screen is work for the graphics chip in every frame.
  const soft = () => { let a = tiny; for (const [w, h] of [[16, 9], [30, 17], [60, 34], [160, 90], [320, 180]]) { const c = el("canvas", { width: w, height: h }), g = c.getContext("2d"); g.imageSmoothingQuality = "high"; if (w === 16 && "filter" in g) g.filter = "saturate(1.5)"; g.drawImage(a, 0, 0, w, h); a = c; } return a.toDataURL("image/jpeg", .9); };
  function light(img) {
    try {
      const g = tiny.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data, bins = Array.from({ length: 24 }, () => [0, 0]);
      for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, v = d[i + 1] / 255, b = d[i + 2] / 255, hi = Math.max(r, v, b), c = hi - Math.min(r, v, b); if (c < .14 || hi < .22) continue; const h = 60 * (hi === r ? ((v - b) / c + 6) % 6 : hi === v ? (b - r) / c + 2 : (r - v) / c + 4), k = bins[Math.floor(h / 15) % 24]; k[0] += c * hi; k[1] += h * c * hi; }
      const best = bins.sort((a, b) => b[0] - a[0])[0]; root.style.setProperty("--h", best[0] ? Math.round(best[1] / best[0]) : 252); root.style.setProperty("--s", best[0] > 8 ? "88%" : "40%");
      if (document.body.classList.contains("scene")) return; const i = $$("i", back)[layer ^= 1]; i.style.backgroundImage = `url(${soft()})`; $$("i", back).forEach((x) => x.classList.toggle("on", x === i));
    } catch {}
  }
  const LOOKS = [["art", "The game on show"], ["orbit", "Orbit"], ["silk", "Silk"], ["aurora", "Aurora"], ["glass", "Glass"], ["mine", "My picture"]], restful = () => still() || !/^(home|apps|library|settings|chat)$/.test(view) || document.body.classList.contains("browsing");
  function scene(name = store.get("scene", "art")) {
    if (name === "mine" && !store.get("img", null)) name = "art"; $$("canvas,img", back).forEach((n) => n.remove()); LIVEWALL.off(); document.body.classList.toggle("scene", name !== "art");
    if (name === "mine") back.append(el("img", { src: store.get("img", ""), alt: "" })); else if (name !== "art") { const c = el("canvas"); back.append(c); if (LIVEWALL.show(c, name, "#6f6bff")) LIVEWALL.rest(restful()); else c.replaceWith(el("img", { src: `/desktop/wallpapers/${name}.jpg`, alt: "" })); }
    $("#looks").replaceChildren(...LOOKS.filter(([k]) => k !== "mine" || store.get("img", null)).map(([k, n]) => el("button", { type: "button", aria: { pressed: k === name }, style: k === "mine" ? `background-image:url(${store.get("img", "")})` : k === "art" ? "background-image:linear-gradient(130deg,#8b5cf6,#e0406f 55%,#ffb347)" : `background-image:url(/desktop/wallpapers/${k}.jpg)`, onclick: () => { store.set("scene", k); scene(k); } }, el("span", { textContent: n }))));
  }
  scene(); $("#sUpload").onclick = () => $("#file").click();
  $("#file").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const i = new Image(), u = URL.createObjectURL(f); i.onerror = () => toast("That picture couldn't be read"); i.onload = () => { let k = Math.min(1, 2560 / i.width), out = ""; const c = el("canvas"); for (const q of [.88, .75, .6]) { c.width = i.width * k; c.height = i.height * k; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); out = c.toDataURL("image/jpeg", q); if (out.length < 3.5e6) break; k *= .75; } store.set("img", out); if (!store.get("img", null)) return toast("That picture is too big to keep"); store.set("scene", "mine"); scene("mine"); toast("Your picture is up"); URL.revokeObjectURL(u); }; i.src = u; };
  if (embed) return;

  /* ---------- pictures and tiles ---------- */
  function plain(pic, g) { pic.className = "pic plain"; pic.style.setProperty("--n", hue(g.name)); pic.replaceChildren(g.name); }
  function tile(g, { wide, no, sub } = {}) {
    const src = wide && g.shot ? shot(g) : via(g.image), pic = el("span", { className: "pic" }), halo = el("span", { className: "halo" });
    if (src) { const i = el("img", { alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", draggable: false }); i.onerror = () => imgFail(i); i.addEventListener("gone", () => plain(pic, g)); i.src = src; pic.append(i, el("span", { className: "go" }, ic(S.play))); } else plain(pic, g);
    const b = el("button", { type: "button", className: "tile", title: g.name, data: { id: g.id }, onclick: () => play(g.id) }, no ? el("span", { className: "no", textContent: no, aria: { hidden: true } }) : null, el("span", { style: "position:relative;display:block" }, halo, pic), el("b", { textContent: g.name }), el("small", { textContent: sub || facts(g)[0] || "Game" }));
    b.addEventListener("pointerenter", () => { if (src && !halo.style.backgroundImage) halo.style.backgroundImage = `url("${src}")`; });
    b.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || still()) return; const r = pic.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; pic.style.setProperty("--ry", (x - .5) * 13 + "deg"); pic.style.setProperty("--rx", (.5 - y) * 13 + "deg"); pic.style.setProperty("--mx", x * 100 + "%"); pic.style.setProperty("--my", y * 100 + "%"); });
    b.addEventListener("pointerleave", () => { pic.style.setProperty("--rx", "0deg"); pic.style.setProperty("--ry", "0deg"); }); return b;
  }
  function row(name, list, { wide, ten, all, sub } = {}) {
    if (list.length < 3) return null; const line = el("div", { className: "line" + (wide ? " wide" : "") + (ten ? " ten" : "") }, list.map((g, i) => tile(g, { wide, no: ten && i + 1, sub: sub?.(g) })));
    const go = (d) => line.scrollBy({ left: d * line.clientWidth * .8, behavior: "smooth" }), l = el("button", { type: "button", aria: { label: "Back" }, disabled: true, onclick: () => go(-1) }, ic(S.back)), r = el("button", { type: "button", aria: { label: "More" }, onclick: () => go(1) }, ic(S.next));
    line.addEventListener("scroll", () => { l.disabled = line.scrollLeft < 8; r.disabled = line.scrollLeft + line.clientWidth > line.scrollWidth - 8; }, { passive: true });
    return el("section", { className: "row" }, el("header", {}, el("h2", { textContent: name }), all ? el("button", { type: "button", textContent: "See all", onclick: () => { show("games"); inFrame("games", (g) => g.open("library/" + all)); } }) : null, el("div", { className: "push" }, l, r)), line);
  }

  /* ---------- games on show: another six every hour, from pictures that look good this big (chosen by eye) ---------- */
  const STARS = new Set(["1v1.LOL", "Escape Road", "Temple Run 2", "Hill Climb Racing Lite", "JustFall.lol", "Dadish 2", "Crossy Road", "Superhot", "Burrito Bison: Launcha Libre", "Blumgi Rocket", "Only Up", "Fruit Ninja", "Snow Rider 3D", "Football Bros"]);
  let shows = [], at = 0;
  const chance = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  function present(n) {
    at = (n + shows.length) % shows.length; const g = shows[at], art = $(".art", hero), i = el("img", { alt: "", decoding: "async" });
    i.onload = () => { if (shows[at] !== g) return; const old = [...art.children]; art.append(i); requestAnimationFrame(() => requestAnimationFrame(() => i.classList.add("on"))); setTimeout(() => old.forEach((o) => o.remove()), 1200); light(i); }; i.src = shot(g);
    const star = el("button", { type: "button", className: "round", title: "Favorite", aria: { label: "Favorite", pressed: favs().includes(g.id) }, onclick: () => { const f = favs(), on = f.includes(g.id); store.set("favs", on ? f.filter((x) => x !== g.id) : [...f, g.id]); star.setAttribute("aria-pressed", !on); toast(on ? "Removed from your favorites" : g.name + " is in your favorites"); } }, ic(S.star));
    $(".copy", hero).replaceChildren(el("div", { className: "kick" }, facts(g).map((t) => el("span", { textContent: t }))), el("h1", { textContent: g.name, className: g.name.length > 15 ? "long" : "" }), el("div", { className: "acts" }, el("button", { type: "button", className: "play", onclick: () => play(g.id) }, ic(S.play), "Play"), star, el("button", { type: "button", className: "round", title: "Surprise me", aria: { label: "Surprise me" }, onclick: surprise }, ic(S.dice))));
    $$(".reel button", hero).forEach((b, k) => { b.classList.toggle("on", k === at); b.setAttribute("aria-selected", k === at); });
  }
  function surprise() { const l = GAMES.filter((g) => g.image && !g.quiet && !g.cloud && g.pop > 25), g = l[Math.floor(Math.random() * l.length)]; if (g) { toast("Opening " + g.name); play(g.id); } }
  $(".reel", hero).addEventListener("animationend", () => { if (!document.hidden && !home.hidden && !still()) present(at + 1); });

  /* ---------- apps you open most ---------- */
  let mine = []; try { mine = JSON.parse(localStorage.getItem("lm-apps")) || []; } catch {}
  const apps = el("div", { className: "apps" }), keep = () => { try { localStorage.setItem("lm-apps", JSON.stringify(mine)); } catch {} drawApps(); };
  function drawApps() {
    const site = (s) => { const i = el("i", { style: "--c:" + s[3] }); i.innerHTML = mark(s); return el("button", { type: "button", data: s[0] === "Roblox" ? {} : { u: s[1] }, onclick: () => openSite(s[1]) }, i, s[0]); };
    apps.replaceChildren(...SITES.slice(0, 8).map(site), ...mine.map((u) => { const n = u.replace(/^https?:\/\/(www\.)?/, "").split(/[./]/)[0] || "App", i = el("i", { textContent: n[0].toUpperCase(), style: `--c:hsl(${hue(n)} 55% 42%)` }); return el("button", { type: "button", data: { u }, title: "Right-click to remove", onclick: () => openUrl(u), oncontextmenu: (e) => { e.preventDefault(); mine = mine.filter((x) => x !== u); keep(); toast("Removed"); } }, i, n[0].toUpperCase() + n.slice(1)); }), el("button", { type: "button", className: "add", onclick: () => { $("#addApp form").reset(); $("#addApp").showModal(); } }, el("i", {}, ic(PLUS)), "Add"));
  }
  $("#addApp .ghost").onclick = () => $("#addApp").close(); $("#addApp").onclick = (e) => { if (e.target === $("#addApp")) $("#addApp").close(); }; $("#addApp form").onsubmit = () => { const u = $("#addUrl").value.trim(); if (!u) return; mine.push(/^https?:/.test(u) ? u : "https://" + u); keep(); };

  // Websites you were on lately, one of each.
  function lately() { const seen = new Set(), l = Library.past().filter((p) => !seen.has(hostOf(p.u)) && seen.add(hostOf(p.u))).slice(0, 8); return l.length < 2 ? null : el("section", { className: "row lately" }, el("header", {}, el("h2", { textContent: "Pages you were on" }), el("button", { type: "button", textContent: "See all", onclick: () => show("library", "past") })), el("div", { className: "chips" }, l.map((p) => el("button", { type: "button", data: { u: p.u }, title: p.u, onclick: () => openUrl(p.u) }, siteIcon(p.u), el("span", {}, el("b", { textContent: p.t }), el("small", { textContent: hostOf(p.u) })))))); }

  /* ---------- everything else here, as big cards ---------- */
  const machines = () => { show("games"); inFrame("games", (g) => g.open("machines/all")); };
  function cards() {
    const big = (n, name, about, icon, fn, extra) => el("button", { type: "button", className: "big", style: "--n:" + n, onclick: fn }, el("h3", { textContent: name }), el("p", {}, about), extra || null, icon ? el("img", { src: ICON[icon], alt: "", loading: "lazy", draggable: false }) : null), pic = (k) => el("img", { src: ICON[k], alt: "", draggable: false });
    const ask = el("input", { placeholder: "Ask anything", maxLength: 2000, aria: { label: "Ask Math Hacks AI" }, autocomplete: "off" }), go = (t) => { show("ai"); if (t) inFrame("ai", (a) => a?.ask(t)); }, people = el("span", { id: "chatPeople", textContent: "Say hi to everyone here" });
    return el("section", { className: "row" }, el("header", {}, el("h2", { textContent: "More than games" })), el("div", { className: "bento" },
      el("button", { type: "button", className: "big pc", onclick: () => { location.href = "/desktop/"; } }, el("h3", { textContent: "Your own computer" }), el("p", { textContent: "A desktop with files, apps, a browser and real machines, right in this tab." }), el("div", { className: "win", aria: { hidden: true } }, el("header", {}, pic("pc"), "This PC"), el("div", {}, ["desktop", "documents", "downloads", "pictures", "browser", "games", "terminal", "drivepc"].map(pic))), el("div", { className: "task", aria: { hidden: true } }, el("img", { src: "/img/mathhacks-logo.svg", alt: "", style: "border-radius:7px" }), ["browser", "folder", "games", "tv", "music", "vm", "settings"].map(pic))),
      el("div", { className: "big ask" }, el("h3", { textContent: "Math Hacks AI" }), el("p", { textContent: "Homework, code, ideas. It shows its steps.", style: "max-width:none" }), el("form", { onsubmit: (e) => { e.preventDefault(); const t = ask.value.trim(); ask.value = ""; go(t); } }, ask, el("button", { title: "Ask", aria: { label: "Ask" } }, ic(S.send)))),
      big(208, "Cloud gaming", "Big PC games, streamed to you", "cloud", () => show("cloud")), big(274, "TV", "Live channels", "tv", () => show("tv")),
      big(342, "Music", "Songs, albums and charts", "music", () => show("music"), el("div", { className: "bars", aria: { hidden: true } }, Array.from({ length: 14 }, (_, i) => el("i", { style: `--i:${(i * 5) % 9};height:${18 + ((i * 37) % 46)}%` })))), big(38, "Manga", "Read online or bring your own", "manga", () => show("manga")), big(228, "Machines", "Linux and old computers that really run", "vm", machines), big(158, "Chat", people, "chat", () => show("chat"))));
  }
  addEventListener("people", (e) => { const p = $("#chatPeople"); if (p) p.textContent = e.detail > 1 ? e.detail + " people here now" : "Say hi to everyone here"; });

  /* ---------- the page ---------- */
  function build() {
    const all = GAMES.filter((g) => !g.quiet && !g.cloud), best = all.filter((g) => g.image).sort((a, b) => b.pop - a.pop), byId = new Map(GAMES.map((g) => [g.id, g])), of = (n, k = 24) => best.filter((g) => g.genre === n).slice(0, k); drawApps();
    const wide = all.filter((g) => g.art && g.shot).sort((a, b) => b.pop - a.pop), roll = chance(Math.floor(Date.now() / 36e5)); shows = wide.filter((g) => STARS.has(g.name)).map((g) => [g, roll()]).sort((a, b) => a[1] - b[1]).slice(0, 6).map((x) => x[0]);
    const r = recents(), t = store.get("time", {}), played = Object.keys(r).sort((a, b) => r[b] - r[a]).map((id) => byId.get(id)).filter((g, i, a) => g && !g.cloud && a.indexOf(g) === i).slice(0, 16), span = (s) => (s < 60 ? "Just started" : s < 3600 ? Math.floor(s / 60) + " min played" : (s / 3600).toFixed(1) + " h played"), day = chance(Math.floor(Date.now() / 864e5) + 7), today = best.slice(40, 900).map((g) => [g, day()]).sort((a, b) => a[1] - b[1]).slice(0, 20).map((x) => x[0]);
    if (shows.length) { $(".reel", hero).replaceChildren(...shows.map((g, k) => el("button", { type: "button", title: g.name, aria: { label: g.name }, onclick: () => present(k) }, el("img", { src: shot(g), alt: "", draggable: false })))); present(0); }
    deck.replaceChildren(...[apps, lately(), row("Jump back in", played, { sub: (g) => span(t[g.id] || 0) }), row("Top 10", best.filter((g) => g.ok).slice(0, 10), { ten: true }), cards(), row("See what's inside", wide.filter((g) => !shows.includes(g)), { wide: true }), row("Two players, one keyboard", best.filter((g) => g.two).slice(0, 24), { all: "Two players" }), row("Today's mix", today), row("Driving", of("Driving"), { all: "Driving" }), row("Shooters", of("Shooter"), { all: "Shooter" }), row("Sports", of("Sports"), { all: "Sports" }), row("Horror", of("Horror"), { all: "Horror" }), row("Puzzles", of("Puzzle"), { all: "Puzzle" }), row("Retro consoles", best.filter((g) => g.console).slice(0, 24), { all: "Retro consoles" }),
      el("footer", { className: "foot" }, el("span", { textContent: `${all.length.toLocaleString()} games` }), el("button", { type: "button", textContent: "All apps", onclick: () => show("apps") }), el("button", { type: "button", textContent: "Settings", onclick: () => show("settings") }), el("button", { type: "button", textContent: "Is Halo working?", onclick: () => show("diag") }))].filter(Boolean));
  }
  drawApps(); deck.append(apps); addEventListener("games-ready", build); if (GAMES.length) build();
  const what = () => JSON.stringify([recents(), Library.past().slice(0, 8).map((p) => p.u)]); let seen = what(); addEventListener("page", (e) => { const now = what(); if (e.detail.page === "home" && now !== seen && GAMES.length) { seen = now; const y = home.scrollTop; build(); home.scrollTop = y; } LIVEWALL.rest(restful()); placeMark(); stuck(); shut(); });
  const stuck = () => { const p = $$("#v-home,.page").find((x) => !x.hidden); document.body.classList.toggle("stuck", !!p && p.scrollTop > 30); }; for (const p of $$("#v-home,.page")) p.addEventListener("scroll", stuck, { passive: true });

  /* ---------- search bar ---------- */
  const q = $("#q"), found = $("#found"), omni = $("#omni"); let hits = [], sel = 0;
  const PLACES = [["Games", "games", "games"], ["Math Hacks AI", "ai", "ai"], ["Chat", "chat", "chat"], ["Music", "music", "music"], ["TV", "tv", "tv"], ["Cloud gaming", "cloud", "cloud"], ["Manga", "manga", "manga"], ["Cherry", "cherry", "cherry"], ["Movies", "cinema", "cinema"], ["Apps", "apps", "store"], ["Bookmarks and history", "library", "links"], ["Settings", "settings", "settings"]].map(([n, v, i]) => ({ n, s: "In Math Hacks", img: ICON[i], fn: () => show(v) })).concat({ n: "Desktop", s: "Your own computer", img: ICON.pc, fn: () => { location.href = "/desktop/"; } }, { n: "Link Gen", s: "More links to this site", img: ICON.linkgen, fn: () => { location.href = "/links.html"; } });
  const page = (u, n, s) => ({ n, s: hostOf(u) + ", " + s, u, fn: () => goTo(u) });
  const game = (g, s) => ({ n: g.name, s: s || [facts(g)[0], "Game"].filter(Boolean).join(" · "), img: via(g.image), fn: () => play(g.id) }), site = (s) => ({ n: s[0], s: s[1].replace(/^https?:\/\/(www\.)?/, ""), html: mark(s), c: s[3], fn: () => (s[0] === "Roblox" ? show("cloud") : goTo(s[1])) });
  function find(text) {
    const t = text.trim(), k = fold(t), tight = k.replace(/ /g, ""), browsing = document.body.classList.contains("browsing"); if (!t) { const r = recents(), l = Object.keys(r).sort((a, b) => r[b] - r[a]).map((id) => GAMES.find((g) => g.id === id)).filter(Boolean).slice(0, 4); return [...l.map((g) => game(g, "Played before")), ...PLACES.slice(0, l.length ? 4 : 8)]; }
    const engine = $(`#sEngine option[value="${CSS.escape(store.get("search", ""))}"]`)?.textContent || { "https://www.google.com/search?q=%s": "Google", "https://duckduckgo.com/?q=%s": "DuckDuckGo", "https://search.brave.com/search?q=%s": "Brave" }[store.get("search", "")] || "Bing", web = isAddress(t) ? { n: t.replace(/^https?:\/\//, ""), s: "Open this address", d: GLOBE, fn: () => goTo(t) } : { n: t, s: "Search with " + engine, d: S.search, fn: () => goTo(t) }; if (tight.length < 2) return [web];
    const low = t.toLowerCase(), seen = new Set(), pages = [...Library.marks().map(([n, u]) => page(u, n, "bookmark")), ...Library.past().map((p) => page(p.u, p.t, "visited before"))].filter((p) => (p.n + " " + p.u).toLowerCase().includes(low) && !seen.has(p.u) && seen.add(p.u)).slice(0, 3);
    const words = k.split(" "), score = (n) => { const x = n.replace(/ /g, ""); return x === tight ? 1000 : x.startsWith(tight) ? 700 - x.length : words.every((w) => (" " + n).includes(" " + w)) ? 420 : x.includes(tight) && tight.length > 3 ? 220 : 0; };
    const games = GAMES.filter((g) => !g.quiet && !g.cloud).map((g) => { g._n ||= fold(g.name); const s = score(g._n); return s && [g, s + Math.min(1000, g.pop) / 3]; }).filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 6), sites = SITES.filter((s) => score(fold(s[0])) > 400).slice(0, 2).map(site), places = PLACES.filter((p) => score(fold(p.n)) > 400).slice(0, 2);
    const sure = games[0] && (games[0][1] >= 1000 || (tight.length > 3 && games[0][0].pop > 500 && games[0][1] > 800)), list = games.map(([g]) => game(g)); // a game people clearly mean comes before searching the web
    return isAddress(t) || browsing ? [web, ...pages, ...sites, ...places, ...list] : sites.length || places.length ? [...sites, ...places, web, ...pages, ...list] : sure ? [list[0], web, ...pages, ...list.slice(1)] : [web, ...pages, ...list];
  }
  function draw() {
    hits = find(q.value).slice(0, 9); sel = Math.min(sel, hits.length - 1); found.hidden = !hits.length; omni.classList.toggle("open", !!hits.length); q.setAttribute("aria-expanded", !!hits.length);
    found.replaceChildren(...hits.map((h, i) => { const p = el("span", { className: "pic", style: h.c ? "background:" + h.c : h.img?.startsWith("data:") ? "background:none" : "" }); if (h.img) p.append(el("img", { src: h.img, alt: "", referrerPolicy: "no-referrer", onerror() { this.remove(); } })); else if (h.html) p.innerHTML = h.html; else p.append(h.u ? siteIcon(h.u) : ic(h.d)); return el("button", { type: "button", id: "hit" + i, role: "option", tabIndex: -1, aria: { selected: i === sel }, className: i === sel ? "on" : "", onpointermove: () => { if (sel !== i) { sel = i; mark2(); } }, onpointerdown: (e) => e.preventDefault(), onclick: () => choose(i) }, p, el("span", {}, el("b", { textContent: h.n }), el("small", { textContent: h.s }))); }));
  }
  const mark2 = () => $$("button", found).forEach((b, i) => { b.classList.toggle("on", i === sel); b.setAttribute("aria-selected", i === sel); if (i === sel) { b.scrollIntoView({ block: "nearest" }); q.setAttribute("aria-activedescendant", b.id); } }), shut = () => { found.hidden = true; q.removeAttribute("aria-activedescendant"); omni.classList.remove("open"); q.setAttribute("aria-expanded", false); };
  function choose(i) { const h = hits[i]; shut(); q.blur(); if (h) h.fn(); }
  q.addEventListener("focus", () => { sel = 0; if (document.body.classList.contains("browsing")) q.select(); else draw(); }); q.addEventListener("input", () => { sel = 0; draw(); }); q.addEventListener("blur", () => setTimeout(shut, 120));
  q.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (found.hidden) return draw(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length; mark2(); } else if (e.key === "Escape") { e.stopPropagation(); q.blur(); } });
  omni.onsubmit = (e) => { e.preventDefault(); if (!q.value.trim()) return q.focus(); hits = find(q.value).slice(0, 9); choose(Math.max(0, found.hidden ? 0 : sel)); };
  addEventListener("keydown", (e) => { const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable; if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing && !document.body.classList.contains("browsing"))) { e.preventDefault(); if (getComputedStyle($("#top")).display === "none") show("home"); q.focus(); } if (e.key === "Escape") more.hidden = true; });

  /* ---------- dock ---------- */
  const dock = $("#dock"), line = $(".mark", dock), more = $("#more");
  function placeMark() { const web = document.body.classList.contains("browsing"), b = web ? $("#toTabs") : $(`#dock button:not(.logo)[data-view="${view}"]`) || (/^(cloud|manga|apps|cinema|library)$/.test(view) || (view === "tv" && innerWidth <= 720) ? $("#toMore") : null); $$(".on", dock).forEach((x) => x.classList.remove("on")); line.style.opacity = b ? 1 : 0; if (!b) return; b.classList.add("on"); line.style.transform = `translateY(${b.offsetTop + (b.offsetHeight - 42) / 2}px)`; }
  addEventListener("resize", placeMark); $("#toDesktop").onclick = () => { location.href = "/desktop/"; }; $("#toLinks").onclick = () => { location.href = "/links.html"; };
  more.replaceChildren(...[["Apps", "store", () => show("apps")], ["Bookmarks and history", "links", () => show("library")], ["Link Gen", "linkgen", () => { location.href = "/links.html"; }], ["Movies", "cinema", () => show("cinema")], ["Cloud gaming", "cloud", () => show("cloud")], ["Manga", "manga", () => show("manga")], ["TV", "tv", () => show("tv")], ["Virtual machines", "vm", machines], ["Surprise me", "games", surprise]].map(([n, i, fn]) => el("button", { type: "button", onclick: () => { more.hidden = true; fn(); } }, el("img", { src: ICON[i], alt: "" }), n)));
  $("#toMore").onclick = (e) => { e.stopPropagation(); more.hidden = !more.hidden; $("#toMore").setAttribute("aria-expanded", !more.hidden); if (!more.hidden && innerWidth > 720) { const r = $("#toMore").getBoundingClientRect(); more.style.bottom = "auto"; more.style.top = Math.min(r.top - 20, innerHeight - more.offsetHeight - 14) + "px"; } }; document.addEventListener("click", (e) => { if (!e.target.closest("#more")) more.hidden = true; });
  // While a game runs the dock is away; the left edge brings it back.
  $("#edge").addEventListener("pointerenter", () => document.body.classList.add("peek")); dock.addEventListener("pointerleave", () => document.body.classList.remove("peek"));

  /* ---------- you, and the time ---------- */
  const who = () => { const n = store.get("name", "") || "Guest"; $("#me").textContent = n[0].toUpperCase(); $("#me").title = n; }; who(); addEventListener("page", who); $("#me").onclick = () => { show("chat"); setTimeout(() => $("#chMe")?.click(), 100); };
  const tick = () => { const d = new Date(); $("#clock").innerHTML = `<b>${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</b> <span>${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}</span>`; }; tick(); setInterval(tick, 5000);
  requestAnimationFrame(placeMark); document.fonts?.ready.then(placeMark);
})();
