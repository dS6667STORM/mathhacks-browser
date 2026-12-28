/* Cloud — the svg project's Achroma/Astra cloud, ported.
   Catalog:  GET /api/astra/games  ->  { games:[{id,name,image?,tags?}], source:"live"|"snapshot" }
   Launch:   the game's embed page (https://astra-education.top/embed/achroma/<id>) opens in an iframe that is bound
             to the proxy engine (Scramjet + Wisp); if the engine cannot start, the iframe loads the embed directly.
   Public API (unchanged for app.js): Cloud.render(query), Cloud.endSession(), Cloud.isPlaying(). */
const Cloud = (() => {
  const EMBED = "https://astra-education.top/embed/achroma/";
  const BATCH = 72, REVEAL_AFTER_LOAD = 1500, REVEAL_MAX = 20000;
  // Same pinned entry the svg project injects (position 10) when the catalog does not list Roblox itself.
  const PIN = { id: "as0913", name: "Roblox", tags: ["Roblox"] };
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hue = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; };

  const S = { games: null, source: "", status: "idle", query: "", limit: BATCH, list: [], key: "", io: null, loading: null };
  let session = null;

  /* ---------------- catalog ---------------- */
  function load() {
    if (S.loading) return S.loading;
    S.status = "loading";
    S.loading = fetch("/api/astra/games", { headers: { Accept: "application/json" } })
      .then((r) => { if (!r.ok) throw new Error("catalog HTTP " + r.status); return r.json(); })
      .then((j) => {
        const games = (Array.isArray(j.games) ? j.games : []).filter((g) => g && g.id && g.name);
        for (const g of games) g._s = (g.name + " " + (g.tags || []).join(" ")).toLowerCase();
        if (!games.some((g) => g.id === PIN.id)) { const p = { ...PIN }; p._s = "roblox"; games.splice(Math.min(10, games.length), 0, p); }
        S.games = games; S.source = j.source || ""; S.status = "ready"; S.key = "";
      })
      .catch(() => { S.status = "error"; })
      .finally(() => { S.loading = null; paint(); });
    return S.loading;
  }
  // svg project's rule: name contains the query, or one of the tags starts with it
  function filtered() {
    const q = S.query.trim().toLowerCase();
    if (!q) return S.games;
    return S.games.filter((g) => g._s.includes(q) || (g.tags || []).some((t) => t.toLowerCase().startsWith(q)));
  }

  /* ---------------- grid ---------------- */
  const root = () => $("#gCloud");
  function frame() {
    const r = root(); if (!r || r.dataset.built) return;
    r.dataset.built = "1";
    r.innerHTML = `<div class="cg-bar"><span class="cg-count" id="cgCount"></span></div>
      <div class="grid" id="cGrid"></div><div class="cg-sentinel" id="cgSentinel"></div>
      <p class="hint" id="cgHint"></p>`;
    $("#cGrid").onclick = (e) => {
      if (e.target.closest("[data-retry]")) { S.status = "idle"; return paint(), load(); }
      const c = e.target.closest("[data-id]"); if (!c) return;
      const g = S.games.find((x) => x.id === c.dataset.id); if (g) launch(g);
    };
    S.io = new IntersectionObserver((en) => {
      if (en[0].isIntersecting && S.status === "ready" && S.limit < S.list.length) { S.limit += BATCH; paint(true); }
    }, { rootMargin: "900px" });
    S.io.observe($("#cgSentinel"));
  }
  const card = (g) => {
    const l = (g.name.trim()[0] || "?").toUpperCase();
    return `<div class="gcard" data-id="${esc(g.id)}" title="${esc(g.name)}"><div class="gart cg-art" style="background:linear-gradient(135deg,hsl(${hue(g.name)},55%,34%),#0b1114)"><span>${esc(l)}</span>${g.image ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(g.image)}" alt="" onerror="this.remove()">` : ""}</div><div class="gmeta"><b>${esc(g.name)}</b><small>${esc((g.tags || []).slice(0, 2).join(" · ") || "Cloud")}</small></div></div>`;
  };
  // append-only when only the batch grew (infinite scroll); full rebuild otherwise
  function paint(append) {
    const grid = $("#cGrid"); if (!grid) return;
    const count = $("#gCount"), bar = $("#cgCount");
    if (S.status === "loading" || S.status === "idle") {
      if (count) count.textContent = "Cloud · loading catalog…"; bar.textContent = "loading…";
      grid.innerHTML = Array.from({ length: 12 }, () => '<div class="gcard cg-skel"></div>').join(""); return;
    }
    if (S.status === "error") {
      if (count) count.textContent = "Cloud · catalog unavailable"; bar.textContent = "unavailable";
      grid.innerHTML = '<div class="empty cg-err"><p>The cloud catalog could not be reached.</p><button type="button" class="btn" data-retry>Try again</button></div>'; return;
    }
    const key = S.query.trim().toLowerCase();
    if (!append || key !== S.key) { S.list = filtered(); S.key = key; S.limit = BATCH; grid.innerHTML = ""; }
    const have = grid.childElementCount, vis = S.list.slice(have, S.limit);
    if (!S.list.length) grid.innerHTML = '<div class="empty cg-err"><p>No cloud games match that search.</p></div>';
    else if (vis.length) grid.insertAdjacentHTML("beforeend", vis.map(card).join(""));
    const snap = S.source === "snapshot";
    bar.textContent = `${S.list.length.toLocaleString()} games`;
    if (count) count.textContent = `Cloud · ${S.games.length.toLocaleString()} games${snap ? " · offline snapshot" : ""}`;
    const hint = $("#cgHint");
    if (hint) hint.textContent = snap
      ? "Showing the bundled snapshot of the cloud library. Set ASTRA_API on the server to use the live catalog. Cloud games open in a proxied frame; if one does not start, pick another."
      : "Cloud games open in a proxied frame. If one does not start, pick another.";
  }

  /* ---------------- launching ---------------- */
  function build(g) {
    const o = document.createElement("div");
    o.className = "cg-overlay";
    o.innerHTML = `<div class="cg-top"><b>${esc(g.name)}</b><span class="grow"></span><button type="button" data-full title="Fullscreen">⛶</button><button type="button" data-exit title="Close">✕</button></div>
      <div class="cg-status"><div class="cg-cover" style="background:linear-gradient(135deg,hsl(${hue(g.name)},55%,34%),#0b1114)">${g.image ? `<img referrerpolicy="no-referrer" src="${esc(g.image)}" alt="" onerror="this.remove()">` : ""}</div>
      <p class="cg-name">${esc(g.name)}</p><div class="cg-line"><span class="cg-spin"></span><p class="cg-text">Loading game…</p></div></div>`;
    return o;
  }
  const setText = (s, msg, bad) => { const st = $(".cg-status", s.el), t = $(".cg-text", s.el); st.hidden = false; st.classList.toggle("cg-failed", !!bad); t.textContent = msg; };
  function reveal(s) {
    if (session !== s || s.live) return; s.live = true; clearTimeout(s.t);
    s.frame.classList.add("live"); $(".cg-status", s.el).hidden = true; try { s.frame.focus(); } catch {}
  }
  function endSession() {
    const s = session; if (!s) return; session = null; clearTimeout(s.t);
    removeEventListener("keydown", s.onKey, true);
    try { s.frame.src = "about:blank"; } catch {}
    s.el.remove();
  }
  async function launch(g) {
    endSession();
    const url = EMBED + encodeURIComponent(g.id);
    const el = build(g), fr = document.createElement("iframe");
    fr.className = "cg-frame"; fr.title = g.name; fr.setAttribute("referrerpolicy", "no-referrer");
    fr.allow = "autoplay; fullscreen; gamepad; keyboard-map; pointer-lock; clipboard-read; clipboard-write";
    fr.allowFullscreen = true;
    const s = session = { g, el, frame: fr, live: false, nav: false, t: 0 };
    // Esc dismisses the loading/failed card only; once the game is live Esc belongs to the game
    s.onKey = (e) => { if (e.key === "Escape" && !s.live) endSession(); };
    addEventListener("keydown", s.onKey, true);
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-exit]")) endSession();
      else if (e.target.closest("[data-full]")) (s.live ? fr : el).requestFullscreen?.().catch(() => {});
    });
    // Browsers fire a "load" for the empty frame the moment it is attached. Ignore it: only loads after navigation began count,
    // otherwise the loading card vanished after 1.5 s and showed a black frame while the proxy was still starting.
    fr.addEventListener("load", () => { if (s.nav && fr.src !== "about:blank") setTimeout(() => reveal(s), REVEAL_AFTER_LOAD); });
    const begin = () => { s.nav = true; clearTimeout(s.t); s.t = setTimeout(() => reveal(s), REVEAL_MAX); };
    el.appendChild(fr); document.body.appendChild(el);
    try {
      if (typeof Engine === "undefined") throw new Error("no proxy engine");
      setText(s, "Starting proxy engine…");
      await Engine.start();
      if (session !== s) return;
      if (Engine.status !== "ready") throw new Error("engine not ready");
      setText(s, "Loading game…");
      begin();
      Engine.createFrame(fr).go(url);
    } catch (e) {
      console.warn("[cloud] proxy unavailable, loading the cloud game directly", e);
      if (session === s) { setText(s, "Loading game…"); begin(); fr.src = url; }
    }
  }

  /* ---------------- public ---------------- */
  function render(query) {
    frame(); S.query = query || "";
    if (S.status === "ready" || S.status === "error") return paint(); // error: the Try again button retries
    paint(); load();
  }
  return { render, endSession, isPlaying: () => !!session };
})();
