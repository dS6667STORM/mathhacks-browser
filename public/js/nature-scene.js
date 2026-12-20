/* Math Hacks · living nature background. Plays /video/nature.mp4 if you add one; otherwise renders an animated landscape. */
(function(){
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wallKey = () => { try { return JSON.parse(localStorage.getItem("halo.wall") || '"nature"'); } catch (e) { return "nature"; } };
  const lowMode = () => { try { return JSON.parse(localStorage.getItem("halo.low") || "false") === true; } catch (e) { return false; } };
  const cv = document.createElement("canvas"); cv.id = "natureScene"; document.body.prepend(cv);
  const cx = cv.getContext("2d");
  let W = 0, H = 0, raf = 0, layers = [], trees = [], clouds = [], birds = [], video = null, last = 0;
  const lerp = (a, b, t) => a + (b - a) * t;
  const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(",")})`; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const off = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

  function ridge(seed, base, amp, c1, c2, rough){
    const w = Math.ceil(W * 1.25), c = off(w, H), g = c.getContext("2d");
    const gr = g.createLinearGradient(0, base - amp * 1.6, 0, base + amp);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= w; x += 4) {
      const y = base - amp * (.55 * Math.abs(Math.sin(x / (210 * rough) + seed)) + .3 * Math.sin(x / (95 * rough) + seed * 2.1) + .15 * Math.sin(x / (37 * rough) + seed * 3.3));
      g.lineTo(x, y);
    }
    g.lineTo(w, H); g.closePath(); g.fill(); return c;
  }
  function pineCluster(w, h, shade){
    const c = off(w, h), g = c.getContext("2d");
    const n = Math.max(4, Math.round(w / 70));
    for (let i = 0; i < n; i++) {
      const x = rnd(0, w), th = rnd(h * .45, h * .98), tw = th * rnd(.22, .32);
      g.fillStyle = mix("#0a2416", "#14402a", Math.random() * shade);
      for (let k = 0; k < 6; k++) { const y0 = h - th * (k / 6.4), ww = tw * (1 - k / 6.8);
        g.beginPath(); g.moveTo(x, y0 - th / 5.2); g.lineTo(x - ww, y0); g.lineTo(x + ww, y0); g.closePath(); g.fill(); }
      g.fillRect(x - 2, h - th * .04, 4, th * .06);
    }
    return c;
  }
  function cloudSprite(){ const w = 360, h = 120, c = off(w, h), g = c.getContext("2d");
    for (let i = 0; i < 9; i++) { const x = rnd(60, w - 60), y = rnd(40, 80), r = rnd(28, 52), gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,250,240,.55)"); gr.addColorStop(1, "rgba(255,250,240,0)"); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
    return c; }

  function build(){
    W = innerWidth; H = innerHeight; cv.width = W; cv.height = H;
    const hz = H * .66;
    layers = [
      { c: ridge(1.2, hz - H * .22, H * .2, "#7fa3a0", "#9db8ad", 1.6), k: .012, y: 0 },
      { c: ridge(3.4, hz - H * .08, H * .17, "#4f8068", "#7a9f82", 1.25), k: .02, y: 0 },
      { c: ridge(5.7, hz + H * .01, H * .13, "#2c6046", "#4f8260", 1), k: .035, y: 0 }
    ];
    trees = [ { c: pineCluster(Math.min(520, W * .38), H * .62, 1), x: -20, side: 0 }, { c: pineCluster(Math.min(520, W * .4), H * .55, 1), x: W - Math.min(520, W * .4) + 20, side: 1 } ];
    const cs = [cloudSprite(), cloudSprite(), cloudSprite()];
    clouds = Array.from({ length: 6 }, (_, i) => ({ s: cs[i % 3], x: rnd(-200, W), y: rnd(H * .05, H * .32), v: rnd(4, 11), sc: rnd(.9, 1.9) }));
    birds = Array.from({ length: 5 }, () => ({ x: rnd(-W, 0), y: rnd(H * .12, H * .4), v: rnd(26, 46), p: rnd(0, 6.28), s: rnd(.7, 1.3) }));
    // composite for reflection (mountains only)
    const comp = off(W, Math.ceil(hz)); const g = comp.getContext("2d"); layers.forEach(l => g.drawImage(l.c, 0, 0)); layers.comp = comp; layers.hz = hz;
  }

  function frame(ts){
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    if (ts - last < 30) return; last = ts; const t = ts / 1000, hz = layers.hz;
    const d = (Math.sin(t / 38) + 1) / 2;                       // slow day → golden-hour cycle
    const sky = cx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, mix("#4d8fc8", "#3a4f86", d)); sky.addColorStop(.55, mix("#a9d8e8", "#e8a58a", d)); sky.addColorStop(1, mix("#e9f4e4", "#ffd9a0", d));
    cx.fillStyle = sky; cx.fillRect(0, 0, W, H);
    // sun
    const sx = W * (.7 + .04 * Math.sin(t / 50)), sy = hz * lerp(.34, .62, d), sg = cx.createRadialGradient(sx, sy, 0, sx, sy, H * .5);
    sg.addColorStop(0, "rgba(255,247,200,.95)"); sg.addColorStop(.06, "rgba(255,236,170,.7)"); sg.addColorStop(.3, "rgba(255,214,150,.22)"); sg.addColorStop(1, "rgba(255,214,150,0)");
    cx.fillStyle = sg; cx.fillRect(0, 0, W, hz + 40);
    // clouds
    for (const c of clouds) { c.x += c.v * .03; if (c.x > W + 40) c.x = -c.s.width * c.sc; cx.globalAlpha = .75; cx.drawImage(c.s, c.x, c.y, c.s.width * c.sc, c.s.height * c.sc); } cx.globalAlpha = 1;
    // birds
    cx.strokeStyle = "rgba(25,45,40,.7)"; cx.lineWidth = 1.6; cx.lineCap = "round";
    for (const b of birds) { b.x += b.v * .03; if (b.x > W + 30) { b.x = -40; b.y = rnd(H * .12, H * .4); }
      const f = Math.sin(t * 7 + b.p) * 5 * b.s; cx.beginPath(); cx.moveTo(b.x - 10 * b.s, b.y - f); cx.quadraticCurveTo(b.x - 4 * b.s, b.y - 4 * b.s, b.x, b.y); cx.quadraticCurveTo(b.x + 4 * b.s, b.y - 4 * b.s, b.x + 10 * b.s, b.y - f); cx.stroke(); }
    // mountains with parallax + drifting mist
    layers.forEach((l, i) => { const ox = -((W * .12) * (.5 + .5 * Math.sin(t / 60)) * (i + 1) / 3); cx.drawImage(l.c, ox, 0);
      const mg = cx.createLinearGradient(0, hz - H * (.2 - i * .06), 0, hz - H * (.02 - i * .01)); const mx = (t * (6 + i * 4)) % (W * 1.4) - W * .2;
      cx.globalAlpha = .35; cx.fillStyle = "rgba(235,245,235,.55)"; cx.beginPath(); cx.ellipse(mx, hz - H * (.06 + i * .02), W * .5, H * .035, 0, 0, 6.28); cx.fill(); cx.globalAlpha = 1; });
    // lake
    const lg = cx.createLinearGradient(0, hz, 0, H); lg.addColorStop(0, mix("#7fb8b0", "#d9a68a", d)); lg.addColorStop(1, "#0f3a35"); cx.fillStyle = lg; cx.fillRect(0, hz, W, H - hz);
    const rh = H - hz;
    for (let y = 0; y < rh * .62; y += 3) { const sy2 = hz - 1 - y * (hz * .32 / (rh * .62)) * 1.0, wob = Math.sin(y / 5 + t * 1.6) * (2 + y / 28);
      cx.globalAlpha = .34 * (1 - y / (rh * .62)); cx.drawImage(layers.comp, 0, sy2 - 2, W, 3, wob, hz + y, W, 3); } cx.globalAlpha = 1;
    // sun glitter
    for (let i = 0; i < 38; i++) { const gy = hz + 6 + ((i * 53 + t * 8) % (rh * .8)), gw = 8 + (gy - hz) * .14, gx = sx + Math.sin(i * 12.9 + t * .9) * (gy - hz) * .5;
      cx.fillStyle = `rgba(255,244,205,${.12 + .22 * Math.abs(Math.sin(t * 1.4 + i))})`; cx.fillRect(gx - gw / 2, gy, gw, 1.6); }
    cx.fillStyle = "rgba(255,255,255,.12)"; cx.fillRect(0, hz - 1, W, 2);
    // foreground pines swaying
    trees.forEach((tr, i) => { const sw = Math.sin(t * .9 + i * 1.7) * .018; cx.save(); cx.translate(tr.x + tr.c.width / 2, H + 4); cx.transform(1, 0, sw, 1, 0, 0); cx.drawImage(tr.c, -tr.c.width / 2, -tr.c.height); cx.restore(); });
    // warm vignette for UI legibility
    const vg = cx.createRadialGradient(W / 2, H * .45, H * .3, W / 2, H * .5, H * .95); vg.addColorStop(0, "rgba(6,20,12,0)"); vg.addColorStop(1, "rgba(6,20,12,.55)"); cx.fillStyle = vg; cx.fillRect(0, 0, W, H);
  }

  /* Real footage first. Order: your own /video/nature.mp4 (best: fastest, works offline), then free Mixkit clips, then the drawn scene. */
  const CLIPS = [
    { src: "/video/nature.mp4" }, { src: "/video/nature.webm" },
    { src: "https://assets.mixkit.co/active_storage/video_items/100351/1723062661/100351-video-720.mp4", poster: "https://assets.mixkit.co/active_storage/video_items/100351/1723062661/100351-video-thumb-720-0.jpg" },
    { src: "https://assets.mixkit.co/active_storage/video_items/100184/1721168223/100184-video-720.mp4", poster: "https://assets.mixkit.co/active_storage/video_items/100184/1721168223/100184-video-thumb-720-0.jpg" }
  ];
  let idx = -1, failed = new Set(), allFailed = false;
  function nextClip(){
    for (let n = 1; n <= CLIPS.length; n++) { const j = (idx + n) % CLIPS.length; if (!failed.has(j)) return j; }
    return -1;
  }
  function playClip(j){
    if (j < 0) { allFailed = true; if (video) video.remove(); video = null; document.body.classList.remove("video-on"); apply(); return; }
    idx = j; const c = CLIPS[j];
    if (!video) { video = document.createElement("video"); Object.assign(video, { muted: true, playsInline: true, autoplay: true, preload: "auto", id: "natureVideo" });
      video.setAttribute("muted", ""); video.setAttribute("playsinline", ""); document.body.prepend(video);
      video.addEventListener("playing", () => { document.body.classList.add("video-on"); video.classList.add("on"); apply(); });
      video.addEventListener("error", () => { failed.add(idx); playClip(nextClip()); });
      video.addEventListener("ended", () => { const n = nextClip(); if (n === idx || n < 0) { video.currentTime = 0; video.play().catch(() => {}); } else playClip(n); }); }
    video.classList.remove("on"); if (c.poster) video.poster = c.poster; else video.removeAttribute("poster");
    video.loop = (j === 0); video.src = c.src; video.load(); video.play().catch(() => {});
  }
  function apply(){
    const on = ["nature", "mh"].includes(wallKey()) && !lowMode();
    document.body.classList.toggle("scene-on", on);
    if (video) { video.style.display = on ? "" : "none"; if (!on) video.pause(); else if (video.paused) video.play().catch(() => {}); }
    const showCanvas = on && !document.body.classList.contains("video-on") && allFailed;
    cv.style.display = showCanvas ? "" : "none";
    cancelAnimationFrame(raf); if (showCanvas && !reduce) raf = requestAnimationFrame(frame); else if (showCanvas) { last = 0; frame(1000); cancelAnimationFrame(raf); }
  }
  build(); addEventListener("resize", () => { build(); apply(); });
  cv.style.display = "none"; if (["nature", "mh"].includes(wallKey()) && !lowMode()) playClip(0); apply();
  new MutationObserver(() => { if (!video && !allFailed && ["nature", "mh"].includes(wallKey()) && !lowMode()) playClip(0); apply(); }).observe(document.getElementById("bgimg"), { attributes: true, attributeFilter: ["style", "class"] });
  addEventListener("storage", apply); setInterval(apply, 4000);
})();
