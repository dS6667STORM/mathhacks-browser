/* Interactive wallpapers drawn at the screen's own resolution (sharp up to 8K). */
window.LiveWall = (() => {
  let cv, x, raf = 0, W, H, type, P = [], R = [], last = 0;
  const m = { x: -999, y: -999 }, B = [], rnd = Math.random, ink = (a) => `rgba(214,214,220,${a})`, TAU = Math.PI * 2;
  let S = [], moved = 0;
  const dot = (a, b, r, o) => { x.fillStyle = ink(o); x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); };
  const line = (a, b, c, d, o) => { x.strokeStyle = ink(o); x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  const draw = {
    constellation() { P.forEach((p, i) => { p.x = (p.x + p.a - .5 + W) % W; p.y = (p.y + p.b - .5 + H) % H; dot(p.x, p.y, .8 + p.z * 2.4, .4 + p.z * .6);
      for (const q of P.slice(i + 1)) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < 110) line(p.x, p.y, q.x, q.y, .25 * (1 - d / 110)); }
      const d = Math.hypot(p.x - m.x, p.y - m.y); if (d < 300) line(p.x, p.y, m.x, m.y, .6 * (1 - d / 300)); }); },
    warp() { const cx = W / 2 + (m.x < 0 ? 0 : (m.x - W / 2) * .4), cy = H / 2 + (m.y < 0 ? 0 : (m.y - H / 2) * .4);
      for (const p of P) { p.z -= .006; if (p.z <= .02) p.z = 1; const u = (p.a - .5) * W, v = (p.b - .5) * H;
        line(cx + u / p.z, cy + v / p.z, cx + u / (p.z + .03), cy + v / (p.z + .03), 1 - p.z); } },
    waves(t) { for (let i = 0; i < 14; i++) { x.strokeStyle = ink(.08 + i * .02); x.beginPath();
      for (let a = 0; a <= W + 12; a += 12) { const y = H * .35 + i * H * .045 + Math.sin(a / 160 + t / 900 + i * .4) * 24 - 160 * Math.exp(-(((a - m.x) / 130) ** 2)); a ? x.lineTo(a, y) : x.moveTo(a, y); } x.stroke(); } },
    ripples() { if (rnd() < .02) R.push({ x: rnd() * W, y: rnd() * H, r: 0 }); R = R.filter((r) => r.r < 280);
      for (const r of R) { r.r += 2.2; for (const k of [0, 18, 36]) if (r.r > k) { x.strokeStyle = ink(.5 * (1 - r.r / 280)); x.beginPath(); x.arc(r.x, r.y, r.r - k, 0, TAU); x.stroke(); } } },
    fireflies() { for (const p of P) { const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy) || 1, f = d < 220 ? (220 - d) / 12 : 0;
      p.x = (p.x + (p.a - .5) * .6 + dx / d * f + W) % W; p.y = (p.y - p.b * .5 + dy / d * f + H) % H; dot(p.x, p.y, 1 + p.z * 2.5, .25 + p.z * .5); } },
    hexgrid(t) { for (let j = 0, y = 0; y < H + 40; j++, y += 38) for (let a = (j % 2) * 22; a < W + 40; a += 44) {
      const d = Math.hypot(a - m.x, y - m.y), g = Math.max(0, 1 - d / 320); dot(a, y, 1.2 + g * 13, .12 + g * .7 + .05 * Math.sin(t / 700 + a / 90)); } },
  };
  function size() { const d = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0);
    P = Array.from({ length: Math.min(130, W / 10) | 0 }, () => ({ x: rnd() * W, y: rnd() * H, a: rnd(), b: rnd(), z: rnd() })); }
  function tick(t) { raf = requestAnimationFrame(tick);
    if (t - last < 32 || document.body.classList.contains("proxying")) return; last = t;
    x.fillStyle = "rgba(5,5,7,.28)"; x.fillRect(0, 0, W, H); // light trails
    x.lineWidth = 1.4; x.globalCompositeOperation = "lighter"; draw[type](t);
    if (m.x > -999) { const g = x.createRadialGradient(m.x, m.y, 0, m.x, m.y, 260); g.addColorStop(0, ink(.16)); g.addColorStop(1, ink(0)); x.fillStyle = g; x.fillRect(m.x - 260, m.y - 260, 520, 520); }
    for (const b of B) { b.r += 16; const o = Math.max(0, 1 - b.r / 700); x.lineWidth = 8 * o + 1; x.strokeStyle = ink(o); x.beginPath(); x.arc(b.x, b.y, b.r, 0, TAU); x.stroke();
      for (const p of P) { const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1; if (Math.abs(d - b.r) < 30) { p.x += dx / d * 40 * o; p.y += dy / d * 40 * o; } } }
    while (B[0]?.r > 700) B.shift();
    for (const k of S) { k.x += k.a; k.y += k.b; k.a *= .95; k.b = k.b * .95 + .25; k.l -= .025; if (k.l > 0) { x.lineWidth = 2.5 * k.l; line(k.x, k.y, k.x - k.a * 3, k.y - k.b * 3, k.l); } }
    S = S.filter((k) => k.l > 0);
    if (t - moved > 5000 && !B.length && rnd() < .02) B.push({ x: rnd() * W, y: rnd() * H, r: 0 }); // idle pulses
    x.lineWidth = 1; x.globalCompositeOperation = "source-over";
    if (matchMedia("(prefers-reduced-motion:reduce)").matches) cancelAnimationFrame(raf); }
  addEventListener("pointermove", (e) => { moved = performance.now(); if (type && rnd() < .5) S.push({ x: e.clientX, y: e.clientY, a: rnd() * 4 - 2, b: rnd() * 4 - 2, l: .7 }); if (type && Math.hypot(e.clientX - m.x, e.clientY - m.y) > 40 && R.length < 40 && type === "ripples") R.push({ x: e.clientX, y: e.clientY, r: 0 }); m.x = e.clientX; m.y = e.clientY; });
  addEventListener("pointerdown", (e) => { if (type) { B.push({ x: e.clientX, y: e.clientY, r: 0 }); moved = performance.now();
      for (let i = 0; i < 46; i++) { const a = rnd() * TAU, v = 4 + rnd() * 16; S.push({ x: e.clientX, y: e.clientY, a: Math.cos(a) * v, b: Math.sin(a) * v, l: .6 + rnd() * .4 }); } } if (type === "ripples") R.push({ x: e.clientX, y: e.clientY, r: 0 }); });
  addEventListener("resize", () => cv && size());
  return { names: ["constellation", "warp", "waves", "ripples", "fireflies", "hexgrid"],
    start(host, n) { this.stop(); if (!draw[n]) return; type = n; cv = document.createElement("canvas"); cv.style.cssText = "width:100%;height:100%"; host.append(cv); x = cv.getContext("2d"); size(); raf = requestAnimationFrame(tick); },
    stop() { cancelAnimationFrame(raf); cv?.remove(); cv = null; type = ""; } };
})();

/* proxy toolbar extras: home, copy address, loading bar */
addEventListener("DOMContentLoaded", () => {
  const bar = document.getElementById("toolbar"), url = document.getElementById("tbUrl");
  const btn = (label, icon, fn) => { const b = document.createElement("button"); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); b.textContent = icon; b.onclick = fn; return b; };
  document.getElementById("tbReload").after(btn("Home", "⌂", () => window.show?.("home")));
  document.getElementById("tbFull").before(btn("Copy address", "⧉", () => navigator.clipboard?.writeText(url.value)));
  const busy = (on) => bar.classList.toggle("busy", on);
  document.getElementById("tbForm").addEventListener("submit", () => busy(true));
  document.getElementById("tbReload").addEventListener("click", () => busy(true));
  document.getElementById("frames")?.addEventListener("load", () => busy(false), true);
});
