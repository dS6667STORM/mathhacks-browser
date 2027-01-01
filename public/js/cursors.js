/* Your own pointer, in Settings. Kept in this browser. */
(function () {
  "use strict";
  const LS = "mh.personal", $ = (s, r) => (r || document).querySelector(s), load = () => { try { return JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { return {}; } }, save = (o) => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} };
  const st = Object.assign({ cursor: "default", cursorImg: "", trail: false }, load());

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
  for (const [k, v] of Object.entries(window.POINTERS || {})) if (!CURSORS[k]) CURSORS[k] = { name: v.name, hot: v.a.slice(1), img: svg(v.a[0], 32), hand: svg(v.h[0], 32), hot2: v.h.slice(1) };
  const cstyle = document.createElement("style"); cstyle.id = "userCursorCss"; document.head.appendChild(cstyle);
  function applyCursor() {
    let img = "", hot = [0, 0];
    if (st.cursor === "custom" && st.cursorImg) { img = st.cursorImg; hot = [2, 2]; }
    else if (CURSORS[st.cursor] && CURSORS[st.cursor].img) { img = CURSORS[st.cursor].img; hot = CURSORS[st.cursor].hot; }
    const u = img ? `url("${img}") ${hot[0]} ${hot[1]}` : "", c = CURSORS[st.cursor], over = c?.hand && u ? `url("${c.hand}") ${c.hot2[0]} ${c.hot2[1]}` : u;
    cstyle.textContent = u ? `html,body,.view,#main{cursor:${u},auto!important}a,button,select,summary,label,[role=button],[data-view],.card[tabindex],input[type=checkbox],input[type=range]{cursor:${over},pointer!important}input[type=text],input:not([type]),textarea{cursor:text!important}` : "";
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


  const card = document.createElement("div"); card.className = "card"; card.innerHTML = '<h3>Pointer</h3><div class="pz-grid" id="pzCurs"></div><button type="button" class="btn ghost" id="pzCurAdd">Use my own</button><label class="switch"><input type="checkbox" id="pzTrail"><span>Firefly trail</span></label><input type="file" id="pzCurFile" accept="image/*" hidden>';
  $("#v-settings .cards").insertBefore(card, $("#healthCard"));
  function draw() { const items = Object.entries(CURSORS).map(([k, v]) => `<div class="pz-item${st.cursor === k ? " on" : ""}" data-cur="${k}" role="button" tabindex="0">${v.img ? `<i style="background-image:url(&quot;${v.img}&quot;)"></i>` : "<i>↖</i>"}<span>${v.name}</span></div>`); if (st.cursorImg) items.push(`<div class="pz-item${st.cursor === "custom" ? " on" : ""}" data-cur="custom" role="button" tabindex="0"><i style="background-image:url('${st.cursorImg}')"></i><span>Mine</span></div>`); $("#pzCurs").innerHTML = items.join(""); }
  card.addEventListener("click", (e) => { const c = e.target.closest("[data-cur]"); if (c) { st.cursor = c.dataset.cur; save(st); applyCursor(); draw(); } }); card.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.dataset.cur) e.target.click(); });
  $("#pzCurAdd").onclick = () => $("#pzCurFile").click(); $("#pzCurFile").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { st.cursorImg = await makeCursor(f); st.cursor = "custom"; save(st); applyCursor(); draw(); } catch (err) { toast("That picture couldn't be read"); } };
  $("#pzTrail").checked = !!st.trail; $("#pzTrail").onchange = (e) => { st.trail = e.target.checked; save(st); trail(st.trail); }; applyCursor(); draw(); trail(st.trail);
})();
