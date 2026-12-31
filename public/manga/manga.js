/* Math Hacks Manga: find a manga, keep it on your shelf, read it where it is official, and read what may be read right here:
   a free comic and your own files. Titles come from Kitsu, details and official readers from AniList, both through Halo. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), el = (tag, props = {}, ...kids) => { const { style, aria, data, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in aria) e.setAttribute("aria-" + k, aria[k]); for (const k in data) e.dataset[k] = data[k]; if (style) e.style.cssText = style; e.append(...kids.flat().filter((k) => k != null && k !== false)); return e; };
  const via = (u) => (/^https:\/\//.test(u || "") ? "/p/" + u.replace("://", "/") : u || ""), OS = (() => { try { return (parent !== window && parent.OS) || null; } catch { return null; } })();
  const toast = (t) => { const b = $("#toast"); b.textContent = t; b.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => b.classList.remove("on"), 2600); };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("figm-" + k) ?? localStorage.getItem("noctis-" + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("figm-" + k, JSON.stringify(v)); } catch {} } }; // the names earlier versions used, so shelves stay
  const picture = (src, alt = "") => { const i = el("img", { alt, loading: "lazy", decoding: "async" }); i.onload = () => i.classList.add("in"); i.onerror = () => i.remove(); if (src) i.src = via(src); return i; };
  const GENRES = ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror", "Mystery", "Romance", "Science Fiction", "Slice of Life", "Sports", "Supernatural"];

  /* ---------- titles ---------- */
  const fromKitsu = (x) => { const a = x.attributes || {}; return { id: "kitsu-" + x.id, title: a.titles?.en || a.titles?.en_us || a.canonicalTitle || "Untitled", other: a.canonicalTitle, synopsis: (a.synopsis || "").replace(/\s*\((Source|from)[^)]*\)\s*$/i, ""), cover: a.posterImage?.medium || a.posterImage?.large || "", big: a.posterImage?.large || "", banner: a.coverImage?.small || a.coverImage?.large || "", rating: a.averageRating ? (a.averageRating / 10).toFixed(1) : "", status: { current: "Running", finished: "Finished", upcoming: "Not out yet" }[a.status] || "", year: (a.startDate || "").slice(0, 4), volumes: a.volumeCount || 0, by: a.serialization || "" }; };
  const fromAni = (m) => ({ id: "al-" + m.id, title: m.title.english || m.title.romaji, other: m.title.romaji, synopsis: (m.description || "").replace(/<[^>]+>/g, ""), cover: m.coverImage?.large || "", big: m.coverImage?.extraLarge || m.coverImage?.large || "", banner: m.bannerImage || "", rating: m.averageScore ? (m.averageScore / 10).toFixed(1) : "", status: { RELEASING: "Running", FINISHED: "Finished" }[m.status] || "", year: String(m.startDate?.year || ""), volumes: m.volumes || 0, by: "" });
  async function anilist(query, variables) { const r = await fetch(via("https://graphql.anilist.co/"), { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error("AniList answered " + r.status); return (await r.json()).data; }
  const FIELDS = "id title{romaji english} description(asHtml:false) coverImage{large extraLarge} bannerImage averageScore status volumes startDate{year}";
  async function titles({ query = "", genre = "", page = 0, sort = "", count = 20 }) {
    try {
      const u = new URL("https://kitsu.io/api/edge/manga"), p = u.searchParams; p.set("page[limit]", count); p.set("page[offset]", page * count); if (query) p.set("filter[text]", query); else p.set("sort", sort === "best" ? "ratingRank" : "-userCount"); if (genre) p.set("filter[categories]", genre.toLowerCase().replace(/ /g, "-"));
      const r = await fetch(via(u.href), { headers: { Accept: "application/vnd.api+json" }, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error("Kitsu answered " + r.status);
      return ((await r.json()).data || []).filter((x) => !x.attributes?.nsfw && x.attributes?.ageRating !== "R18").map(fromKitsu);
    } catch { // Kitsu is down: AniList knows the same titles
      return (await anilist(`query($q:String,$g:String,$p:Int,$n:Int,$s:[MediaSort]){Page(page:$p,perPage:$n){media(type:MANGA,isAdult:false,search:$q,genre:$g,sort:$s){${FIELDS}}}}`, { q: query || undefined, g: genre ? genre.replace("Science Fiction", "Sci-Fi") : undefined, p: page + 1, n: count, s: [sort === "best" ? "SCORE_DESC" : "POPULARITY_DESC"] })).Page.media.map(fromAni);
    }
  }
  const facts = (m) => [m.rating && "★ " + m.rating, m.year, m.volumes && m.volumes + " volumes", m.status, m.by].filter(Boolean).map((t) => el("span", { textContent: t }));
  const card = (m, i, rank) => el("button", { type: "button", className: "card", onclick: () => (m.go ? m.go() : openBook(m)) }, rank && el("span", { className: "n", textContent: i + 1, aria: { hidden: true } }), el("span", { className: "pic", style: m.done ? `--done:${m.done}%` : "" }, picture(m.cover), m.rating && !rank && el("span", { className: "score", textContent: "★ " + m.rating })), el("b", { textContent: m.title }), el("small", { textContent: m.sub ?? ([m.year, m.status].filter(Boolean).join(" · ") || " ") }));
  const ghosts = (n, rank) => Array.from({ length: n }, (_, i) => el("span", { className: "card ghost" }, rank && el("span", { className: "n", textContent: i + 1 }), el("span", { className: "pic" }), el("b", { textContent: " " })));
  const fill = (box, list, rank) => $(box).replaceChildren(...list.map((m, i) => card(m, i, rank))), sorry = (box, text, again) => $(box).replaceChildren(el("div", { className: "none" }, el("p", { textContent: text }), again && el("button", { type: "button", className: "btn", style: "margin-top:14px;padding:0 20px", textContent: "Try again", onclick: again })));

  /* ---------- start page ---------- */
  let turn = 0, stars = [];
  function onCover(i) {
    const m = stars[i], h = $("#hero"); if (!m) return; clearTimeout(turn);
    if (h.dataset.for !== String(stars.length)) { h.dataset.for = stars.length; h.replaceChildren(el("img", { className: "back", alt: "" }), el("div", { className: "frames" }, stars.map((s, n) => el("button", { type: "button", aria: { label: s.title }, onclick: () => (n === +h.dataset.at ? openBook(stars[n]) : onCover(n)) }, el("img", { alt: "", src: via(s.big || s.cover) })))), el("div", { className: "blurb" })); }
    h.dataset.at = i; $(".back", h).src = via(m.banner || m.cover); [...$(".frames", h).children].forEach((b, n) => (n === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
    $(".blurb", h).replaceChildren(el("div", { className: "facts" }, facts(m)), el("h1", { textContent: m.title }), el("p", { textContent: m.synopsis }), el("div", { className: "acts" }, el("button", { type: "button", className: "btn red", textContent: "Where to read", onclick: () => openBook(m) }), saveButton(m)));
    if (!matchMedia("(prefers-reduced-motion:reduce)").matches) turn = setTimeout(function next() { if (document.hidden || $("#home").hidden || $("#book").open || !$("#reader").hidden || h.matches(":hover,:focus-within")) turn = setTimeout(next, 3000); else onCover((i + 1) % stars.length); }, 9000);
  }
  async function loadHome() {
    $("#top10").replaceChildren(...ghosts(6, true)); $("#best").replaceChildren(...ghosts(8)); $("#grid").replaceChildren(...ghosts(12));
    try { const all = await titles({}); fill("#top10", all.slice(0, 10), true); const seed = Math.floor(Date.now() / 864e5); stars = [0, 1, 2].map((k) => all[(seed * 3 + k * 4) % Math.min(all.length, 12)]).filter((m, i, l) => m && l.indexOf(m) === i); onCover(0); grid = all; page = 0; if (!genre) fill("#grid", all.slice(10).concat(all.slice(0, 10))); }
    catch { const again = () => loadHome(); $("#topBox").hidden = false; $("#top10").replaceChildren(); sorry("#grid", "The list of titles didn't load. Your shelf and your own files still work.", again); $("#hero").replaceChildren(el("div", { className: "blurb" }, el("h1", { textContent: "Math Hacks Manga" }), el("p", { textContent: "The list of titles didn't load just now." }), el("div", { className: "acts" }, el("button", { type: "button", className: "btn red", textContent: "Try again", onclick: again }), el("button", { type: "button", className: "btn", textContent: "Open a file", onclick: pickFile })))); }
    titles({ sort: "best", count: 16 }).then((l) => fill("#best", l), () => ($("#bestBox").hidden = true));
  }
  let genre = "", page = 0, grid = [], ask = 0;
  function chips() { $("#chips").replaceChildren(...["", ...GENRES].map((g) => el("button", { type: "button", textContent: g || "All", aria: { pressed: g === genre }, onclick: () => pickGenre(g) }))); }
  async function pickGenre(g) { genre = g; page = 0; chips(); $("#grid").replaceChildren(...ghosts(12)); await more(true); }
  async function more(fresh) { const n = ++ask, b = $("#more"); if (!fresh) page++; b.disabled = true; try { const l = await titles({ genre, page }); if (n !== ask) return; grid = fresh ? l : grid.concat(l); if (fresh) fill("#grid", l); else $("#grid").append(...l.map((m, i) => card(m, i))); if (!grid.length) sorry("#grid", "Nothing here yet. Try another genre."); b.hidden = l.length < 10; } catch { if (!fresh) page--; if (n === ask) fresh ? sorry("#grid", "That didn't load.", () => more(true)) : toast("That didn't load. Try again."); } b.disabled = false; }
  $("#more").onclick = () => more(false);

  function go(where) { for (const id of ["home", "results", "shelf"]) $("#" + id).hidden = id !== where; for (const b of document.querySelectorAll("#top nav button")) b.dataset.go === where ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); if (where !== "results") $("#q").value = ""; if (where === "shelf") shelf(); scrollTo(0, 0); }
  $("#top nav").onclick = (e) => { const w = e.target.closest("[data-go]")?.dataset.go; if (w) go(w); }; $("#logo").onclick = () => go("home");
  let later = 0, seeking = 0; $("#q").oninput = () => { clearTimeout(later); later = setTimeout(seek, 350); }; $("#q").onkeydown = (e) => { if (e.key === "Enter") { clearTimeout(later); seek(); } else if (e.key === "Escape" && e.target.value) { e.stopPropagation(); go("home"); } };
  async function seek() { const q = $("#q").value.trim(), n = ++seeking; if (!q) return go("home"); go("results"); $("#q").value = q; $("#q").focus(); $("#resTitle").textContent = q; $("#resNote").textContent = "Searching"; $("#found").replaceChildren(...ghosts(12)); try { const l = await titles({ query: q }); if (n !== seeking) return; $("#resNote").textContent = l.length ? l.length + (l.length === 1 ? " title" : " titles") : "No title like that. Check the spelling, or try fewer words."; fill("#found", l); } catch { if (n === seeking) { $("#resNote").textContent = ""; sorry("#found", "The search didn't answer.", seek); } } }

  /* ---------- shelf ---------- */
  const saves = () => store.get("saves", []), isSaved = (id) => saves().some((x) => x.id === id);
  function saveButton(m) { const b = el("button", { type: "button", className: "btn" }), draw = () => { const on = isSaved(m.id); b.textContent = on ? "On your shelf" : "Save"; b.setAttribute("aria-pressed", on); }; b.onclick = () => { const on = isSaved(m.id), { go: _, ...keep } = m; store.set("saves", on ? saves().filter((x) => x.id !== m.id) : [keep, ...saves()].slice(0, 200)); draw(); toast(on ? "Taken off your shelf" : "Saved to your shelf"); if (!$("#shelf").hidden) shelf(); }; draw(); return b; }
  const keep = (x) => store.set("keep", [{ ...x, t: Date.now() }, ...store.get("keep", []).filter((y) => y.id !== x.id)].slice(0, 20));
  const kept = () => store.get("keep", []).filter((x) => x.url || x.kind).map((x) => ({ title: x.title, cover: x.cover, done: x.of ? (x.page / x.of) * 100 : 0, sub: x.site ? "On " + x.site : `Page ${x.page} of ${x.of}`, go: () => (x.url ? openSite(x, { url: x.url, site: x.site }) : x.kind === "file" ? openSaved(x.id) : openPepper(+x.id.split(":")[1])) }));
  function shelf() { const k = kept(), s = saves(); fill("#keep", k); $("#keepBox").hidden = !k.length; fill("#sKeep", k); $("#sKeepBox").hidden = !k.length; if (s.length) fill("#saved", s.map((m) => ({ ...m, rating: m.rating === "—" ? "" : m.rating }))); else sorry("#saved", "Nothing saved yet. Press Save on any title and it waits here."); }

  /* ---------- one manga ---------- */
  const NOTE = { "MANGA Plus": "First and newest chapters free", VIZ: "Newest chapters free", WEBTOON: "Many episodes free", Tapas: "Some episodes free", "K MANGA": "Some chapters free", "Manga UP!": "Some chapters free", Comikey: "Some chapters free", BookWalker: "Store", Kindle: "Store", Amazon: "Store" };
  const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'; let looking = 0;
  async function details(m) {
    const k = "manga:" + m.id; try { const c = sessionStorage.getItem(k); if (c) return JSON.parse(c); } catch {}
    const flat = (t) => (t || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), names = [m.title, m.other].map(flat).filter(Boolean), more = "title{romaji english} synonyms bannerImage genres staff(perPage:4,sort:RELEVANCE){edges{role node{name{full}}}} characters(perPage:12,sort:[ROLE,RELEVANCE]){nodes{name{full} image{medium}}} recommendations(perPage:10,sort:RATING_DESC){nodes{mediaRecommendation{" + FIELDS + " isAdult type}}} externalLinks{site url type language color}";
    let hit; if (m.id.startsWith("al-")) hit = (await anilist(`query($i:Int){Media(id:$i){${more}}}`, { i: +m.id.slice(3) })).Media; else { const l = (await anilist(`query($s:String){Page(perPage:5){media(search:$s,type:MANGA,isAdult:false){${more}}}}`, { s: m.title.replace(/[:!?]/g, " ").trim() })).Page.media; hit = l.find((x) => [x.title.english, x.title.romaji, ...(x.synonyms || [])].some((t) => names.includes(flat(t)))); }
    if (hit) try { sessionStorage.setItem(k, JSON.stringify(hit)); } catch {} return hit || null;
  }
  async function openBook(m) {
    const n = ++looking, d = $("#book"), x = el("button", { type: "button", className: "x", aria: { label: "Close" }, onclick: () => d.close() }), syn = el("p", { className: "syn cut", textContent: m.synopsis || "" }), rest = el("div"), read = el("div", {}, el("p", { className: "quiet", textContent: "Looking for official readers" })), banner = el("div", { className: "banner" + (m.banner ? "" : " soft") }, el("img", { alt: "", src: via(m.banner || m.cover) })), line = el("div", { className: "facts" }, facts(m)); x.innerHTML = X;
    const whole = el("button", { type: "button", className: "link", textContent: "Read more", hidden: true, onclick: () => { syn.classList.remove("cut"); whole.hidden = true; } });
    d.replaceChildren(x, banner, el("div", { className: "about" }, el("img", { alt: "", src: via(m.big || m.cover) }), el("div", {}, el("h2", { textContent: m.title }), line, el("div", { className: "acts" }, saveButton(m)), syn, whole, el("h3", { textContent: "Where to read it" }), read, rest))); if (!d.open) d.showModal(); d.scrollTop = 0; whole.hidden = syn.scrollHeight <= syn.clientHeight + 4;
    let more; try { more = await details(m); } catch (e) { if (n === looking) read.replaceChildren(el("p", { className: "quiet", textContent: "The list of official readers didn't answer." }), el("button", { type: "button", className: "btn", style: "margin-top:10px", textContent: "Try again", onclick: () => openBook(m) })); return; } if (n !== looking) return;
    const links = (more?.externalLinks || []).filter((l) => l.type === "STREAMING" && /^https:/.test(l.url)), en = links.filter((l) => l.language === "English"), show = (en.length ? en : links).filter((l, i, all) => all.findIndex((x) => x.site === l.site) === i);
    read.replaceChildren(show.length ? el("div", { className: "sites" }, show.map((l) => el("button", { type: "button", style: `--c:${/^#[\da-f]{6}$/i.test(l.color || "") ? l.color : "var(--red)"}`, onclick: () => openSite(m, l) }, el("span", {}, el("b", { textContent: l.site }), el("small", { textContent: "Official. " + (NOTE[l.site] || (l.language && l.language !== "English" ? "In " + l.language : "Opens here")) }))))) : el("p", { className: "quiet", textContent: "No official online reader is listed for this one. If you have a copy, open the file and read it here." }), !show.length && el("button", { type: "button", className: "btn", style: "margin-top:12px", textContent: "Open a file", onclick: () => { d.close(); pickFile(); } }) || "");
    if (!more) return; if (more.bannerImage && !m.banner) { banner.classList.remove("soft"); banner.firstChild.src = via(more.bannerImage); }
    const by = [...new Set((more.staff?.edges || []).filter((s) => /story|art/i.test(s.role)).map((s) => s.node.name.full))].slice(0, 2).join(" and "); if (by) line.prepend(el("span", { textContent: "By " + by }));
    const cast = (more.characters?.nodes || []).filter((c) => c.image?.medium), like = (more.recommendations?.nodes || []).map((r) => r.mediaRecommendation).filter((r) => r && !r.isAdult && r.type === "MANGA").map(fromAni);
    rest.append(...[more.genres?.length && el("div", { className: "tags" }, more.genres.map((g) => { const known = GENRES.find((x) => x === g.replace("Sci-Fi", "Science Fiction")); return known ? el("button", { type: "button", textContent: g, onclick: () => { d.close(); go("home"); pickGenre(known); $("#chips").scrollIntoView({ block: "center" }); } }) : null; })), cast.length && el("h3", { textContent: "Characters" }), cast.length && el("div", { className: "cast" }, cast.map((c) => el("span", {}, el("img", { alt: "", loading: "lazy", src: via(c.image.medium) }), c.name.full))), like.length && el("h3", { textContent: "If you like this" }), like.length && el("div", { className: "row" }, like.map((r) => card(r)))].filter(Boolean));
  }
  $("#book").onclick = (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); };

  /* ---------- reader ---------- */
  let book = null, mode = store.get("mode", "scroll"), rtl = store.get("rtl", false), eye = null, hide = 0; const R = $("#reader"), S = $("#rStage"); if (!/^(scroll|one|two)$/.test(mode)) mode = "scroll";
  const bars = (on = R.classList.contains("bare")) => { R.classList.toggle("bare", !on); clearTimeout(hide); if (on && book?.pages) hide = setTimeout(() => R.contains(document.activeElement) && document.activeElement !== S && document.activeElement.matches("input") ? 0 : bars(false), 4000); };
  function openReader(title, site) { $("#book").close(); clearTimeout(turn); $("#reader>iframe")?.remove(); S.replaceChildren(); R.hidden = false; R.classList.toggle("site", !!site); S.hidden = !!site; $("#rTitle").textContent = title; eye?.disconnect(); document.body.style.overflow = "hidden"; bars(true); OS?.title?.(window, title); }
  function closeReader() { R.hidden = true; S.replaceChildren(); $("#reader>iframe")?.remove(); eye?.disconnect(); clearTimeout(hide); book?.done?.(); book = null; document.body.style.overflow = ""; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); OS?.title?.(window, "Manga"); shelf(); if (stars.length) onCover(+$("#hero").dataset.at || 0); }
  function openSite(m, l) { openReader(m.title + " on " + l.site, true); $("#reader").append(el("iframe", { src: via(l.url), allow: "fullscreen", title: l.site })); keep({ id: m.id, title: m.title, cover: m.cover, site: l.site, url: l.url }); }
  // b: { id, title, cover, pages: [address], credit, next, prev, done }
  function read(b) { book?.done?.(); book = b; openReader(b.title); b.at = Math.min(store.get("at", {})[b.id] || 0, b.pages.length - 1); layout(); }
  const pair = (i) => (mode !== "two" ? [i] : i === 0 ? [0] : [i - ((i - 1) % 2), i - ((i - 1) % 2) + 1]).filter((n) => n < book.pages.length); // the cover stands alone
  function layout() {
    const b = book; if (!b?.pages) return; eye?.disconnect(); S.className = mode === "scroll" ? "" : "pages " + mode + (rtl ? " rtl" : ""); for (const x of $("#rModes").children) x.setAttribute("aria-pressed", x.dataset.mode === mode); $("#rDir").hidden = mode === "scroll"; $("#rDir").textContent = rtl ? "Right to left" : "Left to right"; $("#rBar").max = b.pages.length; $("#rBar").classList.toggle("rtl", rtl && mode !== "scroll");
    const img = (i) => el("img", { alt: "Page " + (i + 1), decoding: "async", src: b.pages[i] });
    if (mode !== "scroll") { const now = pair(b.at); b.at = now[0]; S.replaceChildren(...now.map(img)); for (const i of [now.at(-1) + 1, now.at(-1) + 2]) if (b.pages[i]) new Image().src = b.pages[i]; mark(); }
    else {
      const all = b.pages.map((_, i) => { const p = img(i); if (Math.abs(i - b.at) > 2) p.loading = "lazy"; p.style.minHeight = "70vh"; p.onload = () => (p.style.minHeight = ""); return p; }); S.replaceChildren(...all, el("div", { className: "end" }, b.credit && el("p", {}, b.credit()), b.next && el("button", { type: "button", className: "btn red", textContent: "Next episode", onclick: (e) => { e.stopPropagation(); b.next(); } })));
      if (b.at) all[b.at].scrollIntoView(); else S.scrollTop = 0; mark(); eye = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { b.at = all.indexOf(e.target); mark(); } }, { root: S, rootMargin: "-45% 0px -45% 0px" }); all.forEach((p) => eye.observe(p));
    }
    S.focus({ preventScroll: true });
  }
  function mark() { const b = book, n = b.pages.length, last = pair(b.at).at(-1); $("#rPage").textContent = `${last + 1} / ${n}`; $("#rBar").value = b.at + 1; $("#rPrev").disabled = !b.at && !b.prev; $("#rNext").disabled = last >= n - 1 && !b.next; const at = store.get("at", {}); at[b.id] = b.at; store.set("at", at); if (b.kind) keep({ id: b.id, title: b.title, cover: b.cover, kind: b.kind, page: last + 1, of: n }); }
  function jump(i) { const b = book; if (!b?.pages) return; if (i < 0) return b.prev?.(); if (i >= b.pages.length) return b.next?.(); b.at = i; mode === "scroll" ? S.children[i].scrollIntoView() : layout(); if (mode === "scroll") mark(); }
  const step = (d) => { if (!book?.pages) return; const now = pair(book.at); jump(d > 0 ? now.at(-1) + 1 : mode === "two" && book.at > 1 ? now[0] - 2 : now[0] - 1); };
  $("#rModes").onclick = (e) => { const m = e.target.closest("[data-mode]")?.dataset.mode; if (m) { mode = m; store.set("mode", m); layout(); } }; $("#rDir").onclick = () => { rtl = !rtl; store.set("rtl", rtl); layout(); }; $("#rBar").oninput = (e) => jump(e.target.value - 1); $("#rPrev").onclick = () => step(-1); $("#rNext").onclick = () => step(1); $("#rClose").onclick = closeReader; $("#rFull").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : R.requestFullscreen?.())?.catch?.(() => {});
  S.onclick = (e) => { if (mode === "scroll") return bars(); const x = e.clientX / innerWidth; x < .33 ? step(rtl ? 1 : -1) : x > .67 ? step(rtl ? -1 : 1) : bars(); }; R.onpointermove = (e) => { if (e.pointerType === "mouse" && (e.clientY < 70 || e.clientY > innerHeight - 70)) bars(true); };
  addEventListener("keydown", (e) => { if (R.hidden || e.target.matches?.("input") || e.ctrlKey || e.metaKey) return; const turnPage = mode !== "scroll"; if (e.key === "Escape") closeReader(); else if (e.key === "f") $("#rFull").click(); else if (e.key === "ArrowRight") { e.preventDefault(); step(turnPage && rtl ? -1 : 1); } else if (e.key === "ArrowLeft") { e.preventDefault(); step(turnPage && rtl ? 1 : -1); } else if (turnPage && (e.key === " " || e.key === "PageDown")) { e.preventDefault(); step(1); } else if (turnPage && e.key === "PageUp") { e.preventDefault(); step(-1); } });

  /* ---------- Pepper&Carrot: a free comic its author shares under CC BY 4.0 ---------- */
  let pepper = []; const PC = "https://www.peppercarrot.com/0_sources/", pcFile = (e, i, tail) => PC + e.name + "/low-res/en_Pepper-and-Carrot_by-David-Revoy_E" + String(i + 1).padStart(2, "0") + tail + ".jpg", pcName = (e, i) => i + 1 + ". " + e.name.replace(/^ep\d+_/, "").replace(/-/g, " ");
  async function loadPepper() { if (!pepper.length) try { pepper = (await (await fetch(via(PC + "episodes.json"))).json()).filter((e) => /^ep\d+_[\w-]+$/.test(e.name) && e.translated_languages.includes("en")); } catch { return; } $("#freeBox").hidden = !pepper.length; fill("#free", pepper.map((e, i) => ({ title: pcName(e, i), cover: pcFile(e, i, ""), sub: e.total_pages + " pages", go: () => openPepper(i) }))); }
  async function openPepper(i) { await loadPepper(); const e = pepper[i]; if (!e) return toast("That episode didn't load. Try again."); read({ id: "pc:" + i, kind: "pepper", title: pcName(e, i), cover: pcFile(e, i, ""), pages: Array.from({ length: e.total_pages }, (_, p) => via(pcFile(e, i, "P" + String(p).padStart(2, "0")))), credit: () => ["Pepper&Carrot by ", el("a", { href: "https://www.peppercarrot.com/", target: "_blank", rel: "noopener", textContent: "David Revoy" }), ", licensed under CC BY 4.0"], prev: i ? () => openPepper(i - 1) : null, next: pepper[i + 1] ? () => openPepper(i + 1) : null }); }

  /* ---------- your own files: .cbz and .zip (a zip of pictures), .pdf, or the pictures themselves ---------- */
  const DB = () => new Promise((ok, no) => { const r = indexedDB.open("mh-manga", 1); r.onupgradeneeded = () => r.result.createObjectStore("files", { keyPath: "id" }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const db = async (how, x) => { const d = await DB(); return new Promise((ok, no) => { const t = d.transaction("files", how === "get" ? "readonly" : "readwrite").objectStore("files")[how](x); t.onsuccess = () => ok(t.result); t.onerror = () => no(t.error); }); };
  const PIC = /\.(jpe?g|png|webp|gif|avif|bmp)$/i, MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", bmp: "image/bmp" };
  async function unzip(file) {
    const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer()); let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("That isn't a .cbz or .zip file"); const size = tail.getUint32(e + 12, true), from = tail.getUint32(e + 16, true), v = new DataView(await file.slice(from, from + size).arrayBuffer()), out = []; let p = 0;
    while (p + 46 <= v.byteLength && v.getUint32(p, true) === 0x02014b50) {
      const how = v.getUint16(p + 10, true), len = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(v.buffer, p + 46, nl)); p += 46 + nl + xl + cl;
      if (!PIC.test(name) || /(^|\/)(__MACOSX|\.)/.test(name) || (how !== 0 && how !== 8)) continue;
      out.push({ name, get: async () => { const h = new DataView(await file.slice(at, at + 30).arrayBuffer()), s = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = file.slice(s, s + len), type = MIME[name.split(".").pop().toLowerCase()]; return new Blob([how ? await new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer() : raw], { type }); } });
    }
    return out;
  }
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
  async function openFiles(files, id) {
    files = [...files]; if (!files.length) return; const f = files[0], name = f.name.replace(/\.[^.]+$/, "");
    try {
      if (/\.cbr$/i.test(f.name)) throw new Error("A .cbr file can't be opened here. Save it as .cbz first.");
      if (/\.pdf$/i.test(f.name)) { const u = URL.createObjectURL(f); book?.done?.(); openReader(name, true); book = { done: () => URL.revokeObjectURL(u) }; R.append(el("iframe", { src: u, title: name })); return; }
      toast("Opening " + name); const parts = PIC.test(f.name) ? files.filter((x) => PIC.test(x.name)).map((x) => ({ name: x.name, get: async () => x })) : await unzip(f); parts.sort(byName); if (!parts.length) throw new Error("There are no pictures in that file.");
      const blobs = await Promise.all(parts.map((x) => x.get())), pages = blobs.map((b) => URL.createObjectURL(b)); let cover = "";
      try { const b = await createImageBitmap(blobs[0], { resizeWidth: 420 }), c = el("canvas", { width: b.width, height: b.height }); c.getContext("2d").drawImage(b, 0, 0); cover = c.toDataURL("image/webp", .8); } catch {}
      if (!id) { id = "file:" + name; if (!PIC.test(f.name)) db("put", { id, file: f, name: f.name }).catch(() => toast("There isn't enough space to remember this file.")); }
      read({ id, kind: PIC.test(f.name) ? "" : "file", title: name, cover, pages, done: () => pages.forEach((u) => URL.revokeObjectURL(u)) });
    } catch (e) { toast(e.message); }
  }
  async function openSaved(id) { const x = await db("get", id).catch(() => null); if (!x) { store.set("keep", store.get("keep", []).filter((y) => y.id !== id)); shelf(); return toast("That file isn't saved here any more."); } openFiles([new File([x.file], x.name)], id); }
  const pickFile = () => $("#file").click(); $("#btnFile").onclick = $("#dropzone").onclick = pickFile; $("#file").onchange = (e) => { openFiles(e.target.files); e.target.value = ""; };
  addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("drop"); }); addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("drop"); }); addEventListener("drop", (e) => { e.preventDefault(); document.body.classList.remove("drop"); openFiles(e.dataTransfer.files); });

  window.Manga = { openFiles, openBook, go, get book() { return book; } }; chips(); shelf(); loadPepper(); loadHome();
  const path = decodeURIComponent(location.hash.slice(1)); // a file opened from the desktop
  if (path) try { if (parent.FS) Promise.resolve(parent.FS.url(path)).then((u) => u && fetch(u)).then((r) => r && r.blob()).then((b) => b && openFiles([new File([b], path.split("/").pop())])).catch(() => toast("That file could not be opened.")); } catch {}
})();
