(() => {
  const c = document.createElement('canvas'); c.id = 'obWall';
  (document.getElementById('viewport') || document.body).prepend(c);
  const g = c.getContext('2d'), names = ['Ripple grid', 'Starfield', 'Waves', 'Off'];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let mode = 0, w, h, mx = -999, my = -999;
  try { mode = +localStorage.getItem('ob-wall') || 0; } catch {}
  const stars = Array.from({ length: 130 }, () => [Math.random(), Math.random(), Math.random() + .2]);
  const size = () => { w = c.width = innerWidth; h = c.height = innerHeight; };
  addEventListener('resize', size); size();
  addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; });
  const dot = (x, y, r, a) => { g.fillStyle = `rgba(220,225,235,${a})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  function draw(t) {
    requestAnimationFrame(draw);
    if (document.hidden || !document.documentElement.classList.contains('on-ntp')) return;
    t = still ? 0 : t / 1000; g.clearRect(0, 0, w, h);
    if (mode === 0) for (let x = 16; x < w; x += 34) for (let y = 16; y < h; y += 34) {
      const n = Math.max(0, 1 - Math.hypot(x - mx, y - my) / 160); dot(x, y, 1 + n * 2.5, .1 + n * .7);
    }
    if (mode === 1) for (const [x, y, z] of stars) dot((x * w + t * 8 * z - (mx > 0 ? mx * z * .03 : 0) + w) % w, y * h, z, z * .6);
    if (mode === 2) for (let i = 0; i < 9; i++) {
      g.strokeStyle = `rgba(200,205,220,${.05 + i * .015})`; g.beginPath();
      for (let x = 0; x <= w; x += 16) g.lineTo(x, h * .55 + i * 26 + Math.sin(x / 190 + t + i * .5) * (22 + 40 * Math.max(0, 1 - Math.abs(x - mx) / 250)));
      g.stroke();
    }
  }
  requestAnimationFrame(draw);
  const bar = document.createElement('div'); bar.id = 'obBar';
  const btn = (text, fn, to = bar) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = () => fn(b); to.append(b); return b; };
  btn('Wallpaper: ' + names[mode], b => { mode = (mode + 1) % 4; b.textContent = 'Wallpaper: ' + names[mode]; try { localStorage.setItem('ob-wall', mode); } catch {} });
  const panel = document.createElement('div'); panel.id = 'obMusic'; panel.hidden = true;
  let frame;
  btn('MathHacks Music', () => {
    panel.hidden = !panel.hidden;
    if (!frame) { frame = document.createElement('iframe'); frame.src = '/__pd/ui/music.html'; frame.allow = 'autoplay'; frame.title = 'MathHacks Music'; panel.append(frame); }
  });
  btn('Not loading? Play without proxy', () => { if (frame) frame.src = '/__pd/ui/music-direct.html'; }, panel);
  document.body.append(panel, bar);
  const old = document.querySelector('.l-rail [title="Change wallpaper"]');
  if (old) old.onclick = () => bar.firstChild.click();
})();
