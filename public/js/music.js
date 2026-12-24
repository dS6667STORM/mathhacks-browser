/* Music player backed by the Audius API. The API key is a public app identifier (never put the secret here). */
(() => {
  const API = "https://api.audius.co/v1", KEY = "0x42acfb4dd265c4ce0773e5a920049d7a878b7f69";
  const au = new Audio(); au.volume = 0.8;
  let list = [], queue = [], at = -1, genre = "", shuffle = false, repeat = false, req = 0, liked = store.get("mu.liked", []);
  const url = (p, q = {}) => `${API}${p}?${new URLSearchParams({ ...q, api_key: KEY, app_name: "MathHacks" })}`;
  const time = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;
  const slim = (t) => ({ id: t.id, title: t.title, by: t.user?.name || "", art: t.artwork?.["480x480"] || t.artwork?.["150x150"] || "", dur: t.duration });

  function draw() {
    $("#muGrid").innerHTML = list.map((t, i) => `<button class="mu-card ${queue[at]?.id === t.id ? "on" : ""}" data-i="${i}"><img loading="lazy" ${t.art ? `src="${esc(t.art)}"` : ""} alt=""><b>${esc(t.title)}</b><span>${esc(t.by)}</span></button>`).join("") || `<p>Nothing here yet.</p>`;
  }
  async function load() {
    const n = ++req, q = $("#muQ").value.trim();
    if (!q && genre === "liked") { list = liked; return draw(); }
    $("#muGrid").innerHTML = "<p>Loading…</p>";
    try {
      const r = await fetch(q ? url("/tracks/search", { query: q }) : url("/tracks/trending", genre ? { genre } : {}));
      if (!r.ok) throw 0;
      const data = (await r.json()).data || [];
      if (n !== req) return;
      list = data.filter((t) => t.is_streamable !== false).map(slim); draw();
    } catch { if (n === req) $("#muGrid").innerHTML = "<p>Couldn't reach Audius. Try again in a moment.</p>"; }
  }
  function play(i) {
    at = i; const t = queue[at]; if (!t) return;
    au.src = url(`/tracks/${encodeURIComponent(t.id)}/stream`); au.play().catch(() => {});
    $("#muBar").hidden = false; document.body.classList.add("has-player");
    t.art ? ($("#muArt").src = t.art) : $("#muArt").removeAttribute("src"); $("#muTitle").textContent = t.title; $("#muBy").textContent = t.by; heart(); draw();
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.by, artwork: t.art ? [{ src: t.art }] : [] });
  }
  const step = (d) => { if (queue.length) play(shuffle && d > 0 ? Math.floor(Math.random() * queue.length) : (at + d + queue.length) % queue.length); };
  const heart = () => { $("#muLike").textContent = liked.some((t) => t.id === queue[at]?.id) ? "♥" : "♡"; };

  $("#muGrid").onclick = (e) => { const c = e.target.closest("[data-i]"); if (c) { queue = list.slice(); play(+c.dataset.i); } };
  $("#muTabs").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; genre = b.dataset.g; $("#muQ").value = ""; $$("#muTabs button").forEach((x) => x.classList.toggle("on", x === b)); load(); };
  let wait; $("#muQ").oninput = () => { clearTimeout(wait); wait = setTimeout(load, 300); };
  $("#muPlay").onclick = () => (au.paused ? au.play().catch(() => {}) : au.pause());
  $("#muPrev").onclick = () => step(-1); $("#muNext").onclick = () => step(1);
  $("#muShuf").onclick = (e) => e.target.classList.toggle("on", (shuffle = !shuffle));
  $("#muRep").onclick = (e) => e.target.classList.toggle("on", (repeat = !repeat));
  $("#muLike").onclick = () => { const t = queue[at]; liked = liked.some((x) => x.id === t.id) ? liked.filter((x) => x.id !== t.id) : [t, ...liked]; store.set("mu.liked", liked); heart(); if (genre === "liked") load(); };
  $("#muVol").oninput = (e) => (au.volume = +e.target.value);
  $("#muSeek").oninput = (e) => { if (au.duration) au.currentTime = (e.target.value / 1000) * au.duration; };
  au.onplay = () => ($("#muPlay").textContent = "❚❚"); au.onpause = () => ($("#muPlay").textContent = "▶");
  au.ontimeupdate = () => { $("#muCur").textContent = time(au.currentTime); $("#muDur").textContent = time(au.duration || queue[at]?.dur); $("#muSeek").value = au.duration ? (au.currentTime / au.duration) * 1000 : 0; };
  au.onended = () => (repeat ? play(at) : step(1));
  au.onerror = () => toast("That track wouldn't play");
  if ("mediaSession" in navigator) { navigator.mediaSession.setActionHandler("previoustrack", () => step(-1)); navigator.mediaSession.setActionHandler("nexttrack", () => step(1)); }
  new MutationObserver(() => { if (!$("#v-music").hidden && !list.length) load(); }).observe($("#v-music"), { attributes: true, attributeFilter: ["hidden"] });
  $("#pillMusic")?.addEventListener("click", () => show("music"));
})();
/* keep the player beside the sidebar, open or collapsed */
(() => { const v = $("#v-music"), fit = () => { const x = v.parentElement.getBoundingClientRect().left || v.getBoundingClientRect().left; if (!v.hidden || x) $("#muBar").style.left = x + 12 + "px"; };
  new ResizeObserver(fit).observe(v); addEventListener("resize", fit); })();
