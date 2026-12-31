(() => {
  const hero = document.querySelector('#v-home .hero'), $ = s => document.querySelector(s);
  if (!hero) return;
  const el = (t, id, html = '') => { const e = document.createElement(t); if (id) e.id = id; e.innerHTML = html; return e; };
  const ic = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;

  const lm = el('div', 'lm', '<div id="lmTop"><div class="on"><span id="lmUc">1</span> online</div><div id="lmClock"></div></div><h1>mathhacks</h1>');
  const apps = el('div'); apps.className = 'apps';
  const shelf = el('section', 'lmGames'); shelf.hidden = true;
  lm.append(hero.querySelector('.bar'), apps, shelf); hero.append(lm);
  const go = url => { $('#q').value = url; $('#go').click(); };
  const logo = (body) => `<svg viewBox="0 0 24 24">${body}</svg>`;
  const list = [
    ['YouTube', 'www.youtube.com', logo('<rect x="1" y="5" width="22" height="15" rx="4" fill="#f03022"/><path d="m10 9 6 3.5-6 3.5z" fill="#fff"/>')],
    ['Roblox', 'www.roblox.com', logo('<path fill="#fff" d="M6 2 22 6l-4 16L2 18zm5 8-1 3 3 1 1-3z"/>')],
    ['Spotify', 'open.spotify.com', logo('<circle cx="12" cy="12" r="11" fill="#1ed760"/><path d="M6 9q6-2 12 1M7 13q5-1 10 1M8 16q4-1 8 1" fill="none" stroke="#000" stroke-width="1.6"/>')],
    ['Twitch', 'www.twitch.tv', logo('<path d="M4 3h17v11l-5 5h-4l-3 3v-3H4zM11 8v5m5-5v5" fill="none" stroke="#9146ff" stroke-width="2.2"/>')],
    ['TikTok', 'www.tiktok.com', logo('<path d="M13 3v12a4 4 0 1 1-4-4m4-8q1 5 6 5" fill="none" stroke="#fff" stroke-width="2.5"/>')]
  ];
  let mine = [];
  try { mine = JSON.parse(localStorage.getItem('lm-apps')) || []; } catch {}
  const tile = (name, mark, fn) => { const b = el('button', '', `<b></b>`); b.firstChild.innerHTML = mark; b.append(name); b.onclick = fn; apps.append(b); return b; };
  const paint = () => {
    apps.textContent = '';
    list.forEach(([n, u, m]) => { tile(n, m, () => go('https://' + u)).dataset.u = 'https://' + u; });
    mine.forEach(u => { const n = u.replace(/^https?:\/\/(www\.)?/, '').split(/[./]/)[0]; const b = tile(n, '', () => go(u)); b.dataset.u = u; b.firstChild.textContent = n[0].toUpperCase(); b.title = 'Right-click to remove'; b.classList.add('mine');
      b.oncontextmenu = e => { e.preventDefault(); mine = mine.filter(x => x !== u); try { localStorage.setItem('lm-apps', JSON.stringify(mine)); } catch {} paint(); }; });
    tile('Add app', ic('M12 5v14M5 12h14'), () => { add.querySelector('form').reset(); add.showModal(); }).classList.add('add');
  };
  const add = el('dialog', 'lmAdd', '<form method="dialog"><h2>Add an app</h2><label for="lmAddUrl">Website address</label><input id="lmAddUrl" placeholder="example.com" autocomplete="off" spellcheck="false" required><p>It appears on your home page. Right-click it later to remove it.</p><div><button type="button" class="btn ghost">Cancel</button><button class="btn">Add app</button></div></form>');
  document.body.append(add);
  add.querySelector('.ghost').onclick = () => add.close();
  add.onclick = e => { if (e.target === add) add.close(); };
  add.querySelector('form').onsubmit = () => {
    const u = $('#lmAddUrl').value.trim(); if (!u) return;
    mine.push(/^https?:/.test(u) ? u : 'https://' + u); try { localStorage.setItem('lm-apps', JSON.stringify(mine)); } catch {} paint();
  };
  paint();

  // Games shelf: recently played first, then well-known titles.
  const paintGames = () => {
    if (typeof GAMES === 'undefined' || !GAMES.length || !window.popularGames) return;
    const r = recents(), played = GAMES.filter(g => r[g.id]).sort((a, b) => r[b.id] - r[a.id]);
    const picks = [...new Set([...played, ...window.popularGames()])].slice(0, 6);
    shelf.innerHTML = `<header><h2>${played.length ? 'Jump back in' : 'Quick games'}</h2><button data-view="games">All ${GAMES.length.toLocaleString()} games</button></header><div>${picks.map(g => `<button data-game="${esc(g.id)}"><span><i>${esc([...g.name][0])}</i>${g.image ? `<img src="${esc(g.image)}" alt="" referrerpolicy="no-referrer" onerror="imgFail(this)">` : ''}</span><b>${esc(g.name)}</b></button>`).join('')}</div>`;
    shelf.hidden = !picks.length;
  };
  shelf.onclick = e => { const b = e.target.closest('[data-game]'); if (b) play(b.dataset.game); };
  addEventListener('games-ready', paintGames); paintGames();
  new MutationObserver(paintGames).observe($('#v-home'), { attributes: true, attributeFilter: ['hidden'] });

  const rail = el('nav', 'lmRail'), more = el('div', 'lmMore'); more.hidden = true;
  const SHORT = { 'Quick search (Ctrl+K)': 'Search', 'Add or open more': 'More', 'Change wallpaper': 'Backdrop' };
  const btn = (label, d, view, fn, to = rail) => { const b = el('button', '', d ? ic(d) : label); b.title = label; b.setAttribute('aria-label', label); b.dataset.label = SHORT[label] || label; if (view) b.dataset.view = view; if (fn) b.addEventListener('click', fn); to.append(b); return b; };
  let mode = 2; // 0 dot waves, 1 flow lines, 2 graph paper
  try { mode = +(localStorage.getItem('lm-wall2') ?? 2); } catch {}
  btn('Tabs', 'M4 4h16v16H4zM9 4v16', null, () => document.body.classList.toggle('lm-tabs'));
  btn('Home', 'M4 11 12 4l8 7v9h-5v-6H9v6H4z', 'home');
  btn('Games', 'M7 7h10a5 5 0 0 1 3 9q-2 2-4-2H8q-2 4-4 2a5 5 0 0 1 3-9zM7 11h3M8.5 9.5v3M16 11h.1', 'games');
  btn('AI', 'M11 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4', 'ai');
  btn('Chat', 'M12 4a8 8 0 1 1-4 15l-4 1 1-4a8 8 0 0 1 7-12z', 'chat');
  btn('OS', 'M3 4h18v13H3zM8 21h8M12 17v4M7 8l3 2.5L7 13M12 13h4', null, () => { location.href = '/desktop/'; });
  btn('Add or open more', 'M12 5v14M5 12h14', null, () => more.hidden = !more.hidden);
  rail.append(el('span')); rail.lastChild.className = 'gap';
  const picker = el('div', 'lmPick'); picker.hidden = true;
  const walls = [['Dot waves', '#3b4d46,#14201c'], ['Flow lines', '#2f5145,#14201c'], ['Graph paper', '#f3cf58,#2b4239 45%,#14201c']];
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
    w = innerWidth - (innerWidth > 700 ? 76 : 0); h = innerHeight;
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
  // Graph paper with two plotted curves. The sheet bends around the pointer; a dot traces the curve above it.
  const graph = (t, ms) => {
    const cell = 26, ox = Math.round(w * .5), oy = Math.round(h * .62);
    const line = (x0, y0, x1, y1) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 26);
      for (let i = 0; i <= n; i++) { const [a, b] = push(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, ms); i ? g.lineTo(a, b) : g.moveTo(a, b); }
    };
    for (const major of [false, true]) {
      g.beginPath(); g.lineWidth = 1; g.strokeStyle = major ? 'rgba(190,225,208,.13)' : 'rgba(190,225,208,.05)';
      for (let i = -Math.ceil(ox / cell); ox + i * cell < w; i++) if ((i % 5 === 0) === major) line(ox + i * cell, 0, ox + i * cell, h);
      for (let i = -Math.ceil(oy / cell); oy + i * cell < h; i++) if ((i % 5 === 0) === major) line(0, oy + i * cell, w, oy + i * cell);
      g.stroke();
    }
    const amp = Math.min(h * .3, 270);
    const f = x => Math.sin((x - ox) / 150 + t * .25) * amp * (.35 + .65 * Math.min(1, Math.abs(x - ox) / (w * .5)));
    const k = x => Math.cos((x - ox) / 230 - t * .18) * amp * .7;
    const plot = (fn, color, width) => { g.beginPath(); g.strokeStyle = color; g.lineWidth = width; for (let x = 0; x <= w + 8; x += 8) { const [a, b] = push(x, oy - fn(x), ms); x ? g.lineTo(a, b) : g.moveTo(a, b); } g.stroke(); };
    plot(k, 'rgba(143,205,176,.4)', 1.5); plot(f, 'rgba(243,207,88,.8)', 2.5);
    // keep the middle calm so the search box stays readable
    const r = Math.min(w * .46, 620), fade = g.createRadialGradient(ox, h * .5, r * .35, ox, h * .5, r);
    fade.addColorStop(0, 'rgba(20,32,28,.94)'); fade.addColorStop(1, 'rgba(20,32,28,0)');
    g.fillStyle = fade; g.fillRect(0, 0, w, h);
    if (mx >= 0 && !still) { const [a, b] = push(px, oy - f(px), ms); if (Math.abs(a - ox) > r * .7) { g.fillStyle = '#f3cf58'; g.beginPath(); g.arc(a, b, 5.5, 0, 7); g.fill(); } }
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
    g.fillStyle = '#14201c'; g.fillRect(0, 0, w, h);
    if (mode === 2) graph(t, ms);
    else if (!mode) {
      const dim = new Path2D(), hot = new Path2D();
      for (let x0 = 4; x0 < w; x0 += 20) for (let y0 = 4; y0 < h; y0 += 20) {
        const wave = Math.sin(x0 / 190 + y0 / 150 - t);
        const [x, y, lit] = push(x0 + Math.sin(y0 / 90 + t) * 5, y0 + wave * 7, ms);
        const s = 1.8 + lit * 2.5;
        (lit > .12 || wave > .93 ? hot : dim).rect(x, y, s, s);
      }
      g.fillStyle = '#3d5249'; g.fill(dim); g.fillStyle = '#a9bdb2'; g.fill(hot);
      stars.forEach(([sx, sy], i) => { const [x, y] = push((sx * w + t * 3) % w, sy * h, ms); g.globalAlpha = .5 + .5 * Math.abs(Math.sin(t * .7 + i)); g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); });
      g.globalAlpha = 1;
    } else {
      g.strokeStyle = 'rgba(150,190,170,.28)'; g.lineWidth = 1.3; g.beginPath();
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
    hits = cmds.filter(([n]) => n.toLowerCase().includes(q.toLowerCase())).slice(0, 5);
    if (q.length > 1) { const k = q.toLowerCase(); hits.push(...GAMES.filter(g => !g.quiet && !g.cloud && g.name.toLowerCase().includes(k)).sort((a, b) => b.name.toLowerCase().startsWith(k) - a.name.toLowerCase().startsWith(k) || b.pop - a.pop).slice(0, 5).map(g => ['Play ' + g.name, () => play(g.id)])); }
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
