(() => {
  const hero = document.querySelector('#v-home .hero'), $ = s => document.querySelector(s);
  if (!hero) return;
  const el = (t, id, html = '') => { const e = document.createElement(t); if (id) e.id = id; e.innerHTML = html; return e; };
  const ic = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;

  const lm = el('div', 'lm', '<div id="lmClock"></div><h1>mathhacks</h1><hr><div class="on">Users online: <span id="lmUc">1</span></div>');
  const apps = el('div'); apps.className = 'apps';
  lm.append(hero.querySelector('.bar'), apps); hero.append(lm);
  const go = url => { $('#q').value = url; $('#go').click(); };
  const logo = (body) => `<svg viewBox="0 0 24 24">${body}</svg>`;
  const list = [
    ['YouTube', 'youtube.com', logo('<rect x="1" y="5" width="22" height="15" rx="4" fill="#f03022"/><path d="m10 9 6 3.5-6 3.5z" fill="#fff"/>')],
    ['Roblox', 'roblox.com', logo('<path fill="#fff" d="M6 2 22 6l-4 16L2 18zm5 8-1 3 3 1 1-3z"/>')],
    ['Spotify', 'open.spotify.com', logo('<circle cx="12" cy="12" r="11" fill="#1ed760"/><path d="M6 9q6-2 12 1M7 13q5-1 10 1M8 16q4-1 8 1" fill="none" stroke="#000" stroke-width="1.6"/>')],
    ['Twitch', 'twitch.tv', logo('<path d="M4 3h17v11l-5 5h-4l-3 3v-3H4zM11 8v5m5-5v5" fill="none" stroke="#9146ff" stroke-width="2.2"/>')],
    ['TikTok', 'tiktok.com', logo('<path d="M13 3v12a4 4 0 1 1-4-4m4-8q1 5 6 5" fill="none" stroke="#fff" stroke-width="2.5"/>')]
  ];
  let mine = [];
  try { mine = JSON.parse(localStorage.getItem('lm-apps')) || []; } catch {}
  const tile = (name, mark, fn) => { const b = el('button', '', `<b></b>`); b.firstChild.innerHTML = mark; b.append(name); b.onclick = fn; apps.append(b); return b; };
  const paint = () => {
    apps.textContent = '';
    list.forEach(([n, u, m]) => tile(n, m, () => go('https://' + u)));
    mine.forEach(u => { const n = u.replace(/^https?:\/\/(www\.)?/, '').split(/[./]/)[0]; const b = tile(n, '', () => go(u)); b.firstChild.textContent = n[0].toUpperCase(); b.title = 'Right-click to remove';
      b.oncontextmenu = e => { e.preventDefault(); mine = mine.filter(x => x !== u); try { localStorage.setItem('lm-apps', JSON.stringify(mine)); } catch {} paint(); }; });
    tile('Add App', ic('M12 5v14M5 12h14'), () => { const u = prompt('Website address'); if (!u) return; mine.push(/^https?:/.test(u) ? u : 'https://' + u); try { localStorage.setItem('lm-apps', JSON.stringify(mine)); } catch {} paint(); });
  };
  paint();

  const rail = el('nav', 'lmRail'), more = el('div', 'lmMore'); more.hidden = true;
  const btn = (label, d, view, fn, to = rail) => { const b = el('button', '', d ? ic(d) : label); b.title = label; b.setAttribute('aria-label', label); if (view) b.dataset.view = view; if (fn) b.addEventListener('click', fn); to.append(b); return b; };
  let mode = 0;
  try { mode = +localStorage.getItem('lm-wall2') || 0; } catch {}
  btn('Tabs', 'M4 4h16v16H4zM9 4v16', null, () => document.body.classList.toggle('lm-tabs'));
  btn('Home', 'M4 11 12 4l8 7v9h-5v-6H9v6H4z', 'home');
  btn('Games', 'M7 7h10a5 5 0 0 1 3 9q-2 2-4-2H8q-2 4-4 2a5 5 0 0 1 3-9zM7 11h3M8.5 9.5v3M16 11h.1', 'games');
  btn('AI', 'M11 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4', 'ai');
  btn('Chat', 'M12 4a8 8 0 1 1-4 15l-4 1 1-4a8 8 0 0 1 7-12z', 'chat');
  btn('Add or open more', 'M12 5v14M5 12h14', null, () => more.hidden = !more.hidden);
  rail.append(el('span')); rail.lastChild.className = 'gap';
  const picker = el('div', 'lmPick'); picker.hidden = true;
  const walls = [['Dot waves', '#333,#000'], ['Flow lines', '#3a3446,#0a0712']];
  walls.forEach(([n, c], i) => { const b = btn(n, null, null, () => { mode = i; try { localStorage.setItem('lm-wall2', i); } catch {} mark(); picker.hidden = true; }, picker); b.style.background = `linear-gradient(140deg,${c})`; });
  const mark = () => [...picker.children].forEach((b, i) => b.setAttribute('aria-pressed', i === mode));
  mark(); document.body.append(picker);
  btn('Change wallpaper', 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', null, () => picker.hidden = !picker.hidden);
  btn('Settings', 'M5 4v16M12 4v16M19 4v16M3 9h4M10 15h4M17 8h4', 'settings');
  btn('Profile', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 6 0 0 1 16 0', 'chat', () => setTimeout(() => $('#chMe')?.click(), 100));
  [['Music', 'music'], ['Links', 'links']].forEach(([n, v]) => btn(n, null, v, () => more.hidden = true, more));
  btn('Cloud Gaming', null, null, () => { [...document.querySelectorAll('#side a, #side button, #side [data-view]')].find(e => /cloud gaming/i.test(e.textContent))?.click(); more.hidden = true; }, more);
  btn('Full menu and engine', null, null, () => { document.body.classList.toggle('lm-full'); more.hidden = true; }, more);
  document.body.append(rail, more);

  const c = el('canvas', 'lmBg'); document.body.prepend(c);
  const g = c.getContext('2d', { alpha: false }), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, mx = -999, my = -999, px = -999, py = -999, waves = [], drawn = 0;
  const size = () => {
    w = innerWidth - (innerWidth > 700 ? 52 : 0); h = innerHeight;
    const d = Math.min(devicePixelRatio || 1, 1.5);
    c.width = w * d; c.height = h * d; c.style.width = w + 'px'; c.style.height = h + 'px'; g.setTransform(d, 0, 0, d, 0, 0);
  }; size(); addEventListener('resize', size);
  addEventListener('pointermove', e => { mx = e.clientX - c.offsetLeft; my = e.clientY; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { mx = my = -999; });
  addEventListener('pointerdown', e => { if (!still && !$('#v-home').hidden && !e.target.closest('button,input,a,nav')) waves.push({ x: e.clientX - c.offsetLeft, y: e.clientY, at: performance.now() }); });
  const stars = Array.from({ length: 130 }, () => [Math.random(), Math.random()]);
  // push a point away from the pointer and any click ripples
  const push = (x, y, ms) => {
    let dx = 0, dy = 0, lit = 0;
    const ax = x - px, ay = y - py, d = Math.hypot(ax, ay);
    if (d < 170) { const f = (1 - d / 170) ** 2; dx = ax / (d || 1) * f * 40; dy = ay / (d || 1) * f * 40; lit = f; }
    for (const r of waves) {
      const bx = x - r.x, by = y - r.y, e = Math.hypot(bx, by) || 1, age = (ms - r.at) / 1000;
      const f = Math.max(0, 1 - Math.abs(e - age * 700) / 80) * (1 - age / 1.6);
      dx += bx / e * f * 26; dy += by / e * f * 26; lit = Math.max(lit, f);
    }
    return [x + dx, y + dy, lit];
  };
  const draw = ms => {
    requestAnimationFrame(draw);
    if (document.hidden || ms - drawn < 32) return;
    drawn = ms;
    const home = !$('#v-home').hidden; document.body.classList.toggle('lm-home', home);
    rail.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.title !== 'Profile' && !$('#v-' + b.dataset.view)?.hidden));
    if (!home) return;
    const t = still ? 0 : ms / 1000;
    px += (mx - px) * .25; py += (my - py) * .25;
    waves = waves.filter(r => ms - r.at < 1600);
    g.fillStyle = mode ? '#0a0712' : '#000'; g.fillRect(0, 0, w, h);
    if (!mode) {
      const dim = new Path2D(), hot = new Path2D();
      for (let x0 = 4; x0 < w; x0 += 20) for (let y0 = 4; y0 < h; y0 += 20) {
        const wave = Math.sin(x0 / 190 + y0 / 150 - t);
        const [x, y, lit] = push(x0 + Math.sin(y0 / 90 + t) * 5, y0 + wave * 7, ms);
        const s = 1.8 + lit * 2.5;
        (lit > .12 || wave > .93 ? hot : dim).rect(x, y, s, s);
      }
      g.fillStyle = '#6b6b70'; g.fill(dim); g.fillStyle = '#e8e8ee'; g.fill(hot);
      stars.forEach(([sx, sy], i) => { const [x, y] = push((sx * w + t * 3) % w, sy * h, ms); g.globalAlpha = .5 + .5 * Math.abs(Math.sin(t * .7 + i)); g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); });
      g.globalAlpha = 1;
    } else {
      g.strokeStyle = 'rgba(178,172,190,.55)'; g.lineWidth = 1.3; g.beginPath();
      for (let x0 = -120; x0 < w + 120; x0 += 17) {
        for (let y = -24; y <= h + 24; y += 24) {
          const x = x0 + 62 * Math.sin(y / 190 + x0 / 260 + t * .35) * Math.sin(x0 / 170 - t * .2) + 34 * Math.sin(y / 85 - x0 / 130 + t * .25);
          const [a, b] = push(x, y, ms);
          y < 0 ? g.moveTo(a, b) : g.lineTo(a, b);
        }
      }
      g.stroke();
    }
  };
  requestAnimationFrame(draw);
  setInterval(() => {
    const d = new Date(); $('#lmClock').innerHTML = `<b>${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</b>${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`;
    $('#lmUc').textContent = $('#uc2')?.textContent || '1';
  }, 1000);

  const pal = el('div', 'lmPal', '<div><input aria-label="Quick search" placeholder="Jump to an app, or type a website or search"><ul></ul></div>');
  pal.hidden = true; document.body.append(pal);
  const input = pal.querySelector('input'), ul = pal.querySelector('ul');
  const see = v => () => document.querySelector(`#lmRail [data-view="${v}"], #lmMore [data-view="${v}"]`)?.click();
  const cmds = [...['Home', 'Games', 'AI', 'Chat', 'Settings'].map(n => [n, see(n.toLowerCase())]), ['MathHacks Music', see('music')], ['Links', see('links')], ...list.map(([n, u]) => [n, () => { see('home')(); go('https://' + u); }])];
  let hits = [], sel = 0;
  const show = () => {
    const q = input.value.trim();
    hits = cmds.filter(([n]) => n.toLowerCase().includes(q.toLowerCase())).slice(0, 7);
    if (q) hits.push([`Search or open “${q}”`, () => { see('home')(); go(q); }]);
    ul.textContent = '';
    hits.forEach(([n, fn], i) => { const li = el('li'); li.textContent = n; li.className = i === sel ? 'on' : ''; li.onclick = () => { pal.hidden = true; fn(); }; ul.append(li); });
  };
  const open_ = () => { pal.hidden = false; input.value = ''; sel = 0; show(); input.focus(); };
  input.oninput = () => { sel = 0; show(); };
  input.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; show(); }
    if (e.key === 'Enter') ul.children[sel]?.click();
  };
  pal.onclick = e => { if (e.target === pal) pal.hidden = true; };
  addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); open_(); }
    else if (e.key === 'Escape') { pal.hidden = true; more.hidden = true; }
  });
  const find = btn('Quick search (Ctrl+K)', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', null, open_);
  rail.insertBefore(find, rail.children[1]);
})();
