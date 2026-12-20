// ===== the browser password manager: the vault =====
//
// This page runs on its own origin (a separate port, see "Password manager vault" in
// server.js), never on the origin websites run on inside the browser. So websites can't
// read what's stored here, can't use the encryption key, and can't see this page.
//
// How passwords are kept:
//  - Each saved login is encrypted with AES-GCM (256-bit) and stored in this origin's
//    IndexedDB. Everything about it is encrypted: the site, the username, the password.
//  - The key is a WebCrypto key made non-extractable: scripts can ask the browser to
//    encrypt or decrypt with it, but the key itself can never be read out or copied.
//    One key per the browser profile.
//  - The page's security policy forbids any network request (connect-src 'none'), so
//    nothing here can be sent to the server or anywhere else.
//
// Three views, picked with ?mode=:
//  - picker:  the autofill list under a sign-in field. A password leaves the vault only
//             when you click (or press Enter on) one of your saved logins in it.
//  - bubble:  "Save password?" after you sign in.
//  - manager: the Password Manager page (browser://passwords).
'use strict';
(function () {
  const params = new URLSearchParams(location.search);
  const MODE = ['picker', 'bubble', 'manager'].includes(params.get('mode')) ? params.get('mode') : 'manager';
  const PROFILE_RE = /^[a-z0-9]{1,16}$/;
  const PROFILE = PROFILE_RE.test(params.get('profile') || '') ? params.get('profile') : 'default';
  const meta = document.querySelector('meta[name="pk-ui"]');
  const ALLOWED = ((meta && meta.content) || '').split(/\s+/).filter(Boolean);
  const UI = params.get('ui') || '';
  const framed = window.parent !== window;
  const root = document.documentElement;
  const app = document.getElementById('app');
  root.dataset.mode = MODE;

  function setTheme(t) {
    if (t === 'dark' || t === 'light' || t === 'black') root.dataset.theme = t;
    else delete root.dataset.theme;
  }
  setTheme(params.get('theme'));

  // ---------- small DOM helper ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'html') el.innerHTML = v; // only ever our own constant icons
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    kids.flat().forEach((c) => { if (c != null && c !== false) el.append(c.nodeType ? c : String(c)); });
    return el;
  }
  const ICON = {
    key: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="8" cy="15" r="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m11 12 8-8m-3 3 2.5 2.5M14 9l2 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
    eye: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 4l16 16M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3.2 3.9M6.1 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M14.5 4.5 19.5 9.5 10 19H5v-5l9.5-9.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    close: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m9.5 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    spark: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1-5.1-1.9 5.1-1.9z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  };

  function fail(title, text) {
    app.replaceChildren(h('div', { class: 'notice' }, h('div', { class: 'notice__title', text: title }), h('p', { text })));
    send({ type: 'unavailable' });
  }

  // ---------- talking to the browser UI ----------
  // Only the browser UI that embeds this page (its origin is checked against the list
  // the server allows) may send it requests, and answers go only back to that origin.
  function send(msg) { if (framed && ALLOWED.includes(UI)) parent.postMessage(msg, UI); }
  const handlers = {};
  addEventListener('message', (e) => {
    if (!framed || e.source !== parent || e.origin !== UI || !e.data || typeof e.data.type !== 'string') return;
    const fn = handlers[e.data.type];
    if (fn) fn(e.data);
  });
  handlers.theme = (m) => setTheme(m.theme);

  if (framed && !ALLOWED.includes(UI)) return fail("Can't open the password manager here", 'It only opens inside the browser.');
  if (!framed && MODE !== 'manager') return fail('Nothing to show', 'Open Passwords from the menu.');
  if (!window.isSecureContext || !window.crypto || !crypto.subtle || !window.indexedDB) {
    return fail('The password manager needs a secure connection',
      'Open the browser over HTTPS (or on this computer at localhost) to save passwords. Browsers only allow encryption on secure pages.');
  }

  // ---------- storage + encryption ----------
  const DB_NAME = 'engine-vault';
  let dbP = null;
  function db() {
    if (!dbP) {
      dbP = new Promise((resolve, reject) => {
        const r = indexedDB.open(DB_NAME, 1);
        r.onupgradeneeded = () => {
          const d = r.result;
          d.createObjectStore('keys', { keyPath: 'profile' });
          d.createObjectStore('items', { keyPath: 'id' }).createIndex('profile', 'profile');
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    }
    return dbP;
  }
  // Runs fn(stores) in one transaction; resolves with whatever fn's last request returned.
  function tx(names, mode, fn) {
    return db().then((d) => new Promise((resolve, reject) => {
      const t = d.transaction(names, mode);
      const stores = [].concat(names).map((n) => t.objectStore(n));
      let out;
      const req = fn(...stores);
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = t.onabort = () => reject(t.error);
    }));
  }

  // This profile's key. Made once, non-extractable, and kept in IndexedDB (a CryptoKey can
  // be stored there without ever being exported). Two vault views can start at the same
  // moment, so the "use the stored one, or store mine" choice happens in one transaction.
  let keyP = null;
  function key() {
    if (!keyP) {
      keyP = crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
        .then((fresh) => db().then((d) => new Promise((resolve, reject) => {
          const t = d.transaction('keys', 'readwrite');
          const s = t.objectStore('keys');
          let k;
          const g = s.get(PROFILE);
          g.onsuccess = () => {
            if (g.result) k = g.result.key;
            else { k = fresh; s.add({ profile: PROFILE, key: fresh }); }
          };
          t.oncomplete = () => resolve(k);
          t.onerror = t.onabort = () => reject(t.error);
        })));
      keyP.catch(() => { keyP = null; });
    }
    return keyP;
  }

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  // The record's id and profile are bound to the ciphertext, so a record can't be moved
  // to another id or profile without failing to decrypt.
  const aad = (id) => enc.encode('engine-vault-v1|' + PROFILE + '|' + id);

  async function seal(rec) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(rec.id) }, await key(), enc.encode(JSON.stringify(rec)));
    return { id: rec.id, profile: PROFILE, iv, data };
  }
  async function unseal(row) {
    const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv, additionalData: aad(row.id) }, await key(), row.data);
    return JSON.parse(dec.decode(buf));
  }

  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('engine-vault-' + PROFILE) : null;
  async function loadAll() {
    const rows = (await tx('items', 'readonly', (s) => s.index('profile').getAll(PROFILE))) || [];
    const out = [];
    for (const r of rows) { try { out.push(await unseal(r)); } catch (e) { /* not ours, or damaged */ } }
    return out;
  }
  async function put(rec) {
    rec.id = rec.id || newId();
    const row = await seal(rec);
    await tx('items', 'readwrite', (s) => s.put(row));
    if (bc) bc.postMessage('changed');
    return rec;
  }
  async function remove(id) {
    await tx('items', 'readwrite', (s) => s.delete(id));
    if (bc) bc.postMessage('changed');
  }
  // A deleted the browser profile: its key and everything encrypted with it go.
  async function wipeProfile(p) {
    if (!PROFILE_RE.test(p || '')) return;
    await db().then((d) => new Promise((resolve) => {
      const t = d.transaction(['items', 'keys'], 'readwrite');
      t.objectStore('keys').delete(p);
      const c = t.objectStore('items').index('profile').openCursor(IDBKeyRange.only(p));
      c.onsuccess = () => { const cur = c.result; if (cur) { cur.delete(); cur.continue(); } };
      t.oncomplete = t.onerror = t.onabort = () => resolve();
    }));
  }
  handlers.wipeProfile = (m) => { wipeProfile(m.profile).then(() => send({ type: 'wiped', profile: m.profile })); };

  async function state() {
    const all = await loadAll();
    return {
      logins: all.filter((r) => r.kind === 'login'),
      never: all.filter((r) => r.kind === 'never'),
      prefs: all.find((r) => r.kind === 'prefs') || { kind: 'prefs', id: 'prefs', offerToSave: true },
    };
  }

  // ---------- sites ----------
  function originOf(u) {
    try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch (e) { return ''; }
  }
  function hostOf(o) { try { return new URL(o).hostname; } catch (e) { return String(o || ''); } }
  const shown = (o) => hostOf(o).replace(/^www\./, '');
  // "accounts.google.com" and "mail.google.com" are the same site, google.com.
  function siteOf(o) {
    const host = hostOf(o).replace(/^www\./, '');
    const parts = host.split('.');
    if (parts.length <= 2 || /^\d+$/.test(parts[parts.length - 1]) || host.includes(':')) return host;
    const two = parts.slice(-2).join('.');
    return /^(?:co|com|net|org|gov|ac|edu|ne|or|go)\.[a-z]{2}$/.test(two) ? parts.slice(-3).join('.') : two;
  }
  // Saved logins for a page: that exact origin first, then others on the same site.
  function matchesFor(logins, origin) {
    const site = siteOf(origin);
    const byUse = (a, b) => (b.lastUsed || 0) - (a.lastUsed || 0) || (b.updated || 0) - (a.updated || 0);
    const exact = logins.filter((l) => l.origin === origin).sort(byUse);
    const related = logins.filter((l) => l.origin !== origin && siteOf(l.origin) === site).sort(byUse);
    return exact.concat(related);
  }
  const letter = (o) => (shown(o)[0] || '?').toUpperCase();
  function hue(s) { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 360; return x; }
  function siteIcon(o, cls) {
    const el = h('span', { class: 'site-icon' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true', text: letter(o) });
    el.style.setProperty('--hue', hue(siteOf(o)));
    return el;
  }

  // A strong password: 18 characters from letters, digits and a few symbols, at least one
  // of each, picked with the browser's cryptographic random numbers (no bias).
  function generatePassword() {
    const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '-_.!@#$%'];
    const all = sets.join('');
    const pick = (chars) => {
      const lim = 256 - (256 % chars.length);
      const b = new Uint8Array(1);
      do crypto.getRandomValues(b); while (b[0] >= lim);
      return chars[b[0] % chars.length];
    };
    const out = sets.map(pick);
    while (out.length < 18) out.push(pick(all));
    for (let i = out.length - 1; i > 0; i--) { // shuffle
      const j = Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out.join('');
  }

  // Tells the UI how big this view is, so it can size the frame around it.
  // Measured straight away: a hidden frame gets no animation frames to wait for.
  function reportSize() {
    send({ type: 'size', height: Math.ceil(app.getBoundingClientRect().height), width: Math.ceil(app.scrollWidth) });
  }
  // Only a real click or key press by the person using the browser counts.
  const trusted = (fn) => (e) => { if (e.isTrusted) fn(e); };

  // =====================================================================
  // Picker: saved logins under a sign-in field
  // =====================================================================
  if (MODE === 'picker') {
    let current = null;
    handlers.show = async (m) => {
      current = m;
      const origin = originOf(m.origin);
      const st = await state();
      if (current !== m) return; // a newer field took over meanwhile
      const list = origin ? matchesFor(st.logins, origin) : [];
      const offerNew = m.kind === 'new-password';
      if (!list.length && !offerNew) { app.replaceChildren(); return send({ type: 'size', empty: true }); }
      const rows = [];
      if (offerNew) {
        const pw = generatePassword();
        rows.push(h('button', {
          type: 'button', class: 'pick pick--gen', role: 'option',
          onclick: trusted(() => send({ type: 'fill', password: pw, generated: true })),
        }, h('span', { class: 'pick__icon', html: ICON.spark }),
        h('span', { class: 'pick__text' }, h('span', { class: 'pick__title', text: 'Use suggested password' }), h('span', { class: 'pick__pw', text: pw }))));
      }
      list.slice(0, 8).forEach((l) => {
        rows.push(h('button', {
          type: 'button', class: 'pick', role: 'option',
          onclick: trusted(() => {
            l.lastUsed = Date.now();
            l.timesUsed = (l.timesUsed || 0) + 1;
            put(l).catch(() => {});
            send({ type: 'fill', username: l.username, password: l.password });
          }),
        }, siteIcon(l.origin, 'pick__icon'),
        h('span', { class: 'pick__text' },
          h('span', { class: 'pick__title', text: l.username || '(no username)' }),
          h('span', { class: 'pick__sub', text: l.origin === origin ? '•'.repeat(10) : shown(l.origin) }))));
      });
      app.replaceChildren(h('div', { class: 'picker', role: 'listbox', 'aria-label': 'Saved passwords for ' + shown(origin) },
        list.length ? h('div', { class: 'picker__head' }, h('span', { html: ICON.key }), 'Passwords for ' + shown(origin)) : null,
        rows,
        h('button', { type: 'button', class: 'picker__foot', onclick: trusted(() => send({ type: 'manage', origin })) }, 'Manage passwords…')));
      reportSize();
    };
    handlers.focus = () => { const first = app.querySelector('button'); if (first) first.focus(); };
    app.addEventListener('pointerdown', () => send({ type: 'hold' }));
    app.addEventListener('focusin', () => send({ type: 'hold' }));
    app.addEventListener('keydown', (e) => {
      const btns = [...app.querySelectorAll('button')];
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); (btns[i + 1] || btns[0]).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) send({ type: 'back' }); else btns[i - 1].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); send({ type: 'back' }); }
    });
    send({ type: 'ready' });
    return;
  }

  // =====================================================================
  // Bubble: "Save password?" / "Update password?"
  // =====================================================================
  if (MODE === 'bubble') {
    let current = null;
    let doneTimer = 0;
    const empty = () => { app.replaceChildren(); send({ type: 'size', empty: true }); };
    handlers.offer = async (m) => {
      current = m;
      clearTimeout(doneTimer);
      const origin = originOf(m.origin);
      const password = typeof m.password === 'string' ? m.password : '';
      const username = typeof m.username === 'string' ? m.username.trim() : '';
      if (!origin || !password) return empty();
      const st = await state();
      if (current !== m) return;
      if (!st.prefs.offerToSave || st.never.some((n) => n.origin === origin)) return empty();
      const same = st.logins.filter((l) => l.origin === origin);
      const existing = same.find((l) => l.username === username);
      if (existing && existing.password === password) return empty(); // nothing new
      // A change-password form doesn't show the username: with one saved login, that's the one.
      const target = existing || (!username && same.length === 1 ? same[0] : null);

      const userIn = h('input', { class: 'field__input', type: 'text', value: target && !username ? target.username : username, 'aria-label': 'Username', spellcheck: 'false', autocomplete: 'off' });
      const passIn = h('input', { class: 'field__input', type: 'password', value: password, 'aria-label': 'Password', spellcheck: 'false', autocomplete: 'off' });
      const eye = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Show password', title: 'Show password', html: ICON.eye });
      eye.addEventListener('click', () => {
        const show = passIn.type === 'password';
        passIn.type = show ? 'text' : 'password';
        eye.innerHTML = show ? ICON.eyeOff : ICON.eye;
        eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
      const save = trusted(async () => {
        const now = Date.now();
        const rec = target
          ? Object.assign({}, target, { username: userIn.value.trim(), password: passIn.value, updated: now })
          : { kind: 'login', origin, username: userIn.value.trim(), password: passIn.value, created: now, updated: now, lastUsed: 0, timesUsed: 0 };
        if (!rec.password) return;
        await put(rec);
        app.replaceChildren(h('div', { class: 'bubble bubble--done' },
          h('div', { class: 'bubble__head' }, h('span', { class: 'bubble__ok', html: ICON.lock }),
            h('div', { class: 'bubble__title', text: target ? 'Password updated' : 'Password saved' })),
          h('p', { class: 'bubble__text', text: 'Encrypted and kept only on this device. Next time, pick it from the list under the sign-in field.' }),
          h('div', { class: 'bubble__actions' },
            h('button', { type: 'button', class: 'btn btn--text', onclick: trusted(() => send({ type: 'manage', origin })) }, 'Manage passwords'),
            h('button', { type: 'button', class: 'btn', onclick: () => send({ type: 'done' }) }, 'Done'))));
        reportSize();
        doneTimer = setTimeout(() => send({ type: 'done' }), 4000);
      });
      app.replaceChildren(h('div', { class: 'bubble', role: 'dialog', 'aria-label': target ? 'Update password' : 'Save password' },
        h('div', { class: 'bubble__head' },
          h('span', { class: 'bubble__key', html: ICON.key }),
          h('div', null, h('div', { class: 'bubble__title', text: target ? 'Update password?' : 'Save password?' }),
            h('div', { class: 'bubble__site', text: shown(origin) })),
          h('button', { type: 'button', class: 'icon-btn bubble__x', 'aria-label': 'Close', title: 'Close', html: ICON.close, onclick: () => send({ type: 'close' }) })),
        h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'Username' }), userIn),
        h('div', { class: 'field' }, h('span', { class: 'field__label', text: 'Password' }), h('div', { class: 'field__row' }, passIn, eye)),
        h('div', { class: 'bubble__actions' },
          target
            ? h('button', { type: 'button', class: 'btn btn--text', onclick: () => send({ type: 'close' }) }, 'Not now')
            : h('button', { type: 'button', class: 'btn btn--text', onclick: trusted(async () => { await put({ kind: 'never', origin, created: Date.now() }); send({ type: 'done' }); }) }, 'Never'),
          h('button', { type: 'button', class: 'btn btn--primary', onclick: save }, target ? 'Update' : 'Save'))));
      reportSize();
    };
    send({ type: 'ready' });
    return;
  }

  // =====================================================================
  // Manager: the Password Manager page
  // =====================================================================
  let st = { logins: [], never: [], prefs: { kind: 'prefs', id: 'prefs', offerToSave: true } };
  let query = params.get('site') ? shown(params.get('site')) : '';
  const open = new Set(query ? [siteOf('https://' + query)] : []);
  let editing = null; // id of the login being edited, or 'new'
  let confirmDelete = null;
  let toastTimer = 0;

  const toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  function say(text) {
    toast.textContent = text;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), 2200);
  }
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); say(what + ' copied'); } catch (e) { say("Couldn't copy. Select it and copy it yourself."); }
  }
  handlers.filter = (m) => {
    query = m.origin ? shown(m.origin) : '';
    if (query) open.add(siteOf('https://' + query));
    draw();
  };

  async function refresh() { st = await state(); draw(); }
  if (bc) bc.onmessage = () => refresh();

  function editForm(rec) {
    const isNew = !rec;
    const siteIn = h('input', { class: 'field__input', type: 'text', value: rec ? rec.origin : '', placeholder: 'https://example.com', 'aria-label': 'Site', disabled: !isNew });
    const userIn = h('input', { class: 'field__input', type: 'text', value: rec ? rec.username : '', 'aria-label': 'Username', spellcheck: 'false', autocomplete: 'off' });
    const passIn = h('input', { class: 'field__input', type: 'text', value: rec ? rec.password : '', 'aria-label': 'Password', spellcheck: 'false', autocomplete: 'off' });
    const err = h('div', { class: 'form__err', role: 'alert' });
    const form = h('form', { class: 'edit', autocomplete: 'off' },
      h('div', { class: 'edit__title', text: isNew ? 'Add password' : 'Edit password' }),
      h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'Site' }), siteIn),
      h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'Username' }), userIn),
      h('label', { class: 'field' }, h('span', { class: 'field__label', text: 'Password' }),
        h('div', { class: 'field__row' }, passIn,
          h('button', { type: 'button', class: 'btn btn--text', onclick: () => { passIn.value = generatePassword(); } }, 'Generate'))),
      err,
      h('div', { class: 'edit__actions' },
        h('button', { type: 'button', class: 'btn btn--text', onclick: () => { editing = null; draw(); } }, 'Cancel'),
        h('button', { type: 'submit', class: 'btn btn--primary' }, 'Save')));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = siteIn.value.trim();
      const origin = isNew ? originOf(/^[a-z]+:\/\//i.test(raw) ? raw : 'https://' + raw) : rec.origin;
      if (!origin) { err.textContent = 'Enter the site, like example.com'; return; }
      if (!passIn.value) { err.textContent = 'Enter a password'; return; }
      const now = Date.now();
      const out = isNew
        ? { kind: 'login', origin, username: userIn.value.trim(), password: passIn.value, created: now, updated: now, lastUsed: 0, timesUsed: 0 }
        : Object.assign({}, rec, { username: userIn.value.trim(), password: passIn.value, updated: now });
      await put(out);
      editing = null;
      open.add(siteOf(origin));
      say(isNew ? 'Password added' : 'Password updated');
      await refresh();
    });
    setTimeout(() => (isNew ? siteIn : userIn).focus(), 0);
    return form;
  }

  function loginRow(l) {
    if (editing === l.id) return editForm(l);
    const pw = h('span', { class: 'login__pw', text: '•'.repeat(10) });
    let shownPw = false;
    const eye = h('button', { type: 'button', class: 'icon-btn', title: 'Show password', 'aria-label': 'Show password for ' + (l.username || shown(l.origin)), html: ICON.eye });
    eye.addEventListener('click', trusted(() => {
      shownPw = !shownPw;
      pw.textContent = shownPw ? l.password : '•'.repeat(10);
      pw.classList.toggle('is-shown', shownPw);
      eye.innerHTML = shownPw ? ICON.eyeOff : ICON.eye;
      eye.title = shownPw ? 'Hide password' : 'Show password';
    }));
    const actions = confirmDelete === l.id
      ? h('div', { class: 'login__confirm' }, 'Delete this password?',
        h('button', { type: 'button', class: 'btn btn--text', onclick: () => { confirmDelete = null; draw(); } }, 'Cancel'),
        h('button', { type: 'button', class: 'btn btn--danger', onclick: trusted(async () => { confirmDelete = null; await remove(l.id); say('Password deleted'); refresh(); }) }, 'Delete'))
      : h('div', { class: 'login__btns' },
        eye,
        h('button', { type: 'button', class: 'icon-btn', title: 'Copy username', 'aria-label': 'Copy username', html: ICON.copy, disabled: !l.username, onclick: trusted(() => copy(l.username, 'Username')) }),
        h('button', { type: 'button', class: 'icon-btn icon-btn--key', title: 'Copy password', 'aria-label': 'Copy password', html: ICON.key, onclick: trusted(() => copy(l.password, 'Password')) }),
        h('button', { type: 'button', class: 'icon-btn', title: 'Edit', 'aria-label': 'Edit password', html: ICON.edit, onclick: () => { editing = l.id; draw(); } }),
        h('button', { type: 'button', class: 'icon-btn', title: 'Delete', 'aria-label': 'Delete password', html: ICON.trash, onclick: () => { confirmDelete = l.id; draw(); } }));
    return h('div', { class: 'login' },
      h('div', { class: 'login__who' },
        h('div', { class: 'login__user', text: l.username || '(no username)' }),
        h('div', { class: 'login__meta', text: shown(l.origin) + (l.lastUsed ? ' · last used ' + new Date(l.lastUsed).toLocaleDateString() : '') })),
      pw, actions);
  }

  function draw() {
    const q = query.trim().toLowerCase();
    const bySite = new Map();
    st.logins
      .filter((l) => !q || (l.origin + ' ' + l.username).toLowerCase().includes(q))
      .forEach((l) => { const s = siteOf(l.origin); if (!bySite.has(s)) bySite.set(s, []); bySite.get(s).push(l); });
    const sites = [...bySite.keys()].sort();

    const search = h('input', { class: 'search__input', type: 'search', placeholder: 'Search passwords', 'aria-label': 'Search passwords', value: query });
    search.addEventListener('input', () => {
      query = search.value;
      const pos = search.selectionStart;
      draw();
      const again = app.querySelector('.search__input');
      again.focus();
      again.setSelectionRange(pos, pos);
    });

    const list = sites.length ? sites.map((s) => {
      const items = bySite.get(s).sort((a, b) => (a.username || '').localeCompare(b.username || ''));
      const isOpen = open.has(s) || !!q;
      const head = h('button', { type: 'button', class: 'site__head', 'aria-expanded': String(isOpen), onclick: () => { if (open.has(s)) open.delete(s); else open.add(s); draw(); } },
        siteIcon(items[0].origin), h('span', { class: 'site__name', text: s }),
        h('span', { class: 'site__count', text: items.length + (items.length === 1 ? ' account' : ' accounts') }),
        h('span', { class: 'site__chev', html: ICON.chev }));
      return h('div', { class: 'site' + (isOpen ? ' is-open' : '') }, head, isOpen ? h('div', { class: 'site__body' }, items.map(loginRow)) : null);
    }) : [h('div', { class: 'empty', text: q ? `No passwords match “${query.trim()}”` : 'Passwords you save show up here. Sign in to a site and the browser offers to save it.' })];

    const offer = h('input', { type: 'checkbox', checked: !!st.prefs.offerToSave, 'aria-label': 'Offer to save passwords' });
    offer.addEventListener('change', async () => {
      st.prefs.offerToSave = offer.checked;
      await put(Object.assign({ kind: 'prefs', id: 'prefs' }, st.prefs));
    });

    app.replaceChildren(h('div', { class: 'page' },
      h('header', { class: 'page__head' },
        h('h1', null, h('span', { class: 'page__icon', html: ICON.key }), 'Password Manager'),
        h('label', { class: 'search' }, search)),
      h('div', { class: 'banner' }, h('span', { class: 'banner__icon', html: ICON.lock }),
        h('div', null,
          h('strong', { text: 'Encrypted and kept only on this device' }),
          h('p', { text: "Your passwords are encrypted with a key that can't be copied out of this browser, and kept apart from the websites you visit. They're never sent to the server, so whoever runs it can't see them." }))),
      h('section', { class: 'card' },
        h('div', { class: 'card__head' },
          h('h2', { text: 'Passwords' + (st.logins.length ? ` (${st.logins.length})` : '') }),
          editing === 'new' ? null : h('button', { type: 'button', class: 'btn', onclick: () => { editing = 'new'; draw(); } }, 'Add')),
        editing === 'new' ? editForm(null) : null,
        list),
      h('section', { class: 'card' },
        h('div', { class: 'card__head' }, h('h2', { text: 'Settings' })),
        h('label', { class: 'row' },
          h('div', null, h('div', { class: 'row__title', text: 'Offer to save passwords' }),
            h('div', { class: 'row__desc', text: 'After you sign in to a site, ask whether to save your password.' })),
          h('span', { class: 'switch' }, offer, h('span', { class: 'switch__track' }))),
        h('div', { class: 'row row--stack' },
          h('div', null, h('div', { class: 'row__title', text: 'Never saved' }),
            h('div', { class: 'row__desc', text: "Sites where you chose “Never”. The browser won't offer to save passwords for them." })),
          st.never.length
            ? h('div', { class: 'never' }, st.never.sort((a, b) => a.origin.localeCompare(b.origin)).map((n) => h('div', { class: 'never__row' },
              siteIcon(n.origin), h('span', { class: 'never__site', text: shown(n.origin) }),
              h('button', { type: 'button', class: 'icon-btn', title: 'Remove', 'aria-label': 'Remove ' + shown(n.origin), html: ICON.close, onclick: async () => { await remove(n.id); refresh(); } }))))
            : h('div', { class: 'row__desc', text: 'None' }))),
      toast));
  }

  refresh().then(() => send({ type: 'ready' }), () => fail("Couldn't open your passwords", 'This browser blocked the storage the password manager needs.'));
})();
