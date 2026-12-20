/* Math Hacks · Nature ambience: drifting leaves, fireflies and pollen. Respects Low Detail mode and reduced motion. */
(function(){
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let low = false; try { low = JSON.parse(localStorage.getItem("halo.low") || "false") === true; } catch (e) {}
  if (reduce || low) return;
  const cv = document.createElement("canvas"); cv.id = "natureFx"; document.body.appendChild(cv);
  const cx = cv.getContext("2d"); let W = 0, H = 0, dpr = Math.min(devicePixelRatio || 1, 2), parts = [], raf = 0;
  const LEAF = ["#8fd7a0", "#6fae7a", "#b8e8c0", "#f2c75c", "#e8856b"];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function size(){ W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(46, W * H / 36000)); parts = Array.from({ length: n }, (_, i) => make(i % 3)); }
  function make(kind){ return kind === 0
    ? { k: "leaf", x: rnd(0, W), y: rnd(-H, H), s: rnd(6, 13), vy: rnd(.25, .7), vx: rnd(-.25, .35), r: rnd(0, 6.28), vr: rnd(-.02, .02), c: LEAF[(Math.random() * LEAF.length) | 0], a: rnd(.25, .6), p: rnd(0, 6.28) }
    : kind === 1
    ? { k: "fly", x: rnd(0, W), y: rnd(H * .35, H), s: rnd(1.4, 2.8), vx: rnd(-.2, .2), vy: rnd(-.25, .05), p: rnd(0, 6.28), a: 1 }
    : { k: "dust", x: rnd(0, W), y: rnd(0, H), s: rnd(.8, 1.6), vx: rnd(.05, .25), vy: rnd(-.1, .1), p: rnd(0, 6.28), a: rnd(.15, .4) }; }
  function leaf(p, t){ cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r + Math.sin(t / 900 + p.p) * .5); cx.globalAlpha = p.a; cx.fillStyle = p.c;
    cx.beginPath(); cx.moveTo(0, -p.s); cx.quadraticCurveTo(p.s * .9, 0, 0, p.s); cx.quadraticCurveTo(-p.s * .9, 0, 0, -p.s); cx.fill();
    cx.strokeStyle = "rgba(0,40,15,.35)"; cx.lineWidth = .8; cx.beginPath(); cx.moveTo(0, -p.s); cx.lineTo(0, p.s); cx.stroke(); cx.restore(); }
  function frame(t){
    if (document.hidden) { raf = requestAnimationFrame(frame); return; }
    cx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.x += p.vx + Math.sin(t / 1400 + p.p) * .25; p.y += p.vy;
      if (p.k === "leaf") { p.r += p.vr; leaf(p, t); }
      else if (p.k === "fly") { const g = .5 + .5 * Math.sin(t / 650 + p.p); const r = p.s * 5;
        const gr = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); gr.addColorStop(0, `rgba(255,236,150,${.9 * g})`); gr.addColorStop(1, "rgba(255,236,150,0)");
        cx.fillStyle = gr; cx.beginPath(); cx.arc(p.x, p.y, r, 0, 6.28); cx.fill(); }
      else { cx.globalAlpha = p.a; cx.fillStyle = "#fff6cf"; cx.beginPath(); cx.arc(p.x, p.y, p.s, 0, 6.28); cx.fill(); cx.globalAlpha = 1; }
      if (p.y > H + 20 || p.x > W + 20 || p.x < -20 || p.y < -30) Object.assign(p, make(p.k === "leaf" ? 0 : p.k === "fly" ? 1 : 2), p.k === "leaf" ? { y: -20 } : p.k === "dust" ? { x: -10 } : { y: H + 10 });
    }
    raf = requestAnimationFrame(frame);
  }
  addEventListener("resize", size); size(); raf = requestAnimationFrame(frame);
})();
