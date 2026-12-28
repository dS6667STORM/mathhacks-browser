/* Math Hacks · Personalize: pick your own wallpapers and cursors. Everything stays in this browser (IndexedDB + localStorage). */
(function () {
  "use strict";
  const LS = "mh.personal";
  const $ = (s, r) => (r || document).querySelector(s);
  const load = () => { try { return JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { return {}; } };
  const save = (o) => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} };
  let st = Object.assign({ wall: "", dim: 25, blur: 0, cursor: "default", cursorImg: "", trail: false }, load());
  const toast = (m) => { const t = $("#toast"); if (!t) return; t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2400); };

  /* ---------- storage for uploaded wallpapers ---------- */
  const dbp = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no idb"));
    const r = indexedDB.open("mh-personal", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("walls", { keyPath: "id" });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = (mode, fn) => dbp.then((db) => new Promise((res, rej) => { const t = db.transaction("walls", mode), s = t.objectStore("walls"); const q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
  const dbAll = () => tx("readonly", (s) => s.getAll()).catch(() => []);
  const dbPut = (o) => tx("readwrite", (s) => s.put(o));
  const dbDel = (id) => tx("readwrite", (s) => s.delete(id));

  /* ---------- wallpaper layer ---------- */
  const PRESETS = [
    { id: "p:/img/obsidian-1.svg", name: "Obsidian ridge", src: "/img/obsidian-1.svg" },
    { id: "p:/img/obsidian-2.svg", name: "Obsidian fold", src: "/img/obsidian-2.svg" },
    { id: "p:/img/obsidian-3.svg", name: "Obsidian tide", src: "/img/obsidian-3.svg" },
    { id: "p:/img/obsidian-4.svg", name: "Obsidian drift", src: "/img/obsidian-4.svg" }
  ];
  for (const n of window.LiveWall?.names || []) PRESETS.push({ id: "p:live:" + n, name: "Live " + n, src: "live:" + n });
  const layer = document.createElement("div"); layer.id = "userWall"; document.body.prepend(layer);
  let curUrl = "";
  async function applyWall() {
    return; // old wallpapers removed
    if (curUrl) { URL.revokeObjectURL(curUrl); curUrl = ""; }
    let src = "";
    if (st.wall) {
      if (st.wall.startsWith("p:")) src = st.wall.slice(2);
      else if (st.wall.startsWith("u:")) src = st.wall.slice(2);
      else { const all = await dbAll(); const w = all.find((x) => x.id === st.wall); if (w) src = curUrl = URL.createObjectURL(w.blob); }
    }
    if (!src) { st.wall = ""; save(st); }
    document.body.classList.toggle("user-wall", !!src);
    window.LiveWall?.stop();
    const live = src.startsWith("live:");
    layer.style.backgroundImage = src && !live ? `url("${src}")` : "";
    if (live) window.LiveWall?.start(layer, src.slice(5));
    layer.style.setProperty("--uw-dim", (st.dim / 100).toFixed(2));
    layer.style.setProperty("--uw-blur", st.blur + "px");
  }
  async function resize(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("bad image")); i.src = url; });
      const k = Math.min(1, 3840 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", .88));
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------- cursors ---------- */
  const svg = (body, w) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${w}' viewBox='0 0 32 32'>${body}</svg>`)}`;
  const CURSORS = {
    default: { name: "Default" },
    leaf: { name: "Leaf", hot: [4, 4], img: svg("<path d='M4 4c14 0 24 8 24 22C14 26 4 18 4 4z' fill='#6fae7a' stroke='#0b1a12' stroke-width='1.5'/><path d='M5 5l15 15' stroke='#0b1a12' stroke-width='1.3' fill='none'/>", 32) },
    firefly: { name: "Firefly", hot: [16, 16], img: svg("<circle cx='16' cy='16' r='12' fill='#ffec96' fill-opacity='.25'/><circle cx='16' cy='16' r='6' fill='#ffec96'/><circle cx='16' cy='16' r='2.5' fill='#fff'/>", 32) },
    ring: { name: "Ring", hot: [16, 16], img: svg("<circle cx='16' cy='16' r='9' fill='none' stroke='#fff' stroke-width='3'/><circle cx='16' cy='16' r='9' fill='none' stroke='#0b1a12' stroke-width='1' />", 32) },
    cross: { name: "Crosshair", hot: [16, 16], img: svg("<path d='M16 3v10M16 19v10M3 16h10M19 16h10' stroke='#0b1a12' stroke-width='4.5' stroke-linecap='round'/><path d='M16 3v10M16 19v10M3 16h10M19 16h10' stroke='#8fd7a0' stroke-width='2' stroke-linecap='round'/>", 32) },
    acorn: { name: "Acorn", hot: [16, 4], img: svg("<path d='M7 14h18c0 8-4 15-9 15s-9-7-9-15z' fill='#c58a4a' stroke='#0b1a12' stroke-width='1.5'/><path d='M5 14c0-6 5-10 11-10s11 4 11 10z' fill='#6b4f35' stroke='#0b1a12' stroke-width='1.5'/>", 32) },
    star: { name: "Star", hot: [16, 16], img: svg("<path d='M16 3l3.8 8.2 8.7 1-6.5 6 1.8 8.8L16 22.700 8.200 27l1.800-8.800-6.500-6 8.700-1z' fill='#f2c75c' stroke='#0b1a12' stroke-width='1.5' stroke-linejoin='round'/>", 32) }
  };
  const cstyle = document.createElement("style"); cstyle.id = "userCursorCss"; document.head.appendChild(cstyle);
  function applyCursor() {
    let img = "", hot = [0, 0];
    if (st.cursor === "custom" && st.cursorImg) { img = st.cursorImg; hot = [2, 2]; }
    else if (CURSORS[st.cursor] && CURSORS[st.cursor].img) { img = CURSORS[st.cursor].img; hot = CURSORS[st.cursor].hot; }
    const u = img ? `url("${img}") ${hot[0]} ${hot[1]}` : "";
    cstyle.textContent = u ? `html,body,.view,#main{cursor:${u},auto!important}a,button,select,summary,label,[role=button],[data-view],.card[tabindex],input[type=checkbox],input[type=range]{cursor:${u},pointer!important}input[type=text],input:not([type]),textarea{cursor:text!important}` : "";
  }
  async function makeCursor(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("bad image")); i.src = url; });
      const c = document.createElement("canvas"); c.width = c.height = 32; const k = Math.min(32 / img.naturalWidth, 32 / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k; c.getContext("2d").drawImage(img, (32 - w) / 2, (32 - h) / 2, w, h);
      return c.toDataURL("image/png");
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------- cursor trail (fireflies) ---------- */
  let trailCv, trailRaf = 0, dots = [], onMove;
  function trail(on) {
    if (on && !trailCv && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      trailCv = document.createElement("canvas"); trailCv.id = "userTrail"; document.body.appendChild(trailCv);
      const cx = trailCv.getContext("2d"); const fit = () => { trailCv.width = innerWidth; trailCv.height = innerHeight; }; fit(); addEventListener("resize", fit);
      onMove = (e) => { dots.push({ x: e.clientX, y: e.clientY, a: 1, vx: (Math.random() - .5) * .6, vy: Math.random() * .5 }); if (dots.length > 60) dots.shift(); };
      addEventListener("pointermove", onMove, { passive: true });
      const loop = () => { cx.clearRect(0, 0, trailCv.width, trailCv.height);
        dots = dots.filter((d) => d.a > .02); for (const d of dots) { d.a *= .93; d.x += d.vx; d.y += d.vy; cx.fillStyle = `rgba(255,236,150,${d.a * .8})`; cx.beginPath(); cx.arc(d.x, d.y, 2 + d.a * 3, 0, 6.28); cx.fill(); }
        trailRaf = requestAnimationFrame(loop); }; loop();
    } else if (!on && trailCv) { cancelAnimationFrame(trailRaf); removeEventListener("pointermove", onMove); trailCv.remove(); trailCv = null; dots = []; }
  }

  /* ---------- settings card ---------- */
  const card = document.createElement("div"); card.className = "card personalize"; card.id = "personalizeCard";
  card.innerHTML = `
    <h3>Wallpapers</h3>
    <p class="muted">Pick one, or add your own pictures. They stay on this device.</p>
    <div class="pz-grid" id="pzWalls"></div>
    <div class="pz-row"><button class="btn" id="pzAdd">Add pictures</button><button class="btn ghost" id="pzUrl">Add from link</button></div>
    <label>Dim <input type="range" id="pzDim" min="0" max="80"></label>
    <label>Blur <input type="range" id="pzBlur" min="0" max="20"></label>
    <h3 style="margin-top:18px">Cursor</h3>
    <div class="pz-grid pz-cur" id="pzCurs"></div>
    <div class="pz-row"><button class="btn" id="pzCurAdd">Upload cursor</button></div>
    <label class="row"><input type="checkbox" id="pzTrail"> Firefly trail</label>
    <input type="file" id="pzFile" accept="image/*" multiple hidden><input type="file" id="pzCurFile" accept="image/*" hidden>`;

  async function renderWalls() {
    const box = $("#pzWalls"); if (!box) return;
    const mine = await dbAll();
    const cell = (id, name, style, del) => `<div class="pz-item${st.wall === id ? " on" : ""}" data-id="${id}" title="${name}" tabindex="0" style="${style}"><span>${name}</span>${del ? `<b class="pz-x" data-del="${id}" title="Remove">×</b>` : ""}</div>`;
    box.innerHTML = cell("", "Theme default", "background:linear-gradient(135deg,#2b2c31,#000)", false)
      + PRESETS.map((p) => cell(p.id, p.name, p.src.startsWith("live:") ? "background:radial-gradient(circle at 30% 30%,#8a8a92,#141418 45%,#000)" : `background-image:url('${p.src}')`, false)).join("")
      + mine.map((m) => { const u = URL.createObjectURL(m.blob); setTimeout(() => URL.revokeObjectURL(u), 8000); return cell(m.id, m.name || "Mine", `background-image:url('${u}')`, true); }).join("");
  }
  function renderCurs() {
    const box = $("#pzCurs"); if (!box) return;
    const items = Object.entries(CURSORS).map(([k, v]) => `<div class="pz-item pz-c${st.cursor === k ? " on" : ""}" data-cur="${k}" tabindex="0">${v.img ? `<i style="background-image:url('${v.img}')"></i>` : `<i class="pz-arrow">↖</i>`}<span>${v.name}</span></div>`);
    if (st.cursorImg) items.push(`<div class="pz-item pz-c${st.cursor === "custom" ? " on" : ""}" data-cur="custom" tabindex="0"><i style="background-image:url('${st.cursorImg}')"></i><span>Mine</span></div>`);
    box.innerHTML = items.join("");
  }
  function sync() { $("#pzDim").value = st.dim; $("#pzBlur").value = st.blur; $("#pzTrail").checked = !!st.trail; }
  function wire() {
    card.addEventListener("click", async (e) => {
      const del = e.target.closest("[data-del]");
      if (del) { e.stopPropagation(); await dbDel(del.dataset.del); if (st.wall === del.dataset.del) { st.wall = ""; save(st); applyWall(); } return renderWalls(); }
      const w = e.target.closest("#pzWalls .pz-item"); if (w) { st.wall = w.dataset.id; save(st); applyWall(); return renderWalls(); }
      const c = e.target.closest("[data-cur]"); if (c) { st.cursor = c.dataset.cur; save(st); applyCursor(); return renderCurs(); }
    });
    card.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("pz-item")) { e.preventDefault(); e.target.click(); } });
    $("#pzAdd").onclick = () => $("#pzFile").click();
    $("#pzFile").onchange = async (e) => {
      let n = 0, last = "";
      for (const f of e.target.files) { if (!f.type.startsWith("image/")) continue;
        try { const blob = await resize(f); const id = "d:" + Date.now() + "-" + n; await dbPut({ id, name: f.name.replace(/\.[^.]+$/, "").slice(0, 18), blob }); last = id; n++; } catch (err) { toast("Couldn't read " + f.name); } }
      e.target.value = ""; if (n) { st.wall = last; save(st); await applyWall(); await renderWalls(); toast(n + (n > 1 ? " wallpapers added" : " wallpaper added")); }
    };
    $("#pzUrl").onclick = async () => {
      const u = prompt("Paste a link to a picture (https://…)"); if (!u) return;
      if (!/^https?:\/\//i.test(u.trim())) return toast("Link must start with https://");
      try { const r = await fetch(u.trim()); if (!r.ok) throw 0; const b = await r.blob(); if (!b.type.startsWith("image/")) throw 0;
        const blob = await resize(b); const id = "d:" + Date.now(); await dbPut({ id, name: "Link", blob }); st.wall = id; save(st); await applyWall(); renderWalls(); }
      catch (err) { st.wall = "u:" + u.trim(); save(st); await applyWall(); renderWalls(); toast("Using the link directly (the site blocked saving a copy)"); }
    };
    $("#pzDim").oninput = (e) => { st.dim = +e.target.value; save(st); applyWall(); };
    $("#pzBlur").oninput = (e) => { st.blur = +e.target.value; save(st); applyWall(); };
    $("#pzCurAdd").onclick = () => $("#pzCurFile").click();
    $("#pzCurFile").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return;
      try { st.cursorImg = await makeCursor(f); st.cursor = "custom"; save(st); applyCursor(); renderCurs(); toast("Cursor set"); } catch (err) { toast("Couldn't read that image"); } };
    $("#pzTrail").onchange = (e) => { st.trail = e.target.checked; save(st); trail(st.trail); };
  }
  function mount() {
    const host = $("#v-settings .cards"); if (!host) return;
    const look = [...host.querySelectorAll(".card")].find((c) => /Look/.test((c.querySelector("h3") || {}).textContent || ""));
    host.insertBefore(card, look ? look.nextSibling : null); wire(); renderWalls(); renderCurs(); sync();
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mount) : mount();
  applyWall(); applyCursor(); trail(st.trail);
})();
