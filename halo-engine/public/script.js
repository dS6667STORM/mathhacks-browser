// ===== the browser UI =====
(function () {
  const $ = (id) => document.getElementById(id);

  // Search engines used when you type something that isn't a web address.
  // %s is replaced by what you typed. DuckDuckGo is the default; the one in use
  // is picked in Settings > Search engine (settings.engine).
  const ENGINES = [
    { id: 'duckduckgo', name: 'DuckDuckGo', keyword: '@ddg', color: '#de5833',
      search: 'https://duckduckgo.com/?q=%s', suggest: 'https://duckduckgo.com/ac/?type=list&q=%s' },
    { id: 'brave', name: 'Brave Search', keyword: '@brave', color: '#fb542b',
      search: 'https://search.brave.com/search?q=%s', suggest: 'https://search.brave.com/api/suggest?q=%s' },
    { id: 'google', name: 'Google', keyword: '@google', color: '#4285f4',
      search: 'https://www.google.com/search?q=%s', suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s' },
    { id: 'bing', name: 'Bing', keyword: '@bing', color: '#0c8484',
      search: 'https://www.bing.com/search?q=%s', suggest: 'https://api.bing.com/osjson.aspx?query=%s' },
    { id: 'ecosia', name: 'Ecosia', keyword: '@ecosia', color: '#36acb8',
      search: 'https://www.ecosia.org/search?q=%s', suggest: 'https://ac.ecosia.org/autocomplete?q=%s&type=list' },
  ];
  const DEFAULT_ENGINE = 'duckduckgo';
  const fillEngine = (template, q) => template.split('%s').join(encodeURIComponent(q));
  const LOGO = '/__pd/ui/icon.svg';

  // ---------- Storage helpers (never break if storage is blocked) ----------
  function load(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  // ---------- Toast ----------
  const toast = $('toast');
  let toastTimer;
  function showToast(msg, ms) {
    toast.textContent = msg;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), ms || 3000);
  }

  // ---------- URL helpers ----------
  function toProxy(real) {
    const u = new URL(real);
    return '/p/' + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search + u.hash;
  }
  function fromProxy(path) {
    const m = /^\/p\/(https?)\/([^\/?#]+)(.*)$/.exec(path);
    if (!m) return null;
    let rest = m[3];
    if (!rest.startsWith('/')) rest = '/' + rest;
    return m[1] + '://' + m[2] + rest;
  }
  function hostOf(real) {
    try { return new URL(real).hostname.replace(/^www\./, ''); } catch (e) { return real; }
  }
  function looksLikeUrl(text) {
    return !/\s/.test(text) && /^[\w-]+(\.[\w-]+)+(:\d+)?([\/?#]\S*)?$/.test(text);
  }
  // ---------- Built-in pages (browser://) ----------
  // browser://newtab is the start page; browser://settings and the others are drawn by the
  // browser itself, no website involved.
  const SETTINGS_URL = 'browser://settings';
  const EXTENSIONS_URL = 'browser://extensions';
  const HISTORY_URL = 'browser://history';
  const PASSWORDS_URL = 'browser://passwords'; // Password Manager (the vault, see vault/vault.js)
  const INTERNAL_TITLES = { [SETTINGS_URL]: 'Settings', [EXTENSIONS_URL]: 'Extensions', [HISTORY_URL]: 'History', [PASSWORDS_URL]: 'Passwords' };
  const isInternal = (url) => /^browser:/i.test(url || '');
  const isFileUrl = (url) => /^file:/i.test(url || ''); // a file from your device ("Local files")
  // Pages that belong to a Chrome Web Store extension (options pages etc.).
  const isExtPage = (url) => typeof url === 'string' && url.startsWith(location.origin + '/__pd/ext/');

  // What the address bar shows for a real URL.
  function displayUrl(real) {
    if (!real) return '';
    // Local files with their spaces and other letters as they are (but not # and ?, which
    // would change the address if you pressed Enter on it).
    if (isFileUrl(real)) { try { return decodeURI(real); } catch (e) { return real; } }
    if (isExtPage(real)) {
      const m = /\/__pd\/ext\/([a-p]{32})\/files\/([^?#]*)/.exec(real);
      if (m) return `chrome-extension://${m[1]}/${m[2]}`;
    }
    return real;
  }

  // Returns a real URL, '' for the new tab page, or null if there's nothing to open.
  function toUrl(input) {
    const q = input.trim();
    if (!q) return null;
    const internal = /^browser:\/\/\/?(.*)$/i.exec(q);
    if (internal) {
      const rest = internal[1];
      if (/^(newtab|home)?\/?$/i.test(rest)) return '';
      if (/^settings\/?$/i.test(rest)) return SETTINGS_URL;
      if (/^extensions\/?$/i.test(rest)) return EXTENSIONS_URL;
      if (/^history\/?$/i.test(rest)) return HISTORY_URL;
      if (/^(?:passwords|password-manager)\/?$/i.test(rest)) return PASSWORDS_URL;
      showToast('Unknown page: ' + q);
      return null;
    }
    // A file on your device (opened from your device, see "Local files"): a file:// address,
    // or a path as Windows' "Copy as path" gives it ("C:\Users\you\page.html"), or a Mac or Linux one.
    if (/^file:\/\//i.test(q)) { try { return new URL(q).href; } catch (e) { return null; } }
    const path = /^"?((?:[a-z]:[\\/]|\\\\[^\\/"]+[\\/])[^"]*|\/(?:Users|home|Volumes|tmp|mnt|media)\/[^"]*|~\/[^"]*)"?$/i.exec(q);
    if (path) {
      // # and ? are part of a file's name here, not of the address.
      const p = path[1].replace(/\\/g, '/').replace(/%/g, '%25').replace(/#/g, '%23').replace(/\?/g, '%3F');
      try { return new URL(/^\/\//.test(p) ? 'file:' + p : /^\//.test(p) ? 'file://' + p : 'file:///' + p).href; } catch (e) { return null; }
    }
    const extUrl = /^chrome-extension:\/\/([a-p]{32})\/?(.*)$/i.exec(q);
    if (extUrl) return `${location.origin}/__pd/ext/${extUrl[1].toLowerCase()}/files/${extUrl[2]}${/\.html?$/i.test(extUrl[2]) ? '?ctx=page' : ''}`;
    if (/^https?:\/\//i.test(q)) { try { return new URL(q).href; } catch (e) {} }
    if (looksLikeUrl(q)) { try { return new URL('https://' + q).href; } catch (e) {} }
    // Site search: "<shortcut> <search>" searches with that engine just this once.
    const kw = /^(\S+)\s+([\s\S]+)$/.exec(q);
    if (kw) {
      const eng = engineByKeyword(kw[1]);
      if (eng) return fillEngine(eng.search, kw[2]);
    }
    return fillEngine(currentEngine().search, q);
  }

  // toUrl() without its "unknown page" message, for guessing what Enter would open.
  function toUrlQuiet(input) {
    if (/^\s*(?:browser|chrome-extension|file):/i.test(input || '')) return null;
    const real = toUrl(input || '');
    return isFileUrl(real) ? null : real;
  }

  // ---------- Elements ----------
  const tabsEl = $('tabs');
  const viewport = $('viewport');
  const ntp = $('ntp');
  const settingsView = $('settingsView');
  const storeView = $('storeView');
  const historyView = $('historyView');
  const loadbar = $('loadbar');
  const addressInput = $('addressInput');
  const searchInput = $('searchInput');
  const backBtn = $('backBtn');
  const fwdBtn = $('fwdBtn');

  // ---------- Tabs ----------
  // Each tab: { id, url ('' = new tab page), title, icon, history, index, frame, loading, expect }
  let tabs = [];
  let activeId = null;
  let nextId = 1;
  const active = () => tabs.find((t) => t.id === activeId);

  // ---------- Tab groups ----------
  // Each group: { id, name, color, collapsed }. A tab joins one with tab.groupId, and a
  // group's tabs always sit next to each other in the strip. Groups last as long as their tabs.
  const GROUP_COLORS = {
    grey: '#9aa0a6', blue: '#5b8def', red: '#ef6b5b', yellow: '#f2c14e', green: '#3fbf7f',
    pink: '#f06aa8', purple: '#a67cf5', cyan: '#3fc4d4', orange: '#f5964a',
  };
  let groups = [];
  let nextGroupId = 1;
  const groupOf = (t) => (t && t.groupId ? groups.find((g) => g.id === t.groupId) || null : null);
  const groupTabs = (g) => tabs.filter((t) => t.groupId === g.id);
  const groupLabel = (g) => g.name || (groupTabs(g).length + (groupTabs(g).length === 1 ? ' tab' : ' tabs'));

  // Moves tab t to just after the last tab of group g (or keeps it where it is if it's the first).
  function moveIntoGroup(t, g) {
    const members = groupTabs(g).filter((x) => x !== t);
    t.groupId = g.id;
    if (!members.length) return;
    tabs.splice(tabs.indexOf(t), 1);
    tabs.splice(tabs.indexOf(members[members.length - 1]) + 1, 0, t);
  }
  function createGroup(t) {
    detachFromGroup(t);
    const used = groups.map((g) => g.color);
    const color = Object.keys(GROUP_COLORS).find((c) => !used.includes(c)) || 'grey';
    const g = { id: nextGroupId++, name: '', color, collapsed: false };
    groups.push(g);
    moveIntoGroup(t, g);
    render();
    openGroupEditor(g.id);
  }
  function addToGroup(t, g) { g.collapsed = false; moveIntoGroup(t, g); render(); }
  // Takes t out of its group, stepping past the group's last tab so the group stays in one piece.
  function detachFromGroup(t) {
    const g = groupOf(t);
    if (!g) return;
    const members = groupTabs(g);
    t.groupId = null;
    if (members.length > 1 && members[members.length - 1] !== t) {
      tabs.splice(tabs.indexOf(t), 1);
      tabs.splice(tabs.indexOf(members[members.length - 1]) + 1, 0, t);
    }
  }
  function removeFromGroup(t) { detachFromGroup(t); pruneGroups(); render(); }
  function pruneGroups() { groups = groups.filter((g) => tabs.some((t) => t.groupId === g.id)); }
  function ungroup(g) { groupTabs(g).forEach((t) => { t.groupId = null; }); pruneGroups(); render(); }
  function closeGroup(g) {
    const members = groupTabs(g);
    if (members.length === tabs.length) newTab();
    members.forEach((t) => closeTab(t.id));
  }
  function toggleGroup(g) {
    g.collapsed = !g.collapsed;
    // Collapsing the group you're in moves you to the nearest tab outside it.
    const cur = active();
    if (g.collapsed && cur && cur.groupId === g.id) {
      const i = tabs.indexOf(cur);
      const outside = tabs.slice(i).concat(tabs.slice(0, i).reverse()).find((t) => t.groupId !== g.id);
      if (outside) activeId = outside.id;
      else g.collapsed = false;
    }
    render();
  }
  function newTabInGroup(g) {
    g.collapsed = false;
    const t = newTab();
    moveIntoGroup(t, g);
    render();
  }

  function groupChip(g, inBar) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = (inBar ? 'bm bm--group' : 'tab-group') + (g.name ? '' : ' is-unnamed') + (g.collapsed ? ' is-collapsed' : '');
    chip.style.setProperty('--group-color', GROUP_COLORS[g.color]);
    chip.dataset.group = g.id;
    chip.innerHTML = '<span class="tab-group__dot" aria-hidden="true"></span><span class="tab-group__name"></span>';
    chip.lastChild.textContent = groupLabel(g);
    chip.title = (g.name || 'Unnamed group') + ' · ' + groupTabs(g).length + ' tabs';
    chip.setAttribute('aria-label', 'Tab group ' + (g.name || 'without a name') + ', ' + groupTabs(g).length + ' tabs');
    if (!inBar) chip.setAttribute('aria-expanded', String(!g.collapsed));
    chip.addEventListener('contextmenu', (e) => { e.preventDefault(); openGroupEditor(g.id, chip); });
    return chip;
  }

  // The tab strip keeps one element per tab (and per group chip) and only patches what
  // changed, so a page's title or favicon updating doesn't rebuild every tab, restart
  // the loading spinners or reload the favicons. Clicks are handled once, on the strip.
  const tabEls = new Map(); // tab id -> element
  const chipEls = new Map(); // group id -> { key, el }
  const TAB_HTML =
    '<span class="tab__icon"></span><span class="tab__title"></span>' +
    '<button class="tab__sound" tabindex="-1" aria-label="Mute tab"></button>' +
    '<button class="tab__close" aria-label="Close tab">' +
    '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>' +
    '</button>';
  const setAttr = (el, name, v) => { if (v == null) { if (el.hasAttribute(name)) el.removeAttribute(name); } else if (el.getAttribute(name) !== v) el.setAttribute(name, v); };

  function tabElFor(t, g, groupEnd) {
    let el = tabEls.get(t.id);
    if (!el) {
      el = document.createElement('div');
      el.dataset.id = t.id;
      el.setAttribute('role', 'tab');
      el.innerHTML = TAB_HTML;
      tabEls.set(t.id, el);
      // Just opened: animations grow it in. Only new tabs, never ones
      // the strip moves around.
      el.dataset.fresh = '';
      setTimeout(() => { delete el.dataset.fresh; }, 450);
    }
    // Pinned tabs, and tabs playing sound (or muted) show a speaker you can click.
    const sound = t.gkMuted ? 'muted' : t.gkAudible ? 'audible' : '';
    const cls = 'tab' + (t.id === activeId ? ' is-active' : '') + (g ? ' tab--grouped' : '') + (groupEnd ? ' tab--group-end' : '') + (t.hibernated ? ' is-hibernated' : '') +
      (t.pinned ? ' is-pinned' : '') + (sound ? ' is-' + sound : '');
    if (el._sound !== sound) {
      el._sound = sound;
      const b = el.querySelector('.tab__sound');
      b.innerHTML = sound === 'muted' ? GKE.soundOff : sound ? GKE.soundOn : '';
      b.setAttribute('aria-label', sound === 'muted' ? 'Unmute tab' : 'Mute tab');
      b.title = sound === 'muted' ? 'Unmute tab (Ctrl+M)' : 'Mute tab (Ctrl+M)';
    }
    if (el.className !== cls) el.className = cls;
    const color = g ? GROUP_COLORS[g.color] : '';
    if (el.style.getPropertyValue('--group-color') !== color) {
      if (color) el.style.setProperty('--group-color', color); else el.style.removeProperty('--group-color');
    }
    setAttr(el, 'aria-selected', String(t.id === activeId));
    setAttr(el, 'title', settings.tabCard ? null : t.title);
    const iconKey = t.loading ? '\u0000loading' : (t.icon || LOGO);
    if (el._iconKey !== iconKey) {
      el._iconKey = iconKey;
      const icon = el.firstChild;
      if (t.loading) icon.innerHTML = '<span class="spinner"></span>';
      else {
        const img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        img.src = iconKey;
        img.onerror = () => { img.onerror = null; img.src = LOGO; };
        icon.replaceChildren(img);
      }
    }
    const title = el.children[1];
    if (title.textContent !== t.title) title.textContent = t.title;
    return el;
  }

  function chipElFor(g) {
    const n = groupTabs(g).length;
    const key = [g.name, g.color, g.collapsed, n].join('\u0000');
    const c = chipEls.get(g.id);
    if (c && c.key === key) return c.el;
    const el = groupChip(g, false);
    chipEls.set(g.id, { key, el });
    return el;
  }

  // Strip-wide event handling (instead of four listeners on every tab, every render).
  const tabFromEl = (el) => { const id = Number(el.dataset.id); return tabs.find((t) => t.id === id); };
  const groupFromEl = (el) => { const id = Number(el.dataset.group); return groups.find((g) => g.id === id); };
  tabsEl.addEventListener('click', (e) => {
    const close = e.target.closest('.tab__close');
    const tabNode = e.target.closest('.tab');
    if (close && tabNode) { e.stopPropagation(); const t = tabFromEl(tabNode); if (t) closeTab(t.id); return; }
    const sound = e.target.closest('.tab__sound');
    if (sound && tabNode) { e.stopPropagation(); const t = tabFromEl(tabNode); if (t && gkReady) gkMuteTab(t, !t.gkMuted); return; }
    if (tabNode) { const t = tabFromEl(tabNode); if (t) activate(t.id); return; }
    const chip = e.target.closest('.tab-group');
    if (chip) { const g = groupFromEl(chip); if (g) toggleGroup(g); }
  });
  tabsEl.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    const tabNode = e.target.closest('.tab');
    const t = tabNode && tabFromEl(tabNode);
    if (t) closeTab(t.id);
  });
  // Middle-click shouldn't start autoscroll on the strip.
  tabsEl.addEventListener('mousedown', (e) => { if (e.button === 1 && e.target.closest('.tab')) e.preventDefault(); });
  tabsEl.addEventListener('contextmenu', (e) => {
    const tabNode = e.target.closest('.tab');
    const t = tabNode && tabFromEl(tabNode);
    if (!t) return;
    e.preventDefault();
    openTabMenu(t, e.clientX, e.clientY);
  });

  function renderStrip() {
    if (groups.length) pruneGroups();
    const want = [];
    let prevGroup = null;
    tabs.forEach((t, i) => {
      const g = groupOf(t);
      if (g && g !== prevGroup) want.push(chipElFor(g));
      prevGroup = g;
      // A collapsed group shows only its chip (and the tab you're on, if it's in there).
      if (g && g.collapsed && t.id !== activeId) return;
      const next = tabs[i + 1];
      want.push(tabElFor(t, g, !!g && (!next || next.groupId !== g.id)));
    });
    // Forget elements of closed tabs and gone groups.
    if (tabEls.size > tabs.length) tabEls.forEach((el, id) => { if (!tabs.some((t) => t.id === id)) tabEls.delete(id); });
    chipEls.forEach((c, id) => { if (!groups.some((g) => g.id === id)) chipEls.delete(id); });
    // Only touch the strip when the order or the set of elements actually changed.
    const kids = tabsEl.children;
    let same = kids.length === want.length;
    for (let i = 0; same && i < want.length; i++) same = kids[i] === want[i];
    if (!same) tabsEl.replaceChildren(...want);
  }

  // Background updates (page events, ad-block counts) can arrive dozens of times a
  // second; they're folded into one render per frame. Clicks and typing still render
  // straight away, so the UI answers immediately.
  let renderQueued = 0;
  function scheduleRender() {
    if (!renderQueued) renderQueued = requestAnimationFrame(() => { renderQueued = 0; render(); });
  }

  let lastDocTitle = '';
  let prevActiveId = null;
  function render() {
    if (renderQueued) { cancelAnimationFrame(renderQueued); renderQueued = 0; }
    const cur = active();
    // Memory Saver: a tab you go back to comes back to life (wakeTab renders again).
    if (cur && cur.hibernated) return wakeTab(cur);
    // Remember when each tab stopped being the one in front (Memory Saver's clock).
    if (prevActiveId !== activeId) {
      const prev = tabs.find((x) => x.id === prevActiveId);
      if (prev) prev.lastActiveAt = Date.now();
      prevActiveId = activeId;
    }
    renderStrip();

    const t = cur;
    if (!t) return;
    ntp.hidden = !!t.url;
    document.documentElement.classList.toggle('on-ntp', !t.url);
    // A breach message belongs to the tab it was shown for.
    const breach = $('breachCard');
    if (!breach.hidden && breach.dataset.tab !== String(t.id)) breach.hidden = true;
    const showSettings = t.url === SETTINGS_URL;
    if (showSettings && settingsView.hidden) setTimeout(refreshPrivacyInfo, 0);
    settingsView.hidden = !showSettings;
    storeView.hidden = t.url !== EXTENSIONS_URL;
    const showHistory = t.url === HISTORY_URL;
    if (showHistory && historyView.hidden) renderHistory();
    historyView.hidden = !showHistory;
    const showPasswords = t.url === PASSWORDS_URL;
    if (showPasswords) showPasswordManager();
    $('passwordsView').hidden = !showPasswords;
    pwOnRender(t);
    tabs.forEach((x) => x.frame && x.frame.classList.toggle('is-active', x === t && !!x.url && !isInternal(x.url)));
    if (document.activeElement !== addressInput) {
      const shown = shownUrl(t.url);
      if (addressInput.value !== shown) addressInput.value = shown;
    }
    backBtn.disabled = t.index <= 0;
    fwdBtn.disabled = t.index >= t.history.length - 1;
    const docTitle = t.url ? t.title : 'New Tab';
    if (docTitle !== lastDocTitle) { lastDocTitle = docTitle; document.title = docTitle; }
    setLoadbar(t.loading);
    markSite(t);
    renderReport();
    extOnRender(t);
    if (tabCardId) showTabCard(tabCardId);
    renderBookmarkGroups();
    if (!settingsView.hidden) renderMemoryStatus();
    if (gkReady) gkOnRender(t);
    if (kbReady) kbOnRender(t);
  }

  // What the address bar shows while you're not typing in it.
  // "Minimal URL" (Settings > Appearance) shows just the site's name.
  function shownUrl(real) {
    if (settings.minimalUrl && /^https?:/i.test(real || '') && !isExtPage(real)) return hostOf(real);
    return displayUrl(real);
  }

  // The loading bar along the top of the page, or inside the address bar
  // ("Show loading progress in the address bar"). Both are kept in step; CSS shows one.
  let loadbarTimer;
  const addrProgress = $('addrProgress');
  function setLoadbar(loading) {
    clearTimeout(loadbarTimer);
    const bars = [[loadbar, 'loadbar'], [addrProgress, 'address__progress']];
    if (loading) {
      if (!loadbar.classList.contains('is-loading')) {
        bars.forEach(([el, base]) => { el.className = base;  el.className = base + ' is-loading'; });
      }
    } else if (loadbar.classList.contains('is-loading')) {
      bars.forEach(([el, base]) => { el.className = base + ' is-done'; });
      loadbarTimer = setTimeout(() => bars.forEach(([el, base]) => { el.className = base; }), 600);
    }
  }

  function newTab(url) {
    const t = { id: nextId++, url: '', title: 'New Tab', icon: null, history: [''], index: 0, frame: null, loading: false, expect: false, blocked: 0, blockedBy: {}, lastActiveAt: Date.now() };
    tabs.push(t);
    activeId = t.id;
    if (typeof cwsEmitAll === 'function') cwsEmitAll('tabs.onCreated', [tabInfo(t)]);
    if (url) navigate(t, url);
    else { render(); searchInput.value = ''; searchInput.focus(); }
    return t;
  }

  function activate(id) {
    activeId = id;
    const cur = tabs.find((t) => t.id === id);
    // A throttled background tab runs at full speed again the moment you open it.
    try { if (cur && cur.frame && cur.frame.contentWindow) cur.frame.contentWindow.__pdBg = false; } catch (e) {}
    const g = groupOf(cur);
    if (g) g.collapsed = false;
    render();
    cwsEmitAll('tabs.onActivated', [{ tabId: id, windowId: 1 }]);
  }

  function closeTab(id) {
    const i = tabs.findIndex((t) => t.id === id);
    if (i === -1) return;
    const [t] = tabs.splice(i, 1);
    if (gkReady) gkRememberClosed(t, i);
    if (t.frame) t.frame.remove();
    extOnTabClose(t);
    if (!tabs.length) return newTab();
    if (id === activeId) activeId = tabs[Math.max(0, i - 1)].id;
    render();
  }

  // ---------- Loading pages ----------
  // Pages are allowed to try to navigate the whole window (redirect pages, frame
  // busters). The Navigation API lets us catch that below and load it in the tab
  // instead. Browsers without it keep the stricter sandbox.
  const CAN_GUARD = 'navigation' in window;
  const SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox ' +
    'allow-modals allow-downloads allow-pointer-lock allow-presentation allow-storage-access-by-user-activation' +
    (CAN_GUARD ? ' allow-top-navigation' : '');

  if (CAN_GUARD) {
    navigation.addEventListener('navigate', (e) => {
      if (!e.cancelable || e.hashChange || e.destination.sameDocument) return;
      // The browser's own reloads and pages (the start page, /__pd/...) always go through.
      if (e.navigationType === 'reload') return;
      // Downloads (Save Page As, screenshots, saved images) aren't page loads.
      if (e.downloadRequest != null || /^(?:blob|data):/i.test(e.destination.url)) return;
      try {
        const own = new URL(e.destination.url);
        if (own.origin === location.origin && (own.pathname === '/' || own.pathname.startsWith('/__pd/'))) return;
      } catch (err) {}
      e.preventDefault();
      const tab = active();
      if (!tab) return;
      let real = null;
      try {
        const d = new URL(e.destination.url);
        if (d.origin === location.origin) {
          real = fromProxy(d.pathname + d.search + d.hash);
          // A page showing its real path (e.g. /watch?v=...) tried to become the top window.
          if (!real && tab.url && d.pathname !== '/') real = new URL(d.pathname + d.search + d.hash, tab.url).href;
        } else if (/^https?:$/.test(d.protocol)) {
          real = d.href;
        }
      } catch (err) {}
      if (real && real !== tab.url) navigate(tab, real);
    });
  }

  // tab.docs[i]: the address history entry i's document was loaded from (it can
  // differ from tab.history[i] when the page changed its own address with
  // replaceState), or null for entries a page added itself with pushState.
  function navigate(tab, real) {
    if (gkReady) real = gkCleanIfOn(real);
    tab.history = tab.history.slice(0, tab.index + 1);
    tab.docs = (tab.docs || []).slice(0, tab.index + 1);
    tab.history.push(real);
    tab.index = tab.history.length - 1;
    show(tab, real);
  }

  // Back/Forward: like a browser, reuse the copy of the page you already had (the
  // server keeps one for a while) instead of downloading it again. A one-time
  // marker the server and the page's the browser script remove again.
  function withHistMark(src) {
    const i = src.indexOf('#');
    const path = i === -1 ? src : src.slice(0, i);
    return path + (path.includes('?') ? '&' : '?') + '__pd_hist=1' + (i === -1 ? '' : src.slice(i));
  }

  function show(tab, real, fromHistory) {
    tab.url = real;
    const seq = tab.navSeq = (tab.navSeq || 0) + 1;
    tab.histEntry = null; // a new page gets its own History entry
    if (!real || isInternal(real)) {
      // The start page and built-in pages are drawn by the browser itself.
      if (tab.frame) { tab.frame.remove(); tab.frame = null; }
      tab.title = INTERNAL_TITLES[real] || 'New Tab';
      tab.icon = null;
      tab.loading = false;
      resetBlocked(tab);
      render();
      return;
    }
    tab.loading = true;
    tab.expect = true;
    // Not while you're opening pages (see startBackgroundLater). (try: a tab restored while
    // this script is still starting up runs before deferredBg exists.)
    try { if (deferredBg.size) releaseWhenIdle(); } catch (e) {}
    tab.title = hostOf(real);
    resetBlocked(tab);
    cwsEmitAll('tabs.onUpdated', [tab.id, { status: 'loading', url: real }, tabInfo(tab)]);
    // Files from your device never touch the proxy.
    if (isFileUrl(real)) return void showLocal(tab, real, seq);
    // Extension pages (options etc.) are the browser's own; everything else goes through the proxy.
    if (isExtPage(real)) return loadFrame(tab, real);
    if (!e2eOn()) {
      if (!fromHistory) return loadFrame(tab, toProxy(real));
      // The document this entry was loaded from (its own scripts then change the
      // address again, as they did the first time).
      const doc = tab.docs && tab.docs[tab.index];
      const hash = real.indexOf('#') === -1 ? '' : real.slice(real.indexOf('#'));
      return loadFrame(tab, withHistMark(toProxy(doc ? doc + hash : real)));
    }
    // End-to-end encryption: the address is encrypted first (async), so the tab
    // may have moved on by the time it's ready.
    render();
    frameSrc(real).then((src) => {
      if (tab.navSeq === seq && tabs.includes(tab)) loadFrame(tab, src);
    }, () => {
      if (tab.navSeq !== seq) return;
      tab.loading = false;
      showToast("Couldn't encrypt this address, so it wasn't opened");
      render();
    });
  }

  function loadFrame(tab, src) {
    // A local file's frame is sandboxed differently; websites get a fresh one.
    if (tab.frame && tab.frame.dataset.local === '1') { tab.frame.remove(); tab.frame = null; }
    if (tab.frame) {
      try { tab.frame.contentWindow.location.replace(src); } catch (e) { tab.frame.src = src; }
    } else {
      const f = document.createElement('iframe');
      f.className = 'frame';
      f.setAttribute('sandbox', SANDBOX);
      f.setAttribute('allow', 'fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture' +
        (('')));
      f.src = src;
      f.addEventListener('load', () => onFrameLoad(tab));
      tab.frame = f;
      viewport.appendChild(f);
    }
    render();
  }

  // Proxied pages show their real path in their own address, and expose the full real URL.
  function frameUrl(tab) {
    try {
      const w = tab.frame.contentWindow;
      if (w.location.pathname.startsWith('/__pd/ext/')) return w.location.href;
      if (typeof w.__pdRealUrl === 'function') return w.__pdRealUrl();
      return fromProxy(w.location.pathname + w.location.search + w.location.hash);
    } catch (e) { return null; }
  }

  // Tells the server which site is in front, for requests that slip past rewriting.
  let lastMarked = '';
  function markSite(tab) {
    if (!tab || !tab.url || isInternal(tab.url) || isExtPage(tab.url) || isFileUrl(tab.url)) return;
    try {
      const origin = new URL(tab.url).origin;
      if (origin === lastMarked) return; // burnAll() resets this, as it clears cookies

      lastMarked = origin;
      document.cookie = '__pd_last=' + encodeURIComponent(origin) + '; path=/; samesite=lax';
    } catch (e) {}
  }

  function syncMeta(tab) {
    try {
      const doc = tab.frame.contentDocument;
      tab.title = (doc.title || '').trim() || hostOf(tab.url);
      const link = doc.querySelector('link[rel~="icon" i]');
      tab.icon = link ? link.href : toProxy(new URL('/favicon.ico', tab.url).href);
    } catch (e) {}
  }

  function recordUrl(tab, real, replace) {
    if (tab.expect || replace) tab.history[tab.index] = real;
    else if (real !== tab.history[tab.index]) {
      tab.history = tab.history.slice(0, tab.index + 1);
      tab.docs = (tab.docs || []).slice(0, tab.index + 1);
      tab.history.push(real);
      tab.index++;
      tab.docs[tab.index] = null; // onFrameLoad fills it in when a document was loaded
    }
    tab.expect = false;
    tab.url = real;
  }

  // The first word from a newly loaded document (often long before its load event,
  // which waits for every image): note which address it was loaded from for the
  // current history entry, so Back/Forward can ask for exactly that page again.
  // Not when that word is a pushState: the new entry has no document of its own.
  function noteDoc(tab, win, pushed) {
    let id, url;
    try { id = win.__pdDocId; url = win.__pdDocUrl; } catch (e) { return; }
    if (!id || typeof url !== 'string' || id === tab.docId) return;
    tab.docId = id;
    if (!pushed) (tab.docs || (tab.docs = []))[tab.index] = url;
  }

  function onFrameLoad(tab) {
    if (!tab.frame) return;
    if (deferredBg.size) releaseWhenIdle(); // a page is in: extensions start once you pause
    // A file from your device ("Local files"): its title and icon are set already.
    if (tab.frame.dataset.local === '1') {
      localFrameLoaded(tab);
      applyPageLook(tab);
      return render();
    }
    const real = frameUrl(tab);
    tab.loading = false;
    applyPageLook(tab);
    if (real) recordUrl(tab, real, false);
    if (real) noteDoc(tab, tab.frame.contentWindow, false);
    syncMeta(tab);
    if (real) noteHistory(tab, false);
    if (real) checkBreach(tab);
    render();
    extOnFrameLoad(tab);
  }

  // Called by the script injected into proxied pages.
  window.__pdFrameEvent = (win, type, data) => {
    const tab = tabs.find((t) => t.frame && t.frame.contentWindow === win);
    if (!tab) return;
    applyPageLook(tab);
    if (type === 'loading') {
      tab.loading = true;
      tab.histEntry = null;
      resetBlocked(tab);
    } else if (type === 'adblock') {
      addBlocked(tab, data.domain, data.n || 1);
    } else if (type === 'nav') {
      const real = frameUrl(tab);
      const moved = real && real !== tab.url;
      // A page that just loaded because of a link clicked inside the tab (not a load
      // the tab UI started) often starts with a replaceState. That's a new page, so
      // it gets its own history entry instead of overwriting the page before it.
      let newDoc = false;
      try { newDoc = !!win.__pdDocId && win.__pdDocId !== tab.docId; } catch (e) {}
      const replace = data.replace && !(newDoc && !tab.expect);
      if (moved) recordUrl(tab, real, replace);
      noteDoc(tab, win, moved && !data.replace);
      syncMeta(tab);
      if (moved) noteHistory(tab, data.replace);
    } else if (type === 'title') {
      syncMeta(tab);
      noteHistory(tab, true);
    }
    scheduleRender();
  };
  // Gecko: pop-up blocking, and links open next to the tab they came from (like Firefox).
  window.__pdOpenTab = (real) => { newTab(real); };
  // The server forgot our encryption key (it restarted, or the key sat unused for a
  // day): make a new one and load the page again. Only once, so it can't loop.
  window.__pdE2eExpired = (win) => {
    const tab = tabs.find((t) => t.frame && t.frame.contentWindow === win);
    if (!tab || !tab.url) return;
    e2eReset();
    if (Date.now() - (tab.e2eRetry || 0) < 10000) {
      tab.loading = false;
      showToast("Couldn't reconnect securely. Try reloading the page.");
      return render();
    }
    tab.e2eRetry = Date.now();
    show(tab, tab.url);
  };

  function go(query) {
    const real = toUrl(query);
    if (real === null) return;
    if (isFileUrl(real)) localTyped = real; // asks you to pick it if it isn't open here
    navigate(active(), real);
    addressInput.blur();
    searchInput.blur();
  }

  function burnAll() {
    tabs.forEach((t) => t.frame && t.frame.remove());
    tabs = [];
    groups = [];
    lastMarked = '';
    // Burning clears every cookie, including the ones that tell the server your
    // settings, so put those back afterwards.
    const restore = () => { ensureSid(); syncPrivacyCookies(); applyExtensions(); };
    fetch('/__pd/burn', { method: 'POST' }).then(restore, restore);
    const page = ntp;
    page.classList.remove('burn');
    page.classList.add('burn');
    clearHistory();
    e2eReset();
    localFiles.forEach(localRevoke);
    localFiles.clear();
    localPrune(true);
    newTab();
    showToast('🔥 Tabs, cookies, history and AI chats burned');
  }

  // ---------- Ad blocking (uBlock Origin) ----------
  // While uBlock Origin is on, the server blocks ads/trackers using its filter lists and
  // keeps a tally per browser (the __pd_sid cookie). We collect it every couple of
  // seconds, count it per tab (shown on uBlock Origin's toolbar button), and keep an
  // all-time total in localStorage.
  const fmt = (n) => n.toLocaleString();

  function cookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  }
  function setCookie(name, value) {
    document.cookie = name + '=' + encodeURIComponent(value) + '; path=/; max-age=31536000; samesite=lax';
  }
  function ensureSid() {
    if (!cookie('__pd_sid')) {
      const id = (crypto.randomUUID && crypto.randomUUID()) || String(Math.random()).slice(2) + Date.now();
      setCookie('__pd_sid', id);
    }
  }
  ensureSid();
  // Left over from the old built-in blocker, which uBlock Origin replaced.
  if (cookie('__pd_guard')) document.cookie = '__pd_guard=; path=/; max-age=0';
  // Sites uBlock Origin's power button turned blocking off for (read by the server).
  const allowList = () => cookie('__pd_allow').split(',').filter(Boolean);

  // All-time stats: { total, domains: { domain: n } }
  let stats = load('pd-adblock', { total: 0, domains: {} });

  function resetBlocked(tab) { tab.blocked = 0; tab.blockedBy = {}; tab.allowedBy = {}; tab.changedAt = Date.now(); }

  // A busy page blocks hundreds of requests; write the tally out once things settle
  // instead of re-saving all of it for every single one.
  let statsTimer = 0;
  let statsVersion = 0;
  function saveStats() {
    statsVersion++;
    if (statsTimer) return;
    statsTimer = setTimeout(() => {
      statsTimer = 0;
      const oldest = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
      if (stats.days) Object.keys(stats.days).forEach((d) => { if (d < oldest) delete stats.days[d]; });
      const keys = Object.keys(stats.domains);
      if (keys.length > 200) {
        keys.sort((a, b) => stats.domains[b] - stats.domains[a]).slice(150).forEach((k) => delete stats.domains[k]);
      }
      save('pd-adblock', stats);
    }, 1000);
  }
  // Don't lose the last second of counts when the page closes.
  addEventListener('pagehide', () => { if (statsTimer) { clearTimeout(statsTimer); statsTimer = 0; save('pd-adblock', stats); } });

  function addAllowed(tab, domain, n) {
    stats.allowed = (stats.allowed || 0) + n;
    saveStats();
    if (!tab) return;
    if (!tab.allowedBy) tab.allowedBy = {};
    tab.allowedBy[domain] = (tab.allowedBy[domain] || 0) + n;
    tab.changedAt = Date.now();
  }

  function addBlocked(tab, domain, n) {
    if (tab) {
      tab.blocked += n;
      tab.blockedBy[domain] = (tab.blockedBy[domain] || 0) + n;
      tab.changedAt = Date.now();
    }
    stats.total += n;
    stats.domains[domain] = (stats.domains[domain] || 0) + n;
    // Per-day counts, for "trackers blocked over the last month" in Settings.
    if (!stats.days || typeof stats.days !== 'object') stats.days = {};
    const today = new Date().toISOString().slice(0, 10);
    stats.days[today] = (stats.days[today] || 0) + n;
    saveStats();
  }

  function listInto(ul, counts, max) {
    ul.innerHTML = '';
    Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, max).forEach(([domain, n]) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = domain.replace(/^www\./, '');
      const count = document.createElement('span');
      count.textContent = fmt(n);
      li.append(name, count);
      ul.appendChild(li);
    });
  }

  let reportVersion = -1;
  function renderReport() {
    if (reportVersion === statsVersion) return; // nothing new since last time
    reportVersion = statsVersion;
    $('blockedCount').textContent = fmt(stats.total);
    $('reportEmpty').hidden = stats.total > 0;
    listInto($('topBlocked'), stats.domains, 5);
  }

  async function pollBlocked() {
    // The 🔥 button clears cookies, and the browser can finish that after we've made a
    // new ID, so make sure there always is one.
    ensureSid();
    if (document.hidden) return;
    // Nothing to count while every tab is a built-in page (New Tab, Settings...) or a
    // local file: don't ask the server every 1.5 s. Counts wait there until a site is open.
    if (!tabs.some((x) => x.url && !isInternal(x.url) && !isFileUrl(x.url))) return;
    let list;
    try { list = await (await fetch('/__pd/blocked', { cache: 'no-store' })).json(); } catch (e) { return; }
    if (!list.length) return;
    const t = active();
    list.forEach(({ page, domain, n, allowed }) => {
      // Give it to the tab showing that site (ads inside ad frames go to the active tab).
      const tab = (t && t.url && hostOf(t.url) === page.replace(/^www\./, '') ? t : null) ||
        tabs.find((x) => x.url && hostOf(x.url) === page.replace(/^www\./, '')) || (t && t.url && !isInternal(t.url) ? t : null);
      if (allowed) addAllowed(tab, domain, n); else addBlocked(tab, domain, n);
    });
    scheduleRender();
  }
  setInterval(pollBlocked, 1500);
  document.addEventListener('visibilitychange', pollBlocked);

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Search suggestions (search engine autocomplete + your history) ----------
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const HISTORY_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.5H8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 8v4.2l2.8 1.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function attachSuggest(input) {
    const list = document.createElement('ul');
    list.className = 'suggest';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    input.parentElement.appendChild(list);
    input.setAttribute('aria-autocomplete', 'list');

    let items = [];
    let sel = -1;
    let typed = '';
    let timer;
    let preloadTimer;
    let ctrl;

    const close = () => { list.hidden = true; items = []; sel = -1; };

    // An item is { text } (a search) or { text, url } (a page from your history). Gecko adds
    // open tabs ({ tabId }: Switch to Tab), bookmarks, and @tabs/@bookmarks/@history chips.
    const fill = (it) => it.chip ? it.fill : it.url ? displayUrl(it.url) : it.text;
    const gkHere = () => false;
    function choose(it) {
      if (it.chip) { input.value = it.fill; input.dispatchEvent(new Event('input')); input.focus(); return; }
      input.value = fill(it);
      close();
      if (it.tabId) { if (tabs.some((x) => x.id === it.tabId)) activate(it.tabId); addressInput.blur(); return; }
      if (it.url) { navigate(active(), it.url); addressInput.blur(); searchInput.blur(); }
      else go(it.text);
    }

    function draw() {
      list.innerHTML = '';
      items.forEach((it, i) => {
        const s = it.text;
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(i === sel));
        if (i === sel) li.className = 'is-sel';
        li.innerHTML = it.chip ? (it.icon === 'history' ? HISTORY_ICON : GKE[it.icon]) : it.tabId ? GKE.tab : it.bookmark ? GKE.star : it.url ? HISTORY_ICON : SEARCH_ICON;
        const text = document.createElement('span');
        // Like DuckDuckGo: what you typed stays normal, the rest is bold.
        const t = typed.trim();
        if (!it.url && !it.chip && t && s.toLowerCase().startsWith(t.toLowerCase())) {
          text.append(s.slice(0, t.length));
          const b = document.createElement('b');
          b.textContent = s.slice(t.length);
          text.append(b);
        } else {
          text.textContent = s;
        }
        li.appendChild(text);
        if (it.url || it.chip) {
          const where = document.createElement('span');
          where.className = 'suggest__url' + (it.tabId ? ' suggest__switch' : '');
          where.textContent = it.chip ? it.desc : it.tabId ? 'Switch to Tab' : hostOf(it.url);
          li.appendChild(where);
        }
        if (!it.chip && !it.tabId) li.addEventListener('pointerenter', () => preload(it.url || toUrlQuiet(s)));
        li.addEventListener('mousedown', (e) => {
          e.preventDefault();
          choose(it);
        });
        list.appendChild(li);
      });
      list.hidden = !items.length;
    }

    // Pages from your history whose title or address matches what you typed.
    function historyMatches(q) {
      if (!settings.suggestHistory) return [];
      const ql = q.toLowerCase();
      const seen = new Set();
      const out = [];
      for (const h of historyItems) {
        if (out.length >= 3) break;
        const query = searchQueryOf(h.url);
        const label = query ? query.query : (h.title || hostOf(h.url));
        const hay = (label + ' ' + (query ? '' : h.url)).toLowerCase();
        if (!hay.includes(ql) || seen.has(h.url)) continue;
        seen.add(h.url);
        out.push({ text: label, url: h.url });
      }
      return out;
    }

    input.addEventListener('input', () => {
      typed = input.value;
      sel = -1;
      clearTimeout(timer);
      clearTimeout(preloadTimer);
      if (ctrl) ctrl.abort();
      const q = typed.trim();
      // Preload pages: once typing pauses, start on what Enter would open.
      const special = gkHere() && q ? gkSuggestItems(q) : null;
      if (q && !special) preloadTimer = setTimeout(() => preload(toUrlQuiet(q)), 350);
      if (!q || /^(https?|browser):\/\//i.test(q)) return close();
      if (special) { items = special; draw(); return; }
      const local = (gkHere() ? gkTabItems(q.toLowerCase(), 2) : []).concat(historyMatches(q));
      items = local;
      draw();
      const engine = currentEngine();
      if (!settings.suggestions || !engine.suggest) return;
      timer = setTimeout(async () => {
        ctrl = new AbortController();
        try {
          const real = fillEngine(engine.suggest, q);
          // With end-to-end encryption on, what you type is encrypted too.
          const url = e2eOn() ? await e2eUrl(real) : toProxy(real);
          const r = await fetch(url, { signal: ctrl.signal });
          const data = await r.json();
          if (input.value.trim() !== q || document.activeElement !== input) return;
          // Most engines answer in the OpenSearch shape [query, [suggestions…]].
          const raw = Array.isArray(data) ? data[1] : (data && (data.suggestions || data.results));
          const remote = (Array.isArray(raw) ? raw : [])
            .map((s) => typeof s === 'string' ? s : s && (s.phrase || s.q || s.text))
            .filter((s) => typeof s === 'string' && s)
            .slice(0, 8 - local.length)
            .map((text) => ({ text }));
          items = local.concat(remote);
          draw();
        } catch (e) {}
      }, 90);
    });

    input.addEventListener('keydown', (e) => {
      // Gecko: Enter on an open tab switches to it; in @tabs/@bookmarks/@history it opens the first match.
      if (e.key === 'Enter' && gkHere()) {
        const v = input.value.trim();
        const mode = !!gkAddressMode(v) || v === '@';
        const it = !list.hidden && sel >= 0 ? items[sel] : mode && !list.hidden ? items[0] : null;
        if (it && (it.tabId || it.chip || mode)) { e.preventDefault(); choose(it); return; }
        if (mode) { e.preventDefault(); return; }
      }
      if (list.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = items.length;
        if (e.key === 'ArrowDown') sel = sel + 1 >= n ? -1 : sel + 1;
        else sel = sel - 1 < -1 ? n - 1 : sel - 1;
        input.value = sel === -1 ? typed : fill(items[sel]);
        if (sel !== -1) preload(items[sel].url || toUrlQuiet(items[sel].text));
        draw();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        input.value = typed;
        close();
      }
    });
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.form.addEventListener('submit', () => { clearTimeout(timer); if (ctrl) ctrl.abort(); close(); });
  }

  // Clicking into a search box means a search is likely: have the server open its
  // connections to DuckDuckGo now, so the results come back faster.
  let lastWarm = 0;
  function warmSearch() {
    if (Date.now() - lastWarm < 20000) return;
    lastWarm = Date.now();
    fetch('/__pd/warm', { method: 'POST', keepalive: true }).catch(() => {});
  }
  addressInput.addEventListener('focus', warmSearch);
  searchInput.addEventListener('focus', warmSearch);
  warmSearch();

  attachSuggest(addressInput);
  attachSuggest(searchInput);

  // ---------- Toolbar ----------
  $('addressForm').addEventListener('submit', (e) => { e.preventDefault(); go(addressInput.value); });
  $('searchForm').addEventListener('submit', (e) => { e.preventDefault(); go(searchInput.value); });
  addressInput.addEventListener('focus', () => {
    const t = active();
    if (t && settings.minimalUrl && addressInput.value === shownUrl(t.url)) addressInput.value = displayUrl(t.url);
    addressInput.select();
  });
  addressInput.addEventListener('blur', () => { const t = active(); if (t) addressInput.value = shownUrl(t.url); });

  $('newTab').addEventListener('click', () => newTab());
  $('fireBtn').addEventListener('click', burnAll);
  $('homeBtn').addEventListener('click', () => {
    const t = active();
    const home = gkReady ? ((kbHomeTarget())) : '';
    if (t.url !== home) navigate(t, home);
  });
  backBtn.addEventListener('click', () => {
    const t = active();
    if (t.index > 0) { t.index--; show(t, t.history[t.index], true); }
  });
  fwdBtn.addEventListener('click', () => {
    const t = active();
    if (t.index < t.history.length - 1) { t.index++; show(t, t.history[t.index], true); }
  });
  $('reloadBtn').addEventListener('click', () => {
    const t = active();
    if (!t.url || !t.frame) return;
    if (isFileUrl(t.url)) return show(t, t.url);
    t.loading = true;
    t.expect = true;
    const frame = t.frame;
    frameSrc(t.url).then((src) => {
      if (t.frame === frame) frame.contentWindow.location.replace(src);
    }, () => { t.loading = false; showToast("Couldn't encrypt this address, so it wasn't reloaded"); render(); });
    render();
  });

  // ---------- Menu ----------
  // Gecko has its own (the Gecko menu below); The browser open theirs
  // from "Main menu" in the The browser section further down.
  const menuBtn = $('menuBtn');
  function closeMenu() {
    if (kbMenuPanel) gkCtxClose();
    menuBtn.setAttribute('aria-expanded', 'false');
  }
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    kbToggleMenu();
  });
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

  const IS_PRIVATE = /[?&]private=1(?:&|$)/.test(location.search);
  if (IS_PRIVATE) document.documentElement.classList.add('gk-private');
  const ZOOM_STEPS = [30, 50, 67, 80, 90, 100, 110, 120, 133, 150, 170, 200, 240, 300];
  const gkSaved = []; // pages saved with "Save Page As..." in this window: { name, href }

  const CHEV = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const EXT = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M12 9.5V13a.5.5 0 0 1-.5.5h-8A.5.5 0 0 1 3 13V5a.5.5 0 0 1 .5-.5H7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const BACK = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // One row: [action, label, shortcut or '>' (sub-page) or '^' (opens outside), options]
  const item = (act, label, end, opt = {}) =>
    `<button type="button" class="gk-item${opt.bold ? ' gk-item--bold' : ''}" role="menuitem" data-gk="${act}"${opt.disabled ? ' disabled' : ''}${opt.arg != null ? ` data-arg="${esc(opt.arg)}"` : ''}>` +
    (opt.icon || '') + `<span class="gk-item__label">${esc(label)}</span>` +
    (end === '>' ? `<span class="gk-item__end">${CHEV}</span>` : end === '^' ? `<span class="gk-item__end">${EXT}</span>` : end ? `<span class="gk-item__key">${esc(end)}</span>` : '') +
    '</button>';
  const sep = '<div class="gk-sep" role="separator"></div>';
  const head = (title) => `<div class="gk-head"><button type="button" class="gk-icon-btn" data-gk="back" aria-label="Back">${BACK}</button><span class="gk-head__title">${esc(title)}</span><span class="gk-icon-btn" aria-hidden="true"></span></div>` + sep;

  function pageTab() {
    const t = active();
    return t && t.url && !isInternal(t.url) && !isExtPage(t.url) && t.frame ? t : null;
  }

  function setZoom(t, z) {
    if (!t) return;
    t.zoom = z;
    applyPageLook(t);
  }

  function savePage() {
    const t = pageTab();
    if (!t) return;
    const local = isFileUrl(t.url) && localEntry(t.url);
    if (local) return downloadHref(URL.createObjectURL(local.file), local.name);
    try {
      const doc = t.frame.contentWindow.document;
      const html = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
      const name = ((t.title || hostOf(t.url)).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'page') + '.html';
      const href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      gkSaved.unshift({ name, href });
      downloadHref(href, name);
    } catch (e) { showToast("Couldn't save this page"); }
  }
  function downloadHref(href, name) {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function printPage() {
    const t = pageTab();
    if (t) { try { t.frame.contentWindow.focus(); t.frame.contentWindow.print(); } catch (e) { showToast("Couldn't print this page"); } }
  }

  // ----- Find in Page -----
  const findBar = document.createElement('div');
  findBar.className = 'gk-find';
  findBar.hidden = true;
  findBar.setAttribute('data-brand-keep', '');
  findBar.innerHTML =
    '<input type="search" class="gk-find__input" placeholder="Find in page" aria-label="Find in page">' +
    '<button type="button" class="gk-icon-btn" data-find="prev" aria-label="Previous match"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 10 4.5-4.5 4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
    '<button type="button" class="gk-icon-btn" data-find="next" aria-label="Next match"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
    '<label class="gk-find__opt"><input type="checkbox" data-find="case"> Match Case</label>' +
    '<span class="gk-find__status" aria-live="polite"></span>' +
    '<button type="button" class="gk-icon-btn gk-find__close" data-find="close" aria-label="Close find bar">✕</button>';
  viewport.appendChild(findBar);
  const findInput = findBar.querySelector('.gk-find__input');
  const findStatus = findBar.querySelector('.gk-find__status');
  function openFind() {
    if (!pageTab()) return;
    findBar.hidden = false;
    findInput.focus();
    findInput.select();
  }
  function closeFind() {
    findBar.hidden = true;
    findStatus.textContent = '';
  }
  function findNext(back) {
    const t = pageTab();
    const q = findInput.value;
    if (!t || !q) { findStatus.textContent = ''; return; }
    const matchCase = findBar.querySelector('[data-find="case"]').checked;
    let found = false;
    try {
      const w = t.frame.contentWindow;
      found = w.find(q, matchCase, !!back, true, false, false, false);
    } catch (e) {}
    findStatus.textContent = found ? '' : 'Phrase not found';
    findBar.classList.toggle('is-missing', !found);
    findInput.focus();
  }
  findInput.addEventListener('input', () => {
    const t = pageTab();
    try { t && t.frame.contentWindow.getSelection().removeAllRanges(); } catch (e) {}
    findNext(false);
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); findNext(e.shiftKey); }
    if (e.key === 'Escape') { e.stopPropagation(); closeFind(); }
  });
  findBar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-find]');
    if (!b) return;
    if (b.dataset.find === 'prev') findNext(true);
    if (b.dataset.find === 'next') findNext(false);
    if (b.dataset.find === 'close') closeFind();
  });

  // ----- Developer tools (☰ > Developer tools, F12) -----
  // A small docked panel, not the OS browser's own DevTools (a page can't open those):
  // a JS console that runs in the page's own window, and a click-to-inspect element viewer.
  const devtools = document.createElement('div');
  devtools.className = 'gk-devtools';
  devtools.hidden = true;
  devtools.setAttribute('data-brand-keep', '');
  devtools.innerHTML =
    '<div class="gk-devtools__bar">' +
      '<button type="button" class="gk-devtools__tab is-active" data-dt-tab="console">Console</button>' +
      '<button type="button" class="gk-devtools__tab" data-dt-tab="elements">Elements</button>' +
      '<span class="gk-devtools__spacer"></span>' +
      '<button type="button" class="gk-icon-btn gk-devtools__close" data-dt="close" aria-label="Close developer tools">✕</button>' +
    '</div>' +
    '<div class="gk-devtools__body">' +
      '<div class="gk-devtools__pane is-active" data-dt-pane="console">' +
        '<div class="gk-dt-console__log" aria-live="polite"></div>' +
        '<div class="gk-dt-console__input-row"><input type="text" class="gk-dt-console__input" placeholder="Run JavaScript on this page…" spellcheck="false" autocomplete="off"></div>' +
      '</div>' +
      '<div class="gk-devtools__pane" data-dt-pane="elements">' +
        '<div class="gk-dt-elements__toolbar"><button type="button" class="gk-icon-btn gk-dt-elements__pick" data-dt="pick" aria-label="Inspect element">⌖ Inspect element</button><span class="gk-dt-elements__hint">Click an element on the page</span></div>' +
        '<div class="gk-dt-elements__body" data-dt="elbody">Click “Inspect element”, then click anything on the page.</div>' +
      '</div>' +
    '</div>';
  viewport.appendChild(devtools);
  const dtLog = devtools.querySelector('.gk-dt-console__log');
  const dtInput = devtools.querySelector('.gk-dt-console__input');
  const dtElBody = devtools.querySelector('[data-dt="elbody"]');
  const dtPickBtn = devtools.querySelector('.gk-dt-elements__pick');
  let dtPicking = false, dtPickWin = null, dtOverlay = null;

  function dtActiveWin() {
    const t = pageTab();
    try { return (t && t.frame && t.frame.contentWindow) || null; } catch (e) { return null; }
  }
  function dtFormat(v) {
    try {
      if (typeof v === 'string') return v;
      if (v === undefined) return 'undefined';
      if (v instanceof Error) return v.stack || (v.name + ': ' + v.message);
      if (v && v.nodeType === 1) return '<' + v.tagName.toLowerCase() + (v.id ? '#' + v.id : '') + '>';
      return JSON.stringify(v, null, 2);
    } catch (e) { try { return String(v); } catch (e2) { return '[unserializable value]'; } }
  }
  function dtAppend(cls, text) {
    const row = document.createElement('div');
    row.className = 'gk-dt-console__entry' + (cls ? ' ' + cls : '');
    row.textContent = text;
    dtLog.appendChild(row);
    dtLog.scrollTop = dtLog.scrollHeight;
  }
  // Mirrors the page's own console.log/warn/error and uncaught errors into the panel,
  // so this behaves like a real console and not just a one-shot eval box.
  function dtHookConsole(win) {
    if (!win || win.__gkDtHooked) return;
    try {
      win.__gkDtHooked = true;
      ['log', 'warn', 'error', 'info', 'debug'].forEach((m) => {
        const orig = win.console[m] ? win.console[m].bind(win.console) : () => {};
        win.console[m] = (...args) => { orig(...args); dtAppend(m === 'error' ? 'is-error' : m === 'warn' ? 'is-warn' : '', args.map(dtFormat).join(' ')); };
      });
      win.addEventListener('error', (e) => {
        dtAppend('is-error', (e.message || 'Script error') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
      });
      win.addEventListener('unhandledrejection', (e) => dtAppend('is-error', 'Uncaught (in promise) ' + dtFormat(e.reason)));
    } catch (e) {}
  }
  function dtRun(code) {
    dtAppend('is-cmd', code);
    const win = dtActiveWin();
    if (!win) { dtAppend('is-error', "Can't reach this page"); return; }
    dtHookConsole(win);
    try { dtAppend('is-result', dtFormat(win.eval(code))); } catch (e) { dtAppend('is-error', dtFormat(e)); }
  }
  dtInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !dtInput.value.trim()) return;
    e.preventDefault();
    const code = dtInput.value;
    dtInput.value = '';
    dtRun(code);
  });
  function dtMove(e) {
    if (!dtPickWin) return;
    if (!dtOverlay) {
      // Injected into the SITE's own document, which never loads browser.css, so this
      // has to be self-contained inline style rather than a class name.
      dtOverlay = dtPickWin.document.createElement('div');
      dtOverlay.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' +
        'background:rgba(78,154,255,.25);outline:1px solid rgba(78,154,255,.9);box-sizing:border-box;';
      dtPickWin.document.documentElement.appendChild(dtOverlay);
    }
    const r = e.target.getBoundingClientRect();
    dtOverlay.style.left = r.left + 'px';
    dtOverlay.style.top = r.top + 'px';
    dtOverlay.style.width = r.width + 'px';
    dtOverlay.style.height = r.height + 'px';
  }
  function dtPick(e) {
    e.preventDefault();
    e.stopPropagation();
    const el = e.target;
    const attrs = Array.from(el.attributes || []).map((a) => a.name + '="' + a.value + '"').join(' ');
    const r = el.getBoundingClientRect();
    dtElBody.textContent =
      '<' + el.tagName.toLowerCase() + (attrs ? ' ' + attrs : '') + '>\n\n' +
      'Size: ' + Math.round(r.width) + '×' + Math.round(r.height) + '\n' +
      'Text: ' + (el.textContent || '').trim().slice(0, 300);
    dtStopPicking();
  }
  function dtStartPicking() {
    const win = dtActiveWin();
    if (!win) return;
    dtHookConsole(win);
    dtPicking = true;
    dtPickWin = win;
    dtPickBtn.classList.add('is-active');
    try { win.document.addEventListener('mousemove', dtMove, true); win.document.addEventListener('click', dtPick, true); } catch (e) {}
  }
  function dtStopPicking() {
    dtPicking = false;
    dtPickBtn.classList.remove('is-active');
    if (dtPickWin) { try { dtPickWin.document.removeEventListener('mousemove', dtMove, true); dtPickWin.document.removeEventListener('click', dtPick, true); } catch (e) {} }
    if (dtOverlay) { try { dtOverlay.remove(); } catch (e) {} dtOverlay = null; }
    dtPickWin = null;
  }
  devtools.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-dt-tab]');
    if (tabBtn) {
      devtools.querySelectorAll('[data-dt-tab]').forEach((b) => b.classList.toggle('is-active', b === tabBtn));
      devtools.querySelectorAll('[data-dt-pane]').forEach((p) => p.classList.toggle('is-active', p.dataset.dtPane === tabBtn.dataset.dtTab));
      if (tabBtn.dataset.dtTab !== 'elements') dtStopPicking();
      return;
    }
    const btn = e.target.closest('[data-dt]');
    if (!btn) return;
    if (btn.dataset.dt === 'close') closeDevtools();
    if (btn.dataset.dt === 'pick') (dtPicking ? dtStopPicking() : dtStartPicking());
  });
  function openDevtools() {
    devtools.hidden = false;
    dtHookConsole(dtActiveWin());
    dtInput.focus();
  }
  function closeDevtools() {
    devtools.hidden = true;
    dtStopPicking();
  }
  function kbOpenDevTools() { devtools.hidden ? openDevtools() : closeDevtools(); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !devtools.hidden && document.activeElement !== dtInput) closeDevtools(); });

  // ----- Keyboard shortcuts (also from inside pages, which come from our own origin) -----
  function geckoKey(e) {
    return;
  }
  // ----- Full screen tab (Ctrl+S) -----
  // Like a real browser's full screen: the tab strip, toolbar, bookmarks and side panels go
  // away and the page fills the screen. The browser itself goes full screen too when it
  // lets us (not, say, when the browser is inside a frame that doesn't allow it); either way
  // the page fills the window. Ctrl+S or Esc leaves.
  let tabFull = null; // { api: whether the browser went full screen for it }
  function setTabFullscreen(on) {
    if (on === !!tabFull) return;
    const root = document.documentElement;
    if (on) {
      tabFull = { api: false };
      root.classList.add('pd-tabfull');
      closeExtPopup();
      closeExtMenu();
      closeExtPanels();
      if (!document.fullscreenElement && root.requestFullscreen) {
        root.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (tabFull) tabFull.api = true; }, () => {});
      } else if (document.fullscreenElement) tabFull.api = true;
      showToast('Full screen: press Ctrl+S or Esc to exit');
    } else {
      const api = tabFull.api;
      tabFull = null;
      root.classList.remove('pd-tabfull');
      if (api && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
    // The page's size changed: let it know (some only listen to window resize).
    try { const t = active(); if (t && t.frame) t.frame.contentWindow.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  const toggleTabFullscreen = () => setTabFullscreen(!tabFull);
  // Left full screen some other way (Esc, F11, the browser's own button): show the browser again.
  // (A video going full screen inside the page keeps us in: fullscreenElement is then its frame.)
  document.addEventListener('fullscreenchange', () => {
    if (tabFull && tabFull.api && !document.fullscreenElement) setTabFullscreen(false);
  });
  function tabFullKey(e) {
    if (e.isComposing) return;
    const k = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 's' || e.code === 'KeyS')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      toggleTabFullscreen();
      return;
    }
    // Esc leaves (when the browser is full screen it handles Esc itself, see fullscreenchange).
    if (e.key === 'Escape' && tabFull && !document.fullscreenElement && !e.defaultPrevented) setTabFullscreen(false);
  }
  document.addEventListener('keydown', tabFullKey, true);

  document.addEventListener('keydown', geckoKey, true);
  function hookFrameKeys(tab) {
    try {
      const w = tab.frame.contentWindow;
      if (w.__gkKeys) return;
      w.__gkKeys = true;
      w.addEventListener('keydown', tabFullKey, true);
      w.addEventListener('keydown', geckoKey, true);
      w.addEventListener('keydown', kbKey); // after the page's own handlers, so a page can use a shortcut itself (like Chrome)
    } catch (e) {}
  }

  if (IS_PRIVATE) $('gkPrivateBadge').hidden = false;

  // ---------- Favorites ----------
  // Gecko Home can show more than one row of shortcuts (Customize > Shortcuts > Number of rows).
  const favSlots = () => ((6));
  let favorites = load('pd-favorites', []);
  const favGrid = $('favGrid');

  function renderFavorites() {
    favGrid.innerHTML = '';
    renderBookmarks();
    if (gkReady) gkSyncStar();

    const slots = favSlots();
    favorites.slice(0, slots).forEach((f, i) => {
      const item = document.createElement('div');
      item.className = 'fav-item';
      item.innerHTML =
        '<button class="fav"></button>' +
        '<span class="fav-label"></span>' +
        '<button class="fav-remove" aria-label="Remove favorite">✕</button>';
      const btn = item.querySelector('.fav');
      btn.textContent = f.name.charAt(0).toUpperCase();
      btn.title = f.url;
      item.querySelector('.fav-label').textContent = f.name;
      btn.addEventListener('click', () => go(f.url));
      btn.addEventListener('pointerenter', () => preload(toUrlQuiet(f.url)));
      item.querySelector('.fav-remove').addEventListener('click', () => {
        favorites.splice(i, 1);
        save('pd-favorites', favorites);
        renderFavorites();
      });
      favGrid.appendChild(item);
    });

    if (favorites.length < slots) {
      const add = document.createElement('div');
      add.className = 'fav-item';
      add.innerHTML =
        '<button class="fav" aria-label="Add favorite">' +
        '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>' +
        '</button><span class="fav-label">Add Favorite</span>';
      add.querySelector('.fav').addEventListener('click', addFavorite);
      favGrid.appendChild(add);
    }

    for (let i = favorites.length + 1; i < slots; i++) {
      const empty = document.createElement('div');
      empty.className = 'fav-item';
      empty.innerHTML = '<div class="fav fav--empty" aria-hidden="true"></div>';
      favGrid.appendChild(empty);
    }
  }

  function addFavorite() {
    const url = (prompt('Website address (e.g. wikipedia.org)') || '').trim();
    if (!url) return;
    const guess = url.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[./]/)[0];
    const name = (prompt('Name', guess.charAt(0).toUpperCase() + guess.slice(1)) || guess).trim();
    favorites.push({ name, url });
    save('pd-favorites', favorites);
    renderFavorites();
  }

  // ---------- Protections report ----------
  const reportToggle = $('reportToggle');
  reportToggle.addEventListener('click', () => {
    const open = reportToggle.getAttribute('aria-expanded') === 'true';
    reportToggle.setAttribute('aria-expanded', String(!open));
    $('reportBody').hidden = open;
  });

  // ---------- Keyboard shortcuts ----------
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) {
      e.preventDefault();
      (active().url ? addressInput : searchInput).focus();
    }
  });

  // ---------- Extensions (browser://extensions) ----------
  // Extensions are part of the browser itself (real Chrome extensions can't run inside a
  // web page). Which ones are installed is saved in localStorage; the server is told
  // through cookies where it matters (Dark Mode). Ad blocking is uBlock Origin, a Chrome
  // extension installed by default (see "Chrome Web Store extensions" below).
  const ICONS = {
    volume: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  };
  const EXTENSIONS = [
    {
      id: 'volume-boost', name: 'Volume Boost', category: 'Audio', icon: ICONS.volume,
      color: 'linear-gradient(135deg, #ff6b3d, #a35cff)',
      summary: 'Turn any tab up to 600%, or down to silence.',
      detail: 'A volume slider for each tab, for quiet videos, music and podcasts. Inspired by Volume Master.',
    },
    {
      id: 'dark-mode', name: 'Dark Mode', category: 'Appearance', icon: ICONS.moon,
      color: 'linear-gradient(135deg, #4f63ff, #1b1f4a)',
      summary: 'Makes every website dark.',
      detail: 'Turns bright sites dark while photos and videos keep their colours. Sites that are already dark are left alone. Inspired by Dark Theme - Dark Mode for Web.',
    },
  ];
  let extState = load('pd-extensions', {});
  let extPins = load('pd-ext-pinned', {}) || {}; // id -> pinned to the toolbar (see "Extensions menu")
  const extInfo = (id) => EXTENSIONS.find((x) => x.id === id);
  const installed = (id) => (id in extState ? !!extState[id] : !!extInfo(id).builtIn);

  function setInstalled(id, on) {
    const x = extInfo(id);
    extState[id] = on;
    save('pd-extensions', extState);
    if (id === 'dark-mode') { darkPrefs.all = on; saveDark(); }
    if (id === 'volume-boost' && !on) tabs.forEach((t) => { t.volume = 100; applyVolume(t); });
    applyExtensions();
    tabs.forEach(applyDarkLive);
    showToast(on ? `${x.name} added to the browser` : `${x.name} removed`);
    render();
  }

  // Show/hide each extension's toolbar button and tell the server what's on.
  function applyExtensions() {
    syncToolbarExts();
    setCookie('__pd_dark', installed('dark-mode') && darkPrefs.all ? '1' : '0');
    setCookie('__pd_dark_skip', darkPrefs.skip.join(','));
    if (!installed('volume-boost') || !installed('dark-mode')) closeExtPanels();
    renderStore();
  }

  // ----- Store page -----
  let storeFilter = 'all';
  function renderStore() {
    const q = $('storeSearch').value.trim().toLowerCase();
    const grid = $('extGrid');
    grid.innerHTML = '';
    let shown = 0;
    EXTENSIONS.forEach((x) => {
      const inst = installed(x.id);
      if (storeFilter === 'installed' && !inst) return;
      if (q && !`${x.name} ${x.summary} ${x.detail} ${x.category}`.toLowerCase().includes(q)) return;
      shown++;
      const card = document.createElement('article');
      card.className = 'ext-card' + (inst ? ' is-installed' : '');
      card.innerHTML =
        `<div class="ext-card__top"><div class="ext-icon" style="background:${x.color}">${x.icon}</div>` +
        '<div class="ext-card__meta"><h3 class="ext-card__name"></h3><div class="ext-card__by"></div></div></div>' +
        '<p class="ext-card__summary"></p><p class="ext-card__detail"></p>' +
        '<div class="ext-card__foot"><span class="ext-tag"></span><button type="button" class="ext-btn"></button></div>';
      card.querySelector('.ext-card__name').textContent = x.name;
      card.querySelector('.ext-card__by').textContent = x.builtIn ? 'Built-in · Installed by default' : 'Built-in';
      card.querySelector('.ext-card__summary').textContent = x.summary;
      card.querySelector('.ext-card__detail').textContent = x.detail;
      card.querySelector('.ext-tag').textContent = inst ? '✓ Installed' : x.category;
      if (inst) card.querySelector('.ext-tag').classList.add('ext-tag--on');
      const btn = card.querySelector('.ext-btn');
      btn.textContent = inst ? 'Remove' : 'Add to browser';
      btn.classList.toggle('ext-btn--remove', inst);
      btn.setAttribute('aria-label', (inst ? 'Remove ' : 'Add ') + x.name);
      btn.addEventListener('click', () => setInstalled(x.id, !inst));
      grid.appendChild(card);
    });
    shown += renderCwsCards(grid, q);
    $('storeEmpty').hidden = shown > 0;
    $('installedCount').textContent = EXTENSIONS.filter((x) => installed(x.id)).length + Object.keys(cws).length;
    $('storeHeading').textContent = storeFilter === 'installed' ? 'Installed' : 'All extensions';
  }
  document.querySelectorAll('[data-store-filter]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      storeFilter = a.dataset.storeFilter;
      document.querySelectorAll('[data-store-filter]').forEach((b) => b.classList.toggle('is-active', b === a));
      renderStore();
    });
  });
  $('storeSearch').addEventListener('input', renderStore);

  // ----- Toolbar pop-ups for extensions -----
  const extPanels = [['volumeBtn', 'volumePanel', () => renderVolume(active())], ['darkBtn', 'darkPanel', () => renderDark(active())]];
  function closeExtPanels() {
    extPanels.forEach(([b, p]) => { $(p).hidden = true; $(b).setAttribute('aria-expanded', 'false'); });
    closeExtMenu();
    syncToolbarExts();
  }
  extPanels.forEach(([b, p, draw]) => {
    $(b).addEventListener('click', (e) => {
      e.stopPropagation();
      const open = $(p).hidden;
      closeExtPanels();
      closeMenu();
      $(p).hidden = !open;
      $(b).setAttribute('aria-expanded', String(open));
      syncToolbarExts(); // an unpinned extension's button shows while its panel is open
      if (open) draw();
    });
    $(p).addEventListener('click', (e) => e.stopPropagation());
  });
  document.addEventListener('click', closeExtPanels);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeExtPanels(); });

  // ----- Volume Boost -----
  // Each tab's <video>/<audio> elements are routed through a Web Audio gain node, but
  // only once you move its slider; until then pages play exactly as normal.
  const audio = new Map(); // tab id -> { ctx, gain, hooked }
  const volumeRange = $('volumeRange');

  function frameDocs(tab) {
    const docs = [];
    const walk = (doc, depth) => {
      if (!doc || depth > 2) return;
      docs.push(doc);
      doc.querySelectorAll('iframe').forEach((f) => { try { walk(f.contentDocument, depth + 1); } catch (e) {} });
    };
    try { walk(tab.frame && tab.frame.contentDocument, 0); } catch (e) {}
    return docs;
  }

  function hookMedia(tab, a) {
    frameDocs(tab).forEach((doc) => {
      doc.querySelectorAll('video, audio').forEach((el) => {
        if (a.hooked.has(el)) return;
        try {
          a.ctx.createMediaElementSource(el).connect(a.input);
          a.hooked.add(el);
        } catch (e) {}
      });
    });
  }

  // One audio graph per tab: page media -> input -> gain (Volume Boost) -> speakers.
  // A Chrome Web Store extension capturing the tab gets `input` as a stream instead.
  function tabAudio(tab) {
    let a = audio.get(tab.id);
    if (!a) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const input = ctx.createGain();
      const gain = ctx.createGain();
      input.connect(gain);
      gain.connect(ctx.destination);
      a = { ctx, input, gain, capture: null, hooked: new WeakSet() };
      audio.set(tab.id, a);
    }
    return a;
  }

  function applyVolume(tab) {
    const v = tab.volume == null ? 100 : tab.volume;
    if (!audio.get(tab.id) && v === 100) return;
    const a = tabAudio(tab);
    a.gain.gain.setTargetAtTime(v / 100, a.ctx.currentTime, 0.015);
    if (a.ctx.state === 'suspended') a.ctx.resume().catch(() => {});
    hookMedia(tab, a);
  }

  // Pages add players after loading (and single-page sites swap them), so keep looking.
  setInterval(() => tabs.forEach((t) => { const a = audio.get(t.id); if (a) hookMedia(t, a); }), 1500);

  function renderVolume(t) {
    const v = t.volume == null ? 100 : t.volume;
    const usable = !!t.url && !isInternal(t.url);
    $('volumeSite').textContent = usable ? t.title : 'Open a site to use Volume Boost';
    $('volumeValue').textContent = v;
    volumeRange.value = v;
    volumeRange.disabled = !usable;
    volumeRange.style.setProperty('--fill', (v / 6) + '%');
  }
  function renderVolumeBadge(t) {
    const v = t.volume == null ? 100 : t.volume;
    const badge = $('volumeBadge');
    badge.hidden = v === 100 || !installed('volume-boost');
    badge.textContent = v;
  }
  volumeRange.addEventListener('input', () => {
    const t = active();
    t.volume = Number(volumeRange.value);
    applyVolume(t);
    renderVolume(t);
    renderVolumeBadge(t);
  });
  $('volumeReset').addEventListener('click', () => {
    const t = active();
    t.volume = 100;
    applyVolume(t);
    renderVolume(t);
    renderVolumeBadge(t);
  });

  // ----- Dark Mode -----
  // The server adds the dark stylesheet to pages as they load (no white flash);
  // switching it on/off here also updates open tabs straight away.
  let darkPrefs = Object.assign({ all: true, skip: [] }, load('pd-dark', {}));
  const saveDark = () => save('pd-dark', darkPrefs);
  const darkFor = (url) => installed('dark-mode') && darkPrefs.all && !!url && !isInternal(url) && !darkPrefs.skip.includes(hostOf(url));
  let DARK_CSS = '';
  fetch('/__pd/ui/dark.css').then((r) => r.text()).then((css) => { DARK_CSS = css; }).catch(() => {});

  function applyDarkLive(tab) {
    let doc;
    try { doc = tab.frame && tab.frame.contentDocument; } catch (e) { return; }
    if (!doc || !doc.documentElement) return;
    const el = doc.getElementById('__pd_dark');
    if (darkFor(tab.url)) {
      if (el || !DARK_CSS) return;
      const st = doc.createElement('style');
      st.id = '__pd_dark';
      st.textContent = DARK_CSS;
      (doc.head || doc.documentElement).appendChild(st);
      try { tab.frame.contentWindow.__pdDarkCheck(); } catch (e) {}
    } else if (el) {
      el.remove();
    }
  }

  function renderDark(t) {
    const usable = !!t.url && !isInternal(t.url);
    $('darkAll').checked = darkPrefs.all;
    $('darkStatus').textContent = darkPrefs.all ? 'On for all sites' : 'Off';
    $('darkSite').textContent = usable ? hostOf(t.url) : 'this site';
    $('darkSiteToggle').checked = usable && !darkPrefs.skip.includes(hostOf(t.url));
    $('darkSiteToggle').disabled = !darkPrefs.all || !usable;
  }
  function darkChanged() {
    saveDark();
    applyExtensions();
    tabs.forEach(applyDarkLive);
    renderDark(active());
  }
  $('darkAll').addEventListener('change', (e) => { darkPrefs.all = e.target.checked; darkChanged(); });
  $('darkSiteToggle').addEventListener('change', (e) => {
    const t = active();
    if (!t.url || isInternal(t.url)) return;
    const host = hostOf(t.url);
    darkPrefs.skip = darkPrefs.skip.filter((h) => h !== host);
    if (!e.target.checked) darkPrefs.skip.push(host);
    darkChanged();
  });

  // Hooks used by the tab code above.
  function extOnRender(t) {
    renderExtActions();
    renderVolumeBadge(t);
    if (!$('volumePanel').hidden) renderVolume(t);
    if (!$('darkPanel').hidden) renderDark(t);
  }
  function extOnFrameLoad(tab) {
    const a = audio.get(tab.id);
    if (a) hookMedia(tab, a);
    applyDarkLive(tab);
    cwsEmitAll('tabs.onUpdated', [tab.id, { status: 'complete', url: tab.url }, tabInfo(tab)]);
  }
  function extOnTabClose(tab) {
    const a = audio.get(tab.id);
    if (a) { a.ctx.close().catch(() => {}); audio.delete(tab.id); }
    cwsEmitAll('tabs.onRemoved', [tab.id, { windowId: 1, isWindowClosing: false }]);
  }

  // ---------- Chrome Web Store extensions ----------
  // The server downloads and unpacks them (proxy/extensions.js); /__pd/ext-runtime.js
  // gives them chrome.* APIs; this "host" is the the browser side of those APIs:
  // tabs, messaging, scripting, the toolbar button, background pages.
  const CWS_HOME = 'https://chromewebstore.google.com/';
  let cws = load('pd-cws', {}); // id -> { name, description, version, icon, action, options, background, enabled }
  const saveCws = () => save('pd-cws', cws);
  const extFileUrl = (id, p) => `/__pd/ext/${id}/files/${String(p || '').replace(/^\/+/, '')}`;
  const extUI = {}; // id -> toolbar state set by the extension (badge, icon, title, popup)
  const cwsEnabled = () => Object.keys(cws).filter((id) => cws[id].enabled && !brandHides(id));

  // Installed by default (the server downloads them on start, see proxy/extensions.js).
  // Extensions can't block requests here, so the server does that part for them:
  // uBlock Origin's filter lists, and Privacy Badger's Do Not Track / GPC signals.
  const UBLOCK_ID = 'cjpalhdlnbpafiamejdnhcphjbkeiagm';
  const PRIVACY_BADGER_ID = 'pkehgijcmpdhfbdbbnkijodmdjhbjlgp';
  const DEFAULT_EXTS = [UBLOCK_ID, PRIVACY_BADGER_ID];
  // It stays installed, so the other browser styles still have it.
  function brandHides(id) { return false; }
  // Whether ads and trackers are blocked (Lion Shields are always up, except per site).
  const ublockOn = () => (!!(cws[UBLOCK_ID] && cws[UBLOCK_ID].enabled));

  // Called whenever which extensions are on changes.
  function syncExtCookie() {
    setCookie('__pd_exts', cwsEnabled().join(','));
    // Lion Shields' cookies (read by the server and the page script). This also runs before
    // the settings are loaded; applySettings() sends them all again once they are.
    try { syncShieldCookies(); } catch (e) { setCookie('__pd_shield', ('0')); }
    $('report').hidden = !ublockOn();
    applyExtTheme();
  }

  // ----- Theme extensions -----
  // A Chrome theme is just a manifest "theme" block: colours (and sometimes images) for the
  // tab strip, toolbar and new tab page. Like Chrome, only one theme is on at a time. The
  // CSS is also kept in localStorage so index.html can put it up before the page paints.
  const isThemeExt = (id) => !!(cws[id] && cws[id].theme);
  const activeThemeId = () => cwsEnabled().find(isThemeExt) || null;

  // Chrome themes (https://developer.chrome.com/docs/extensions/reference/manifest/theme) and
  // Firefox themes (https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/theme,
  // th.firefox) both become CSS here. Colours are [r, g, b, a]. The variables use
  // html:root:root so they win over every browser style's own palette (Gecko's included).
  function themeCss(id, th) {
    const ff = !!th.firefox;
    const c = Object.assign({}, th.colors || {});
    const css = (v) => `rgba(${v[0]},${v[1]},${v[2]},${v[3] == null ? 1 : v[3]})`;
    const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)).concat(1);
    const lum = (v) => (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255;
    // A see-through colour laid over another (Firefox toolbars often let the frame show through).
    const over = (top, under) => {
      if (!top) return null;
      const a = top[3] == null ? 1 : top[3];
      if (a >= 1 || !under) return [top[0], top[1], top[2], 1];
      return [0, 1, 2].map((i) => Math.round(top[i] * a + under[i] * (1 - a))).concat(1);
    };
    if (ff) {
      // Firefox's names for what Chrome calls these; and its toolbar text defaults to the tab text.
      if (c.toolbar_field && !c.omnibox_background) c.omnibox_background = c.toolbar_field;
      if (c.toolbar_field_text && !c.omnibox_text) c.omnibox_text = c.toolbar_field_text;
      if (!c.toolbar_text && c.tab_background_text) c.toolbar_text = c.tab_background_text;
      // No toolbar colour: like Firefox, a see-through wash over the frame (and its picture),
      // light under dark text, dark under light text.
      if (!c.toolbar && c.frame) c.toolbar = c.toolbar_text && lum(c.toolbar_text) > 0.5 ? [0, 0, 0, 0.25] : [255, 255, 255, 0.4];
      if (c.toolbar_text) {
        if (!c.tab_text) c.tab_text = c.toolbar_text;
        if (!c.bookmark_text) c.bookmark_text = c.toolbar_text;
      }
    }
    const frame = c.frame ? over(c.frame, null) : null;
    const toolbar = c.toolbar ? over(c.toolbar, frame) : frame && mix(frame, lum(frame) > 0.5 ? [255, 255, 255] : [60, 60, 60], 0.35);
    const base = toolbar || frame || c.ntp_background;
    const vars = [];
    const rules = [];
    let text = null;
    if (base) {
      text = c.toolbar_text || c.bookmark_text || c.tab_text || (lum(base) > 0.55 ? [31, 31, 31, 1] : [242, 242, 242, 1]);
      // A colour to put behind `fg` that's easy to read: some themes (most Firefox ones with a
      // picture) have light text over a light frame colour and count on the picture for contrast.
      const readable = (bg, fg) => (Math.abs(lum(bg) - lum(fg)) >= 0.45 ? bg : mix(bg, lum(fg) > 0.5 ? [28, 27, 34] : [249, 249, 251], 0.85));
      const solid = readable(base, text);
      // Other pages (Settings, Extensions…) follow the toolbar; ntp_background is for the new tab page only.
      const page = readable(frame && toolbar ? mix(toolbar, frame, 0.35) : base, text);
      const fieldText = c.omnibox_text || text;
      const field = c.omnibox_background ? over(c.omnibox_background, base) : readable(mix(base, text, 0.1), fieldText);
      const border = c.toolbar_bottom_separator ? over(c.toolbar_bottom_separator, base) : mix(solid, text, 0.17);
      const scheme = /^(light|dark)$/.test((th.properties || {}).color_scheme) ? th.properties.color_scheme : lum(page) > 0.55 ? 'light' : 'dark';
      // Menus and pop-ups: Firefox's "popup" colours, otherwise the toolbar's.
      const panelText = c.popup_text || text;
      const panel = c.popup ? over(c.popup, base) : readable(base, panelText);
      vars.push(`--chrome:${css(frame || base)}`, `--toolbar:${css(solid)}`,
        `--tab-active:${css(c.tab_selected ? over(c.tab_selected, base) : solid)}`, `--page:${css(page)}`,
        `--card:${css(mix(page, text, 0.07))}`, `--field:${css(field)}`,
        `--field-hover:${css(mix(field, fieldText, 0.08))}`, `--text:${css(text)}`,
        `--text-muted:${css(mix(text, page, 0.38))}`, `--border:${css(border)}`,
        `--hover:rgba(${text[0]},${text[1]},${text[2]},.09)`, `color-scheme:${scheme}`,
        // Gecko's own menus, right-click menus and settings panels
        `--gk-panel:${css(panel)}`, `--gk-panel-line:${css(c.popup_border ? over(c.popup_border, panel) : mix(panel, panelText, 0.17))}`,
        `--gk-panel-hover:rgba(${panelText[0]},${panelText[1]},${panelText[2]},.09)`,
        `--gk-set-page:${css(page)}`, `--gk-set-card:${css(mix(page, text, 0.05))}`, `--gk-line:${css(mix(page, text, 0.2))}`);
      if (c.popup_text) rules.push(`html.ext-theme :is(.gk-menu,.gk-ctx,.menu){color:${css(c.popup_text)}}`);
      if (c.popup_highlight) {
        const hl = css(c.popup_highlight), hlt = c.popup_highlight_text ? css(c.popup_highlight_text) : 'inherit';
        rules.push(`html.ext-theme :is(.gk-ctx__item.is-active,.gk-ctx__item.is-open,button.gk-item:hover:not(:disabled)){background:${hl};color:${hlt}}`);
      }
    }
    if (c.tab_text) rules.push(`html.ext-theme .tab.is-active{color:${css(c.tab_text)}}`);
    if (c.tab_background_text) rules.push(`html.ext-theme .tab:not(.is-active),html.ext-theme .tabbar .tool-btn,html.ext-theme .tab-new{color:${css(c.tab_background_text)}}`);
    if (c.omnibox_text) rules.push(`html:root.ext-theme .address input{color:${css(c.omnibox_text)}}`);
    if (c.bookmark_text) rules.push(`html.ext-theme .bookmarks{color:${css(c.bookmark_text)}}`);
    if (ff) {
      if (c.icons) rules.push(`html.ext-theme :is(.toolbar,.tabbar,.bookmarks) :is(.tool-btn,.address__go,.tab-new){color:${css(c.icons)}}`);
      if (c.toolbar_field_border) rules.push(`html:root.ext-theme .address{border-color:${css(c.toolbar_field_border)}}`);
      if (c.toolbar_field_focus || c.toolbar_field_border_focus || c.toolbar_field_text_focus) {
        rules.push('html:root.ext-theme .address:focus-within{' +
          (c.toolbar_field_focus ? `background:${css(over(c.toolbar_field_focus, base))};` : '') +
          (c.toolbar_field_border_focus ? `border-color:${css(c.toolbar_field_border_focus)};box-shadow:0 0 0 1px ${css(c.toolbar_field_border_focus)};` : '') + '}');
        if (c.toolbar_field_text_focus) rules.push(`html:root.ext-theme .address:focus-within input{color:${css(c.toolbar_field_text_focus)}}`);
      }
      if (c.tab_line) rules.push(`html:root.ext-theme .tab.is-active{box-shadow:inset 0 2px 0 ${css(c.tab_line)},0 0 4px rgba(0,0,0,.3)}`);
      if (c.tab_loading) rules.push(`html.ext-theme :is(.loadbar,.address__progress){--focus:${css(c.tab_loading)}}`);
      if (c.button_background_hover) rules.push(`html.ext-theme :is(.toolbar,.tabbar) :is(.tool-btn,.tab-new,.address__go):hover{background:${css(c.button_background_hover)}}`);
      if (c.button_background_active) rules.push(`html.ext-theme :is(.toolbar,.tabbar) :is(.tool-btn,.tab-new,.address__go):active{background:${css(c.button_background_active)}}`);
      if (c.toolbar_vertical_separator) rules.push(`html.ext-theme .toolbar .divider{background:${css(c.toolbar_vertical_separator)}}`);
      if (c.sidebar) rules.push(`html.ext-theme .sidebar{background:${css(c.sidebar)}${c.sidebar_text ? `;color:${css(c.sidebar_text)}` : ''}${c.sidebar_border ? `;border-color:${css(c.sidebar_border)}` : ''}}`);
    }
    // The new tab page gets its own palette, since its background can be far from the toolbar's.
    if (c.ntp_background || c.ntp_text) {
      const page = c.ntp_background ? over(c.ntp_background, null) : base || [28, 28, 28, 1];
      const nt = c.ntp_text || (lum(page) > 0.55 ? [31, 31, 31, 1] : [242, 242, 242, 1]);
      const card = ff && c.ntp_card_background ? over(c.ntp_card_background, page) : mix(page, nt, 0.07);
      rules.push(`html.ext-theme .ntp{background-color:${css(page)};color:${css(nt)};--text:${css(nt)};--text-muted:${css(mix(nt, page, 0.4))};` +
        `--card:${css(card)};--field:${css(mix(page, nt, 0.08))};--field-hover:${css(mix(page, nt, 0.12))};` +
        `--border:${css(mix(page, nt, 0.18))};--hover:rgba(${nt[0]},${nt[1]},${nt[2]},.08)}`);
    }
    if (c.ntp_link) rules.push(`html.ext-theme .ntp a{color:${css(c.ntp_link)}}`);
    // Button tint: [hue, saturation, lightness], each 0-1 or -1 for "leave alone".
    const bt = (th.tints || {}).buttons;
    if (bt && bt.every((n) => n >= 0)) {
      rules.push(`html.ext-theme .toolbar .tool-btn{color:hsl(${Math.round(bt[0] * 360)},${Math.round(bt[1] * 100)}%,${Math.round(bt[2] * 100)}%)}`);
    }
    const fileUrl = (rel) => `url("${extFileUrl(id, rel.split('/').map(encodeURIComponent).join('/'))}")`;
    const img = (k) => th.images && typeof th.images[k] === 'string' ? fileUrl(th.images[k]) : '';
    const frameImg = img('theme_frame');
    if (ff) {
      // Firefox: the header picture sits at the top right of the whole header (tab strip,
      // toolbar and bookmarks), under any additional_backgrounds, with the toolbar's own
      // (often see-through) colour laid over it.
      const p = th.properties || {};
      const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
      const extra = list(th.images && th.images.additional_backgrounds);
      const aligns = list(p.additional_backgrounds_alignment);
      const tiles = list(p.additional_backgrounds_tiling);
      const layers = [];
      extra.forEach((rel, i) => {
        if (!rel) return;
        const align = String(aligns[i] || aligns[0] || 'right top').replace(/[^a-z ]/gi, '') || 'right top';
        const tile = /^(repeat|repeat-x|repeat-y|no-repeat)$/.test(tiles[i] || tiles[0]) ? (tiles[i] || tiles[0]) : 'no-repeat';
        layers.push([fileUrl(rel), align, tile]);
      });
      if (frameImg) layers.push([frameImg, 'right top', 'no-repeat']);
      if (layers.length) {
        rules.push(`html.ext-theme header.chrome{background-color:${css(frame || base || [28, 28, 28, 1])};` +
          `background-image:${layers.map((l) => l[0]).join(',')};background-position:${layers.map((l) => l[1]).join(',')};` +
          `background-repeat:${layers.map((l) => l[2]).join(',')}}`,
          'html.ext-theme header.chrome .tabbar{background:transparent}');
        // The toolbar shows the picture through its own see-through colour, like Firefox.
        const tb = c.toolbar ? css(c.toolbar) : 'transparent';
        rules.push(`html.ext-theme header.chrome :is(.toolbar,.bookmarks){background-color:${tb}}`,
          `html:root.ext-theme header.chrome .tab.is-active{background-color:${c.tab_selected ? css(c.tab_selected) : tb}}`);
      }
    } else {
      if (frameImg) rules.push(`html.ext-theme .tabbar{background-image:${frameImg};background-position:left top;background-repeat:repeat-x;background-size:auto 100%}`);
      const toolbarImg = img('theme_toolbar');
      if (toolbarImg) rules.push(`html.ext-theme .toolbar,html.ext-theme .bookmarks{background-image:${toolbarImg};background-position:left top;background-repeat:repeat}`);
      const tabImg = img('theme_tab_background');
      if (tabImg) rules.push(`html.ext-theme .tab:not(.is-active){background-image:${tabImg};background-position:left top}`);
    }
    const ntpImg = img('theme_ntp_background');
    if (ntpImg) {
      const p = th.properties || {};
      const align = String(p.ntp_background_alignment || 'center').replace(/[^a-z ]/gi, '') || 'center';
      const repeat = /^(repeat|repeat-x|repeat-y|no-repeat)$/.test(p.ntp_background_repeat) ? p.ntp_background_repeat : 'no-repeat';
      rules.push(`html.ext-theme .ntp{background-image:${ntpImg};background-position:${align};background-repeat:${repeat};background-size:${repeat === 'no-repeat' ? 'cover' : 'auto'}}`,
        'html.ext-theme .aurora{display:none}');
    }
    return (vars.length ? `html:root:root.ext-theme{${vars.join(';')}}` : '') + rules.join('');
  }

  // Themes are kept in this browser when they're added; a theme added before the browser knew
  // how to read it (Firefox themes, say) is read again from the server once.
  var themeRefreshed = {};
  function refreshTheme(id) {
    if (themeRefreshed[id] || !cws[id]) return;
    themeRefreshed[id] = true;
    fetch('/__pd/ext/meta?id=' + id, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((m) => {
      if (!m || !m.theme || !cws[id] || JSON.stringify(m.theme) === JSON.stringify(cws[id].theme)) return;
      cws[id].theme = m.theme;
      if (m.firefox) cws[id].firefox = m.firefox;
      saveCws();
      applyExtTheme();
    }).catch(() => {});
  }

  function applyExtTheme() {
    const id = activeThemeId();
    let st = document.getElementById('extThemeStyle');
    if (!id) {
      if (st) st.remove();
      document.documentElement.classList.remove('ext-theme');
      try { localStorage.removeItem('pd-ext-theme'); } catch (e) {}
      return;
    }
    refreshTheme(id);
    const css = themeCss(id, cws[id].theme);
    if (!st) {
      st = document.createElement('style');
      st.id = 'extThemeStyle';
      document.head.appendChild(st);
    }
    if (st.textContent !== css) st.textContent = css;
    document.documentElement.classList.add('ext-theme');
    try { localStorage.setItem('pd-ext-theme', JSON.stringify({ id, css })); } catch (e) {}
  }

  // Turning a theme on turns any other theme off.
  function soleTheme(id) {
    if (!isThemeExt(id)) return;
    Object.keys(cws).forEach((other) => { if (other !== id && isThemeExt(other)) cws[other].enabled = false; });
  }

  function safeClone(v) {
    if (v === undefined) return undefined;
    try { return structuredClone(v); } catch (e) {
      try { return JSON.parse(JSON.stringify(v)); } catch (e2) { return v; }
    }
  }

  function tabOfWindow(win) {
    let w = win;
    try {
      for (let i = 0; i < 12 && w && w.parent !== window && w.parent !== w; i++) w = w.parent;
    } catch (e) { return null; }
    return tabs.find((t) => t.frame && t.frame.contentWindow === w) || null;
  }

  function tabInfo(t) {
    return {
      id: t.id, index: tabs.indexOf(t), windowId: 1, active: t.id === activeId, highlighted: t.id === activeId,
      url: t.url || 'chrome://newtab/', pendingUrl: undefined, title: t.title, favIconUrl: t.icon || undefined,
      status: t.loading ? 'loading' : 'complete', incognito: false, pinned: false, audible: false, discarded: !!t.hibernated,
      autoDiscardable: !keptActive(t.url), groupId: -1, mutedInfo: { muted: false },
    };
  }

  function globToRegex(p) {
    if (p === '<all_urls>') return /^/;
    return new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
  }

  // Extensions open pages either on the web or inside themselves (e.g. "options.html").
  function extTarget(extId, url) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    if (/^chrome:\/\/newtab/i.test(url)) return '';
    if (/^chrome-extension:\/\//i.test(url)) url = url.replace(/^chrome-extension:\/\/[a-p]{32}\/?/i, '');
    const abs = location.origin + extFileUrl(extId, url.split('#')[0]);
    return /\.html?($|\?)/i.test(url) && !/[?&]ctx=/.test(url) ? abs + (abs.includes('?') ? '&' : '?') + 'ctx=page' : abs;
  }

  const winLive = (w) => { try { return !!w && !w.closed && !!w.document; } catch (e) { return false; } };

  function dispatch(targets, msg, sender) {
    if (!targets.length) return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
    return new Promise((resolve, reject) => {
      let done = false;
      let watch = 0;
      const waiting = []; // listeners that said they'd answer later
      const finish = (ok, v) => {
        if (done) return;
        done = true;
        clearInterval(watch);
        if (ok) resolve(safeClone(v)); else reject(v);
      };
      const respond = (r) => finish(true, r);
      for (const h of targets) {
        let ret;
        try { ret = h.fn(safeClone(msg), safeClone(sender), respond); } catch (e) { console.error(e); continue; }
        if (ret === true) waiting.push(h);
        else if (ret && typeof ret.then === 'function') { waiting.push(h); ret.then(respond, () => respond(undefined)); }
      }
      if (!waiting.length) return void setTimeout(() => respond(undefined), 0);
      // Like Chrome: if every page that promised an answer goes away first (a tab navigated,
      // a pop-up closed), the sender hears so instead of waiting forever.
      watch = setInterval(() => {
        if (waiting.every((h) => !winLive(h.win))) finish(false, new Error('The message port closed before a response was received.'));
      }, 1000);
    });
  }

  // Every open port, so ports whose page goes away can be disconnected (see host.forget).
  const livePorts = new Set();
  function makePort(name, sender, win) {
    const port = {
      name, sender, _peers: [], _onMsg: [], _onDisc: [], _gone: false, _win: win || null,
      onMessage: {
        addListener: (f) => port._onMsg.push(f),
        removeListener: (f) => { port._onMsg = port._onMsg.filter((x) => x !== f); },
        hasListener: (f) => port._onMsg.includes(f),
      },
      onDisconnect: {
        addListener: (f) => port._onDisc.push(f),
        removeListener: (f) => { port._onDisc = port._onDisc.filter((x) => x !== f); },
        hasListener: (f) => port._onDisc.includes(f),
      },
      postMessage(m) {
        if (port._gone) throw new Error('Attempting to use a disconnected port object');
        const data = safeClone(m);
        if (port._held) { port._held.push(data); return; } // waiting for a background page to start
        port._peers.forEach((p) => setTimeout(() => {
          // The other end's page is gone: disconnect, like Chrome, rather than calling into a dead page.
          if (p._win && !winLive(p._win)) { p._gone = true; livePorts.delete(p); port._close(); return; }
          if (p._gone) return;
          p._onMsg.slice().forEach((f) => { try { f(safeClone(data), p); } catch (e) { console.error(e); } });
        }));
      },
      disconnect() { port._peers.forEach((p) => p._close()); port._peers = []; port._gone = true; livePorts.delete(port); },
      _close() {
        livePorts.delete(port);
        if (port._gone) return;
        port._gone = true;
        port._peers = [];
        if (port._win && !winLive(port._win)) return; // nobody left to tell
        port._onDisc.slice().forEach((f) => { try { f(port); } catch (e) { console.error(e); } });
      },
    };
    livePorts.add(port);
    return port;
  }
  // A page went away: its ports disconnect (the other ends get onDisconnect).
  function dropPortsOf(win) {
    livePorts.forEach((p) => { if (p._win === win || (p._win && !winLive(p._win))) p.disconnect(); });
  }
  // Pages don't always say they're leaving (a removed frame may skip pagehide): tidy up now and then.
  setInterval(() => {
    host.handlers = host.handlers.filter((h) => winLive(h.win));
    livePorts.forEach((p) => { if (p._win && !winLive(p._win)) p.disconnect(); });
  }, 5000);

  async function ensureRuntime(w) {
    if (w.__pdExtRuntime) return;
    await new Promise((resolve) => {
      const s = w.document.createElement('script');
      s.src = '/__pd/ext-runtime.js';
      s.onload = s.onerror = resolve;
      (w.document.head || w.document.documentElement).appendChild(s);
    });
  }

  function framesOf(tab, all) {
    const out = [];
    // Extensions can't touch the Web Store or Duck.ai (Duck.ai refuses modified pages).
    if (!tab || /^https:\/\/(chromewebstore\.google\.com|(www\.)?duck\.ai)\//.test(tab.url || '')) return out;
    const walk = (w, depth) => {
      if (!w || depth > 3) return;
      try {  } catch (e) { return; }
      out.push(w);
      if (all) for (let i = 0; i < w.frames.length; i++) walk(w.frames[i], depth + 1);
    };
    walk(tab && tab.frame && tab.frame.contentWindow, 0);
    return out;
  }

  const bgFrames = {};
  const offscreenFrames = {};
  const captureIds = {}; // tab-capture stream id -> tab id

  const host = {
    handlers: [],
    sessions: {},
    on(id, name, fn, win, kind) { host.handlers.push({ id, name, fn, win, kind }); },
    off(id, name, fn) { host.handlers = host.handlers.filter((h) => !(h.id === id && h.name === name && h.fn === fn)); },
    forget(win) { host.handlers = host.handlers.filter((h) => h.win !== win); dropPortsOf(win); },
    live(h) { try { return !h.win.closed && !!h.win.document; } catch (e) { return false; } },
    emit(id, name, args) {
      host.handlers.filter((h) => h.id === id && h.name === name && host.live(h)).forEach((h) => {
        try { h.fn.apply(null, (args || []).map(safeClone)); } catch (e) { console.error(e); }
      });
    },
    session(id) { return host.sessions[id] || (host.sessions[id] = {}); },

    // tabs
    tabInfoFor(win) { const t = tabOfWindow(win); return t ? tabInfo(t) : undefined; },
    tabsQuery(q) {
      let list = tabs.slice();
      if (q.active != null) list = list.filter((t) => (t.id === activeId) === !!q.active);
      if (q.highlighted != null) list = list.filter((t) => (t.id === activeId) === !!q.highlighted);
      if (q.status) list = list.filter((t) => (t.loading ? 'loading' : 'complete') === q.status);
      if (q.title) { const re = globToRegex(q.title); list = list.filter((t) => re.test(t.title)); }
      if (q.url) {
        const pats = (Array.isArray(q.url) ? q.url : [q.url]).map(globToRegex);
        list = list.filter((t) => pats.some((re) => re.test(t.url || '')));
      }
      return list.map(tabInfo);
    },
    tabsGet(tabId) {
      const t = tabs.find((x) => x.id === tabId);
      if (!t) throw new Error('No tab with id: ' + tabId);
      return tabInfo(t);
    },
    tabsCreate(extId, props) {
      const t = newTab(extTarget(extId, props.url));
      if (props.active === false) render();
      return tabInfo(t);
    },
    tabsUpdate(extId, tabId, props) {
      const t = tabId == null ? active() : tabs.find((x) => x.id === tabId);
      if (!t) throw new Error('No tab with id: ' + tabId);
      if (props.url) navigate(t, extTarget(extId, props.url));
      if (props.active || props.highlighted) activate(t.id);
      return tabInfo(t);
    },
    tabsReload(tabId) {
      const t = tabId == null ? active() : tabs.find((x) => x.id === tabId);
      if (t && t.url) show(t, t.url);
    },
    tabsRemove(ids) { (Array.isArray(ids) ? ids : [ids]).forEach((i) => closeTab(i)); },

    // messaging
    sendMessage(id, msg, sender, fromWin) {
      const targets = host.handlers.filter((h) => h.id === id && h.name === 'runtime.onMessage' && h.kind !== 'content' && h.win !== fromWin && host.live(h));
      // Its background page hasn't started yet (see startBackgroundLater): deliver once it has.
      if (!targets.length && bgPending(id)) {
        return new Promise((resolve, reject) => whenBgReady(id, () => host.sendMessage(id, msg, sender, fromWin).then(resolve, reject)));
      }
      return dispatch(targets, msg, sender);
    },
    sendToTab(id, tabId, msg, sender, fromWin) {
      const targets = host.handlers.filter((h) => h.id === id && h.name === 'runtime.onMessage' && h.kind === 'content' &&
        h.win !== fromWin && host.live(h) && (tabOfWindow(h.win) || {}).id === tabId);
      return dispatch(targets, msg, sender);
    },
    connect(id, name, sender, fromWin, kind, tabId) {
      const find = () => host.handlers.filter((h) => h.id === id && h.name === 'runtime.onConnect' && h.win !== fromWin && host.live(h) &&
        (tabId != null ? h.kind === 'content' && (tabOfWindow(h.win) || {}).id === tabId : h.kind !== 'content'));
      const opener = makePort(name, undefined, fromWin);
      const wire = (receivers) => {
        receivers.forEach((h) => {
          const p = makePort(name, safeClone(sender), h.win);
          opener._peers.push(p);
          p._peers.push(opener);
          try { h.fn(p); } catch (e) { console.error(e); }
        });
        if (!receivers.length) setTimeout(() => opener._close());
      };
      const receivers = find();
      if (!receivers.length && tabId == null && bgPending(id)) {
        // Its background page hasn't started yet: hold what's sent until it has.
        opener._held = [];
        whenBgReady(id, () => {
          const held = opener._held;
          opener._held = null;
          if (opener._gone) return;
          wire(find());
          held.forEach((m) => { try { opener.postMessage(m); } catch (e) {} });
        });
        return opener;
      }
      wire(receivers);
      return opener;
    },

    // scripting
    async executeScript(id, d) {
      const target = d.target || {};
      const tab = target.tabId != null ? tabs.find((t) => t.id === target.tabId) : active();
      const wins = framesOf(tab, target.allFrames);
      if (!wins.length) throw new Error('Cannot access contents of the page');
      const results = [];
      for (let i = 0; i < wins.length; i++) {
        const w = wins[i];
        let result;
        const fn = d.func || d.function;
        if (fn) {
          const f = w.Function('return (' + fn.toString() + ')')();
          result = await f.apply(w, d.args || []);
        } else {
          let code = d.code || '';
          if (d.files) for (const f of d.files) code += '\n;' + await (await fetch(extFileUrl(id, f))).text();
          await ensureRuntime(w);
          w.__pdTmpChrome = w.__pdExtRuntime.make(id, 'content');
          result = w.eval('(function (chrome, browser) { return eval(' + JSON.stringify(code) + '); })(window.__pdTmpChrome, window.__pdTmpChrome)');
        }
        results.push({ frameId: i, documentId: String(i), result: safeClone(result) });
      }
      return results;
    },
    async insertCSS(id, d) {
      const target = d.target || {};
      const tab = target.tabId != null ? tabs.find((t) => t.id === target.tabId) : active();
      let css = d.css || '';
      if (d.files) for (const f of d.files) css += '\n' + await (await fetch(extFileUrl(id, f))).text();
      framesOf(tab, target.allFrames).forEach((w) => {
        const st = w.document.createElement('style');
        st.dataset.pdExt = id;
        st.textContent = css;
        (w.document.head || w.document.documentElement).appendChild(st);
      });
    },
    async removeCSS(id, d) {
      const target = d.target || {};
      const tab = target.tabId != null ? tabs.find((t) => t.id === target.tabId) : active();
      framesOf(tab, true).forEach((w) => {
        w.document.querySelectorAll('style[data-pd-ext="' + id + '"]').forEach((st) => {
          if (!d.css || st.textContent === d.css) st.remove();
        });
      });
    },

    // toolbar button
    action(id, what, d) {
      const s = extUI[id] || (extUI[id] = { badge: '', tabBadge: {}, color: '', icon: null, title: null, popup: null, disabled: false });
      switch (what) {
        case 'badgeText':
          if (d.tabId != null) s.tabBadge[d.tabId] = d.text || ''; else s.badge = d.text || '';
          break;
        case 'getBadgeText': return d.tabId != null && d.tabId in s.tabBadge ? s.tabBadge[d.tabId] : s.badge;
        case 'badgeColor': s.color = Array.isArray(d.color) ? `rgba(${d.color[0]},${d.color[1]},${d.color[2]},${(d.color[3] ?? 255) / 255})` : d.color || ''; break;
        case 'icon': s.icon = iconFrom(id, d) || s.icon; break;
        case 'title': s.title = d.title; break;
        case 'getTitle': return s.title || (cws[id] && cws[id].action && cws[id].action.title) || '';
        case 'popup': s.popup = d.popup; break;
        case 'getPopup': return location.origin + extFileUrl(id, s.popup != null ? s.popup : (cws[id].action || {}).popup || '');
        case 'enable': s.disabled = false; break;
        case 'disable': s.disabled = true; break;
        case 'open': openExtPopup(id); break;
      }
      renderExtActions();
      return undefined;
    },

    openOptions(id) {
      const opt = cws[id] && cws[id].options;
      if (opt) newTab(extTarget(id, opt).replace('ctx=page', 'ctx=options'));
    },
    backgroundWindow(id) { return bgFrames[id] ? bgFrames[id].contentWindow : null; },
    reload(id) { stopBackground(id); startBackground(id); },
    notify(id, title, message) { showToast(`${(cws[id] || {}).name || 'Extension'}: ${[title, message].filter(Boolean).join(' · ')}`); },
    closePopup() { closeExtPopup(); },
    offscreen(id, url) {
      if (!url) {
        if (offscreenFrames[id]) { offscreenFrames[id].remove(); delete offscreenFrames[id]; }
        return;
      }
      if (offscreenFrames[id]) throw new Error('Only a single offscreen document may be created.');
      const f = document.createElement('iframe');
      f.dataset.url = location.origin + extFileUrl(id, url.split('?')[0]);
      f.src = extFileUrl(id, url) + (url.includes('?') ? '&' : '?') + 'ctx=offscreen';
      $('extBackground').appendChild(f);
      offscreenFrames[id] = f;
      return new Promise((r) => { f.onload = () => r(); });
    },
    hasOffscreen(id) { return !!offscreenFrames[id]; },
    getContexts(id, f) {
      const files = location.origin + extFileUrl(id, '');
      const list = [];
      if (offscreenFrames[id]) list.push({ contextType: 'OFFSCREEN_DOCUMENT', documentUrl: offscreenFrames[id].dataset.url });
      if (bgFrames[id]) list.push({ contextType: 'BACKGROUND', documentUrl: files + ((cws[id] || {}).backgroundFile || '') });
      if (popupFor === id) list.push({ contextType: 'POPUP', documentUrl: $('extPopupFrame').src.split('?')[0] });
      return list
        .filter((x) => !f.contextTypes || f.contextTypes.includes(x.contextType))
        .filter((x) => !f.documentUrls || f.documentUrls.some((u) => u.split('?')[0] === x.documentUrl))
        .map((x, i) => Object.assign({ contextId: `${id}-${i}`, frameId: -1, tabId: -1, windowId: -1, incognito: false, documentOrigin: location.origin }, x));
    },

    // tab audio capture
    tabCaptureId(tabId) {
      const t = tabId == null ? active() : tabs.find((x) => x.id === tabId);
      if (!t || !t.url || isInternal(t.url)) throw new Error('Cannot capture a tab with an active stream or a built-in page');
      const sid = `pd-capture-${t.id}-${Math.random().toString(36).slice(2, 10)}`;
      captureIds[sid] = t.id;
      return sid;
    },
    tabCaptureStream(sid) {
      const t = tabs.find((x) => x.id === captureIds[sid]);
      if (!t) throw new Error('The tab to capture is gone');
      const a = tabAudio(t);
      if (!a.capture) {
        a.capture = a.ctx.createMediaStreamDestination();
        try { a.input.disconnect(a.gain); } catch (e) {}
        a.input.connect(a.capture);
        cwsEmitAll('tabCapture.onStatusChanged', [{ tabId: t.id, status: 'active', fullscreen: false }]);
      }
      if (a.ctx.state === 'suspended') a.ctx.resume().catch(() => {});
      hookMedia(t, a);
      return a.capture.stream;
    },
    capturedTabs() {
      return tabs.filter((t) => audio.get(t.id) && audio.get(t.id).capture).map((t) => ({ tabId: t.id, status: 'active', fullscreen: false }));
    },

    // chrome.cookies, on the sites' cookies in this profile's jar (pd~<domain>~<name>, see
    // server.js). Values come from document.cookie, so HttpOnly cookies (which scripts can't
    // read) are left out of get/getAll rather than handed over with a blank value an extension
    // might write back; remove() still removes them, through the server.
    async cookies(extId, op, d) {
      const p = cookie('__pd_profile');
      const pre = p && p !== 'default' && /^[a-z0-9]{1,16}$/.test(p) ? `pd.${p}~` : 'pd~';
      const hostOfUrl = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (e) { throw new Error('Invalid url: ' + u); } };
      const matches = (key, host) => (key[0] === '.' ? host === key.slice(1) || host.endsWith(key) : host === key);
      const toCookie = (c) => ({
        name: c.name, value: c.value, domain: c.key, hostOnly: c.key[0] !== '.', path: '/', secure: false,
        httpOnly: false, sameSite: 'lax', session: true, storeId: '0',
      });
      const jar = () => document.cookie.split(/;\s*/).map((s) => {
        const eq = s.indexOf('=');
        const t = s.indexOf('~', pre.length);
        if (!s.startsWith(pre) || eq < 0 || t < 0 || t > eq) return null;
        return { full: s.slice(0, eq), key: s.slice(pre.length, t), name: s.slice(t + 1, eq), value: s.slice(eq + 1) };
      }).filter(Boolean);
      const changed = (cookieObj, removed, cause) => cwsEmitAll('cookies.onChanged', [{ removed, cookie: cookieObj, cause }]);
      if (op === 'getAll' || op === 'get') {
        const host = d.url ? hostOfUrl(d.url) : null;
        const dom = d.domain ? String(d.domain).toLowerCase().replace(/^\./, '') : null;
        const list = jar().filter((c) => (!host || matches(c.key, host)) && (d.name == null || c.name === d.name) &&
          (!dom || c.key.replace(/^\./, '') === dom || c.key.replace(/^\./, '').endsWith('.' + dom)) &&
          (d.session !== false) && (d.secure !== true) && (d.hostOnly == null || (c.key[0] !== '.') === d.hostOnly));
        // Most specific domain first, like Chrome.
        list.sort((a, b) => b.key.length - a.key.length);
        return op === 'get' ? (list[0] ? toCookie(list[0]) : null) : list.map(toCookie);
      }
      if (op === 'set') {
        const host = hostOfUrl(d.url);
        const key = d.domain ? '.' + String(d.domain).toLowerCase().replace(/^\./, '') : host;
        if (!matches(key, host)) throw new Error(`Failed to parse or set cookie named "${d.name || ''}".`);
        const name = String(d.name || '');
        const value = String(d.value == null ? '' : d.value);
        if (/[;,\s=]/.test(name) || /[;\r\n]/.test(value)) throw new Error(`Failed to parse or set cookie named "${name}".`);
        let attrs = '; path=/; samesite=lax';
        if (typeof d.expirationDate === 'number') attrs += '; expires=' + new Date(d.expirationDate * 1000).toUTCString();
        document.cookie = `${pre}${key}~${name}=${value}${attrs}`;
        const out = toCookie({ key, name, value });
        if (typeof d.expirationDate === 'number') { out.session = false; out.expirationDate = d.expirationDate; }
        changed(out, false, 'explicit');
        return out;
      }
      if (op === 'remove') {
        const host = hostOfUrl(d.url);
        let keys = [];
        try {
          const all = await (await fetch('/__pd/cookies', { cache: 'no-store' })).json();
          Object.values(all.sites || {}).forEach((list) => list.forEach((c) => {
            if (c.name === d.name && matches(c.domain, host)) keys.push(c.key);
          }));
        } catch (e) {
          keys = jar().filter((c) => c.name === d.name && matches(c.key, host)).map((c) => c.full);
        }
        if (!keys.length) return null;
        await fetch('/__pd/cookies/delete?' + keys.map((k) => 'key=' + encodeURIComponent(k)).join('&'), { method: 'POST' });
        keys.forEach((k) => changed(toCookie({ key: k.slice(pre.length, k.indexOf('~', pre.length)), name: d.name, value: '' }), true, 'explicit'));
        return { url: d.url, name: d.name, storeId: '0' };
      }
      throw new Error('Unknown cookies call');
    },

    // installing (used by the Chrome Web Store page)
    isInstalled(id) { return !!cws[id]; },
    requestInstall(id, name) { openInstallDialog(id, name); },
    requestUninstall(id) { removeCwsExtension(id); },
  };
  window.__pdExtHost = host;

  function cwsEmitAll(name, args) { cwsEnabled().forEach((id) => host.emit(id, name, args)); }

  function iconFrom(id, d) {
    if (d.path) {
      const p = typeof d.path === 'string' ? d.path : d.path[Object.keys(d.path).map(Number).sort((a, b) => b - a)[0]];
      return p ? extFileUrl(id, p) : null;
    }
    if (d.imageData) {
      const img = d.imageData.width ? d.imageData : d.imageData[Object.keys(d.imageData).map(Number).sort((a, b) => b - a)[0]];
      try {
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
        return cv.toDataURL();
      } catch (e) { return null; }
    }
    return null;
  }

  // ----- background pages -----
  // They run on the same thread as your tabs, and uBlock Origin's builds its filter
  // engines when it starts (~2.5 s of work, more on a new profile, which compiles every
  // list). So at startup they wait until you pause: the pages you open have loaded and
  // nothing has started loading for BG_IDLE_MS (or 8 s with no page opened, or until you
  // open an extension's pop-up, or BG_MAX_WAIT at most). Starting them right after the
  // first page froze the next page you opened for most of a second. Messages and
  // connections from content scripts in the meantime are held and delivered once the
  // background is up; the server already blocks ads and hides them meanwhile.
  const deferredBg = new Set();
  const bgReady = {};
  const bgWaiters = {}; // id -> callbacks waiting for its background
  let deferTimer = null;
  var BG_IDLE_MS = 2000, BG_MAX_WAIT = 20000, bgIdleTimer = null, bgSince = Date.now();
  function startBackgroundLater(id) {
    if (bgFrames[id] || deferTimer === 'released') return startBackground(id);
    deferredBg.add(id);
    if (!deferTimer) deferTimer = setTimeout(releaseWhenIdle, 8000);
  }
  // (Re)start the wait for a quiet moment: called when a page finishes loading and when one starts.
  function releaseWhenIdle() {
    if (deferTimer === 'released' || !deferredBg.size) return;
    clearTimeout(bgIdleTimer);
    bgIdleTimer = setTimeout(() => {
      bgIdleTimer = null;
      if (tabs.some((t) => t.loading) && Date.now() - bgSince < BG_MAX_WAIT) return releaseWhenIdle();
      if (window.requestIdleCallback) requestIdleCallback(releaseBackgrounds, { timeout: 1000 });
      else releaseBackgrounds();
    }, Math.max(0, Math.min(BG_IDLE_MS, bgSince + BG_MAX_WAIT - Date.now())));
  }
  function releaseBackgrounds() {
    if (deferTimer === 'released') return;
    clearTimeout(deferTimer);
    clearTimeout(bgIdleTimer);
    deferTimer = 'released';
    // One after another, so they don't all land in the same moment.
    [...deferredBg].forEach((id, i) => setTimeout(() => { deferredBg.delete(id); startBackground(id); }, i * 300));
  }
  function startDeferredNow(id) {
    if (!deferredBg.has(id)) return;
    deferredBg.delete(id);
    startBackground(id);
  }
  function bgPending(id) { return deferredBg.has(id) || (!!bgFrames[id] && !bgReady[id]); }
  function whenBgReady(id, fn) { (bgWaiters[id] || (bgWaiters[id] = [])).push(fn); }

  function startBackground(id) {
    if (bgFrames[id] || !cws[id] || !cws[id].enabled || !cws[id].background || brandHides(id)) return;
    const f = document.createElement('iframe');
    f.src = `/__pd/ext/${id}/background.html`;
    bgReady[id] = false;
    f.addEventListener('load', () => {
      // Its scripts have run and registered their listeners: deliver what was held.
      bgReady[id] = true;
      const waiting = bgWaiters[id] || [];
      delete bgWaiters[id];
      waiting.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
      host.emit(id, 'runtime.onStartup', []);
      const flag = `pdext:${id}:installed`;
      let first = false;
      try { first = !localStorage.getItem(flag); localStorage.setItem(flag, '1'); } catch (e) {}
      if (first) host.emit(id, 'runtime.onInstalled', [{ reason: 'install' }]);
    }, { once: true });
    $('extBackground').appendChild(f);
    bgFrames[id] = f;
  }
  function stopBackground(id) {
    deferredBg.delete(id);
    delete bgReady[id];
    const waiting = bgWaiters[id] || []; // nothing will answer them now
    delete bgWaiters[id];
    waiting.forEach((fn) => { try { fn(); } catch (e) {} });
    if (bgFrames[id]) { bgFrames[id].remove(); delete bgFrames[id]; }
    if (offscreenFrames[id]) { offscreenFrames[id].remove(); delete offscreenFrames[id]; }
  }

  // ----- toolbar buttons + pop-up -----
  let popupFor = null;
  let extActionsKey = '';
  function renderExtActions() {
    const wrap = $('extActions');
    const t = active();
    syncToolbarExts();
    // Work out what the buttons should look like, and leave them alone if nothing changed
    // (this runs on every tab update, and rebuilding would reload every icon).
    const want = [];
    cwsEnabled().forEach((id) => {
      const x = cws[id];
      if (!x.action) return;
      if (!isPinned(id) && popupFor !== id) return; // lives in the Extensions menu
      const s = extUI[id] || {};
      // uBlock Origin's button counts what the server blocked on this tab.
      const badgeText = id === UBLOCK_ID ? (t && t.blocked ? (t.blocked > 99 ? '99+' : String(t.blocked)) : '')
        : t && s.tabBadge && t.id in s.tabBadge ? s.tabBadge[t.id] : s.badge;
      want.push({
        id, title: s.title || x.action.title || x.name, disabled: !!s.disabled,
        icon: s.icon || extFileUrl(id, x.action.icon || x.icon), badge: badgeText || '', color: s.color || '',
      });
    });
    const key = JSON.stringify(want);
    if (key === extActionsKey && wrap.childElementCount === want.length) return;
    extActionsKey = key;
    // Update the buttons in place rather than rebuilding them: badges (uBlock Origin's count
    // above all) change many times a second while a page loads, and a button replaced between
    // pressing and releasing the mouse never gets its click, so extensions "didn't open".
    const have = new Map();
    wrap.querySelectorAll(':scope > .ext-action').forEach((b) => have.set(b.dataset.ext, b));
    want.forEach((w, i) => {
      let b = have.get(w.id);
      have.delete(w.id);
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'tool-btn ext-action';
        b.dataset.ext = w.id;
        const img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        img.addEventListener('error', () => { if (img.getAttribute('src') !== LOGO) img.src = LOGO; });
        b.appendChild(img);
      }
      if (b.title !== w.title) { b.title = w.title; b.setAttribute('aria-label', w.title); }
      b.disabled = w.disabled;
      const img = b.querySelector('img');
      if (img.dataset.want !== w.icon) { img.dataset.want = w.icon; img.src = w.icon; }
      let badge = b.querySelector('.ext-badge');
      if (w.badge) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'badge ext-badge'; b.appendChild(badge); }
        if (badge.textContent !== w.badge) badge.textContent = w.badge;
        badge.style.background = w.color || '';
      } else if (badge) badge.remove();
      if (wrap.children[i] !== b) wrap.insertBefore(b, wrap.children[i] || null);
    });
    have.forEach((b) => b.remove());
  }
  // One handler for all of them (buttons come and go; this never misses a click).
  $('extActions').addEventListener('click', (e) => {
    const b = e.target.closest('.ext-action');
    if (!b || b.disabled) return;
    e.stopPropagation();
    clickExtAction(b.dataset.ext, true);
  });

  // What clicking an extension's button does: open (or close) its pop-up, or tell it it was
  // clicked. `toggle`: a second click on the toolbar button closes the pop-up, like Chrome.
  let popupOpenedAt = 0;
  function clickExtAction(id, toggle) {
    const x = cws[id];
    if (!x || !x.action) return;
    const s = extUI[id] || {};
    const popup = s.popup != null ? s.popup : x.action.popup;
    if (popup) {
      if (popupFor === id) {
        // A double-click shouldn't open and instantly close it again.
        if (toggle && Date.now() - popupOpenedAt > 350) closeExtPopup();
        return;
      }
      openExtPopup(id);
      return;
    }
    // No pop-up: the extension's background page handles the click. If it hasn't started yet
    // (backgrounds wait for a quiet moment, see startBackgroundLater), start it now and pass
    // the click on once it's listening, rather than dropping it.
    const info = tabInfo(active());
    const fire = () => host.emit(id, 'action.onClicked', [info]);
    startDeferredNow(id);
    if (bgPending(id)) whenBgReady(id, fire); else fire();
  }

  // ----- Extensions menu (the puzzle piece) -----
  // Like Chrome: only pinned extensions keep a button on the toolbar; the rest live in this
  // menu. uBlock Origin is pinned by default. An unpinned extension's button shows only
  // while its pop-up is open.
  const BUILTIN_BTNS = { 'volume-boost': ['volumeWrap', 'volumeBtn', 'volumePanel'], 'dark-mode': ['darkWrap', 'darkBtn', 'darkPanel'] };
  const PIN_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6l-1 5.5 3 3v1.5H7V12l3-3-1-5.5Z" fill="currentColor" fill-opacity="var(--pin-fill, 0)" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 13.5V20.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const isPinned = (id) => (id in extPins ? !!extPins[id] : id === UBLOCK_ID);
  function menuExts() {
    const list = EXTENSIONS.filter((x) => installed(x.id)).map((x) => ({ id: x.id, name: x.name, builtin: x }));
    cwsEnabled().forEach((id) => { if (cws[id].action) list.push({ id, name: cws[id].name }); });
    return list;
  }
  function syncToolbarExts() {
    Object.keys(BUILTIN_BTNS).forEach((id) => {
      const [wrap, , panel] = BUILTIN_BTNS[id];
      $(wrap).hidden = !installed(id) || !(isPinned(id) || !$(panel).hidden);
    });
    $('extMenuWrap').hidden = !menuExts().length;
    if ($('extMenuWrap').hidden) closeExtMenu();
  }
  function setPinned(id, on) {
    extPins[id] = on;
    save('pd-ext-pinned', extPins);
    renderExtActions();
    renderExtMenu();
  }
  function closeExtMenu() {
    $('extMenu').hidden = true;
    $('extMenuBtn').setAttribute('aria-expanded', 'false');
  }
  // Clicking an extension in the menu does what its toolbar button would.
  function activateExt(id) {
    if (BUILTIN_BTNS[id]) return $(BUILTIN_BTNS[id][1]).click();
    clickExtAction(id, false);
  }
  function renderExtMenu() {
    const list = $('extMenuList');
    list.innerHTML = '';
    menuExts().forEach((e) => {
      const row = document.createElement('div');
      row.className = 'ext-menu__row';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'ext-menu__open';
      open.setAttribute('role', 'menuitem');
      const icon = document.createElement('span');
      icon.className = 'ext-menu__icon';
      if (e.builtin) {
        icon.style.background = e.builtin.color;
        icon.innerHTML = e.builtin.icon;
      } else {
        const x = cws[e.id];
        const img = document.createElement('img');
        img.alt = '';
        img.src = (extUI[e.id] || {}).icon || extFileUrl(e.id, x.action.icon || x.icon);
        img.onerror = () => { img.onerror = null; img.src = LOGO; };
        icon.appendChild(img);
      }
      const name = document.createElement('span');
      name.className = 'ext-menu__name';
      name.textContent = e.name;
      open.append(icon, name);
      open.addEventListener('click', (ev) => { ev.stopPropagation(); closeExtMenu(); activateExt(e.id); });
      const pinned = isPinned(e.id);
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'ext-menu__pin' + (pinned ? ' is-pinned' : '');
      pin.setAttribute('aria-pressed', String(pinned));
      pin.title = `${pinned ? 'Unpin' : 'Pin'} ${e.name}`;
      pin.setAttribute('aria-label', pin.title);
      pin.innerHTML = PIN_SVG;
      if (pinned) pin.style.setProperty('--pin-fill', '1');
      pin.addEventListener('click', (ev) => { ev.stopPropagation(); setPinned(e.id, !pinned); });
      row.append(open, pin);
      list.appendChild(row);
    });
  }
  $('extMenuBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = $('extMenu').hidden;
    closeExtPanels();
    closeExtPopup();
    closeMenu();
    if (!opening) return;
    renderExtMenu();
    $('extMenu').hidden = false;
    $('extMenuBtn').setAttribute('aria-expanded', 'true');
  });
  $('extMenu').addEventListener('click', (e) => e.stopPropagation());
  $('extMenuManage').addEventListener('click', () => { closeExtMenu(); openInternal(EXTENSIONS_URL); });
  document.addEventListener('click', closeExtMenu);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeExtMenu(); });

  function openExtPopup(id) {
    startDeferredNow(id); // its pop-up talks to its background page
    const x = cws[id];
    const s = extUI[id] || {};
    const popup = s.popup != null ? s.popup : x && x.action && x.action.popup;
    if (!popup) return;
    closeExtPanels();
    closeMenu();
    if (id === UBLOCK_ID) wireUblockPopup();
    popupFor = id;
    popupOpenedAt = Date.now();
    const frame = $('extPopupFrame');
    stopPopupFit();
    frame.style.width = '360px';
    frame.style.height = '120px';
    frame.src = extFileUrl(id, popup) + (popup.includes('?') ? '&' : '?') + 'ctx=popup';
    $('extPopup').hidden = false;
    renderExtActions();
  }
  function closeExtPopup() {
    const was = popupFor;
    popupFor = null;
    stopPopupFit();
    if (was && !isPinned(was)) renderExtActions();
    $('extPopup').hidden = true;
    $('extPopupFrame').src = 'about:blank';
  }
  // Size the pop-up to its content, like Chrome does (up to 800 x 600, and the window).
  let popupFit = null; // { ro, timer } for the pop-up document showing now
  function stopPopupFit() {
    if (!popupFit) return;
    try { popupFit.ro && popupFit.ro.disconnect(); } catch (e) {}
    clearInterval(popupFit.timer);
    popupFit = null;
  }
  $('extPopupFrame').addEventListener('load', () => {
    const frame = $('extPopupFrame');
    let doc, win;
    try { doc = frame.contentDocument; win = frame.contentWindow; } catch (e) { return; }
    if (!doc || !doc.documentElement || !popupFor) return;
    stopPopupFit();
    const fit = () => {
      if (!doc.documentElement) return;
      const body = doc.body || doc.documentElement;
      const w = Math.max(doc.documentElement.scrollWidth, body.scrollWidth);
      const h = Math.max(doc.documentElement.scrollHeight, body.scrollHeight);
      const top = $('extPopup').getBoundingClientRect().top;
      const maxH = Math.max(120, Math.min(600, innerHeight - top - 12));
      const W = Math.min(800, innerWidth - 24, Math.max(160, w)) + 'px';
      const H = Math.min(maxH, Math.max(40, h)) + 'px';
      if (frame.style.width !== W) frame.style.width = W;
      if (frame.style.height !== H) frame.style.height = H;
    };
    fit();
    popupFit = { ro: null, timer: 0 };
    try {
      popupFit.ro = new ResizeObserver(fit);
      popupFit.ro.observe(doc.documentElement);
      if (doc.body) popupFit.ro.observe(doc.body);
    } catch (e) {}
    // Pop-ups that build themselves after loading (most do) settle within a second or two.
    let n = 0;
    const timer = setInterval(() => { fit(); if (++n >= 8) clearInterval(timer); }, 250);
    popupFit.timer = timer;
    // Keys typed in the pop-up stay in it: Escape closes it from there too.
    try {
      win.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) closeExtPopup(); });
      // Clicking into the page (another frame) closes it, like clicking anywhere outside a pop-up in Chrome.
      win.addEventListener('blur', () => setTimeout(closePopupIfFocusLeft, 0));
    } catch (e) {}
    try { frame.focus(); } catch (e) {}
  });
  // Focus went to a page or another frame (clicks there never reach this document).
  function closePopupIfFocusLeft() {
    if (!popupFor || Date.now() - popupOpenedAt < 300) return;
    const a = document.activeElement;
    if (a && a.tagName === 'IFRAME' && a !== $('extPopupFrame')) closeExtPopup();
  }
  addEventListener('blur', () => setTimeout(closePopupIfFocusLeft, 0));
  $('extPopup').addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => { if (popupFor) closeExtPopup(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && popupFor) closeExtPopup(); });

  // ----- installing / removing -----
  let pendingInstall = null; // a Chrome Web Store ID
  const extDialogText = document.querySelector('#extDialog .dialog__text');
  const extDialogNote = document.querySelector('#extDialog .dialog__note');
  const CWS_DIALOG = [extDialogText.innerHTML, extDialogNote.innerHTML];
  function openInstallDialog(id, name) {
    if (!/^[a-p]{32}$/.test(id)) return showToast("That doesn't look like a Chrome Web Store extension");
    if (cws[id]) return showToast(`${cws[id].name} is already added`);
    pendingInstall = id;
    [extDialogText.innerHTML, extDialogNote.innerHTML] = CWS_DIALOG;
    $('extDialogTitle').textContent = `Add “${name || 'this extension'}”?`;
    $('extDialogError').hidden = true;
    $('extDialogAdd').disabled = false;
    $('extDialogAdd').textContent = 'Add extension';
    $('extDialog').hidden = false;
    $('extDialogAdd').focus();
  }
  function closeInstallDialog() { $('extDialog').hidden = true; pendingInstall = null; }
  $('extDialogCancel').addEventListener('click', closeInstallDialog);
  $('extDialog').addEventListener('click', (e) => { if (e.target === $('extDialog')) closeInstallDialog(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('extDialog').hidden) closeInstallDialog(); });

  $('extDialogAdd').addEventListener('click', async () => {
    const id = pendingInstall;
    if (!id) return;
    $('extDialogAdd').disabled = true;
    $('extDialogAdd').textContent = 'Adding…';
    try {
      const meta = await installCws(id);
      closeInstallDialog();
      showToast(`Added ${meta.name} to the browser`);
    } catch (err) {
      $('extDialogError').textContent = err.message;
      $('extDialogError').hidden = false;
      $('extDialogAdd').disabled = false;
      $('extDialogAdd').textContent = 'Try again';
    }
  });

  async function downloadCws(id) {
    const r = await fetch('/__pd/ext/install?id=' + id, { method: 'POST' });
    const data = await r.json().catch(() => ({ error: 'Something went wrong' }));
    if (!r.ok) throw new Error(data.error || 'Something went wrong');
    return data;
  }

  function rememberCws(meta, enabled) {
    cws[meta.id] = {
      name: meta.name, description: meta.description, version: meta.version, icon: meta.icon,
      action: meta.action, options: meta.options, background: !!meta.background,
      backgroundFile: meta.background && (meta.background.file || (meta.background.files || [])[0]) || '',
      enabled: enabled !== false, contentScripts: meta.contentScripts.length,
      theme: meta.theme || null, local: !!meta.local,
      firefox: meta.firefox || null, // a Firefox add-on: { guid, slug }
    };
    saveCws();
  }

  async function installCws(id) {
    return finishInstall(await downloadCws(id));
  }
  function finishInstall(meta) {
    const id = meta.id;
    rememberCws(meta, true);
    soleTheme(id);
    saveCws();
    syncExtCookie();
    startBackground(id);
    renderExtActions();
    renderStore();
    return meta;
  }

  function setCwsEnabled(id, on) {
    if (!cws[id]) return;
    cws[id].enabled = on;
    if (on) soleTheme(id);
    saveCws();
    syncExtCookie();
    if (on) startBackground(id); else stopBackground(id);
    renderExtActions();
    renderStore();
    reloadForBlocking(id);
  }

  // ----- uBlock Origin's pop-up shows what the server does -----
  // uBlock Origin can't see requests here (no webRequest), so its own numbers would all be
  // 0. Its pop-up asks its background page for data; we answer the questions about the
  // page with what the server blocked and allowed on that tab, and its power button
  // switches blocking for the site on the server (the __pd_allow cookie).
  const ublockBg = () => { try { return bgFrames[UBLOCK_ID].contentWindow; } catch (e) { return null; } };
  const ublockOnFor = (url) => !allowList().includes(hostOf(url));

  function ublockPopupData(r, t) {
    if (!r || typeof r !== 'object' || !t || !t.url || isInternal(t.url)) return r;
    const w = ublockBg();
    const domainOf = (h) => { try { return w.µBlock.domainFromHostname(h) || h; } catch (e) { return h; } };
    const counts = (b, a) => ({ blocked: { any: b, frame: 0, script: 0 }, allowed: { any: a, frame: 0, script: 0 } });
    let host;
    try { host = new URL(t.url).hostname.replace(/^\[|\]$/g, ''); } catch (e) { return r; }
    const dict = {};
    const add = (h, b, a) => {
      const d = domainOf(h);
      if (!dict[d]) dict[d] = { domain: d, counts: counts(0, 0) };
      if (!dict[h]) dict[h] = { domain: d, counts: counts(0, 0) };
      dict[h].counts.blocked.any += b;
      dict[h].counts.allowed.any += a;
    };
    add(host, 0, 1); // the page itself
    let allowed = 1;
    Object.entries(t.allowedBy || {}).forEach(([h, n]) => { add(h, 0, n); allowed += n; });
    Object.entries(t.blockedBy || {}).forEach(([h, n]) => add(h, n, 0));
    return Object.assign(r, {
      tabId: t.id, tabTitle: t.title || '', rawURL: t.url, pageURL: t.url,
      pageHostname: host, pageDomain: domainOf(host),
      pageCounts: counts(t.blocked || 0, allowed), hostnameDict: dict, cnameMap: [],
      isTrustedSite: !ublockOnFor(t.url),
      globalBlockedRequestCount: stats.total || 0, globalAllowedRequestCount: stats.allowed || 0,
      contentLastModified: t.changedAt || 0, canElementPicker: false,
    });
  }

  function wireUblockPopup() {
    const w = ublockBg();
    let l;
    try { l = w.vAPI.messaging.listeners.get('popupPanel'); } catch (e) { return; }
    if (!l || l.pdWired) return;
    const orig = l.fn;
    const tabFor = (msg) => tabs.find((x) => x.id === msg.tabId) || active();
    l.fn = function (msg, details, callback) {
      switch (msg && msg.what) {
        case 'getPopupData': {
          const t = tabFor(msg);
          // Ask uBlock for the page-independent parts (settings, firewall), then fill in the page.
          return orig.call(this, Object.assign({}, msg, { tabId: undefined }), details, (r) => callback(ublockPopupData(r, t)));
        }
        case 'hasPopupContentChanged': {
          const t = tabFor(msg);
          callback(!!t && (t.changedAt || 0) !== msg.contentLastModified);
          return;
        }
        case 'toggleTrustedStatus': { // the big power button: msg.state is true when turned off
          const t = tabFor(msg);
          if (t && t.url && !isInternal(t.url)) {
            const key = hostOf(t.url);
            const list = allowList().filter((h) => h !== key);
            if (msg.state) list.push(key);
            setCookie('__pd_allow', list.join(','));
            resetBlocked(t);
            show(t, t.url); // reload so the change takes effect
          }
          callback();
          return;
        }
        case 'reloadTab': {
          const t = tabFor(msg);
          if (t && t.url && !isInternal(t.url)) { resetBlocked(t); show(t, t.url); }
          callback();
          return;
        }
      }
      return orig.apply(this, arguments);
    };
    l.pdWired = true;
  }

  // Turn a default extension back on, downloading it again if it was removed.
  async function turnOnDefault(id) {
    if (cws[id]) return setCwsEnabled(id, true);
    try { await installCws(id); reloadForBlocking(id); renderSecurity(); } catch (e) { showToast(e.message || "Couldn't add that extension"); }
  }

  // Blocking happens on the server, so reload the site in front to show the change.
  // (While uBlock Origin is off, the server marks ads "don't save", so none are left in
  // the browser's cache to sneak back in when it's turned on again.)
  function reloadForBlocking(id) {
    if (id !== UBLOCK_ID && id !== PRIVACY_BADGER_ID) return;
    const t = active();
    if (t && t.url && !isInternal(t.url)) show(t, t.url);
  }

  // Privacy cookies the server (privacyPrefs in server.js) and the page script (proxy/client.js) read.
  function syncShieldCookies() {
    setCookie('__pd_shield', '0');
    setCookie('__pd_ck', '');
    setCookie('__pd_noscript', '0');
    setCookie('__pd_fp', '0');
    // Fingerprinting protection's seed: new every session (a cookie without an expiry).
    if (!cookie('__pd_fps')) document.cookie = '__pd_fps=' + Math.random().toString(36).slice(2, 12) + '; path=/; samesite=lax';
    setCookie('__pd_social', '');
    setCookie('__pd_adonly', '0');
    setCookie('__pd_lists', '');
    setCookie('__pd_cf', '');
  }

  function removeCwsExtension(id) {
    const x = cws[id];
    const warn = id === UBLOCK_ID ? ' Ads and trackers will no longer be blocked.' : '';
    if (!x || !confirm(`Remove ${x.name} from the browser?${warn}`)) return;
    stopBackground(id);
    if (popupFor === id) closeExtPopup();
    delete cws[id];
    delete extUI[id];
    saveCws();
    try {
      Object.keys(localStorage).filter((k) => k.startsWith(`pdext:${id}:`)).forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
    syncExtCookie();
    renderExtActions();
    renderStore();
    reloadForBlocking(id);
    showToast(`${x.name} removed`);
  }

  // Store page cards for Chrome Web Store extensions.
  function renderCwsCards(grid, q) {
    let shown = 0;
    Object.keys(cws).forEach((id) => {
      const x = cws[id];
      if (brandHides(id)) return;
      if (q && !`${x.name} ${x.description} ${x.firefox ? 'firefox add-ons' : 'chrome web store'}`.toLowerCase().includes(q)) return;
      shown++;
      const card = document.createElement('article');
      card.className = 'ext-card is-installed' + (x.enabled ? '' : ' is-off');
      card.innerHTML =
        '<div class="ext-card__top"><div class="ext-icon ext-icon--img"><img alt=""></div>' +
        '<div class="ext-card__meta"><h3 class="ext-card__name"></h3><div class="ext-card__by"></div></div>' +
        '<label class="switch" title="On or off"><input type="checkbox"><span class="switch__track"></span></label></div>' +
        '<p class="ext-card__detail ext-card__detail--cws"></p>' +
        '<div class="ext-card__foot"><span class="ext-tag"></span><span class="ext-card__btns"></span></div>';
      const img = card.querySelector('img');
      const swatch = x.theme && !x.icon && themeSwatch(x.theme);
      if (swatch) img.parentNode.replaceChild(swatch, img);
      else {
        img.src = x.icon ? extFileUrl(id, x.icon) : LOGO;
        img.onerror = () => { img.onerror = null; img.src = LOGO; };
      }
      card.querySelector('.ext-card__name').textContent = x.name;
      card.querySelector('.ext-card__by').textContent =
        `${x.local ? 'Added from a file' : DEFAULT_EXTS.includes(id) ? 'Installed by default' : x.firefox ? 'Firefox Add-ons' : 'Chrome Web Store'}${x.firefox && x.local ? ' · Firefox add-on' : ''}${x.theme ? ' · Theme' : ''} · v${x.version}`;
      card.querySelector('.ext-card__detail').textContent = x.description ||
        (x.theme ? 'Changes the colours of the tab strip, toolbar and new tab page. Only one theme can be on at a time.' : 'No description.');
      const tag = card.querySelector('.ext-tag');
      tag.textContent = x.enabled ? (x.theme ? '✓ In use' : '✓ On') : 'Off';
      if (x.enabled) tag.classList.add('ext-tag--on');
      const toggle = card.querySelector('input');
      toggle.checked = x.enabled;
      toggle.setAttribute('aria-label', `${x.name} on or off`);
      toggle.addEventListener('change', () => setCwsEnabled(id, toggle.checked));
      const btns = card.querySelector('.ext-card__btns');
      if (x.options) {
        const o = document.createElement('button');
        o.type = 'button';
        o.className = 'link-btn';
        o.textContent = 'Options';
        o.addEventListener('click', () => host.openOptions(id));
        btns.appendChild(o);
      }
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'ext-btn ext-btn--remove';
      rm.textContent = 'Remove';
      rm.addEventListener('click', () => removeCwsExtension(id));
      btns.appendChild(rm);
      grid.appendChild(card);
    });
    return shown;
  }

  // A theme without an icon gets a little preview of its colours instead.
  function themeSwatch(th) {
    const c = th.colors || {};
    const css = (v) => v && `rgba(${v[0]},${v[1]},${v[2]},${v[3] == null ? 1 : v[3]})`;
    const frame = css(c.frame) || css(c.toolbar);
    const toolbar = css(c.toolbar) || frame;
    const page = css(c.ntp_background) || toolbar;
    if (!frame && !page) return null;
    const el = document.createElement('span');
    el.className = 'theme-swatch';
    el.style.background = `linear-gradient(${frame} 0 30%, ${toolbar} 30% 55%, ${page} 55%)`;
    if (th.images && th.images.theme_ntp_background) el.style.backgroundImage = `linear-gradient(${frame} 0 30%, ${toolbar} 30% 55%, transparent 55%)`;
    return el;
  }

  // ----- Adding your own extension: a .crx / .zip file, or an unpacked folder -----
  const MAX_UPLOAD = 60 * 1024 * 1024;

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // A plain (uncompressed) zip of the folder's files, so the server can unpack it like any package.
  function makeZip(entries) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    let centralSize = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const crc = crc32(e.data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true); // UTF-8 names
      local.setUint32(14, crc, true);
      local.setUint32(18, e.data.length, true);
      local.setUint32(22, e.data.length, true);
      local.setUint16(26, name.length, true);
      parts.push(local.buffer, name, e.data);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true);
      cd.setUint16(4, 20, true);
      cd.setUint16(6, 20, true);
      cd.setUint16(8, 0x0800, true);
      cd.setUint32(16, crc, true);
      cd.setUint32(20, e.data.length, true);
      cd.setUint32(24, e.data.length, true);
      cd.setUint16(28, name.length, true);
      cd.setUint32(42, offset, true);
      central.push(cd.buffer, name);
      offset += 30 + name.length + e.data.length;
      centralSize += 46 + name.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
  }

  async function uploadExtension(body) {
    if (body.size > MAX_UPLOAD) throw new Error('That extension is too big (the limit is 60 MB)');
    const r = await fetch('/__pd/ext/upload', { method: 'POST', body, headers: { 'content-type': 'application/octet-stream' } });
    const meta = await r.json().catch(() => ({ error: 'Something went wrong' }));
    if (!r.ok) throw new Error(meta.error || 'Something went wrong');
    const updating = !!cws[meta.id];
    const wasOn = updating ? cws[meta.id].enabled : true;
    stopBackground(meta.id);
    delete extUI[meta.id];
    rememberCws(meta, wasOn);
    if (wasOn) soleTheme(meta.id);
    saveCws();
    syncExtCookie();
    startBackground(meta.id);
    renderExtActions();
    renderStore();
    showToast(`${updating ? 'Updated' : 'Added'} ${meta.name}${meta.theme && wasOn ? ' — theme applied' : ''}`);
    return meta;
  }

  // A file's path inside the picked/dropped folder (or just its name).
  const relPath = (f) => f.webkitRelativePath || f.pdPath || f.name;

  async function uploadFiles(fileList) {
    const files = [...fileList].filter((f) => !/(^|\/)(\.git|node_modules|__MACOSX)\//.test(relPath(f)));
    if (!files.length) return;
    try {
      // One package file, or a folder (picked or dropped) that we zip up first.
      // (.xpi: a Firefox add-on, which Gecko's store offers.)
      if (files.length === 1 && !relPath(files[0]).includes('/') && /\.(crx|zip|xpi)$/i.test(files[0].name)) {
        await uploadExtension(files[0]);
        return;
      }
      if (!files.some((f) => /(^|\/)manifest\.json$/.test(relPath(f)))) {
        throw new Error('Pick a .crx or .zip file, or a folder with a manifest.json in it');
      }
      if (files.reduce((n, f) => n + f.size, 0) > MAX_UPLOAD) throw new Error('That extension is too big (the limit is 60 MB)');
      showToast('Adding extension…');
      const entries = [];
      for (const f of files) entries.push({ name: relPath(f), data: new Uint8Array(await f.arrayBuffer()) });
      await uploadExtension(makeZip(entries));
    } catch (err) {
      showToast(err.message || "Couldn't add that extension");
    }
  }

  $('extFileInput').addEventListener('change', (e) => { uploadFiles(e.target.files); e.target.value = ''; });
  $('extFolderInput').addEventListener('change', (e) => { uploadFiles(e.target.files); e.target.value = ''; });
  $('addExtFile').addEventListener('click', () => $('extFileInput').click());
  $('addExtFolder').addEventListener('click', () => $('extFolderInput').click());

  // Dropping a package or a folder anywhere on the Extensions page adds it.
  async function droppedFiles(dt) {
    const items = [...(dt.items || [])].map((it) => it.webkitGetAsEntry && it.webkitGetAsEntry()).filter(Boolean);
    if (!items.length) return [...dt.files];
    const out = [];
    const walk = async (entry, prefix) => {
      if (entry.isFile) {
        const f = await new Promise((res, rej) => entry.file(res, rej));
        f.pdPath = prefix + f.name;
        out.push(f);
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch;
        do {
          batch = await new Promise((res, rej) => reader.readEntries(res, rej));
          for (const child of batch) await walk(child, prefix + entry.name + '/');
        } while (batch.length);
      }
    };
    for (const entry of items) await walk(entry, '');
    return out;
  }
  storeView.addEventListener('dragover', (e) => {
    if (![...(e.dataTransfer.types || [])].includes('Files')) return;
    e.preventDefault();
    storeView.classList.add('is-dropping');
  });
  storeView.addEventListener('dragleave', (e) => { if (!storeView.contains(e.relatedTarget)) storeView.classList.remove('is-dropping'); });
  storeView.addEventListener('drop', async (e) => {
    e.preventDefault();
    storeView.classList.remove('is-dropping');
    uploadFiles(await droppedFiles(e.dataTransfer).catch(() => [...e.dataTransfer.files]));
  });

  $('browseWebStore').addEventListener('click', () => newTab(CWS_HOME));
  $('openWebStore').addEventListener('click', (e) => { e.preventDefault(); newTab(CWS_HOME); });
  $('cwsLinkForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const m = /([a-p]{32})/.exec($('cwsLink').value);
    if (!m) return showToast('Paste a Chrome Web Store link or extension ID');
    $('cwsLink').value = '';
    openInstallDialog(m[1], 'this extension');
  });

  // On start: make sure every added extension is still on the server (e.g. after a
  // redeploy wiped data/), quietly re-downloading if needed, then start them.
  // Default extensions are added once per browser; if you remove one, it stays removed.
  let defaultsAdded = load('pd-default-exts', []);
  DEFAULT_EXTS.forEach((id) => { if (cws[id] && !defaultsAdded.includes(id)) defaultsAdded.push(id); });
  save('pd-default-exts', defaultsAdded);
  const newDefaults = DEFAULT_EXTS.filter((id) => !defaultsAdded.includes(id) && !cws[id]);

  (async () => {
    syncExtCookie();
    for (const id of newDefaults) {
      try {
        rememberCws(await downloadCws(id), true);
        defaultsAdded = defaultsAdded.concat(id);
        save('pd-default-exts', defaultsAdded);
      } catch (e) {} // couldn't download right now: try again next time
    }
    if (newDefaults.length) {
      syncExtCookie();
      reloadForBlocking(UBLOCK_ID);
    }
    const gone = [];
    for (const id of Object.keys(cws)) {
      try {
        const r = await fetch('/__pd/ext/meta?id=' + id, { cache: 'no-store' });
        if (r.ok) rememberCws(await r.json(), cws[id].enabled);
        else if (r.status === 404 && cws[id].local) { gone.push(cws[id].name); delete cws[id]; saveCws(); continue; }
        else if (!cws[id].local) rememberCws(await downloadCws(id), cws[id].enabled);
      } catch (e) {}
      startBackgroundLater(id);
    }
    // Extensions added from a file can't be downloaded again if the server lost them.
    if (gone.length) showToast(`Add ${gone.join(', ')} again: its files are no longer on the server`);
    syncExtCookie();
    renderExtActions();
    renderStore();
  })();

  applyExtensions();

  // ---------- Settings (browser://settings) ----------
  const DEFAULT_SETTINGS = {
    layout: 'classic', tabsRight: false, autoExpand: false, history: true, e2e: false,
    clearOnClose: false, gpc: false, webrtcProtect: true,
    // Privacy and security sub-pages
    etp: 'standard', doh: 'default', dohProvider: 'cloudflare', dohUrl: '', dohWarn: true,
    httpsOnly: false, breachMessages: true, safeSites: true, safeDownloads: true, warnUnwanted: true,
    engine: DEFAULT_ENGINE, customEngines: [], suggestions: true, suggestHistory: true,
    // Layout
    centeredAddress: true, minimalUrl: false, addressProgress: false, frameless: false,
    // Appearance
    theme: 'system', toolbarHidden: [], roundedFrame: false, showHome: true, bookmarksBar: 'never', bookmarksTabGroups: true,
    tabCard: true, tabCardImages: true, tabCardMemory: false,
    fontSize: 16, fontStandard: '', fontMono: '', pageZoom: 100,
    // Performance
    perfAlerts: true, greyHibernated: true, keepActive: [], memorySaver: true, memoryLevel: 'balanced',
    preload: false, cpuTier: 0,
    // On startup, Home button, Browsing, and Customize
    kbStartup: 'ntp', kbStartupUrl: '', kbHome: 'ntp', kbHomeUrl: '', kbContextMenu: true, kbSwitchNewTab: false, kbWarnClose: true,
    kbAccent: '', kbTint: false, kbWall: '', kbWallColor: '#2b3a55', kbNtpClock: false, kbNtpShortcuts: true, kbNtpReport: true,
    // Gecko only (Firefox's settings): General, Home, Privacy > Permissions, and Reader View
    gkRestore: false, gkWarnQuit: true, gkWarnCloseTabs: true, gkSwitchNewTab: false, gkInsertAfter: true,
    gkTranslateTo: '', gkSpellcheck: true, gkContextMenu: true, gkAutoscroll: true, gkSmoothScroll: false,
    gkFindAsYouType: false, gkPip: true, gkUnderline: false, gkDocFonts: true,
    gkColors: 'never', gkColorText: '#000000', gkColorBg: '#ffffff', gkColorLink: '#0000ee', gkColorVisited: '#551a8b',
    gkHomepage: 'home', gkHomeUrl: '', gkNewTabPage: 'home', gkHomeSearch: true, gkHomeShortcuts: true, gkHomeReport: true,
    gkHomeRows: 1, gkWallpaperOn: false, gkWallpaper: '',
    gkAutoplay: 'allow', gkBlockPopups: true, gkPopupAllow: [], gkStripParams: false,
    gkPerms: {}, gkWarnExtInstall: true, gkExtInstallAllow: ['addons.mozilla.org', 'chromewebstore.google.com'],
    gkReaderTheme: 'auto', gkReaderFont: 'sans', gkReaderSize: 20, gkReaderWidth: 3,
  };
  const LAYOUTS = ['classic', 'dynamic', 'compact', 'vertical'];
  const THEME_NAMES = { system: 'Match system', dark: 'Dark', light: 'Light', black: 'True black (AMOLED)' };
  let settings = Object.assign({}, DEFAULT_SETTINGS, load('pd-settings', {}));
  if (!Array.isArray(settings.customEngines)) settings.customEngines = [];
  if (!Array.isArray(settings.toolbarHidden)) settings.toolbarHidden = [];
  if (!LAYOUTS.includes(settings.layout)) settings.layout = 'classic';
  if (!THEME_NAMES[settings.theme]) settings.theme = 'system';
  if (!['standard', 'strict', 'custom'].includes(settings.etp)) settings.etp = 'standard';
  if (!['default', 'custom', 'off'].includes(settings.doh)) settings.doh = 'default';

  // ---------- Search engines ----------
  function allEngines() { return ENGINES.concat(settings.customEngines); }
  function currentEngine() {
    return allEngines().find((e) => e.id === settings.engine) || ENGINES.find((e) => e.id === DEFAULT_ENGINE);
  }
  function engineByKeyword(word) {
    const w = word.toLowerCase();
    return allEngines().find((e) => e.keyword && e.keyword.toLowerCase() === w) || null;
  }
  function engineHost(eng) {
    try { return new URL(eng.search.split('%s').join('x')).hostname; } catch (e) { return ''; }
  }
  // Fills a .engine-icon with the engine's site icon (fetched through the proxy),
  // falling back to a colored letter.
  function paintEngineIcon(el, eng) {
    el.innerHTML = '';
    el.classList.remove('has-img');
    el.textContent = (eng.name[0] || '?').toUpperCase();
    el.style.setProperty('--eng-color', eng.color || '#6b6b6b');
    const host = engineHost(eng);
    if (!host || e2eOn()) return;
    const img = new Image();
    img.alt = '';
    img.onload = () => { el.textContent = ''; el.classList.add('has-img'); el.appendChild(img); };
    img.src = toProxy('https://icons.duckduckgo.com/ip3/' + host + '.ico');
  }

  function renderEngines() {
    const eng = currentEngine();
    $('engineName').textContent = eng.name;
    paintEngineIcon($('engineIcon'), eng);

    const picker = $('enginePicker');
    picker.innerHTML = '';
    allEngines().forEach((e) => {
      const label = document.createElement('label');
      label.className = 'engine-option';
      label.innerHTML = '<input type="radio" name="engine"><span class="engine-icon" aria-hidden="true"></span>' +
        '<span class="engine-option__name"></span>';
      const radio = label.querySelector('input');
      radio.value = e.id;
      radio.checked = e.id === eng.id;
      label.querySelector('.engine-option__name').textContent = e.name + (e.id === DEFAULT_ENGINE ? ' (default)' : '');
      paintEngineIcon(label.querySelector('.engine-icon'), e);
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        updateSetting('engine', e.id);
        toggleEnginePicker(false);
        showToast('Search engine set to ' + e.name);
      });
      picker.appendChild(label);
    });

    const listEl = $('engineList');
    listEl.innerHTML = '';
    allEngines().forEach((e) => {
      const row = document.createElement('div');
      row.className = 'engine-item';
      row.innerHTML = '<span class="engine-icon" aria-hidden="true"></span><span class="engine-item__name"></span>' +
        '<span class="engine-item__key"></span>';
      paintEngineIcon(row.querySelector('.engine-icon'), e);
      row.querySelector('.engine-item__name').textContent = e.name;
      row.querySelector('.engine-item__name').title = e.search;
      row.querySelector('.engine-item__key').textContent = e.keyword || '';
      if (e.id === eng.id) {
        const tag = document.createElement('span');
        tag.className = 'engine-item__tag';
        tag.textContent = 'In use';
        row.appendChild(tag);
      } else {
        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'link-btn';
        use.textContent = 'Use';
        use.addEventListener('click', () => { updateSetting('engine', e.id); showToast('Search engine set to ' + e.name); });
        row.appendChild(use);
      }
      if (e.custom) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'engine-item__del';
        del.title = 'Remove ' + e.name;
        del.setAttribute('aria-label', 'Remove ' + e.name);
        del.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
        del.addEventListener('click', () => {
          settings.customEngines = settings.customEngines.filter((x) => x !== e);
          if (settings.engine === e.id) settings.engine = DEFAULT_ENGINE;
          updateSetting('customEngines', settings.customEngines);
        });
        row.appendChild(del);
      }
      listEl.appendChild(row);
    });
  }

  function toggleEnginePicker(open) {
    $('enginePicker').hidden = !open;
    $('engineChange').setAttribute('aria-expanded', String(open));
    $('engineChange').textContent = open ? 'Done' : 'Change';
  }
  $('engineChange').addEventListener('click', () => toggleEnginePicker($('enginePicker').hidden));
  $('engineManageToggle').addEventListener('click', () => {
    const open = $('engineManage').hidden;
    $('engineManage').hidden = !open;
    $('engineManageToggle').setAttribute('aria-expanded', String(open));
  });

  $('engineAdd').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('engineAddName').value.trim();
    let keyword = $('engineAddKey').value.trim().replace(/\s+/g, '');
    let url = $('engineAddUrl').value.trim();
    if (!name || !keyword || !url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (!url.includes('%s')) return showToast('Put %s in the URL where the search should go');
    try { new URL(url.split('%s').join('x')); } catch (e) { return showToast("That URL doesn't look right"); }
    if (engineByKeyword(keyword)) return showToast(keyword + ' is already used by another search engine');
    settings.customEngines = settings.customEngines.concat([{ id: 'custom-' + Date.now().toString(36), name, keyword, search: url, custom: true }]);
    updateSetting('customEngines', settings.customEngines);
    $('engineAdd').reset();
    showToast('Added ' + name + ' · type ' + keyword + ' and a search in the address bar');
  });

  $('setSuggest').addEventListener('change', (e) => updateSetting('suggestions', e.target.checked));
  $('setSuggestHistory').addEventListener('change', (e) => updateSetting('suggestHistory', e.target.checked));

  // Layout classes live on <html> (index.html applies them before first paint too).
  function applySettings() {
    const vertical = settings.layout === 'vertical';
    window.__pdLook(settings);
    if (!settings.frameless) document.documentElement.classList.remove('chrome-reveal');

    document.querySelectorAll('input[name="layout"]').forEach((r) => { r.checked = r.value === settings.layout; });
    const right = $('setTabsRight');
    const expand = $('setAutoExpand');
    right.checked = settings.tabsRight;
    expand.checked = settings.autoExpand;
    right.disabled = expand.disabled = !vertical;
    document.querySelectorAll('[data-needs-vertical]').forEach((row) => row.classList.toggle('is-disabled', !vertical));
    $('setCenteredAddress').checked = settings.centeredAddress;
    $('setMinimalUrl').checked = settings.minimalUrl;
    $('setAddressProgress').checked = settings.addressProgress;
    $('setFrameless').checked = settings.frameless;

    // Appearance
    $('setTheme').value = settings.theme;
    const extTheme = activeThemeId();
    $('themeDesc').textContent = extTheme ? `Using the “${cws[extTheme].name}” theme extension` : THEME_NAMES[settings.theme];
    $('themeReset').disabled = !extTheme && settings.theme === DEFAULT_SETTINGS.theme;
    document.querySelectorAll('#toolbarCustom input[data-tb]').forEach((box) => {
      box.checked = !settings.toolbarHidden.includes(box.dataset.tb);
    });
    $('toolbarReset').disabled = !settings.toolbarHidden.length;
    $('setRoundedFrame').checked = settings.roundedFrame;
    $('setShowHome').checked = settings.showHome;
    $('homeDesc').textContent = settings.showHome ? 'New Tab page' : 'Disabled';
    $('setBookmarksBar').value = settings.bookmarksBar;
    $('setBookmarksTabGroups').checked = settings.bookmarksTabGroups;
    $('setBookmarksTabGroups').disabled = settings.bookmarksBar === 'never';
    $('bmGroupsRow').classList.toggle('is-disabled', settings.bookmarksBar === 'never');
    $('setTabCard').checked = settings.tabCard;
    $('setTabCardImages').checked = settings.tabCardImages;
    $('setTabCardMemory').checked = settings.tabCardMemory;
    $('setTabCardImages').disabled = $('setTabCardMemory').disabled = !settings.tabCard;
    document.querySelectorAll('[data-needs-tabcard]').forEach((row) => row.classList.toggle('is-disabled', !settings.tabCard));
    $('setFontSize').value = String(settings.fontSize);
    $('setFontStandard').value = settings.fontStandard;
    $('setFontMono').value = settings.fontMono;
    $('setPageZoom').value = String(settings.pageZoom);
    tabs.forEach(applyPageLook);
    renderBookmarks();
    const cur = active();
    if (cur && document.activeElement !== addressInput) addressInput.value = shownUrl(cur.url);

    // Privacy
    $('setHistory').checked = settings.history;
    const e2eBox = $('setE2e');
    e2eBox.checked = settings.e2e && E2E_SUPPORTED;
    e2eBox.disabled = !E2E_SUPPORTED;
    $('e2eRow').classList.toggle('is-disabled', !E2E_SUPPORTED);
    renderE2eStatus();
    $('setClearOnClose').checked = settings.clearOnClose;
    $('setGpc').checked = settings.gpc;
    $('setWebrtc').checked = settings.webrtcProtect !== false;
    syncPrivacyCookies();
    renderPrivacySubpages();
    renderSecurity();

    // Search engine + address bar
    renderEngines();
    $('setSuggest').checked = settings.suggestions;
    $('setSuggestHistory').checked = settings.suggestHistory;
    const hint = $('searchInput');
    if (hint) hint.placeholder = settings.engine === DEFAULT_ENGINE ? 'Search privately' : 'Search with ' + currentEngine().name;

    // Performance
    renderPerformance();
    // The password vault's pages follow the theme too.
    vaultThemeChanged();
    if (gkReady) gkApplySettings();
    if (kbReady) kbApplySettings();
  }

  function updateSetting(key, value) {
    settings[key] = value;
    save('pd-settings', settings);
    applySettings();
  }

  document.querySelectorAll('input[name="layout"]').forEach((r) => {
    r.addEventListener('change', () => { if (r.checked) updateSetting('layout', r.value); });
  });
  $('setTabsRight').addEventListener('change', (e) => updateSetting('tabsRight', e.target.checked));
  $('setAutoExpand').addEventListener('change', (e) => updateSetting('autoExpand', e.target.checked));

  // ---------- Layout + Appearance controls ----------
  const bindSwitch = (id, key, after) => $(id).addEventListener('change', (e) => { updateSetting(key, e.target.checked); if (after) after(); });
  const bindSelect = (id, key, num) => $(id).addEventListener('change', (e) => updateSetting(key, num ? Number(e.target.value) : e.target.value));
  bindSwitch('setCenteredAddress', 'centeredAddress');
  bindSwitch('setMinimalUrl', 'minimalUrl');
  bindSwitch('setAddressProgress', 'addressProgress');
  bindSwitch('setFrameless', 'frameless', () => {
    if (settings.frameless) showToast('Point at the top edge of the window to bring the toolbar back');
  });
  bindSwitch('setRoundedFrame', 'roundedFrame');
  bindSwitch('setShowHome', 'showHome');
  bindSwitch('setBookmarksTabGroups', 'bookmarksTabGroups');
  bindSwitch('setTabCard', 'tabCard', () => { hideTabCard(); render(); });
  bindSwitch('setTabCardImages', 'tabCardImages');
  bindSwitch('setTabCardMemory', 'tabCardMemory');
  bindSelect('setTheme', 'theme');
  bindSelect('setBookmarksBar', 'bookmarksBar');
  bindSelect('setFontSize', 'fontSize', true);
  bindSelect('setFontStandard', 'fontStandard');
  bindSelect('setFontMono', 'fontMono');
  bindSelect('setPageZoom', 'pageZoom', true);
  $('themeReset').addEventListener('click', () => {
    const extTheme = activeThemeId();
    if (extTheme) setCwsEnabled(extTheme, false);
    updateSetting('theme', DEFAULT_SETTINGS.theme);
  });
  $('toolbarReset').addEventListener('click', () => updateSetting('toolbarHidden', []));
  document.querySelectorAll('#toolbarCustom input[data-tb]').forEach((box) => {
    box.addEventListener('change', () => {
      const id = box.dataset.tb;
      const hidden = settings.toolbarHidden.filter((x) => x !== id);
      if (!box.checked) hidden.push(id);
      updateSetting('toolbarHidden', hidden);
    });
  });
  function bindDisclosure(toggleId, panelId) {
    $(toggleId).addEventListener('click', () => {
      const open = $(panelId).hidden;
      $(panelId).hidden = !open;
      $(toggleId).setAttribute('aria-expanded', String(open));
    });
  }
  bindDisclosure('toolbarCustomToggle', 'toolbarCustom');
  bindDisclosure('fontsToggle', 'fontsCustom');

  // ---------- Font size, fonts and page zoom on websites ----------
  // Pages come through the proxy on our own origin, so a style sheet can be added to
  // each one. :where() keeps the font rules at zero specificity, so they only fill in
  // for pages that don't set their own (like a browser's default font settings).
  function pageLookCss(tab) {
    let css = '';
    // Settings > Page zoom, times this tab's own zoom (Gecko's menu and Ctrl +/-).
    const zoom = settings.pageZoom * ((tab && tab.zoom) || 100) / 100;
    if (settings.fontSize !== 16) css += `:where(html){font-size:${settings.fontSize}px}`;
    if (settings.fontStandard) css += `:where(html){font-family:${settings.fontStandard}}`;
    if (settings.fontMono) css += `:where(code,pre,kbd,samp,tt){font-family:${settings.fontMono}}`;
    if (zoom !== 100) css += `html{zoom:${zoom / 100}}`;
    return css;
  }
  function applyPageLook(tab) {
    if (!tab || !tab.frame) return;
    hookFrameKeys(tab);
    if (filesReady) hookFrameFiles(tab);
    if (gkReady) gkHookFrame(tab);
    if (kbReady) kbHookFrame(tab);
    try {
      const win = tab.frame.contentWindow;
      const doc = win.document;
      const css = pageLookCss(tab);
      // A constructed sheet isn't blocked by a page's Content-Security-Policy; fall back to <style>.
      if (win.CSSStyleSheet && 'adoptedStyleSheets' in doc) {
        let sheet = win.__pdLookSheet;
        if (!sheet) {
          if (!css) return;
          sheet = win.__pdLookSheet = new win.CSSStyleSheet();
        }
        if (sheet.__pdCss !== css) { sheet.replaceSync(css); sheet.__pdCss = css; }
        if (!doc.adoptedStyleSheets.includes(sheet)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
      } else {
        let el = doc.getElementById('__pd-look');
        if (!el) {
          if (!css || !doc.documentElement) return;
          el = doc.createElement('style');
          el.id = '__pd-look';
          (doc.head || doc.documentElement).appendChild(el);
        }
        if (el.textContent !== css) el.textContent = css;
      }
    } catch (e) {}
  }

  // ---------- Bookmarks bar (shows your Favorites) ----------
  // Two parts: tab groups (redrawn with the tabs) and Favorites (redrawn when they change).
  const bookmarksBar = $('bookmarksBar');
  const bmGroups = document.createElement('div');
  const bmFavs = document.createElement('div');
  bmGroups.className = 'bookmarks__groups';
  bmFavs.className = 'bookmarks__favs';
  bookmarksBar.append(bmGroups, bmFavs);

  let bmGroupsKey = '';
  function renderBookmarkGroups() {
    const show = settings.bookmarksTabGroups && groups.length;
    // Runs with every tab update; only redraw when the groups themselves changed.
    const key = show ? JSON.stringify(groups.map((g) => [g.id, g.name, g.color, g.collapsed, groupTabs(g).length])) : '';
    if (key === bmGroupsKey && bmGroups.hidden === !show) return;
    bmGroupsKey = key;
    bmGroups.innerHTML = '';
    bmGroups.hidden = !show;
    bookmarksBar.classList.toggle('has-groups', !!show);
    if (!show) return;
    groups.forEach((g) => {
      const chip = groupChip(g, true);
      chip.setAttribute('aria-haspopup', 'menu');
      chip.addEventListener('click', () => {
        const r = chip.getBoundingClientRect();
        openGroupTabsMenu(g, r.left, r.bottom + 4);
      });
      bmGroups.appendChild(chip);
    });
  }

  function renderBookmarks() {
    bmFavs.innerHTML = '';
    renderBookmarkGroups();
    if (!favorites.length) {
      const empty = document.createElement('span');
      empty.className = 'bookmarks__empty';
      empty.textContent = 'Add Favorites on the New Tab page and they show up here';
      bmFavs.appendChild(empty);
      return;
    }
    favorites.forEach((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bm';
      b.title = f.url;
      b.innerHTML = '<span class="engine-icon" aria-hidden="true"></span><span></span>';
      b.lastChild.textContent = f.name;
      let real = null;
      try { real = /^https?:\/\//i.test(f.url) ? f.url : 'https://' + f.url; new URL(real); } catch (e) { real = null; }
      // Same favicon lookup as the search engine icons (paintEngineIcon skips it with E2E on).
      paintEngineIcon(b.firstChild, { name: f.name || '?', search: real || '', color: '#6b6b6b' });
      b.addEventListener('click', () => go(f.url));
      b.addEventListener('pointerenter', () => preload(toUrlQuiet(f.url)));
      b.addEventListener('auxclick', (e) => { if (e.button === 1) { const u = toUrl(f.url); if (u !== null) newTab(u); } });
      bmFavs.appendChild(b);
    });
  }

  // ---------- Tab hover preview card ----------
  const tabCard = $('tabCard');
  let tabCardId = null;
  let tabCardTimer;
  function pageExtras(tab) {
    const out = { img: null, bytes: 0 };
    if (!tab.frame || !tab.url || isInternal(tab.url)) return out;
    try {
      const win = tab.frame.contentWindow;
      const doc = win.document;
      if (settings.tabCardImages && !e2eOn()) {
        const meta = doc.querySelector('meta[property="og:image" i], meta[name="og:image" i], meta[name="twitter:image" i], meta[property="twitter:image" i]');
        const src = meta && meta.getAttribute('content');
        if (src) { const abs = new URL(src, tab.url).href; if (/^https?:/i.test(abs)) out.img = toProxy(abs); }
      }
      if (settings.tabCardMemory) {
        win.performance.getEntriesByType('navigation').concat(win.performance.getEntriesByType('resource'))
          .forEach((e) => { out.bytes += e.decodedBodySize || 0; });
      }
    } catch (e) {}
    return out;
  }
  function formatBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(n / 1024)) + ' KB';
  }
  function showTabCard(id) {
    const t = tabs.find((x) => x.id === id);
    const el = tabsEl.querySelector(`.tab[data-id="${id}"]`);
    if (!t || !el || !settings.tabCard) return hideTabCard();
    tabCardId = id;
    $('tabCardTitle').textContent = t.title;
    $('tabCardHost').textContent = (!t.url ? 'browser://newtab' : isInternal(t.url) ? t.url : hostOf(displayUrl(t.url)));
    const extra = pageExtras(t);
    const img = $('tabCardImg');
    if (extra.img) {
      if (img.dataset.src !== extra.img) { img.dataset.src = extra.img; img.src = extra.img; }
      img.hidden = false;
      img.onerror = () => { img.hidden = true; };
    } else img.hidden = true;
    const mem = $('tabCardMem');
    mem.hidden = !settings.tabCardMemory;
    if (settings.tabCardMemory) {
      mem.textContent = t.frame && t.url && !isInternal(t.url) && extra.bytes
        ? 'Memory usage: about ' + formatBytes(extra.bytes)
        : 'Memory usage: very little';
    }
    $('tabCardState').hidden = !t.hibernated;
    tabCard.hidden = false;
    // Below horizontal tabs, beside vertical ones.
    const r = el.getBoundingClientRect();
    const w = tabCard.offsetWidth;
    const h = tabCard.offsetHeight;
    const sideways = r.height > 0 && getComputedStyle(tabsEl).flexDirection === 'column';
    let x, y;
    if (sideways) {
      x = document.documentElement.classList.contains('tabs-right') ? r.left - w - 8 : r.right + 8;
      y = r.top;
    } else {
      x = r.left;
      y = r.bottom + 6;
    }
    tabCard.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    tabCard.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  }
  function hideTabCard() {
    clearTimeout(tabCardTimer);
    tabCardId = null;
    tabCard.hidden = true;
  }
  tabsEl.addEventListener('pointerover', (e) => {
    if (!settings.tabCard || e.pointerType === 'touch') return;
    const el = e.target.closest('.tab');
    if (!el) return;
    const id = Number(el.dataset.id);
    if (id === tabCardId) return;
    clearTimeout(tabCardTimer);
    // The first card waits a moment; moving along the tabs then switches straight away.
    tabCardTimer = setTimeout(() => showTabCard(id), tabCard.hidden ? 450 : 0);
  });
  tabsEl.addEventListener('pointerleave', hideTabCard);
  tabsEl.addEventListener('pointerdown', hideTabCard);

  // ---------- Right-click menus (tabs, tab groups) ----------
  const ctxMenu = $('ctxMenu');
  function placeFixed(el, x, y) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  }
  function openCtxMenu(items, x, y) {
    closeGroupEditor();
    ctxMenu.innerHTML = '';
    items.forEach((it) => {
      if (it === '-') return ctxMenu.appendChild(document.createElement('hr'));
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      if (it.color) {
        const dot = document.createElement('span');
        dot.className = 'ctx-menu__dot';
        dot.style.background = it.color;
        b.appendChild(dot);
      }
      const label = document.createElement('span');
      label.className = 'ctx-menu__label';
      label.textContent = it.label;
      b.appendChild(label);
      if (it.current) b.classList.add('is-current');
      b.addEventListener('click', () => { closeCtxMenu(); it.run(); });
      ctxMenu.appendChild(b);
    });
    ctxMenu.hidden = false;
    placeFixed(ctxMenu, x, y);
    const first = ctxMenu.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
  function closeCtxMenu() { ctxMenu.hidden = true; }
  ctxMenu.addEventListener('keydown', (e) => {
    const items = [...ctxMenu.querySelectorAll('button')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[i + 1] || items[0]).focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (items[i - 1] || items[items.length - 1]).focus(); }
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeCtxMenu(); }
  });

  function openTabMenu(t, x, y) {
    hideTabCard();
    if (gkReady) return (kbTabMenu(t, x, y));
    const g = groupOf(t);
    const items = [
      { label: 'New tab to the right', run: () => {
        const n = newTab();
        tabs.splice(tabs.indexOf(n), 1);
        tabs.splice(tabs.indexOf(t) + 1, 0, n);
        if (g) n.groupId = g.id;
        render();
      } },
      '-',
      { label: g ? 'Move to new group' : 'Add tab to new group', run: () => createGroup(t) },
    ];
    groups.filter((x) => x !== g).forEach((x) => items.push({
      label: (g ? 'Move to ' : 'Add to ') + (x.name || 'unnamed group'),
      color: GROUP_COLORS[x.color],
      run: () => { detachFromGroup(t); addToGroup(t, x); },
    }));
    if (g) items.push({ label: 'Remove from group', run: () => removeFromGroup(t) });
    items.push('-', { label: 'Close tab', run: () => closeTab(t.id) });
    if (tabs.length > 1) items.push({ label: 'Close other tabs', run: () => tabs.filter((x) => x !== t).forEach((x) => closeTab(x.id)) });
    openCtxMenu(items, x, y);
  }

  // The menu a tab group in the bookmarks bar opens: its tabs, then the group's actions.
  function openGroupTabsMenu(g, x, y) {
    const items = groupTabs(g).map((t) => ({ label: t.title, current: t.id === activeId, run: () => activate(t.id) }));
    items.push('-',
      { label: 'New tab in group', run: () => newTabInGroup(g) },
      { label: 'Edit group…', run: () => { g.collapsed = false; render(); openGroupEditor(g.id); } },
      { label: 'Close group', run: () => closeGroup(g) });
    openCtxMenu(items, x, y);
  }

  // ---------- Tab group editor (name + colour) ----------
  const groupEditor = $('groupEditor');
  const groupNameInput = $('groupName');
  let editingGroup = null;
  Object.entries(GROUP_COLORS).forEach(([name, hex]) => {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'group-swatch';
    sw.dataset.color = name;
    sw.style.background = hex;
    sw.setAttribute('role', 'radio');
    sw.setAttribute('aria-label', name[0].toUpperCase() + name.slice(1));
    sw.title = sw.getAttribute('aria-label');
    sw.addEventListener('click', () => {
      if (!editingGroup) return;
      editingGroup.color = name;
      syncSwatches();
      render();
    });
    $('groupColors').appendChild(sw);
  });
  function syncSwatches() {
    groupEditor.querySelectorAll('.group-swatch').forEach((sw) => {
      sw.setAttribute('aria-checked', String(!!editingGroup && sw.dataset.color === editingGroup.color));
    });
  }
  function openGroupEditor(id, anchor) {
    const g = groups.find((x) => x.id === id);
    if (!g) return;
    closeCtxMenu();
    hideTabCard();
    editingGroup = g;
    groupNameInput.value = g.name;
    syncSwatches();
    groupEditor.hidden = false;
    anchor = anchor || tabsEl.querySelector(`.tab-group[data-group="${id}"]`);
    const r = anchor ? anchor.getBoundingClientRect() : { left: 80, right: 80, top: 40, bottom: 40 };
    const sideways = getComputedStyle(tabsEl).flexDirection === 'column';
    const rightTabs = sideways && rootEl.classList.contains('tabs-right');
    if (sideways) placeFixed(groupEditor, rightTabs ? r.left - groupEditor.offsetWidth - 8 : r.right + 8, r.top);
    else placeFixed(groupEditor, r.left, r.bottom + 6);
    groupNameInput.focus();
    groupNameInput.select();
  }
  function closeGroupEditor() { groupEditor.hidden = true; editingGroup = null; }
  groupNameInput.addEventListener('input', () => {
    if (!editingGroup) return;
    editingGroup.name = groupNameInput.value.trim();
    render();
  });
  groupEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && e.target === groupNameInput)) { e.preventDefault(); closeGroupEditor(); }
  });
  groupEditor.addEventListener('click', (e) => {
    const action = e.target.closest('[data-gaction]');
    if (!action || !editingGroup) return;
    const g = editingGroup;
    closeGroupEditor();
    if (action.dataset.gaction === 'new-tab') newTabInGroup(g);
    if (action.dataset.gaction === 'ungroup') ungroup(g);
    if (action.dataset.gaction === 'close') closeGroup(g);
  });

  // Clicking anywhere else (or leaving the window for a page) closes the menu and editor.
  document.addEventListener('pointerdown', (e) => {
    if (!ctxMenu.hidden && !ctxMenu.contains(e.target)) closeCtxMenu();
    if (!groupEditor.hidden && !groupEditor.contains(e.target)) closeGroupEditor();
  }, true);
  window.addEventListener('blur', () => { closeCtxMenu(); closeGroupEditor(); });
  window.addEventListener('resize', () => { closeCtxMenu(); closeGroupEditor(); });

  // ---------- Frameless mode ----------
  // The browser UI slides away; pointing at the window's top edge (or the tab side,
  // with vertical tabs) brings it back until the pointer leaves it.
  const rootEl = document.documentElement;
  let framelessTimer;
  function chromeBusy() {
    return !!document.querySelector('.tabbar:hover, .toolbar:hover, .bookmarks:hover, .edge:hover') ||
      gkPanels.length > 0 || !ctxMenu.hidden || !groupEditor.hidden ||
      !!document.querySelector('.toolbar .panel:not([hidden]), .chrome :focus');
  }
  function revealChrome() {
    if (!settings.frameless) return;
    clearTimeout(framelessTimer);
    const vertical = rootEl.classList.contains('layout-vertical') && innerWidth > 640;
    const top = vertical ? document.querySelector('.toolbar') : $('chrome');
    rootEl.style.setProperty('--chrome-h', top.offsetHeight + (vertical && rootEl.matches('.bm-always, .bm-ntp.on-ntp') ? 34 : 0) + 'px');
    rootEl.style.setProperty('--chrome-w', document.querySelector('.tabbar').offsetWidth + 'px');
    rootEl.classList.add('chrome-reveal');
  }
  function hideChromeSoon() {
    clearTimeout(framelessTimer);
    framelessTimer = setTimeout(() => {
      if (!settings.frameless) return;
      if (chromeBusy()) return hideChromeSoon();
      rootEl.classList.remove('chrome-reveal');
    }, 450);
  }
  document.querySelectorAll('.edge').forEach((edge) => {
    edge.addEventListener('pointerenter', revealChrome);
    edge.addEventListener('click', revealChrome);
    edge.addEventListener('pointerleave', hideChromeSoon);
  });
  document.querySelectorAll('.tabbar, .toolbar, .bookmarks').forEach((el) => {
    el.addEventListener('pointerenter', revealChrome);
    el.addEventListener('pointerleave', hideChromeSoon);
  });
  $('chrome').addEventListener('focusout', () => { if (settings.frameless) hideChromeSoon(); });
  $('setHistory').addEventListener('change', (e) => {
    updateSetting('history', e.target.checked);
    if (!historyView.hidden) renderHistory();
  });
  $('setE2e').addEventListener('change', (e) => {
    updateSetting('e2e', e.target.checked);
    if (e.target.checked) {
      // Agree on a key now, so the first page doesn't wait for it.
      e2eKey().then(renderE2eStatus, () => {
        showToast("Couldn't set up end-to-end encryption");
        renderE2eStatus();
      });
    }
  });

  $('setClearOnClose').addEventListener('change', (e) => updateSetting('clearOnClose', e.target.checked));
  $('setGpc').addEventListener('change', (e) => updateSetting('gpc', e.target.checked));
  $('setWebrtc').addEventListener('change', (e) => updateSetting('webrtcProtect', e.target.checked));

  // The server and the page hooks read these (see server.js, proxy/net.js and proxy/client.js).
  function syncPrivacyCookies() {
    setCookie('__pd_gpc', settings.gpc ? '1' : '0');
    setCookie('__pd_rtc', settings.webrtcProtect === false ? '0' : '1');
    setCookie('__pd_etp', settings.etp);
    setCookie('__pd_https', settings.httpsOnly ? '1' : '0');
    setCookie('__pd_safe', (settings.safeSites ? '1' : '0') + (settings.safeDownloads ? '1' : '0') + (settings.warnUnwanted ? '1' : '0'));
    setCookie('__pd_dns', JSON.stringify({ mode: settings.doh, provider: settings.dohProvider, url: settings.dohUrl, warn: settings.dohWarn }));
    // Settings > Performance, read by the script in proxied pages (proxy/client.js).
    setCookie('__pd_preload', settings.preload && !e2eOn() ? '1' : '0');
    setCookie('__pd_cpu', String(settings.cpuTier || 0));
    syncShieldCookies();
  }

  // ---------- Privacy and security sub-pages ----------
  function renderPrivacySubpages() {
    // Enhanced Tracking Protection
    document.querySelectorAll('input[name="etp"]').forEach((r) => { r.checked = r.value === settings.etp; });
    $('etpCustomize').disabled = settings.etp !== 'custom';

    // DNS over HTTPS
    document.querySelectorAll('input[name="doh"]').forEach((r) => { r.checked = r.value === settings.doh; });
    const custom = settings.doh === 'custom';
    $('dohCustom').classList.toggle('is-disabled', !custom);
    $('setDohWarn').checked = settings.dohWarn;
    $('setDohWarn').disabled = !custom;
    $('setDohProvider').value = settings.dohProvider;
    $('setDohProvider').disabled = !custom;
    const url = $('setDohUrl');
    if (document.activeElement !== url) url.value = settings.dohUrl;
    url.hidden = settings.dohProvider !== 'custom';
    url.disabled = !custom;
    const providerName = $('setDohProvider').selectedOptions[0] ? $('setDohProvider').selectedOptions[0].textContent : 'Custom';
    $('dohModeName').textContent = { default: 'Default protection', custom: 'Custom protection', off: 'Off' }[settings.doh];
    $('dohModeDesc').textContent = {
      default: 'Use secure DNS in regions where it\'s available.',
      custom: `Always use secure DNS with ${settings.dohProvider === 'custom' ? 'your own provider' : providerName}` + (settings.dohWarn ? ', and warn if it isn\'t available.' : '.'),
      off: 'Use your default DNS resolver.',
    }[settings.doh];

    // Connection and software security
    document.querySelectorAll('input[name="httpsOnly"]').forEach((r) => { r.checked = (r.value === 'on') === settings.httpsOnly; });
    $('setBreach').checked = settings.breachMessages;
    $('setSafeSites').checked = settings.safeSites;
    $('setSafeDownloads').checked = settings.safeDownloads;
    $('setWarnUnwanted').checked = settings.warnUnwanted;
    $('setSafeDownloads').disabled = !settings.safeSites;
    $('setWarnUnwanted').disabled = !settings.safeSites || !settings.safeDownloads;
    $('safeDownloadsRow').classList.toggle('is-disabled', !settings.safeSites);
    $('warnUnwantedRow').classList.toggle('is-disabled', !settings.safeSites || !settings.safeDownloads);
    if (settings.safeSites) safeBannerClosed = false;
    $('safeOffBanner').hidden = settings.safeSites || safeBannerClosed;
  }
  let safeBannerClosed = false;

  document.querySelectorAll('input[name="etp"]').forEach((r) => r.addEventListener('change', () => {
    if (!r.checked) return;
    updateSetting('etp', r.value);
    // Blocking happens on the server, so reload the site in front to apply the new level.
    const t = active();
    if (t && t.url && !isInternal(t.url)) showToast('Reload pages to apply the new protection level');
  }));

  function setDoh(mode) {
    updateSetting('doh', mode);
    refreshDoh();
  }
  document.querySelectorAll('input[name="doh"]').forEach((r) => r.addEventListener('change', () => { if (r.checked) setDoh(r.value); }));
  $('setDohWarn').addEventListener('change', (e) => { updateSetting('dohWarn', e.target.checked); refreshDoh(); });
  $('setDohProvider').addEventListener('change', (e) => {
    updateSetting('dohProvider', e.target.value);
    if (e.target.value === 'custom') $('setDohUrl').focus();
    refreshDoh();
  });
  $('setDohUrl').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    let ok = false;
    try { ok = new URL(v).protocol === 'https:'; } catch (err) {}
    e.target.classList.toggle('is-invalid', !!v && !ok);
    updateSetting('dohUrl', v);
    refreshDoh();
  });

  document.querySelectorAll('input[name="httpsOnly"]').forEach((r) => r.addEventListener('change', () => {
    if (r.checked) updateSetting('httpsOnly', r.value === 'on');
  }));
  $('setBreach').addEventListener('change', (e) => updateSetting('breachMessages', e.target.checked));
  $('setSafeSites').addEventListener('change', (e) => updateSetting('safeSites', e.target.checked));
  $('setSafeDownloads').addEventListener('change', (e) => updateSetting('safeDownloads', e.target.checked));
  $('setWarnUnwanted').addEventListener('change', (e) => updateSetting('warnUnwanted', e.target.checked));
  $('safeOffDismiss').addEventListener('click', () => { safeBannerClosed = true; $('safeOffBanner').hidden = true; });

  // Sub-pages open from an "Advanced settings" row and go back to their page.
  document.querySelectorAll('[data-subpage-open]').forEach((b) => b.addEventListener('click', () => {
    const s = $('settingsSearch');
    if (s.value) { s.value = ''; s.dispatchEvent(new Event('input')); }
    showSettingsPage(b.dataset.subpageOpen);
    if (b.dataset.subpageOpen === 'set-sub-doh') refreshDoh();
  }));
  document.querySelectorAll('[data-subpage-back]').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    showSettingsPage(b.closest('[data-subpage-of]').dataset.subpageOf);
  }));

  // ---------- Breach messages ----------
  // When you open a site that had a data breach (from Have I Been Pwned's list), say so,
  // once per breach.
  let breachSeen = load('pd-breach-seen', []);
  if (!Array.isArray(breachSeen)) breachSeen = [];
  let breachShown = null;
  async function checkBreach(tab) {
    if (!settings.breachMessages || !tab.url || isInternal(tab.url) || isExtPage(tab.url)) return;
    let host;
    try { host = new URL(tab.url).hostname; } catch (e) { return; }
    let data;
    try { data = await (await fetch('/__pd/breach?host=' + encodeURIComponent(host), { cache: 'no-store' })).json(); } catch (e) { return; }
    const b = data && data.breach;
    if (!b || breachSeen.includes(b.id) || tab !== active() || hostOf(tab.url) !== hostOf('https://' + host)) return;
    breachShown = b;
    $('breachCard').dataset.tab = String(tab.id);
    const year = (b.date || '').slice(0, 4);
    $('breachTitle').textContent = `${b.domain} had a data breach`;
    $('breachText').textContent = `In ${year || 'the past'}, ${b.name} was breached` +
      (b.count ? ` and ${fmt(b.count)} accounts were exposed` : '') +
      (b.data && b.data.length ? `, including ${b.data.slice(0, 3).join(', ').toLowerCase()}` : '') +
      '. If you had an account, check whether your email was affected and change your password.';
    $('breachCard').hidden = false;
  }
  function closeBreach() {
    if (breachShown && !breachSeen.includes(breachShown.id)) {
      breachSeen.push(breachShown.id);
      if (breachSeen.length > 500) breachSeen = breachSeen.slice(-500);
      save('pd-breach-seen', breachSeen);
    }
    breachShown = null;
    $('breachCard').hidden = true;
  }
  $('breachClose').addEventListener('click', closeBreach);
  $('breachDismiss').addEventListener('click', closeBreach);
  $('breachCheck').addEventListener('click', () => { closeBreach(); newTab('https://haveibeenpwned.com/'); });

  // Warning pages (HTTPS-Only, dangerous sites, downloads) ask to go back.
  window.__pdGoBack = (win) => {
    const tab = tabs.find((t) => t.frame && t.frame.contentWindow === win);
    if (!tab) return;
    if (tab.index > 0) { tab.index--; show(tab, tab.history[tab.index], true); }
    else navigate(tab, '');
  };

  // ---------- Privacy and security: summary + warnings ----------
  function trackersLastMonth() {
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    return Object.entries(stats.days || {}).reduce((sum, [d, n]) => (d >= since ? sum + n : sum), 0);
  }
  const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  let dohInfo = null;

  // Things that weaken your protection, each with a fix when there's one.
  function securityIssues() {
    const out = [];
    if (!ublockOn()) {
      out.push({ title: 'Tracking protection is off', desc: 'uBlock Origin is off or removed, so ads and trackers aren\'t blocked.', fix: 'Turn on', run: () => turnOnDefault(UBLOCK_ID) });
    } else {
      const off = allowList();
      if (off.length) {
        out.push({ title: `Tracking protection is off for ${off.length} site${off.length === 1 ? '' : 's'}`, desc: off.slice(0, 5).join(', ') + (off.length > 5 ? '…' : ''), fix: 'Turn on everywhere', run: () => { setCookie('__pd_allow', ''); render(); } });
      }
    }
    if (!(cws[PRIVACY_BADGER_ID] && cws[PRIVACY_BADGER_ID].enabled)) {
      out.push({ title: 'Privacy Badger is off', desc: 'Sites aren\'t being asked not to track you (Do Not Track and Global Privacy Control).', fix: 'Turn on', run: () => turnOnDefault(PRIVACY_BADGER_ID) });
    }
    if (location.protocol !== 'https:' && !isLocalHost) {
      out.push({ title: 'Your connection to this server isn\'t encrypted', desc: 'This page is open over plain HTTP, so others on your network can see the traffic. Open it with https:// if your server supports it.' });
    }
    if (E2E_SUPPORTED && !settings.e2e) {
      out.push({ title: 'End-to-End Encryption is off', desc: 'The addresses of the pages you open are sent without extra encryption.', fix: 'Turn on', run: () => { updateSetting('e2e', true); e2eKey().then(renderE2eStatus, renderE2eStatus); } });
    }
    if (settings.doh === 'off') {
      out.push({ title: 'DNS over HTTPS is off', desc: 'Site lookups for the pages you open are sent without encryption.', fix: 'Turn on', run: () => setDoh('default') });
    } else if (dohInfo && dohInfo.enabled && !dohInfo.working) {
      out.push({ title: 'Secure DNS isn\'t working right now', desc: settings.doh === 'custom' && settings.dohWarn
        ? 'Your secure DNS provider can\'t be reached, so sites won\'t open until it can. Check the provider in DNS over HTTPS settings.'
        : 'The server is using normal DNS until the secure DNS service can be reached again.' });
    }
    if (!settings.safeSites) {
      out.push({ title: 'Dangerous and deceptive content isn\'t blocked', desc: 'Phishing sites and malware downloads won\'t be stopped.', fix: 'Turn on', run: () => updateSetting('safeSites', true) });
    }
    return out;
  }

  function renderSecurity() {
    if (!$('secTitle')) return;
    const issues = securityIssues();
    const bad = issues.length > 0;
    $('secTitle').textContent = bad ? 'The browser recommends some security improvements' : 'Your protection settings look good';
    $('secIssuesLine').hidden = !bad;
    $('secShield').classList.toggle('is-ok', !bad);
    $('secTrackers').textContent = fmt(trackersLastMonth());
    $('secWarnCount').textContent = String(issues.length);
    $('secWarnCount').hidden = !bad;

    const list = $('secWarnList');
    list.innerHTML = '';
    if (!bad) {
      const p = document.createElement('p');
      p.className = 'sec-warnings__none';
      p.textContent = 'No warnings. Nothing needs your attention.';
      list.appendChild(p);
    }
    issues.forEach((issue) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      row.innerHTML = '<span class="sec-dot sec-dot--warn" aria-hidden="true">!</span><div class="sec-warning__text"><div class="setting-row__title"></div><div class="setting-row__desc"></div></div>';
      row.querySelector('.setting-row__title').textContent = issue.title;
      row.querySelector('.setting-row__desc').textContent = issue.desc;
      if (issue.fix) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn-outline';
        b.textContent = issue.fix;
        b.addEventListener('click', () => { issue.run(); renderSecurity(); });
        row.appendChild(b);
      }
      list.appendChild(row);
    });

    // Enhanced Tracking Protection follows uBlock Origin.
    const blocking = ublockOn();
    $('etpLevel').textContent = blocking ? ETP_LEVELS[settings.etp].name : 'Off';
    $('etpDesc').textContent = blocking
      ? ETP_LEVELS[settings.etp].desc
      : 'uBlock Origin is off or removed, so trackers aren\'t blocked. Turn it on from Extensions.';
  }
  const ETP_LEVELS = {
    standard: { name: 'Standard (default)', desc: 'Strong, reliable protections that work smoothly with most websites.' },
    strict: { name: 'Strict', desc: 'Stronger protections that block more trackers, but may cause some sites to break.' },
    custom: { name: 'Custom', desc: 'Choose which protections to turn on or off.' },
  };

  function setWarnings(open) {
    $('secWarnList').hidden = !open;
    $('secWarnToggle').setAttribute('aria-expanded', String(open));
  }
  $('secWarnToggle').addEventListener('click', () => setWarnings($('secWarnList').hidden));
  $('secViewIssues').addEventListener('click', () => {
    setWarnings(true);
    $('secWarnToggle').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  // The protections dashboard is the Protections Report on the start page.
  $('openProtections').addEventListener('click', () => {
    newTab();
    const report = $('report');
    if (report) report.scrollIntoView({ block: 'center' });
  });
  // "Learn more" links open in a tab.
  document.querySelectorAll('#settingsView a[data-newtab]').forEach((a) => {
    a.addEventListener('click', (e) => { e.preventDefault(); newTab(a.href); });
  });
  // Rows that open pages we haven't built yet.
  document.querySelectorAll('#settingsView [data-later]').forEach((b) => b.addEventListener('click', (e) => e.preventDefault()));

  // Disk space used by the browser and the sites opened in it, plus secure DNS status.
  async function refreshPrivacyInfo() {
    const size = $('siteDataSize');
    try {
      const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
      // The estimate leaves out localStorage, which sites here use a lot: add it (2 bytes a character).
      let local = 0;
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); local += (k.length + (localStorage.getItem(k) || '').length) * 2; } } catch (e) {}
      size.textContent = formatBytes((est ? est.usage || 0 : 0) + local);
    } catch (e) { size.textContent = 'an unknown amount'; }
    await refreshDoh();
  }

  // Secure DNS status for this browser's choice (the server does the lookups).
  async function refreshDoh() {
    try {
      dohInfo = await (await fetch('/__pd/dns', { cache: 'no-store' })).json();
    } catch (e) { dohInfo = null; }
    renderDohStatus();
    renderSecurity();
  }
  function renderDohStatus() {
    const on = !!dohInfo && dohInfo.enabled && dohInfo.mode !== 'off' && dohInfo.working;
    let text = '';
    if (!dohInfo) text = '';
    else if (!dohInfo.enabled) text = 'DNS over HTTPS is turned off on this server';
    else if (dohInfo.mode === 'off') text = 'DNS over HTTPS is off';
    else if (dohInfo.mode === 'custom' && !dohInfo.valid) text = 'Enter a valid https:// address for your custom provider';
    else if (on) text = `DNS over HTTPS is on · using ${dohInfo.provider}`;
    else if (dohInfo.mode === 'custom' && dohInfo.warn) text = `${dohInfo.provider} can't be reached, so sites won't open until it can`;
    else text = `${dohInfo.provider || 'Secure DNS'} can't be reached right now · using your default DNS resolver`;

    const st = $('dohStatus');
    st.hidden = !text;
    st.textContent = on ? `On · using ${dohInfo.provider}` : text;
    st.classList.toggle('is-on', on);
    const banner = $('dohBanner');
    banner.hidden = !text;
    $('dohBannerText').textContent = text;
    banner.classList.toggle('is-on', on);
    banner.classList.toggle('is-warn', !!dohInfo && dohInfo.mode !== 'off' && !on);
  }
  function formatBytes(n) {
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  // ---------- Clear cookies and site data when the browser closes ----------
  // Tries when the page closes, and makes sure on the next start (closing a tab
  // doesn't always give the page time to finish).
  const SITE_COOKIE_CLEAR = '/__pd/clear-site-data';
  function clearSiteStorage() {
    // Sites opened in the browser share its storage; the browser's own keys start with "pd".
    try { Object.keys(localStorage).filter((k) => !/^pd/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
  }
  let profileSwitching = false; // switching profiles clears the old one itself (see switchProfile)
  // What closing clears: everything but "always allow" sites (Clear on close), or just the
  // sites set to "clear on exit" (Manage exceptions).
  function exitClearUrl() {
    if (settings.clearOnClose) return SITE_COOKIE_CLEAR + '?exit=1';
    const sites = ckRulesList().filter((r) => r.rule === 's').map((r) => r.site);
    return sites.length ? SITE_COOKIE_CLEAR + '?site=' + encodeURIComponent(sites.join(',')) : '';
  }
  addEventListener('pagehide', () => {
    if (profileSwitching) return;
    const url = exitClearUrl();
    if (!url) return;
    try { fetch(url, { method: 'POST', keepalive: true }); } catch (e) {}
    if (settings.clearOnClose) clearSiteStorage();
    save('pd-clear-pending', true); // if the cookie request didn't finish, the next start redoes it
  });
  if (load('pd-clear-pending', false)) {
    const url = exitClearUrl();
    if (url) fetch(url, { method: 'POST' }).catch(() => {});
    if (settings.clearOnClose) clearSiteStorage();
  }
  try { localStorage.removeItem('pd-clear-pending'); } catch (e) {}

  // ---------- Cookies and site data (Settings > Browsing data) ----------
  // Every site's cookies are kept on the browser's own address as pd~<domain>~<name> (see
  // server.js). This lists them by site, removes single cookies or whole sites, and keeps
  // per-site rules: block, always allow, or clear on exit (the __pd_ckrules cookie, which
  // the server and the page script read).
  function ckRulesList() {
    return cookie('__pd_ckrules').split(',')
      .map((x) => /^([a-z0-9.-]{1,253})=([bks])$/.exec(x)).filter(Boolean).map((m) => ({ site: m[1], rule: m[2] }));
  }
  function saveCkRules(list) {
    // One cookie holds them all (4 KB): the newest win if there are ever too many.
    const out = [];
    let len = 0;
    for (const r of list) {
      const item = `${r.site}=${r.rule}`;
      if (len + item.length + 1 > 3500) break;
      out.push(item);
      len += item.length + 1;
    }
    setCookie('__pd_ckrules', out.join(','));
  }
  function setCkRule(site, rule) {
    site = String(site || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/:?#].*$/, '').replace(/^\*\./, '').replace(/^www\./, '');
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(site)) return false;
    const list = ckRulesList().filter((r) => r.site !== site);
    if (rule) list.unshift({ site, rule });
    saveCkRules(list);
    return true;
  }
  const CK_RULE_NAMES = { b: 'Blocked', k: 'Always allowed', s: 'Cleared on exit' };

  // The values scripts can read (everything but HttpOnly cookies), by full cookie name.
  function readableCookies() {
    const out = {};
    document.cookie.split(/;\s*/).forEach((c) => {
      const i = c.indexOf('=');
      if (i > 0) out[c.slice(0, i)] = c.slice(i + 1);
    });
    return out;
  }

  let ckDlg = null;
  function openCookieManager(view, query) {
    if (ckDlg) ckDlg.remove();
    const back = document.createElement('div');
    back.className = 'dialog-backdrop ck-back';
    back.id = 'cookieManager';
    back.setAttribute('data-brand-keep', '');
    back.innerHTML = `<div class="dialog ck-dlg" role="dialog" aria-modal="true" aria-labelledby="ckTitle">
      <div class="ck-head">
        <h2 class="dialog__title" id="ckTitle">Cookies and site data</h2>
        <button type="button" class="ck-x" data-ck="close" aria-label="Close">×</button>
      </div>
      <div class="ck-meter" data-ck="meter"><div class="ck-meter__bar"><span data-ck="fill"></span></div><p class="dialog__note" data-ck="usage">Loading…</p></div>
      <div class="ck-tabs" role="tablist">
        <button type="button" role="tab" data-view="sites">Sites</button>
        <button type="button" role="tab" data-view="rules">Exceptions</button>
      </div>
      <section data-pane="sites">
        <div class="ck-bar">
          <input type="search" class="ck-input" data-ck="q" placeholder="Search sites and cookies" aria-label="Search sites and cookies">
          <button type="button" class="ext-btn ext-btn--remove" data-ck="clearShown">Remove all shown</button>
        </div>
        <div class="ck-list" data-ck="list"></div>
      </section>
      <section data-pane="rules" hidden>
        <form class="ck-bar" data-ck="addRule">
          <input class="ck-input" data-ck="ruleSite" placeholder="Site, e.g. example.com" aria-label="Site" required>
          <select class="select" data-ck="ruleKind" aria-label="Rule">
            <option value="b">Block</option><option value="k">Always allow</option><option value="s">Clear on exit</option>
          </select>
          <button type="submit" class="ext-btn">Add</button>
        </form>
        <p class="dialog__note">Rules cover a site's subdomains too. <strong>Block</strong>: the site can't keep or read cookies. <strong>Always allow</strong>: never blocked as third-party, and kept when cookies are cleared on close. <strong>Clear on exit</strong>: its cookies go when you close the browser.</p>
        <div class="ck-list" data-ck="rules"></div>
      </section>
    </div>`;
    document.body.appendChild(back);
    ckDlg = back;
    const q = (s) => back.querySelector(`[data-ck="${s}"]`);
    let data = null;
    const open = new Set(); // sites expanded in the list

    const close = () => { back.remove(); if (ckDlg === back) ckDlg = null; };
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    back.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    q('close').addEventListener('click', close);

    const setView = (v) => {
      back.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
      back.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== v; });
      (v === 'rules' ? q('ruleSite') : q('q')).focus();
    };
    back.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

    async function refresh() {
      try {
        const r = await fetch('/__pd/cookies', { cache: 'no-store' });
        data = r.ok ? await r.json() : null;
      } catch (e) { data = null; }
      renderSites();
    }
    function shown() {
      if (!data) return [];
      const term = q('q').value.trim().toLowerCase();
      return Object.keys(data.sites).sort().map((site) => ({ site, cookies: data.sites[site] }))
        .filter((s) => !term || s.site.includes(term) || s.cookies.some((c) => c.name.toLowerCase().includes(term) || c.domain.includes(term)));
    }
    function renderSites() {
      const list = q('list');
      if (!data) { list.innerHTML = '<p class="ck-empty">Couldn\'t read cookies from the server.</p>'; q('usage').textContent = ''; return; }
      const pct = Math.min(100, Math.round((data.count / data.browserLimit) * 100));
      q('fill').style.width = pct + '%';
      q('meter').classList.toggle('is-warn', data.count >= data.softLimit);
      q('usage').textContent = `${data.jarCount} site cookie${data.jarCount === 1 ? '' : 's'} in this profile · ${data.count} of the ~${data.browserLimit} cookies a browser keeps for the browser (${data.bytes < 1024 ? data.bytes + ' B' : formatBytes(data.bytes)})` +
        (data.count >= data.softLimit ? '. Nearly full: analytics cookies are being dropped first so sign-ins are kept.' : '');
      const readable = readableCookies();
      const rules = ckRulesList();
      const ruleOf = (site) => (rules.find((r) => r.site === site || site.endsWith('.' + r.site)) || {}).rule;
      const items = shown();
      if (!items.length) { list.innerHTML = `<p class="ck-empty">${q('q').value.trim() ? 'No cookies match.' : 'No sites have cookies in this profile.'}</p>`; return; }
      list.innerHTML = items.map(({ site, cookies }) => {
        const size = cookies.reduce((n, c) => n + c.size, 0);
        const rule = ruleOf(site);
        const isOpen = open.has(site);
        return `<div class="ck-site${isOpen ? ' is-open' : ''}" data-site="${esc(site)}">
          <div class="ck-site__row">
            <button type="button" class="ck-site__name" data-act="toggle" aria-expanded="${isOpen}">
              <span class="ck-av" aria-hidden="true">${esc(site.charAt(0).toUpperCase())}</span>
              <span><strong>${esc(site)}</strong><small>${cookies.length} cookie${cookies.length === 1 ? '' : 's'} · ${size < 1024 ? size + ' B' : formatBytes(size)}${rule ? ' · ' + CK_RULE_NAMES[rule] : ''}</small></span>
            </button>
            <button type="button" class="ck-icon" data-act="block" title="${rule === 'b' ? 'Unblock' : 'Block'} cookies for ${esc(site)}" aria-label="${rule === 'b' ? 'Unblock' : 'Block'} cookies for ${esc(site)}">${rule === 'b' ? '⊘' : '⦸'}</button>
            <button type="button" class="ck-icon" data-act="site" title="Remove ${esc(site)}'s cookies" aria-label="Remove ${esc(site)}'s cookies">🗑</button>
          </div>
          ${isOpen ? `<ul class="ck-cookies">${cookies.map((c) => {
            const v = c.key in readable ? readable[c.key] : null;
            let shownVal = v;
            try { if (v != null) shownVal = decodeURIComponent(v); } catch (e) {}
            return `<li><div><code>${esc(c.name)}</code><small>${esc(c.domain.startsWith('.') ? 'All of ' + c.domain.slice(1) : c.domain)} · ${c.size} B${v == null ? ' · HttpOnly (hidden from scripts)' : ''}</small>${v != null ? `<span class="ck-val" title="${esc(shownVal)}">${esc(shownVal.length > 140 ? shownVal.slice(0, 140) + '…' : shownVal)}</span>` : ''}</div>
              <button type="button" class="ck-icon" data-act="cookie" data-key="${esc(c.key)}" aria-label="Remove cookie ${esc(c.name)}">×</button></li>`;
          }).join('')}</ul>` : ''}
        </div>`;
      }).join('');
    }
    function renderRules() {
      const list = q('rules');
      const rules = ckRulesList();
      list.innerHTML = rules.length ? rules.map((r) => `<div class="ck-site"><div class="ck-site__row">
          <span class="ck-site__name"><span><strong>${esc(r.site)}</strong><small>${CK_RULE_NAMES[r.rule]}</small></span></span>
          <select class="select ck-rule" data-site="${esc(r.site)}" aria-label="Rule for ${esc(r.site)}">${Object.keys(CK_RULE_NAMES).map((k) => `<option value="${k}"${k === r.rule ? ' selected' : ''}>${CK_RULE_NAMES[k]}</option>`).join('')}</select>
          <button type="button" class="ck-icon" data-rm="${esc(r.site)}" aria-label="Remove the rule for ${esc(r.site)}">×</button>
        </div></div>`).join('') : '<p class="ck-empty">No exceptions yet. Sites follow your cookie settings.</p>';
    }
    // Changing what a site may do only takes effect on pages loaded after it: reload its tabs.
    const reloadSite = (site) => tabs.forEach((t) => {
      if (!t.url || isInternal(t.url)) return;
      const h = hostOf(t.url);
      if (h === site || h.endsWith('.' + site)) show(t, t.url);
    });

    q('q').addEventListener('input', renderSites);
    q('list').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const site = b.closest('[data-site]').dataset.site;
      if (b.dataset.act === 'toggle') { if (open.has(site)) open.delete(site); else open.add(site); return renderSites(); }
      if (b.dataset.act === 'block') {
        const on = ckRulesList().some((r) => r.site === site && r.rule === 'b');
        setCkRule(site, on ? '' : 'b');
        renderRules();
        renderSites();
        reloadSite(site);
        return showToast(on ? `Cookies allowed again for ${site}` : `Cookies blocked for ${site}`);
      }
      b.disabled = true;
      if (b.dataset.act === 'cookie') await fetch('/__pd/cookies/delete?key=' + encodeURIComponent(b.dataset.key), { method: 'POST' }).catch(() => {});
      if (b.dataset.act === 'site') {
        await fetch(SITE_COOKIE_CLEAR + '?site=' + encodeURIComponent(site), { method: 'POST' }).catch(() => {});
        showToast(`Removed cookies for ${site}`);
      }
      refresh();
    });
    q('clearShown').addEventListener('click', async () => {
      const sites = shown().map((s) => s.site);
      if (!sites.length) return;
      if (!confirm(`Remove cookies for ${sites.length} site${sites.length === 1 ? '' : 's'}?\n\nThis may sign you out of them.`)) return;
      for (let i = 0; i < sites.length; i += 50) {
        await fetch(SITE_COOKIE_CLEAR + '?site=' + encodeURIComponent(sites.slice(i, i + 50).join(',')), { method: 'POST' }).catch(() => {});
      }
      showToast(`Removed cookies for ${sites.length} site${sites.length === 1 ? '' : 's'}`);
      refresh();
    });
    q('addRule').addEventListener('submit', (e) => {
      e.preventDefault();
      const site = q('ruleSite').value;
      if (!setCkRule(site, q('ruleKind').value)) return showToast("That isn't a site address");
      q('ruleSite').value = '';
      renderRules();
      renderSites();
      reloadSite(ckRulesList()[0].site);
    });
    q('rules').addEventListener('change', (e) => {
      const sel = e.target.closest('.ck-rule');
      if (!sel) return;
      setCkRule(sel.dataset.site, sel.value);
      renderRules();
      reloadSite(sel.dataset.site);
    });
    q('rules').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rm]');
      if (!b) return;
      setCkRule(b.dataset.rm, '');
      renderRules();
      reloadSite(b.dataset.rm);
    });

    if (query) q('q').value = query;
    renderRules();
    setView(view === 'rules' ? 'rules' : 'sites');
    refresh();
  }
  window.__pdOpenCookies = openCookieManager;
  {
    const rows = document.querySelectorAll('#settingsView [data-later]');
    const wire = (row, fn) => { if (!row) return; row.removeAttribute('data-later'); row.addEventListener('click', (e) => { e.preventDefault(); fn(); }); };
    // "Clear browsing data" opens Gecko's dialog in Gecko; elsewhere the cookie manager.
    wire(rows[0], () => (typeof gkClearDialog === 'function' && document.documentElement.dataset.brand === 'gecko' ? gkClearDialog() : openCookieManager('sites')));
    wire(rows[1], () => {
      const t = active();
      openCookieManager('sites', t && t.url && !isInternal(t.url) ? hostOf(t.url).replace(/^www\./, '') : '');
    });
    wire(rows[2], () => openCookieManager('rules'));
  }

  // Settings sections: one page at a time, picked from the side list.
  // While searching settings, every page is shown so matches from all of them appear.
  const settingsLinks = document.querySelectorAll('#settingsView .settings__link[href^="#set-"]');
  let settingsPage = load('pd-settings-page', 'set-appearance');
  if (!document.getElementById(settingsPage)) settingsPage = 'set-appearance';
  // A sub-page (like Privacy and security > DNS over HTTPS) counts as its parent in the side list.
  function showSettingsPage(id) {
    settingsPage = id;
    save('pd-settings-page', id);
    const searching = !!$('settingsSearch').value.trim();
    const sub = document.getElementById(id);
    const parentId = sub && sub.dataset.subpageOf ? sub.dataset.subpageOf : id;
    settingsLinks.forEach((x) => {
      const pageId = x.getAttribute('href').slice(1);
      const on = pageId === parentId;
      const page = document.getElementById(pageId);
      if (page) page.hidden = !searching && pageId !== id;
      x.classList.toggle('is-active', on && !searching);
      if (on && !searching) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
    });
    document.querySelectorAll('#settingsView [data-subpage-of]').forEach((p) => { p.hidden = !searching && p.id !== id; });
    document.querySelector('#settingsView .settings__main').scrollTop = 0;
  }
  settingsLinks.forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const s = $('settingsSearch');
      if (s.value) { s.value = ''; s.dispatchEvent(new Event('input')); }
      showSettingsPage(a.getAttribute('href').slice(1));
    });
  });

  // ---------- Reset settings (bottom of the settings list) ----------
  // The first press asks; pressing again within a few seconds puts every setting back
  // to its default. Your data (history, passwords, bookmarks, extensions) stays.
  let resetArmed = 0;
  $('settingsReset').addEventListener('click', () => {
    const btn = $('settingsReset');
    if (!resetArmed) {
      btn.classList.add('is-armed');
      $('settingsResetLabel').textContent = 'Click again to reset';
      resetArmed = setTimeout(() => {
        resetArmed = 0;
        btn.classList.remove('is-armed');
        $('settingsResetLabel').textContent = 'Reset settings';
      }, 5000);
      return;
    }
    clearTimeout(resetArmed);
    resetArmed = 0;
    btn.classList.remove('is-armed');
    $('settingsResetLabel').textContent = 'Reset settings';
    settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    save('pd-settings', settings);
    applySettings();
    render();
    showToast('Settings reset to their defaults');
  });

  // ---------- Removing toolbar buttons (right-click) ----------
  // Right-click a button for "Remove from toolbar". Settings > Appearance > Customize your
  // toolbar brings them back.
  const TB_ITEMS = [
    ['#homeBtn', 'home', 'Home'], ['#fwdBtn', 'forward', 'Forward'], ['#reloadBtn', 'reload', 'Reload'],
    ['#fireBtn', 'burn', 'Burn'],
    ['#extMenuBtn', 'extmenu', 'Extensions'], ['#profileBtn', 'profile', 'Profile'],
  ];
  function customizeToolbar() {
    openSettings();
    showSettingsPage('set-appearance');
    setTimeout(() => {
      const panel = $('toolbarCustom');
      if (panel.hidden) $('toolbarCustomToggle').click();
      panel.scrollIntoView({ block: 'center' });
    }, 60);
  }
  function hideToolbarItem(id) {
    if (id === 'home') updateSetting('showHome', false);
    else if (!settings.toolbarHidden.includes(id)) updateSetting('toolbarHidden', settings.toolbarHidden.concat(id));
    showToast('Removed. Bring it back in Settings > Appearance > Customize your toolbar');
  }

  document.addEventListener('contextmenu', (e) => {
    if ((e.defaultPrevented) || e.shiftKey) return;
    const el = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    if (!el) return;
    const ext = el.closest('.ext-action');
    if (ext && ext.dataset.ext) {
      e.preventDefault();
      return openCtxMenu([
        { label: 'Unpin from toolbar', run: () => { setPinned(ext.dataset.ext, false); showToast('Unpinned. It stays in the Extensions menu'); } },
      ], e.clientX, e.clientY);
    }
    const tb = TB_ITEMS.find(([sel]) => el.closest(sel));
    if (tb) {
      e.preventDefault();
      return openCtxMenu([
        { label: 'Remove from toolbar', run: () => hideToolbarItem(tb[1]) },
        { label: 'Customize toolbar…', run: customizeToolbar },
      ], e.clientX, e.clientY);
    }
  });

  // ---------- End-to-end encryption ----------
  // With it on, the address of every page you open (and what you type for search
  // suggestions) is encrypted here before it's sent, as /p/e/<key id>/<ciphertext>.
  // The key comes from an ECDH key exchange with the server (see proxy/e2e.js), so
  // it never crosses the network. Web Crypto only exists on HTTPS pages and localhost.
  const E2E_SUPPORTED = !!(window.crypto && crypto.subtle && window.TextEncoder);
  const E2E_INFO = 'engine-e2e-v1';
  const e2e = { key: null, id: null, pending: null, gen: 0 };

  function e2eOn() { return settings.e2e && E2E_SUPPORTED; }
  function e2eReset() { e2e.key = e2e.id = e2e.pending = null; e2e.gen++; renderE2eStatus(); }

  const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
  const b64url = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  function e2eKey() {
    if (e2e.key) return Promise.resolve(e2e);
    if (e2e.pending) return e2e.pending;
    const gen = e2e.gen;
    const subtle = crypto.subtle;
    const p = (async () => {
      const mine = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
      const pub = new Uint8Array(await subtle.exportKey('raw', mine.publicKey));
      const r = await fetch('/__pd/e2e', {
        method: 'POST', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pub: b64(pub) }),
      });
      if (!r.ok) throw new Error('Key exchange failed');
      const res = await r.json();
      const theirs = await subtle.importKey('raw', unb64(res.pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const shared = await subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256);
      const hkdf = await subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
      const key = await subtle.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(E2E_INFO) },
        hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
      if (gen === e2e.gen) { e2e.key = key; e2e.id = res.id; e2e.pending = null; }
      return { key, id: res.id };
    })();
    e2e.pending = p;
    p.catch(() => { if (e2e.pending === p) e2e.pending = null; });
    return p;
  }

  // A real URL -> its encrypted proxy path.
  async function e2eUrl(real) {
    const { key, id } = await e2eKey();
    const enc = new TextEncoder();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, key, enc.encode(real)));
    const out = new Uint8Array(iv.length + ct.length);
    out.set(iv);
    out.set(ct, iv.length);
    return '/p/e/' + id + '/' + b64url(out);
  }

  // Where a tab's frame should point for a real URL.
  function frameSrc(real) {
    if (isExtPage(real)) return Promise.resolve(real);
    if (!e2eOn()) return Promise.resolve(toProxy(real));
    // The #hash never goes to a server, so it stays outside the encrypted part.
    const u = new URL(real);
    const hash = u.hash;
    u.hash = '';
    return e2eUrl(u.href).then((p) => p + hash);
  }

  function renderE2eStatus() {
    const el = $('e2eStatus');
    if (!el) return;
    let text = '';
    let on = false;
    if (!E2E_SUPPORTED) text = 'Needs this page to be opened over HTTPS (or on localhost)';
    else if (settings.e2e) { on = !!e2e.key; text = on ? 'On · secure key agreed with the server' : 'On · agreeing on a key…'; }
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle('is-on', on);
  }

  if (e2eOn()) e2eKey().then(renderE2eStatus, renderE2eStatus);

  // ---------- History (browser://history) ----------
  // Pages you've opened, newest first: { url, title, at }. Saved on this device only,
  // and only while Search History is on in Settings.
  const HISTORY_MAX = 5000;
  let historyItems = load('pd-history', []);
  if (!Array.isArray(historyItems)) historyItems = [];
  let historySaveTimer;
  function saveHistory() {
    clearTimeout(historySaveTimer);
    historySaveTimer = setTimeout(() => save('pd-history', historyItems), 300);
  }

  // Called when a tab finishes loading, changes address, or changes title.
  // update = the tab's current entry changes in place (title, or a replaced URL).
  function noteHistory(tab, update) {
    if (!settings.history || IS_PRIVATE || !tab.url || isInternal(tab.url) || isExtPage(tab.url)) return;
    const entry = tab.histEntry;
    const title = (tab.title || '').trim();
    if (entry && historyItems.includes(entry) && (entry.url === tab.url || update)) {
      entry.url = tab.url;
      if (title) entry.title = title;
    } else {
      if (update) return; // a title change for a page we didn't record
      tab.histEntry = { url: tab.url, title: title || hostOf(tab.url), at: Date.now() };
      historyItems.unshift(tab.histEntry);
      if (historyItems.length > HISTORY_MAX) historyItems.length = HISTORY_MAX;
    }
    saveHistory();
    if (!historyView.hidden) renderHistory();
  }

  function clearHistory() {
    historyItems = [];
    clearTimeout(historySaveTimer);
    try { localStorage.removeItem('pd-history'); } catch (e) {}
    tabs.forEach((t) => { t.histEntry = null; });
    if (!historyView.hidden) renderHistory();
  }

  // A search on any known engine shows as the search itself: { query, engine } or null.
  // History search and address-bar suggestions ask this for every entry on every
  // keystroke, so the engines' templates are parsed once and answers are remembered.
  let engineTemplates = null;
  let engineTemplatesKey = '';
  const queryCache = new Map();
  function parsedEngines() {
    const list = allEngines();
    const key = list.map((e) => e.search).join('\n');
    if (key !== engineTemplatesKey) {
      engineTemplatesKey = key;
      queryCache.clear();
      engineTemplates = [];
      list.forEach((eng) => {
        let t;
        try { t = new URL(eng.search.split('%s').join('PDQUERY')); } catch (e) { return; }
        const param = [...t.searchParams].find(([, v]) => v === 'PDQUERY');
        if (param) engineTemplates.push({ eng, host: t.hostname.replace(/^www\./, ''), path: t.pathname, param: param[0] });
      });
    }
    return engineTemplates;
  }
  function searchQueryOf(url) {
    const engines = parsedEngines();
    if (queryCache.has(url)) return queryCache.get(url);
    let out = null;
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\./, '');
      for (const t of engines) {
        if (t.host !== host || t.path !== u.pathname) continue;
        const q = u.searchParams.get(t.param);
        if (q) { out = { query: q, engine: t.eng }; break; }
      }
    } catch (e) {}
    if (queryCache.size > 20000) queryCache.clear();
    queryCache.set(url, out);
    return out;
  }

  const DAY_FMT = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const DAY_FMT_YEAR = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const TIME_FMT = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  function dayLabel(d) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 86400000);
    const fmt = (day.getFullYear() === today.getFullYear() ? DAY_FMT : DAY_FMT_YEAR).format(day);
    if (diff === 0) return 'Today · ' + fmt;
    if (diff === 1) return 'Yesterday · ' + fmt;
    return fmt;
  }

  const SEARCH_ICON_SM = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const REMOVE_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  let historyLimit = 150;

  function renderHistory() {
    const list = $('historyList');
    const q = $('historySearch').value.trim().toLowerCase();
    $('historyOff').hidden = settings.history;
    const matches = q
      ? historyItems.filter((h) => { const s = searchQueryOf(h.url); return (h.title + ' ' + h.url + ' ' + (s ? s.query : '')).toLowerCase().includes(q); })
      : historyItems;
    list.innerHTML = '';
    let lastDay = '';
    let card = null;
    matches.slice(0, historyLimit).forEach((h) => {
      const day = dayLabel(h.at);
      if (day !== lastDay) {
        lastDay = day;
        const heading = document.createElement('h2');
        heading.className = 'settings__heading';
        heading.textContent = day;
        card = document.createElement('div');
        card.className = 'settings__card';
        list.append(heading, card);
      }
      const searched = searchQueryOf(h.url);
      const query = searched && searched.query;
      const row = document.createElement('div');
      row.className = 'hist-row';
      row.innerHTML =
        '<span class="hist-time"></span>' +
        '<button type="button" class="hist-open"><span class="hist-icon" aria-hidden="true"></span>' +
        '<span class="hist-text"><span class="hist-title"></span><span class="hist-host"></span></span></button>' +
        '<button type="button" class="hist-remove" aria-label="Remove from history" title="Remove from history">' + REMOVE_ICON + '</button>';
      row.querySelector('.hist-time').textContent = TIME_FMT.format(h.at);
      const icon = row.querySelector('.hist-icon');
      const host = hostOf(h.url);
      if (query) { icon.classList.add('is-search'); icon.innerHTML = SEARCH_ICON_SM; }
      else {
        icon.textContent = (host[0] || '?').toUpperCase();
        let hue = 0;
        for (let i = 0; i < host.length; i++) hue = (hue * 31 + host.charCodeAt(i)) % 360;
        icon.style.setProperty('--hue', hue);
      }
      row.querySelector('.hist-title').textContent = query || h.title || host;
      row.querySelector('.hist-host').textContent = query ? 'Searched on ' + searched.engine.name : host;
      row.querySelector('.hist-open').title = h.url;
      row.querySelector('.hist-open').addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey) newTab(h.url);
        else navigate(active(), h.url);
      });
      row.querySelector('.hist-open').addEventListener('auxclick', (e) => { if (e.button === 1) newTab(h.url); });
      row.querySelector('.hist-remove').addEventListener('click', () => {
        historyItems = historyItems.filter((x) => x !== h);
        saveHistory();
        renderHistory();
      });
      card.appendChild(row);
    });
    if (matches.length > historyLimit) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'link-btn hist-more';
      more.textContent = 'Show more';
      more.addEventListener('click', () => { historyLimit += 150; renderHistory(); });
      list.appendChild(more);
    }
    const empty = $('historyEmpty');
    empty.hidden = matches.length > 0;
    empty.textContent = q ? `No history matches “${$('historySearch').value.trim()}”` : 'Pages you visit will show up here.';
    $('historyClear').hidden = !historyItems.length;
  }

  // Typing fast through thousands of entries: draw once the typing pauses for a beat.
  let historySearchTimer;
  $('historySearch').addEventListener('input', () => {
    clearTimeout(historySearchTimer);
    historySearchTimer = setTimeout(() => { historyLimit = 150; renderHistory(); }, 80);
  });
  $('historyClear').addEventListener('click', (e) => {
    e.preventDefault();
    if (!historyItems.length) return;
    if (!confirm('Clear all history? This can’t be undone.')) return;
    clearHistory();
    showToast('History cleared');
  });

  // Search settings: hide rows (and whole sections) that don't match.
  const settingsSearch = $('settingsSearch');
  settingsSearch.addEventListener('input', () => {
    const q = settingsSearch.value.trim().toLowerCase();
    let any = false;
    document.querySelectorAll('.settings__section').forEach((section) => {
      // Gecko's own settings (General, Home, Permissions) only exist in Gecko.
      if ((section.closest('.gk-only'))) { section.hidden = true; return; }
      let sectionHit = false;
      section.querySelectorAll('[data-search]').forEach((item) => {
        const hit = !q || (item.dataset.search + ' ' + item.textContent).toLowerCase().includes(q);
        item.hidden = !hit;
        if (hit) sectionHit = true;
      });
      section.hidden = !sectionHit;
      if (sectionHit) any = true;
    });
    $('settingsEmpty').hidden = any;
    $('settingsEmptyQuery').textContent = settingsSearch.value.trim();
    document.querySelectorAll('#settingsView .settings__title, #settingsView .settings__crumbs, #settingsView .etp-banner').forEach((h) => { h.hidden = !!q; });
    showSettingsPage(settingsPage);
  });
  showSettingsPage(settingsPage);

  // Opens a built-in page, reusing its tab if it's already open.
  function openInternal(url) {
    const existing = tabs.find((t) => t.url === url);
    if (existing) return activate(existing.id);
    const t = active();
    if (t && !t.url) navigate(t, url);
    else newTab(url);
  }
  function openSettings() { openInternal(SETTINGS_URL); }

  // Links between the built-in pages (Settings <-> Extensions).
  document.querySelectorAll('[data-open]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const pages = { extensions: EXTENSIONS_URL, history: HISTORY_URL, settings: SETTINGS_URL, passwords: PASSWORDS_URL };
      openInternal(pages[a.dataset.open] || SETTINGS_URL);
    });
  });

  // ---------- Performance (Settings > Performance) ----------
  // Memory Saver: a tab you haven't looked at for a while has its page unloaded (the
  // frame is removed, which frees everything the site was holding). The tab keeps
  // its title, icon and history, and loads again the moment you go back to it.
  const MEMORY_LEVELS = { moderate: 30 * 60000, balanced: 10 * 60000, maximum: 3 * 60000 };
  if (!Array.isArray(settings.keepActive)) settings.keepActive = [];
  if (!MEMORY_LEVELS[settings.memoryLevel]) settings.memoryLevel = 'balanced';
  settings.cpuTier = Math.max(0, Math.min(4, Number(settings.cpuTier) || 0));

  const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; } };
  function keptActive(url) {
    const h = siteOf(url);
    return !!h && settings.keepActive.some((s) => h === s || h.endsWith('.' + s));
  }

  // Why a tab shouldn't be unloaded right now (or null if it can be).
  const TEXT_INPUT = /^(?:text|search|email|url|tel|password|number|date|datetime-local|month|week|time)$/i;
  function busyReason(tab) {
    if (tab.loading) return 'loading';
    if (tab.pendingPrompt) return 'busy';
    const a = audio.get(tab.id);
    if (a && a.capture) return 'media';
    for (const doc of frameDocs(tab)) {
      try {
        for (const m of doc.querySelectorAll('video, audio')) if (!m.paused && !m.ended) return 'media';
        // Something typed that the page hasn't sent yet would be lost.
        for (const f of doc.querySelectorAll('textarea, input')) {
          if (f.tagName === 'INPUT' && !TEXT_INPUT.test(f.type)) continue;
          if (f.value && f.value !== f.defaultValue) return 'form';
        }
        if (doc.fullscreenElement || doc.pictureInPictureElement) return 'media';
      } catch (e) {}
    }
    return null;
  }
  function canHibernate(tab) {
    return tab.id !== activeId && !tab.hibernated && !!tab.frame && !!tab.url && !isInternal(tab.url) &&
      !isExtPage(tab.url) && !keptActive(tab.url) && !busyReason(tab);
  }
  function hibernate(tab) {
    tab.freedBytes = pageBytes(tab);
    tab.frame.remove();
    tab.frame = null;
    tab.hibernated = true;
    tab.hibernatedAt = Date.now();
    const a = audio.get(tab.id);
    if (a) { a.ctx.close().catch(() => {}); audio.delete(tab.id); }
    cwsEmitAll('tabs.onUpdated', [tab.id, { discarded: true }, tabInfo(tab)]);
  }
  function wakeTab(tab) {
    const { title, icon } = tab;
    tab.hibernated = false;
    tab.freedBytes = 0;
    show(tab, tab.url); // renders
    // Keep the page's own title and icon while it loads again.
    tab.title = title;
    if (!tab.icon) tab.icon = icon;
    render();
  }
  // Roughly what a page has loaded (the same estimate the tab hover card shows).
  function pageBytes(tab) {
    let bytes = 0;
    try {
      const p = tab.frame.contentWindow.performance;
      p.getEntriesByType('navigation').concat(p.getEntriesByType('resource')).forEach((e) => { bytes += e.decodedBodySize || 0; });
    } catch (e) {}
    return bytes;
  }
  // Unloads every tab that's been in the background longer than the chosen level
  // allows (or every idle background tab, with `all`). Returns how many it unloaded.
  function memorySweep(all) {
    const limit = MEMORY_LEVELS[settings.memoryLevel];
    const now = Date.now();
    let n = 0;
    tabs.forEach((t) => {
      if ((all || now - (t.lastActiveAt || 0) >= limit) && canHibernate(t)) { hibernate(t); n++; }
    });
    if (n) scheduleRender();
    return n;
  }
  setInterval(() => { if (settings.memorySaver) memorySweep(false); }, 15000);

  function renderMemoryStatus() {
    const el = $('memoryStatus');
    const asleep = tabs.filter((t) => t.hibernated);
    if (!settings.memorySaver || !asleep.length) { el.textContent = ''; return; }
    const bytes = asleep.reduce((s, t) => s + (t.freedBytes || 0), 0);
    el.textContent = `${asleep.length} inactive tab${asleep.length === 1 ? '' : 's'} right now` +
      (bytes ? `, freeing up about ${formatBytes(bytes)}` : '');
  }

  // ----- Always keep these sites active -----
  function renderKeepActive() {
    const list = $('keepActiveList');
    list.innerHTML = '';
    if (!settings.keepActive.length) {
      const empty = document.createElement('div');
      empty.className = 'keep-list__empty';
      empty.textContent = 'No sites added';
      list.appendChild(empty);
      return;
    }
    settings.keepActive.forEach((site) => {
      const row = document.createElement('div');
      row.className = 'keep-row';
      const name = document.createElement('span');
      name.textContent = site;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'keep-row__remove';
      del.title = del.ariaLabel = 'Remove ' + site;
      del.setAttribute('aria-label', 'Remove ' + site);
      del.innerHTML = REMOVE_ICON;
      del.addEventListener('click', () => updateSetting('keepActive', settings.keepActive.filter((s) => s !== site)));
      row.append(name, del);
      list.appendChild(row);
    });
  }
  const keepForm = $('keepActiveForm');
  $('keepActiveAdd').addEventListener('click', () => {
    keepForm.hidden = false;
    const cur = active();
    const input = $('keepActiveInput');
    // Suggest the site you were just on.
    const recent = tabs.filter((t) => t.url && /^https?:/.test(t.url)).sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0))[0];
    if (!input.value && recent && recent !== cur) input.value = siteOf(recent.url);
    input.focus();
    input.select();
  });
  $('keepActiveCancel').addEventListener('click', () => { keepForm.hidden = true; $('keepActiveInput').value = ''; });
  keepForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = $('keepActiveInput').value.trim().toLowerCase();
    const site = siteOf(/^[a-z]+:\/\//.test(raw) ? raw : 'https://' + raw);
    if (!/^(?:[a-z0-9-]+\.)+[a-z0-9-]{2,}$|^localhost$/.test(site)) { showToast('Enter a site like example.com'); return; }
    if (!settings.keepActive.includes(site)) updateSetting('keepActive', settings.keepActive.concat([site]));
    $('keepActiveInput').value = '';
    keepForm.hidden = true;
    // A kept site that's already unloaded wakes up when you open it; nothing else to do.
  });

  // ----- Performance issue alerts -----
  // Watches for the page locking up (long tasks, from the browser and the sites in its
  // tabs) and for memory running high, and suggests freeing up idle tabs.
  let longTaskMs = 0;
  try {
    new PerformanceObserver((list) => { list.getEntries().forEach((e) => { longTaskMs += e.duration; }); })
      .observe({ type: 'longtask', buffered: false });
  } catch (e) {}
  const ALERT_GAP = 15 * 60000;
  let lastAlertAt = 0;
  let alertAction = null;
  const perfAlert = $('perfAlert');
  function checkPerformance(force) {
    const blocked = longTaskMs;
    longTaskMs = 0;
    if (!settings.perfAlerts || !perfAlert.hidden) return false;
    if (!force && (document.hidden || Date.now() - lastAlertAt < ALERT_GAP)) return false;
    const idle = tabs.filter(canHibernate);
    if (!idle.length) return false; // nothing we could suggest
    const mem = performance.memory;
    const heavyMem = !!mem && (mem.usedJSHeapSize > 1.2e9 || (mem.jsHeapSizeLimit && mem.usedJSHeapSize / mem.jsHeapSizeLimit > 0.6));
    const janky = blocked > 3000; // over 10% of the last 30 seconds spent frozen
    if (!force && !heavyMem && !janky) return false;
    lastAlertAt = Date.now();
    const n = idle.length;
    $('perfAlertTitle').textContent = heavyMem ? 'The browser is using a lot of memory' : 'The browser is running slowly';
    $('perfAlertText').textContent = `${n} inactive tab${n === 1 ? ' is' : 's are'} still using your computer's resources. ` +
      (settings.memorySaver ? `Free up memory from ${n === 1 ? 'it' : 'them'} now to speed up the tab you’re using.` : 'Turn on Memory Saver to free up memory from inactive tabs automatically.');
    $('perfAlertGo').textContent = settings.memorySaver ? 'Free up memory' : 'Turn on Memory Saver';
    alertAction = () => {
      if (!settings.memorySaver) updateSetting('memorySaver', true);
      const freed = memorySweep(true);
      showToast(freed ? `Freed up memory from ${freed} tab${freed === 1 ? '' : 's'}` : 'Memory Saver is on');
    };
    perfAlert.hidden = false;
    return true;
  }
  setInterval(() => checkPerformance(false), 30000);
  $('perfAlertGo').addEventListener('click', () => { perfAlert.hidden = true; if (alertAction) alertAction(); });
  $('perfAlertDismiss').addEventListener('click', () => { perfAlert.hidden = true; });

  // ----- Preload pages -----
  // Pages you're about to open (a link you point at, a suggestion you pick, what you
  // typed) start downloading on the server; opening them joins that download.
  // With Preload pages off, the server just opens a connection to the site instead
  // (DNS + TCP + TLS, nothing sent): Enter or a click then skips ~150 ms of setup.
  const preconnected = new Map(); // origin -> time
  function preconnect(real) {
    const origin = (/^(https:\/\/[^\/?#]+)/i.exec(real) || [])[1];
    if (!origin) return;
    const now = Date.now();
    if (now - (preconnected.get(origin) || 0) < 10000) return;
    if (preconnected.size > 200) preconnected.clear();
    preconnected.set(origin, now);
    fetch('/__pd/preconnect', { method: 'POST', body: origin + '/', keepalive: true }).catch(() => {});
  }
  const preloaded = new Map(); // real url -> time
  function preload(real) {
    if (e2eOn() || typeof real !== 'string' || !/^https?:\/\//i.test(real)) return;
    if (!settings.preload) return preconnect(real);
    if (/\b(?:log-?out|sign-?out|logoff)\b/i.test(real)) return; // never trigger an action by preloading
    const now = Date.now();
    if (now - (preloaded.get(real) || 0) < 15000) return;
    if (preloaded.size > 200) preloaded.clear();
    preloaded.set(real, now);
    fetch('/__pd/preload', { method: 'POST', body: real, keepalive: true }).catch(() => {});
  }
  window.__pdPreload = preload; // used by proxied pages (proxy/client.js) for links you point at
  // For checking these from the devtools console: __pdPerf.sweep(true) unloads every idle
  // background tab now; __pdPerf.alert() shows the alert if there's anything to suggest.
  window.__pdPerf = { sweep: (all) => memorySweep(!!all), alert: () => checkPerformance(true) };

  // ----- CPU performance tier -----
  const TIER_NAMES = ['', 'LOW', 'MID', 'HIGH', 'ULTRA'];
  const tierFor = (cores) => (cores <= 2 ? 1 : cores <= 4 ? 2 : cores <= 8 ? 3 : 4);
  let cpuInfo = null;
  function renderCpu() {
    const cores = (cpuInfo && cpuInfo.cores) || navigator.hardwareConcurrency || 4;
    const model = cpuInfo && cpuInfo.model;
    $('cpuName').textContent = 'CPU: ' + (model ? `${model} (${cores} cores)` : `${cores} cores`);
    const tier = tierFor(cores);
    $('cpuTier').textContent = `The nominal performance tier is: Tier ${tier}: ${TIER_NAMES[tier]}`;
    $('setCpuTier').value = String(settings.cpuTier);
  }
  fetch('/__pd/cpu', { cache: 'no-store' }).then((r) => r.json()).then((c) => { cpuInfo = c; renderCpu(); }).catch(() => {});

  // ----- Settings page wiring -----
  function renderPerformance() {
    document.documentElement.classList.toggle('grey-hibernated', !!settings.greyHibernated);
    $('setPerfAlerts').checked = settings.perfAlerts;
    $('setGreyHibernated').checked = settings.greyHibernated;
    $('setMemorySaver').checked = settings.memorySaver;
    document.querySelectorAll('input[name="memorySaver"]').forEach((r) => { r.checked = r.value === settings.memoryLevel; r.disabled = !settings.memorySaver; });
    $('memoryLevels').classList.toggle('is-disabled', !settings.memorySaver);
    $('setPreload').checked = settings.preload && !e2eOn();
    $('setPreload').disabled = e2eOn();
    $('preloadNote').hidden = !e2eOn();
    renderKeepActive();
    renderMemoryStatus();
    renderCpu();
  }
  bindSwitch('setPerfAlerts', 'perfAlerts');
  bindSwitch('setGreyHibernated', 'greyHibernated');
  bindSwitch('setMemorySaver', 'memorySaver', () => {
    // Turning it off brings every unloaded tab back when you next open it; nothing to undo now.
    if (settings.memorySaver) memorySweep(false);
  });
  bindSwitch('setPreload', 'preload');
  document.querySelectorAll('input[name="memorySaver"]').forEach((r) => {
    r.addEventListener('change', () => { if (r.checked) { updateSetting('memoryLevel', r.value); memorySweep(false); } });
  });
  $('setCpuTier').addEventListener('change', (e) => {
    updateSetting('cpuTier', Number(e.target.value));
    showToast('Sites see the new CPU tier when they next load');
  });
  $('perfTabCardLink').addEventListener('click', () => {
    const s = $('settingsSearch');
    if (s.value) { s.value = ''; s.dispatchEvent(new Event('input')); }
    showSettingsPage('set-appearance');
    const row = $('tabCardRow');
    row.scrollIntoView({ block: 'center' });
    row.classList.remove('is-flash');
    row.classList.add('is-flash');
  });

  // ---------- Profiles ----------
  // Each profile owns everything the browser keeps in this browser's storage: settings,
  // history, favorites, extensions and their data, AI chats, and the sites' own storage
  // (sites opened in the browser share its origin). The profile in use keeps its data
  // under the normal keys; the others are put away as "pdp:<profile id>:<key>" until
  // you switch to them, so nothing is copied and storage doesn't fill up twice.
  // Sign-ins (site cookies) are kept apart by the server: see jarPrefix() in server.js,
  // which reads the __pd_profile cookie set here.
  const PROFILE_COLORS = ['#5b8def', '#3fbf7f', '#f5964a', '#a67cf5', '#ef6b5b', '#3fc4d4', '#f06aa8', '#9aa0a6'];
  const GLOBAL_KEYS = new Set(['pd-profiles', 'pd-profile']);
  const STASH = 'pdp:';
  // Choices a profile keeps in cookies rather than storage (uBlock Origin's off-switch per
  // site, "continue to HTTP site" exceptions, cookie rules).
  const PROFILE_COOKIES = ['__pd_allow', '__pd_http_ok', '__pd_ckrules'];
  const newProfileId = () => Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 6);

  let profiles = load('pd-profiles', null);
  if (!Array.isArray(profiles) || !profiles.length) profiles = [{ id: 'default', name: 'Person 1', color: PROFILE_COLORS[0] }];
  profiles = profiles.filter((p) => p && /^[a-z0-9]{1,16}$/.test(p.id));
  if (!profiles.length) profiles = [{ id: 'default', name: 'Person 1', color: PROFILE_COLORS[0] }];
  let profileId = load('pd-profile', profiles[0].id);
  if (!profiles.some((p) => p.id === profileId)) profileId = profiles[0].id;
  const saveProfiles = () => { save('pd-profiles', profiles); save('pd-profile', profileId); };
  saveProfiles();
  setCookie('__pd_profile', profileId);
  const profileById = (id) => profiles.find((p) => p.id === id);

  function storageKeys() {
    try { return Object.keys(localStorage); } catch (e) { return []; }
  }
  // Moves one key, freeing the old copy first so a big one (history) never has to fit twice.
  function moveKey(from, to) {
    const v = localStorage.getItem(from);
    if (v === null) return;
    localStorage.removeItem(from);
    try { localStorage.setItem(to, v); } catch (e) { localStorage.setItem(from, v); throw e; }
  }
  // Puts the profile in use away under its id (and its cookie-held choices with it).
  function stashProfile(id) {
    const cookies = {};
    PROFILE_COOKIES.forEach((name) => { const v = cookie(name); if (v) cookies[name] = v; });
    storageKeys().filter((k) => !k.startsWith(STASH) && !GLOBAL_KEYS.has(k)).forEach((k) => moveKey(k, STASH + id + ':' + k));
    localStorage.setItem(STASH + id + ':#cookies', JSON.stringify(cookies));
  }
  // Brings a profile's data back under the normal keys.
  function unstashProfile(id) {
    const pre = STASH + id + ':';
    let cookies = {};
    storageKeys().filter((k) => k.startsWith(pre)).forEach((k) => {
      const key = k.slice(pre.length);
      if (key === '#cookies') {
        try { cookies = JSON.parse(localStorage.getItem(k)) || {}; } catch (e) {}
        localStorage.removeItem(k);
      } else moveKey(k, key);
    });
    PROFILE_COOKIES.concat(['__pd_safe_skip']).forEach((name) => { document.cookie = name + '=; path=/; max-age=0'; });
    Object.keys(cookies).forEach((name) => { if (PROFILE_COOKIES.includes(name)) setCookie(name, cookies[name]); });
  }

  async function switchProfile(id, skipConfirm) {
    const to = profileById(id);
    if (!to || id === profileId) return false;
    const open = tabs.filter((t) => t.url).length;
    if (!skipConfirm && open && !confirm(`Switch to ${to.name}? Your ${open} open tab${open === 1 ? '' : 's'} will close.`)) return false;
    // Nothing of this profile may be written after it's put away: finish pending saves,
    // and stop every page and extension that could still write to storage.
    if (historySaveTimer) { clearTimeout(historySaveTimer); save('pd-history', historyItems); }
    if (statsTimer) { clearTimeout(statsTimer); statsTimer = 0; save('pd-adblock', stats); }
    document.querySelectorAll('iframe').forEach((f) => f.remove());
    // Leaving a profile counts as closing it for "Clear cookies and site data when you close".
    if (settings.clearOnClose) {
      try { await fetch(SITE_COOKIE_CLEAR, { method: 'POST' }); } catch (e) {}
      clearSiteStorage();
    }
    profileSwitching = true;
    try {
      stashProfile(profileId);
      unstashProfile(id);
    } catch (e) {
      // Out of storage partway: put everything back where it was.
      try { unstashProfile(profileId); } catch (e2) {}
      profileSwitching = false;
      showToast("Couldn't switch profiles: this browser's storage is full");
      return false;
    }
    profileId = id;
    saveProfiles();
    setCookie('__pd_profile', id);
    location.reload();
    return true;
  }

  function addProfile(name, color, copySettings) {
    const p = { id: newProfileId(), name: name.trim().slice(0, 40) || 'Person ' + (profiles.length + 1), color };
    // Start it with this profile's settings and extensions (not history or sign-ins).
    if (copySettings) {
      storageKeys().filter((k) => /^pd-(?:settings|extensions|ext-pinned|cws|default-exts|dark|ext-theme|brand|brand-kit)$/.test(k) || k.startsWith('pdext:'))
        .forEach((k) => { try { localStorage.setItem(STASH + p.id + ':' + k, localStorage.getItem(k)); } catch (e) {} });
    }
    profiles.push(p);
    saveProfiles();
    return p;
  }

  async function deleteProfile(id) {
    const p = profileById(id);
    if (!p || id === profileId) return;
    if (!confirm(`Delete ${p.name}? Its history, favorites, settings, extensions and sign-ins are removed from this browser. This can't be undone.`)) return;
    storageKeys().filter((k) => k.startsWith(STASH + id + ':')).forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
    try { await fetch(SITE_COOKIE_CLEAR + '?profile=' + encodeURIComponent(id), { method: 'POST' }); } catch (e) {}
    // Its saved passwords too (and the key they were encrypted with).
    await vaultInfo;
    if (vaultFrame('bubble')) vaultSend('bubble', { type: 'wipeProfile', profile: id });
    profiles = profiles.filter((x) => x.id !== id);
    saveProfiles();
    renderProfiles();
    showToast(`${p.name} deleted`);
  }

  function renameProfile(id, name) {
    const p = profileById(id);
    name = name.trim().slice(0, 40);
    if (!p || !name) return;
    p.name = name;
    saveProfiles();
    renderProfiles();
  }

  function avatarInto(el, p) {
    el.textContent = ([...(p.name || '?').trim()][0] || '?').toUpperCase();
    el.style.setProperty('--avatar', p.color || PROFILE_COLORS[0]);
  }
  function avatar(p, size) {
    const el = document.createElement('span');
    el.className = 'avatar avatar--' + size;
    el.setAttribute('aria-hidden', 'true');
    avatarInto(el, p);
    return el;
  }

  // ----- toolbar button + panel -----
  const profilePanel = $('profilePanel');
  const profileBtn = $('profileBtn');
  function setProfilePanel(open) {
    profilePanel.hidden = !open;
    profileBtn.setAttribute('aria-expanded', String(open));
  }
  profileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = profilePanel.hidden;
    closeMenu();
    closeExtMenu();
    if (opening) renderProfiles();
    setProfilePanel(opening);
  });
  profilePanel.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => setProfilePanel(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setProfilePanel(false); });
  function openProfileSettings(focusAdd) {
    setProfilePanel(false);
    openSettings();
    const s = $('settingsSearch');
    if (s.value) { s.value = ''; s.dispatchEvent(new Event('input')); }
    showSettingsPage('set-profiles');
    if (focusAdd) setTimeout(() => $('profileAddName').focus(), 0);
  }
  $('profileAddBtn').addEventListener('click', () => openProfileSettings(true));
  $('profileManageBtn').addEventListener('click', () => openProfileSettings(false));

  // ----- Settings > Profiles -----
  let addColor = null;
  function renderAddColors() {
    const used = profiles.map((p) => p.color);
    if (!addColor) addColor = PROFILE_COLORS.find((c) => !used.includes(c)) || PROFILE_COLORS[profiles.length % PROFILE_COLORS.length];
    const wrap = $('profileAddColors');
    wrap.innerHTML = '';
    PROFILE_COLORS.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'profile-color';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(c === addColor));
      b.setAttribute('aria-label', 'Colour ' + c);
      b.style.setProperty('--avatar', c);
      b.addEventListener('click', () => { addColor = c; renderAddColors(); });
      wrap.appendChild(b);
    });
  }

  function renderProfiles() {
    const me = profileById(profileId);
    avatarInto($('profileBtnAvatar'), me);
    profileBtn.title = profileBtn.ariaLabel = 'Profile: ' + me.name;
    profileBtn.setAttribute('aria-label', 'Profile: ' + me.name);
    avatarInto($('profileMeAvatar'), me);
    $('profileMeName').textContent = me.name;

    const others = profiles.filter((p) => p.id !== profileId);
    $('profileOthersLabel').hidden = !others.length;
    const list = $('profileOthers');
    list.innerHTML = '';
    others.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'profile-item';
      b.setAttribute('role', 'listitem');
      b.title = 'Switch to ' + p.name;
      const name = document.createElement('span');
      name.className = 'profile-item__name';
      name.textContent = p.name;
      b.append(avatar(p, 'md'), name);
      b.addEventListener('click', () => { setProfilePanel(false); switchProfile(p.id); });
      list.appendChild(b);
    });

    const rows = $('profileList');
    rows.innerHTML = '';
    profiles.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'profile-row';
      row.setAttribute('role', 'listitem');
      const main = document.createElement('div');
      main.className = 'profile-row__main';
      const name = document.createElement('span');
      name.className = 'profile-row__name';
      name.textContent = p.name;
      main.append(name);
      if (p.id === profileId) {
        const badge = document.createElement('span');
        badge.className = 'profile-row__badge';
        badge.textContent = 'In use';
        main.append(badge);
      }
      const btns = document.createElement('div');
      btns.className = 'profile-row__btns';
      const mk = (label, fn, cls) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'link-btn' + (cls ? ' ' + cls : '');
        b.textContent = label;
        b.addEventListener('click', fn);
        btns.appendChild(b);
        return b;
      };
      if (p.id !== profileId) mk('Switch', () => switchProfile(p.id));
      mk('Rename', () => {
        const input = document.createElement('input');
        input.className = 'profile-row__edit';
        input.value = p.name;
        input.maxLength = 40;
        input.setAttribute('aria-label', 'Profile name');
        main.replaceChildren(input);
        btns.hidden = true;
        input.focus();
        input.select();
        let done = false;
        const finish = (keep) => { if (done) return; done = true; if (keep) renameProfile(p.id, input.value); else renderProfiles(); };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
        input.addEventListener('blur', () => finish(true));
      });
      if (p.id !== profileId) mk('Delete', () => deleteProfile(p.id), 'link-btn--danger');
      row.append(avatar(p, 'md'), main, btns);
      rows.appendChild(row);
    });
    renderAddColors();
    $('profileAddName').placeholder = 'e.g. Person ' + (profiles.length + 1);
  }

  $('profileAddForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('profileAddName').value;
    if (!name.trim()) return;
    const p = addProfile(name, addColor, $('profileAddCopy').checked);
    $('profileAddName').value = '';
    addColor = null;
    renderProfiles();
    switchProfile(p.id).then((ok) => { if (!ok) showToast(`${p.name} added. Switch to it from the profile button.`); });
  });
  renderProfiles();

  // ---------- Password manager ----------
  // Saved passwords live in the vault (vault/vault.js), served by server.js from its own
  // origin (VAULT_PORT). Sites in tabs run on the browser's origin and could read anything
  // kept here, so this side keeps nothing about saved passwords: it only places the
  // vault's frames (the list under a sign-in field, "Save password?", the Password
  // Manager page) and passes messages between them and the page you're on
  // (proxy/client.js finds sign-in fields and fills in the login you pick).
  let vaultOrigin = null;
  let vaultState = 'loading'; // loading | ok | off | unavailable
  let vaultWhy = '';
  const vaultFrames = {}; // mode -> { el, ready, queue, timer }
  const vaultInfo = fetch('/__pd/vault-info', { cache: 'no-store' }).then((r) => r.json()).then((info) => {
    if (!info || !info.port) { vaultState = 'off'; vaultWhy = 'The password manager is turned off on this server (VAULT_PORT=0, or its port was taken when it started).'; return; }
    vaultOrigin = `${location.protocol}//${location.hostname}:${info.port}`;
    vaultState = 'ok';
  }).catch(() => { vaultState = 'off'; vaultWhy = "Couldn't reach the server."; });

  const vaultTheme = () => (settings.theme === 'system' ? '' : settings.theme);
  function vaultUrl(mode, extra) {
    const q = new URLSearchParams(Object.assign({ mode, profile: profileId, ui: location.origin, theme: vaultTheme() }, extra || {}));
    return vaultOrigin + '/?' + q;
  }
  const VAULT_TITLES = { picker: 'Saved passwords', bubble: 'Save password', manager: 'Password Manager' };
  function vaultFrame(mode, parentEl, extra) {
    if (vaultState !== 'ok') return null;
    let f = vaultFrames[mode];
    if (f && f.el.isConnected) return f;
    const el = document.createElement('iframe');
    el.className = mode === 'manager' ? 'pw-manager' : 'pw-frame pw-frame--' + mode;
    el.title = VAULT_TITLES[mode];
    el.setAttribute('allow', 'clipboard-write');
    el.hidden = mode !== 'manager'; // the overlays show once they have something to show
    el.src = vaultUrl(mode, extra);
    f = vaultFrames[mode] = { el, ready: false, queue: [], timer: 0 };
    // No answer at all: this browser can't reach the vault's port.
    f.timer = setTimeout(() => {
      if (!f.ready) setVaultUnavailable(`This browser can't reach the password vault (port ${new URL(vaultOrigin).port}). If the server runs on another computer, that port needs to be reachable too.`);
    }, 10000);
    (parentEl || document.body).appendChild(el);
    return f;
  }
  function vaultSend(mode, msg) {
    const f = vaultFrames[mode];
    if (!f) return;
    if (f.ready) f.el.contentWindow.postMessage(msg, vaultOrigin);
    else f.queue.push(msg);
  }
  function setVaultUnavailable(why) {
    vaultState = 'unavailable';
    vaultWhy = why;
    hidePicker();
    hideBubble();
    renderPasswordsMsg();
  }

  addEventListener('message', (e) => {
    if (!vaultOrigin || e.origin !== vaultOrigin || !e.data || typeof e.data.type !== 'string') return;
    const mode = Object.keys(vaultFrames).find((k) => vaultFrames[k].el.contentWindow === e.source);
    if (!mode) return;
    const f = vaultFrames[mode];
    const m = e.data;
    if (m.type === 'ready') {
      f.ready = true;
      clearTimeout(f.timer);
      f.queue.splice(0).forEach((x) => f.el.contentWindow.postMessage(x, vaultOrigin));
      return;
    }
    if (m.type === 'unavailable') {
      f.ready = true;
      clearTimeout(f.timer);
      return setVaultUnavailable('The password manager needs a secure connection: open this page over HTTPS, or at localhost on this computer.');
    }
    if (mode === 'picker') onPickerMessage(m);
    else if (mode === 'bubble') onBubbleMessage(m);
    else if (m.type === 'manage') showPasswordManager(m.origin);
  });

  // The tab a page (or a frame inside it) belongs to.
  function tabOfWindow(win) {
    let w = win;
    try { while (w && w.parent !== window) { if (w.parent === w) return null; w = w.parent; } } catch (e) { return null; }
    return tabs.find((t) => t.frame && t.frame.contentWindow === w) || null;
  }

  // ----- the list under a sign-in field -----
  let pwField = null; // { win, tab, kind, origin, rect }
  let pickerHold = false;
  let pickerHideTimer = 0;
  const pickerShown = () => !!vaultFrames.picker && !vaultFrames.picker.el.hidden;
  const pickerWidth = () => Math.min(innerWidth - 16, Math.max(280, Math.min(420, Math.round(pwField ? pwField.rect.w : 320))));
  const bubbleWidth = () => Math.min(360, innerWidth - 16);
  function hidePicker() {
    clearTimeout(pickerHideTimer);
    pickerHold = false;
    if (vaultFrames.picker) vaultFrames.picker.el.hidden = true;
  }
  function placePicker(height) {
    const f = vaultFrames.picker;
    if (!f || !pwField) return;
    const r = pwField.rect;
    const width = pickerWidth();
    let top = r.y + r.h + 4;
    if (top + height > innerHeight - 8 && r.y - height - 4 > 8) top = r.y - height - 4;
    Object.assign(f.el.style, {
      left: Math.max(8, Math.min(r.x, innerWidth - width - 8)) + 'px',
      top: top + 'px', width: width + 'px', height: height + 'px',
    });
    f.el.hidden = false;
  }
  function onPickerMessage(m) {
    if (m.type === 'size') {
      if (m.empty || !pwField) return hidePicker();
      return placePicker(Math.min(m.height || 0, innerHeight - 16));
    }
    if (m.type === 'hold') { pickerHold = true; clearTimeout(pickerHideTimer); return; }
    if (m.type === 'fill') {
      const field = pwField;
      hidePicker();
      if (!field) return;
      try { field.win.__pdPwFill(m.username, m.password, !!m.generated); } catch (e) {}
      return;
    }
    if (m.type === 'back') {
      const field = pwField;
      hidePicker();
      try { if (field) field.tab.frame.focus(); } catch (e) {}
      return;
    }
    if (m.type === 'manage') { hidePicker(); showPasswordManager(m.origin); }
  }

  // ----- "Save password?" -----
  let bubbleTab = null;
  const bubbleShown = () => !!vaultFrames.bubble && !vaultFrames.bubble.el.hidden;
  function hideBubble() {
    if (vaultFrames.bubble) vaultFrames.bubble.el.hidden = true;
    bubbleTab = null;
    syncKeyIcon();
  }
  function offerSave(tab, data) {
    if (!data.password || typeof data.password !== 'string') return;
    let username = typeof data.username === 'string' ? data.username : '';
    // "Username first" sign-ins: the username was typed on the step before.
    const u = tab.pwUser;
    if (!username && u && u.origin === data.origin && Date.now() - u.at < 10 * 60000) username = u.username;
    const prev = tab.pwOffer;
    if (prev && prev.origin === data.origin && prev.username === username && prev.password === data.password && Date.now() - prev.at < 5000) return;
    tab.pwOffer = { origin: data.origin, username, password: data.password, at: Date.now() };
    if (tab.id === activeId) showBubble(tab);
    else syncKeyIcon();
  }
  function showBubble(tab) {
    const f = tab && tab.pwOffer && vaultFrame('bubble');
    if (!f) return;
    f.el.style.width = bubbleWidth() + 'px';
    bubbleTab = tab.id;
    const o = tab.pwOffer;
    vaultSend('bubble', { type: 'offer', origin: o.origin, username: o.username, password: o.password });
  }
  function onBubbleMessage(m) {
    const tab = tabs.find((t) => t.id === bubbleTab);
    if (m.type === 'size') {
      if (m.empty) { if (tab) tab.pwOffer = null; return hideBubble(); }
      const f = vaultFrames.bubble;
      const anchor = $('addressForm').getBoundingClientRect();
      const width = bubbleWidth();
      Object.assign(f.el.style, {
        left: Math.max(8, Math.min(anchor.right - width, innerWidth - width - 8)) + 'px',
        top: anchor.bottom + 6 + 'px', width: width + 'px', height: Math.min(m.height || 0, innerHeight - 16) + 'px',
      });
      f.el.hidden = false;
      return syncKeyIcon();
    }
    if (m.type === 'close') return hideBubble(); // "Not now": the key icon brings it back
    if (m.type === 'done') { if (tab) tab.pwOffer = null; return hideBubble(); }
    if (m.type === 'manage') { if (tab) tab.pwOffer = null; hideBubble(); showPasswordManager(m.origin); }
  }
  function syncKeyIcon() {
    const t = active();
    const offer = t && t.pwOffer && Date.now() - t.pwOffer.at < 30 * 60000;
    $('addressKey').hidden = !offer || (bubbleShown() && bubbleTab === t.id);
  }
  $('addressKey').addEventListener('click', () => showBubble(active()));

  // Pages tell us about sign-in fields here (proxy/client.js).
  window.__pdPw = (win, type, data) => {
    if (vaultState !== 'ok' || !data || typeof data !== 'object') return;
    const tab = tabOfWindow(win);
    if (!tab) return;
    if (type === 'submit') return offerSave(tab, data);
    if (type === 'username') { if (typeof data.username === 'string') tab.pwUser = { origin: data.origin, username: data.username, at: Date.now() }; return; }
    if (tab.id !== activeId) return;
    if (type === 'focus') {
      const r = data.rect || {};
      const fr = tab.frame.getBoundingClientRect();
      pwField = { win, tab, kind: data.kind, origin: data.origin, rect: { x: fr.left + (+r.x || 0), y: fr.top + (+r.y || 0), w: +r.w || 0, h: +r.h || 0 } };
      clearTimeout(pickerHideTimer);
      pickerHold = false;
      const f = vaultFrame('picker');
      if (!f) return;
      f.el.style.width = pickerWidth() + 'px'; // drawn at its real width, so its height is right
      vaultSend('picker', { type: 'show', origin: data.origin, kind: data.kind });
    } else if (type === 'blur') {
      clearTimeout(pickerHideTimer);
      pickerHideTimer = setTimeout(() => { if (!pickerHold) hidePicker(); }, 180);
    } else if (type === 'hide') {
      if (!pickerHold) hidePicker();
    } else if (type === 'key') {
      if (data.key === 'Escape') hidePicker();
      else if (data.key === 'ArrowDown' && pickerShown()) {
        pickerHold = true;
        vaultFrames.picker.el.focus();
        vaultSend('picker', { type: 'focus' });
      }
    }
  };
  document.addEventListener('mousedown', () => { if (pickerShown()) hidePicker(); });
  addEventListener('resize', () => { hidePicker(); if (bubbleShown()) hideBubble(); });

  // Called on every render: the overlays belong to the tab they were opened for.
  function pwOnRender(t) {
    if (pwField && (pwField.tab !== t || !t.frame)) hidePicker();
    if (bubbleShown() && bubbleTab !== t.id) hideBubble();
    // An offer is for the site you signed in to; going elsewhere drops it.
    if (t.pwOffer && t.url && !isInternal(t.url)) {
      try { if (new URL(t.url).origin !== t.pwOffer.origin && siteOfHost(new URL(t.url).hostname) !== siteOfHost(new URL(t.pwOffer.origin).hostname)) t.pwOffer = null; } catch (e) {}
    }
    syncKeyIcon();
  }
  const siteOfHost = (h) => h.replace(/^www\./, '').split('.').slice(-2).join('.');

  // ----- Password Manager page (browser://passwords) -----
  function renderPasswordsMsg() {
    const off = vaultState === 'off' || vaultState === 'unavailable';
    $('passwordsMsg').hidden = !off;
    $('passwordsMsgText').textContent = vaultWhy;
    if (off && vaultFrames.manager) vaultFrames.manager.el.hidden = true;
  }
  function showPasswordManager(filterOrigin) {
    if (filterOrigin) {
      openInternal(PASSWORDS_URL);
      if (vaultFrames.manager) vaultSend('manager', { type: 'filter', origin: filterOrigin });
      else pendingFilter = filterOrigin;
      return;
    }
    if (vaultState === 'loading') { vaultInfo.then(() => { if (active() && active().url === PASSWORDS_URL) showPasswordManager(); }); return; }
    renderPasswordsMsg();
    if (vaultState !== 'ok') return;
    if (!vaultFrames.manager) {
      vaultFrame('manager', $('passwordsView'), pendingFilter ? { site: pendingFilter } : null);
      pendingFilter = null;
    }
  }
  let pendingFilter = null;
  function vaultThemeChanged() {
    Object.keys(vaultFrames).forEach((k) => vaultSend(k, { type: 'theme', theme: vaultTheme() }));
  }

  // ---------- Local files (file://) ----------
  // Open your own web pages, pictures, video, sound, PDFs and text files in a tab: Open file…
  // (Ctrl+O), Open folder…, dropping files or folders on the window, or typing or pasting a
  // file:// address or a path like C:\Users\you\page.html (which asks you to pick the file).
  // A website can't read a file from your device by its path, and the server mustn't
  // either (every site you browse through the proxy runs on its origin, so it could read
  // whatever the server can), so the file always comes from your device's file picker
  // and never leaves this browser.
  // - Web pages (and SVGs) are shown in a sandboxed frame with an origin of their own: their
  //   scripts run, but can't reach the browser, its storage or its cookies. Open a page together
  //   with its CSS, scripts and images, or open its whole folder, and they're linked up by
  //   their paths (or just by file name, for files picked one by one).
  // - Pictures, video, sound and PDFs are shown by the browser's own viewers (nothing in those
  //   can run scripts, and PDFs don't show at all in a sandbox). Anything else is shown as text.
  // - Reload reads the file again. Chromium browsers give the browser a handle to a picked file,
  //   so you see your latest edits; other browsers only let a page read the version you
  //   picked, so you're asked to pick it again once it has changed.
  // - With session restore on, open files are kept in this browser (IndexedDB) so their tabs
  //   come back after the browser is reloaded, and deleted again once no tab shows them.
  var filesReady = false;
  var localTyped = null; // a file:// address just typed into the address bar (go())
  const LOCAL_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock allow-presentation';
  const LOCAL_ICON = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="#fff" stroke="#8f8f9d"/><path d="M9.5 1.5v3h3" fill="none" stroke="#8f8f9d"/></svg>');
  const LOCAL_FOLDER_MAX = 5000; // files read from one folder
  const LOCAL_KEEP_BYTES = 50 * 1024 * 1024; // the most kept of one page and its files for session restore
  const LOCAL_TEXT_MAX = 20 * 1024 * 1024; // longer text files are cut short
  // file:// address -> { url, path, name, main, items, used, src, shown, urls }
  // Items are the files opened together: { file, path ('site/css/a.css'), handle, dir }.
  // handle and dir (the folder it was picked from) are File System Access handles (Chromium).
  const localFiles = new Map();
  const LOCAL_TYPES = {
    html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml', svg: 'image/svg+xml', css: 'text/css',
    js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', xml: 'text/xml', pdf: 'application/pdf',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
    bmp: 'image/bmp', ico: 'image/x-icon', mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  };
  function localType(it) {
    const ext = (/\.([a-z0-9]+)$/i.exec(it.path || it.file.name) || [])[1];
    return LOCAL_TYPES[(ext || '').toLowerCase()] || it.file.type || '';
  }
  // How a file is shown: 'page' and 'svg' (sandboxed, references linked up), 'media' (pictures,
  // video, sound and PDFs: the browser's own viewer) or 'text'.
  function localKind(it) {
    const t = localType(it);
    if (/html/.test(t)) return 'page';
    if (/svg/.test(t)) return 'svg';
    if (/^(?:image|video|audio)\/|^application\/pdf$/.test(t)) return 'media';
    return 'text';
  }
  const localDec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const localBase = (p) => String(p || '').split('/').pop();
  // A path ('site/css/a b.css') as a file:// address, and back.
  const localUrl = (path) => 'file:///' + String(path).split('/').map(encodeURIComponent).join('/');
  const localPath = (url) => { try { return new URL(url).pathname.split('/').filter(Boolean).map(localDec).join('/'); } catch (e) { return ''; } };
  const localName = (url) => localBase(localPath(url));
  const localHash = (v) => { const i = String(v || '').indexOf('#'); return i === -1 ? '' : String(v).slice(i); };

  // The file a file:// address stands for: the one opened under it, one whose path it ends
  // with (a typed C:/…/site/index.html), or one with the same name.
  function localEntry(url) {
    const key = String(url || '').split('#')[0];
    if (localFiles.has(key)) return localFiles.get(key);
    const p = localPath(key).toLowerCase();
    if (!p) return null;
    let byName = null;
    for (const e of localFiles.values()) {
      const ep = e.path.toLowerCase();
      if (p === ep || p.endsWith('/' + ep)) return e;
      if (!byName && localBase(ep) === localBase(p)) byName = e;
    }
    return byName;
  }
  function localAdd(main, items) {
    const url = localUrl(main.path);
    const old = localFiles.get(url);
    if (old && old.main === main && old.items === items) return old;
    if (old) localRevoke(old);
    const e = { url, path: main.path, name: localBase(main.path), main, items, used: [], get file() { return this.main.file; } };
    localFiles.set(url, e);
    return e;
  }
  function localRevoke(e) { (e.urls || []).forEach((u) => URL.revokeObjectURL(u)); e.urls = []; e.src = null; e.shown = null; }

  // ----- Picking files and folders -----
  let pickFor = null; // { tab, replace }
  function localInput(folder) {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (folder) input.webkitdirectory = true;
    input.hidden = true;
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const p = pickFor || {};
      pickFor = null;
      const items = [...input.files].map((f) => ({ file: f, path: (folder && f.webkitRelativePath) || f.name }));
      input.value = '';
      openLocalItems(items, p.tab, p.replace, folder);
    });
    return input;
  }
  const filePicker = localInput(false);
  const folderPicker = localInput(true);
  // Chromium's own file picker hands over a handle to each file, so Reload can read it again.
  const localHandles = () => window.isSecureContext && window.top === window && typeof window.showOpenFilePicker === 'function';
  async function openFilePicker(tab, replace, folder) {
    const p = { tab: tab || null, replace: !!replace };
    const plain = () => { pickFor = p; (folder ? folderPicker : filePicker).click(); };
    if (!localHandles() || (folder && typeof window.showDirectoryPicker !== 'function')) return plain();
    let items;
    try {
      if (folder) {
        const dir = await window.showDirectoryPicker({ id: 'pd-local', mode: 'read' });
        items = await localReadDir(dir, dir.name, dir);
      } else {
        const hs = await window.showOpenFilePicker({ id: 'pd-local', multiple: true });
        items = await Promise.all(hs.map(async (h) => ({ file: await h.getFile(), path: h.name, handle: h })));
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // cancelled
      return plain(); // not allowed here (some embedded browsers): the ordinary picker
    }
    openLocalItems(items, p.tab, p.replace, folder);
  }
  // A folder's files, through its handle. Hidden folders and node_modules are skipped.
  async function localReadDir(dir, prefix, root, out) {
    out = out || [];
    for await (const [name, h] of dir.entries()) {
      if (out.length >= LOCAL_FOLDER_MAX) break;
      if (h.kind === 'directory') {
        if (name[0] !== '.' && name !== 'node_modules') await localReadDir(h, prefix + '/' + name, root, out);
      } else {
        try { out.push({ file: await h.getFile(), path: prefix + '/' + name, handle: h, dir: root }); } catch (e) {}
      }
    }
    return out;
  }
  // The same for dropped folders in browsers without handles. Also sent along with local
  // pages (localPageScript), so it mustn't use anything from out here.
  function localWalkEntries(entries, max) {
    var out = [];
    function list(dir) {
      var reader = dir.createReader();
      var all = [];
      return new Promise(function (resolve) {
        (function more() {
          reader.readEntries(function (batch) {
            if (!batch.length) return resolve(all);
            all = all.concat([].slice.call(batch));
            more();
          }, function () { resolve(all); });
        })();
      });
    }
    function walk(entry, path) {
      if (out.length >= max) return Promise.resolve();
      if (entry.isFile) {
        return new Promise(function (resolve) {
          entry.file(function (f) { out.push({ file: f, path: path }); resolve(); }, function () { resolve(); });
        });
      }
      return list(entry).then(function (kids) {
        return kids.reduce(function (p, k) {
          return p.then(function () {
            if (k.isDirectory && (k.name.charAt(0) === '.' || k.name === 'node_modules')) return;
            return walk(k, path + '/' + k.name);
          });
        }, Promise.resolve());
      });
    }
    return entries.reduce(function (p, e) { return p.then(function () { return walk(e, e.name); }); }, Promise.resolve())
      .then(function () { return out; });
  }
  // What was dropped: files and whole folders. Has to start during the drop event itself.
  function localDropped(dt) {
    const its = [...(dt.items || [])].filter((it) => it.kind === 'file');
    if (!its.length) return Promise.resolve({ items: [...(dt.files || [])].map((f) => ({ file: f, path: f.name })), folder: false });
    const got = its.map((it) => ({
      file: it.getAsFile(),
      entry: it.webkitGetAsEntry ? it.webkitGetAsEntry() : null,
      handle: localHandles() && it.getAsFileSystemHandle ? it.getAsFileSystemHandle().catch(() => null) : null,
    }));
    let folder = false;
    return Promise.all(got.map(async (g) => {
      const h = g.handle && await g.handle;
      if (h && h.kind === 'directory') { folder = true; return localReadDir(h, h.name, h); }
      if (h && h.kind === 'file') { try { return [{ file: await h.getFile(), path: h.name, handle: h }]; } catch (e) {} }
      if (g.entry && g.entry.isDirectory) { folder = true; return localWalkEntries([g.entry], LOCAL_FOLDER_MAX); }
      return g.file ? [{ file: g.file, path: g.file.name }] : [];
    })).then((lists) => ({ items: [].concat(...lists), folder }));
  }

  // A web page among the files opened makes them one page and its parts (index.html nearest
  // the top first); otherwise each file gets a tab of its own.
  function openLocalItems(items, tab, replace, folder) {
    items = (items || []).filter((i) => i && i.file && i.path).slice(0, LOCAL_FOLDER_MAX);
    if (!items.length) return folder && showToast('That folder is empty');
    if (items.length >= LOCAL_FOLDER_MAX) showToast(`Only the first ${LOCAL_FOLDER_MAX.toLocaleString()} files in that folder were opened`, 5000);
    const pages = items.filter((i) => localKind(i) === 'page');
    if (pages.length && (items.length > 1 || folder)) {
      const depth = (i) => i.path.split('/').length;
      const index = pages.filter((i) => /^index\.x?html?$/i.test(localBase(i.path)));
      const main = (index.length ? index : pages).slice().sort((a, b) => depth(a) - depth(b))[0];
      return openLocalOne(main, items, tab, replace);
    }
    if (folder) return showToast("There's no web page (.html) in that folder. Open the files you want to see instead.", 5000);
    if (items.length > 20) { showToast(`Opened the first 20 of ${items.length} files`); items = items.slice(0, 20); }
    items.forEach((it, i) => openLocalOne(it, [it], i === 0 ? tab : null, i === 0 && replace));
  }
  function openLocalOne(main, items, tab, replace) {
    const url = localAdd(main, items).url;
    if (tab && tabs.includes(tab)) {
      if (replace) { tab.history[tab.index] = url; show(tab, url); }
      else navigate(tab, url);
      if (tab.id !== activeId) activate(tab.id);
    } else if (active() && !active().url) navigate(active(), url);
    else newTab(url);
  }

  // ----- Building what a tab shows -----
  // Where a reference in the file at fromPath points (a path), if it points at a local file.
  function localResolve(fromPath, v) {
    v = String(v || '').trim();
    if (!v || v[0] === '#' || /^\/\//.test(v)) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^file:/i.test(v)) return null;
    try { const u = new URL(v, localUrl(fromPath)); return u.protocol === 'file:' ? localPath(u.href) : null; } catch (e) { return null; }
  }
  // The opened file at a path: the same path, the same path inside the opened folder (for
  // /css/a.css), a longer path ending in it (C:/…/site/a.css), or the same file name.
  function localMatch(items, p) {
    const lp = String(p || '').toLowerCase();
    if (!lp) return null;
    const lower = items.map((it) => it.path.toLowerCase());
    let i = lower.indexOf(lp);
    if (i === -1) i = lower.findIndex((ip) => ip.endsWith('/' + lp));
    if (i === -1) i = lower.findIndex((ip) => lp.endsWith('/' + ip));
    if (i === -1) { const name = localBase(lp); i = lower.findIndex((ip) => localBase(ip) === name); }
    return i === -1 ? null : items[i];
  }
  const localErr = (code) => Object.assign(new Error(code), { pdLocal: code });
  const localDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  // Reads files again before they're shown: through its handle a file is read as it is now
  // (so Reload shows your edits). Without one the browser only lets us read the version that
  // was picked, and refuses once the file has changed. Returns the ones that can't be read.
  // After the browser was reloaded the browser asks again before we may read through a handle:
  // straight away after a click or key press (opening the tab, Reload), otherwise the copy
  // kept for session restore is shown, or a page with an Allow button.
  async function localFresh(list) {
    const bad = [];
    let changed = false;
    const asked = new Map(); // folder or file handle -> the answer (one question per folder)
    const allowed = async (it) => {
      const h = it.dir || it.handle;
      if (!h.queryPermission) return true;
      if (!asked.has(h)) {
        asked.set(h, (async () => {
          if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true;
          const ua = navigator.userActivation;
          if (!ua || !ua.isActive || !h.requestPermission) return false;
          return (await h.requestPermission({ mode: 'read' })) === 'granted';
        })().catch(() => false));
      }
      return asked.get(h);
    };
    await Promise.all(list.map(async (it) => {
      it.allow = false;
      if (it.handle) {
        try {
          if (!(await allowed(it))) throw localErr('allow');
          const f = await it.handle.getFile();
          if (!it.file || f.lastModified !== it.file.lastModified || f.size !== it.file.size) { it.file = f; changed = true; }
          it.seen = true;
          return;
        } catch (err) { if (err.pdLocal === 'allow') it.allow = true; }
      }
      if (it.file) { try { await it.file.slice(0, 1).arrayBuffer(); it.seen = true; return; } catch (err) {} }
      bad.push(it);
    }));
    return { bad, changed };
  }

  // The data: address a page uses for one of its files (a sandboxed page can't load Proxy
  // Kit's blob: ones). Style sheets and pages in frames have their own references linked up.
  async function localData(e, it, ctx, depth) {
    if (ctx.busy.has(it)) return null; // a file that (in the end) includes itself
    if (!ctx.data.has(it)) {
      ctx.data.set(it, (async () => {
        ctx.busy.add(it);
        try {
          const t = localType(it);
          if (localKind(it) === 'page') {
            if (depth >= 3) return null;
            const r = await localDoc(e, it, 'page', ctx, depth + 1);
            return r && localDataUrl(new Blob([r.html], { type: 'text/html;charset=utf-8' }));
          }
          if (t === 'text/css') return localDataUrl(new Blob([await localCss(e, it.path, await it.file.text(), ctx, depth)], { type: 'text/css' }));
          return localDataUrl(new Blob([it.file], { type: t || 'application/octet-stream' }));
        } catch (err) { return null; } finally { ctx.busy.delete(it); }
      })());
    }
    return ctx.data.get(it);
  }
  async function localSwap(e, fromPath, v, ctx, depth, quiet) {
    const p = localResolve(fromPath, v);
    if (!p) return null;
    const it = localMatch(e.items, p);
    if (!it) { if (!quiet) ctx.missing.add(localBase(p)); return null; }
    ctx.used.add(it);
    const d = await localData(e, it, ctx, depth);
    return d && d + localHash(v);
  }
  async function localCss(e, fromPath, text, ctx, depth) {
    const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)|@import\s+(['"])([^'"]+)\3/g;
    let out = '', last = 0, m;
    while ((m = re.exec(text))) {
      const s = await localSwap(e, fromPath, m[2] || m[4], ctx, depth);
      out += text.slice(last, m.index) + (s ? (m[2] ? `url("${s}")` : `@import "${s}"`) : m[0]);
      last = re.lastIndex;
    }
    return out + text.slice(last);
  }
  // A page or SVG with its references pointed at the files opened with it.
  async function localDoc(e, it, kind, ctx, depth) {
    const doc = new DOMParser().parseFromString(await it.file.text(), kind === 'page' ? 'text/html' : 'image/svg+xml');
    if (kind === 'svg' && doc.querySelector('parsererror')) return null;
    const swap = (v, quiet) => localSwap(e, it.path, v, ctx, depth, quiet);
    for (const el of doc.querySelectorAll('*')) {
      const tag = el.localName.toLowerCase();
      if (tag === 'base') continue;
      // Links open in the tab (localPageScript) instead, unless they're downloads.
      const link = (tag === 'a' || tag === 'area') && !el.hasAttribute('download');
      // <link rel=canonical>, alternate and the like don't count as missing.
      const quiet = tag === 'link' && !/stylesheet|icon/i.test(el.getAttribute('rel') || '');
      for (const a of ['src', 'href', 'poster', 'data', 'xlink:href', 'background']) {
        const v = el.getAttribute(a);
        if (!v || (link && /href$/.test(a))) continue;
        const s = await swap(v, quiet);
        if (s) el.setAttribute(a, s);
      }
      for (const a of ['srcset', 'imagesrcset']) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const parts = [];
        for (const part of v.split(',')) {
          const bits = part.trim().split(/\s+/);
          const s = bits[0] && await swap(bits[0]);
          if (s) bits[0] = s;
          parts.push(bits.join(' '));
        }
        el.setAttribute(a, parts.join(', '));
      }
      const st = el.getAttribute('style');
      if (st && /url\(/i.test(st)) el.setAttribute('style', await localCss(e, it.path, st, ctx, depth));
      if (tag === 'style') el.textContent = await localCss(e, it.path, el.textContent, ctx, depth);
    }
    if (kind === 'svg') return { html: new XMLSerializer().serializeToString(doc), title: '' };
    const head = doc.head || doc.documentElement;
    const script = doc.createElement('script');
    script.textContent = localPageScript(it.path);
    head.insertBefore(script, head.firstChild);
    if (!doc.querySelector('meta[charset]')) { const m = doc.createElement('meta'); m.setAttribute('charset', 'utf-8'); head.insertBefore(m, head.firstChild); }
    const icon = doc.querySelector('link[rel~="icon" i]');
    const iconSrc = icon && icon.getAttribute('href');
    return {
      html: (doc.doctype ? '<!DOCTYPE html>\n' : '') + doc.documentElement.outerHTML,
      title: (doc.title || '').trim(),
      icon: iconSrc && /^data:image\//.test(iconSrc) && iconSrc.length < 200000 ? iconSrc : null,
    };
  }

  // What the tab shows for a file: { src, open (shown without a sandbox), title, icon,
  // missing: [file names it uses that weren't opened], stale (an older version) }.
  // Kept until a file it uses has changed.
  async function localSrc(e) {
    const seen = e.main.seen;
    const { bad, changed } = await localFresh([e.main].concat(e.used.filter((i) => i !== e.main)));
    if (bad.includes(e.main)) throw localErr(e.main.allow ? 'allow' : seen ? 'changed' : 'unreadable');
    if (e.shown && !changed) return Object.assign({}, e.shown, { stale: bad.length > 0, fresh: false });
    localRevoke(e);
    const make = (blob) => { const u = URL.createObjectURL(blob); e.urls.push(u); return u; };
    const kind = localKind(e.main);
    let shown;
    if (kind === 'media') {
      shown = { src: make(new Blob([e.main.file], { type: localType(e.main) })), open: true, missing: [] };
      e.used = [];
    } else if (kind === 'text') {
      if (/\u0000/.test(await e.main.file.slice(0, 8192).text())) throw localErr('binary');
      const cut = e.main.file.size > LOCAL_TEXT_MAX;
      const text = await e.main.file.slice(0, LOCAL_TEXT_MAX).text();
      shown = { src: make(new Blob([localPage(e.name, `<pre>${esc(text)}</pre>` + (cut ? `<p class="note">Only the first ${LOCAL_TEXT_MAX / 1048576} MB are shown.</p>` : ''), e.main.path)], { type: 'text/html;charset=utf-8' })), missing: [] };
      e.used = [];
    } else {
      const ctx = { data: new Map(), busy: new Set([e.main]), used: new Set(), missing: new Set() };
      const r = await localDoc(e, e.main, kind, ctx, 0);
      const type = kind === 'page' ? 'text/html;charset=utf-8' : 'image/svg+xml';
      shown = { src: make(r ? new Blob([r.html], { type }) : new Blob([e.main.file], { type })), title: r && r.title, icon: r && r.icon, missing: [...ctx.missing] };
      e.used = [...ctx.used];
    }
    shown.title = shown.title || e.name;
    e.src = shown.src;
    e.shown = shown;
    return Object.assign({}, shown, { stale: bad.length > 0, fresh: true });
  }

  // Sent along with local pages: opens their links in the tab (web links through the proxy,
  // like any other site; links to other local files as those files), and files and folders
  // dropped on them, so they don't replace the browser itself.
  function localPageScript(path) {
    return ('(' + function (path, walk) {
      var top = window.top;
      function send(msg) { msg.__pdFile = 1; top.postMessage(msg, '*'); }
      function follow(href, newTab) {
        href = String(href == null ? '' : href).trim();
        if (!href || href.charAt(0) === '#') return false;
        var scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
        if (scheme && !/^(?:https?|file)$/i.test(scheme[1])) return false; // mailto:, javascript: and the like
        if (/^\/\//.test(href)) href = 'https:' + href;
        send({ href: href, from: path, newTab: !!newTab });
        return true;
      }
      document.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-pd-pick]') : null;
        if (b) return send({ pick: b.getAttribute('data-pd-pick') });
        if (e.defaultPrevented || (e.button !== 0 && e.button !== 1)) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href], area[href]') : null;
        if (!a || a.hasAttribute('download')) return;
        var t = (a.getAttribute('target') || '').toLowerCase();
        if (follow(a.getAttribute('href'), e.button === 1 || e.ctrlKey || e.metaKey || t === '_blank')) e.preventDefault();
      });
      document.addEventListener('auxclick', function (e) {
        var a = e.button === 1 && e.target && e.target.closest ? e.target.closest('a[href], area[href]') : null;
        if (a && follow(a.getAttribute('href'), true)) e.preventDefault();
      });
      var open = window.open;
      window.open = function (url) { if (url != null && follow(String(url), true)) return null; return open.apply(window, arguments); };
      function hasFiles(e) { return !!e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], 'Files') !== -1; }
      window.addEventListener('dragover', function (e) {
        if (e.defaultPrevented || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      });
      window.addEventListener('drop', function (e) {
        if (e.defaultPrevented || !hasFiles(e)) return;
        e.preventDefault();
        var dt = e.dataTransfer;
        var entries = [].map.call(dt.items || [], function (it) { return it.kind === 'file' && it.webkitGetAsEntry ? it.webkitGetAsEntry() : null; });
        var files = [].slice.call(dt.files || []);
        if (!entries.some(function (en) { return en && en.isDirectory; })) {
          return send({ drop: files.map(function (f) { return { file: f, path: f.name }; }) });
        }
        walk(entries.filter(Boolean), 5000).then(function (items) { send({ drop: items, folder: true }); });
      });
    }.toString() + ')(' + JSON.stringify(path).replace(/</g, '\\u003c') + ',' + localWalkEntries.toString() + ');');
  }

  // The browser's own pages for local files: text files, and messages like "pick it again".
  function localPage(title, body, path) {
    const css = 'html{color-scheme:dark light}body{margin:0;background:#1c1b22;color:#fbfbfe;font:15px/1.5 system-ui,sans-serif}' +
      '@media (prefers-color-scheme:light){body{background:#f9f9fb;color:#15141a}.msg p,.note{color:#5b5b66!important}}' +
      'pre{margin:0;padding:12px 16px;white-space:pre-wrap;word-break:break-word;font:13px/1.5 ui-monospace,Consolas,monospace}' +
      '.note{margin:0;padding:8px 16px 16px;color:#cfcfd8}' +
      '.msg{min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box}' +
      '.msg h1{font-size:21px;font-weight:600;margin:0 0 8px;word-break:break-word}.msg p{color:#cfcfd8;max-width:480px;margin:0 auto 18px}' +
      '.msg button{margin:0 4px;padding:9px 18px;border:0;border-radius:6px;background:#0061e0;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer}' +
      '.msg button.alt{background:transparent;color:inherit;box-shadow:inset 0 0 0 1px #8f8f9d}';
    return `<!DOCTYPE html><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style>` +
      `<script>${localPageScript(path || title)}<\/script>${body}`;
  }
  const LOCAL_MSGS = {
    gone: ['Open %s', "Websites can't open files on your device by their address, so pick the file (or drop it here) to show it. It stays on this device.", ['file', 'folder']],
    changed: ['%s has changed', 'It changed, moved or was deleted after you opened it, and your browser only lets this page read the version you picked. Pick it again to see it as it is now.', ['file', 'folder']],
    allow: ['Show %s again?', 'The browser was reloaded, so your browser needs your OK before it can read this file again.', ['allow', 'file']],
    binary: ["Can't show %s", "It isn't a web page, picture, video, sound, PDF or text file.", ['file']],
    unreadable: ["Couldn't open %s", "It may have been moved or deleted, or it's a folder (open folders with Open folder… in the menu, or drop them here).", ['file', 'folder']],
  };
  const LOCAL_BUTTONS = { file: 'Choose file…', folder: 'Choose folder…', allow: 'Allow' };
  function localMsgPage(code, name) {
    const [title, text, buttons] = LOCAL_MSGS[code] || LOCAL_MSGS.gone;
    const body = `<div class="msg"><div><h1>${esc(title.replace('%s', name))}</h1><p>${esc(text)}</p>` +
      buttons.map((b, i) => `<button type="button" data-pd-pick="${b}"${i ? ' class="alt"' : ''}>${LOCAL_BUTTONS[b]}</button>`).join('') + '</div></div>';
    return new Blob([localPage(name, body)], { type: 'text/html;charset=utf-8' });
  }

  async function showLocal(tab, real, seq) {
    const typed = localTyped === real;
    localTyped = null;
    const e = localEntry(real) || await localLoad(real);
    let res = null, code = 'gone';
    if (e) { try { res = await localSrc(e); } catch (err) { code = (err && err.pdLocal) || 'unreadable'; } }
    if (tab.navSeq !== seq || !tabs.includes(tab)) return;
    if (tab.localMsg) { URL.revokeObjectURL(tab.localMsg); tab.localMsg = null; }
    if (!res) {
      tab.icon = LOCAL_ICON;
      tab.title = (e && e.name) || localName(real) || 'File';
      loadLocalFrame(tab, (tab.localMsg = URL.createObjectURL(localMsgPage(code, tab.title))), false);
      // Typed into the address bar (Enter counts as a click): ask for the file straight away.
      if (code === 'gone' && typed && navigator.userActivation && navigator.userActivation.isActive) openFilePicker(tab, true);
      return;
    }
    tab.icon = res.icon || LOCAL_ICON;
    tab.title = res.title;
    loadLocalFrame(tab, res.src + localHash(real), res.open);
    if (res.stale) showToast('Some of its files changed on your device since you opened them. Open them again to see the new version.', 6000);
    else if (res.fresh && res.missing.length) {
      const n = res.missing.length;
      const names = res.missing.slice(0, 3).join(', ') + (n > 3 ? '…' : '');
      const what = n === 1 ? `a file that wasn't` : `${n} files that weren't`;
      // Opened from a folder already: the files aren't in it. Otherwise: open the folder.
      showToast(e.main.path.includes('/')
        ? `This page uses ${what} in the folder you opened (${names}).`
        : `This page uses ${what} opened with it (${names}). Open its folder (Open folder… in the menu) or drop the folder here to show ${n === 1 ? 'it' : 'them'}.`, 8000);
    }
    if (res.fresh) localKeep(e);
  }
  // Pages and SVGs are sandboxed. Pictures, video, sound and PDFs can't run scripts, so they're
  // shown as they are (the PDF viewer doesn't work in a sandbox).
  function loadLocalFrame(tab, src, open) {
    const mode = open ? 'open' : 'sandbox';
    if (tab.frame && (tab.frame.dataset.local !== '1' || tab.frame.dataset.mode !== mode)) { tab.frame.remove(); tab.frame = null; }
    if (tab.frame) {
      try { tab.frame.contentWindow.location.replace(src); } catch (e) { tab.frame.src = src; }
    } else {
      const f = document.createElement('iframe');
      f.className = 'frame';
      f.dataset.local = '1';
      f.dataset.mode = mode;
      if (!open) f.setAttribute('sandbox', LOCAL_SANDBOX);
      f.setAttribute('allow', 'fullscreen; autoplay; clipboard-write; picture-in-picture');
      f.src = src;
      f.addEventListener('load', () => onFrameLoad(tab));
      tab.frame = f;
      viewport.appendChild(f);
    }
    render();
  }
  // onFrameLoad() for local files.
  function localFrameLoaded(tab) {
    tab.loading = false;
    if (tab.frame.dataset.mode !== 'open') return;
    // A link in a PDF: open it in the tab, through the proxy like any other site.
    try {
      const nav = tab.frame.contentWindow.navigation;
      if (nav && !nav.__pdLocal) {
        nav.__pdLocal = true;
        nav.addEventListener('navigate', (ev) => {
          if (!ev.cancelable || ev.hashChange || ev.destination.sameDocument || !/^https?:/i.test(ev.destination.url)) return;
          ev.preventDefault();
          navigate(tab, ev.destination.url);
        });
      }
    } catch (e) {}
  }

  // Messages from local pages (their sandbox gives them no other way out).
  function localTabOf(win) {
    for (let w = win, i = 0; w && i < 6; i++, w = w.parent) {
      if (w.parent === window) return tabs.find((t) => t.frame && t.frame.dataset.local === '1' && t.frame.contentWindow === w) || null;
      if (w === w.parent) break;
    }
    return null;
  }
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.__pdFile !== 1) return;
    let tab = null;
    try { tab = localTabOf(ev.source); } catch (err) {}
    if (!tab) return;
    // Files dropped on the page (once a second at most, so a page can't flood you with tabs).
    if (Array.isArray(d.drop)) {
      if (Date.now() - (tab.localDropAt || 0) < 1000) return;
      tab.localDropAt = Date.now();
      const items = d.drop.filter((x) => x && x.file instanceof Blob && typeof x.path === 'string')
        .map((x) => ({ file: x.file, path: x.path.split('/').filter((s) => s && s !== '.' && s !== '..').join('/') || x.file.name || 'file' }));
      return openLocalItems(items, tab, false, !!d.folder);
    }
    // The rest only in answer to a click or key press on the page (its activation reaches up here).
    const ua = navigator.userActivation;
    if (ua && !ua.isActive) return;
    if (d.pick === 'allow') return localAllow(tab);
    if (d.pick) return openFilePicker(tab, true, d.pick === 'folder');
    if (typeof d.href === 'string') localFollow(tab, d.href, typeof d.from === 'string' ? d.from : null, !!d.newTab);
  });
  // A link clicked on a local page.
  function localFollow(tab, href, from, newTabToo) {
    let real = null;
    try { const u = new URL(href); if (/^https?:$/.test(u.protocol)) real = u.href; } catch (err) {}
    if (!real) {
      const e = localEntry(tab.url);
      const fromPath = from || (e ? e.path : localPath(tab.url));
      const p = localResolve(fromPath, href);
      if (!p) return;
      const it = e && localMatch(e.items, p);
      // One of the files opened with the page, or (if it wasn't) the page asking you to pick it.
      if (it) real = localAdd(it, e.items).url + localHash(href);
      else real = localUrl(p) + localHash(href);
    }
    if (newTabToo) {
      const cur = active();
      const t = newTab(real);
      if (cur && cur !== t) { activeId = cur.id; render(); }
    } else navigate(tab, real);
  }
  // "Allow" after the browser was reloaded: the browser asks whether we may read the files again.
  async function localAllow(tab) {
    const e = localEntry(tab.url);
    if (!e) return openFilePicker(tab, true);
    const handles = new Set();
    [e.main].concat(e.used).forEach((it) => { const h = it.dir || it.handle; if (h && h.requestPermission) handles.add(h); });
    try { for (const h of handles) await h.requestPermission({ mode: 'read' }); } catch (err) {}
    show(tab, tab.url);
  }

  // ----- Keeping open files for session restore (and new windows) -----
  // Only while the browser restores your tabs, never in private windows.
  const localKeeps = () => gkReady && gkSavesSession() && !!window.indexedDB;
  let localDbP = null;
  function localStore(mode, run) {
    if (!localDbP) {
      localDbP = new Promise((resolve) => {
        const r = indexedDB.open('pd-local-files', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(null);
      }).catch(() => null);
    }
    return localDbP.then((db) => db && new Promise((resolve) => {
      try {
        const tx = db.transaction('files', mode);
        const req = run(tx.objectStore('files'));
        tx.oncomplete = () => resolve(req && 'result' in req ? req.result : null);
        tx.onerror = tx.onabort = () => resolve(null);
      } catch (err) { resolve(null); }
    }));
  }
  // Keeps a page's handles (Chromium), and copies of it and the files it uses up to 50 MB.
  function localKeep(e) {
    if (!localKeeps()) return;
    const copy = new Set();
    let bytes = 0;
    [e.main].concat(e.used).forEach((it) => { if (!copy.has(it) && bytes + it.file.size <= LOCAL_KEEP_BYTES) { copy.add(it); bytes += it.file.size; } });
    const items = e.items.filter((it) => it.handle || copy.has(it))
      .map((it) => ({ path: it.path, handle: it.handle || null, dir: it.dir || null, file: copy.has(it) ? it.file : null }));
    save('pd-local-kept', 1);
    localStore('readwrite', (s) => s.put({ path: e.path, used: e.used.map((it) => it.path), items, at: Date.now() }, e.url));
  }
  // A file that isn't open in this window: from the window that opened this one (Open in new
  // window, Move to new window), or kept for session restore.
  async function localLoad(url) {
    const key = String(url || '').split('#')[0];
    try {
      const o = window.opener;
      const x = o && o !== window && o.__pdLocalShare && o.__pdLocalShare(key);
      if (x) return localFromRecord(key, structuredClone(x));
    } catch (err) {}
    if (!window.indexedDB || !load('pd-local-kept', 0)) return null;
    const rec = await localStore('readonly', (s) => s.get(key));
    return rec ? localFromRecord(key, rec) : null;
  }
  function localFromRecord(key, rec) {
    if (!rec || !Array.isArray(rec.items) || localFiles.has(key)) return localFiles.get(key) || null;
    const items = rec.items.filter((i) => i && typeof i.path === 'string' && (i.file || i.handle))
      .map((i) => ({ file: i.file || null, path: i.path, handle: i.handle || null, dir: i.dir || null }));
    const main = items.find((i) => i.path === rec.path);
    if (!main) return null;
    const e = localAdd(main, items);
    e.used = (rec.used || []).map((p) => items.find((i) => i.path === p)).filter(Boolean);
    return e;
  }
  window.__pdLocalShare = (url) => {
    const e = localEntry(url);
    return e && { path: e.path, used: e.used.map((it) => it.path), items: e.items.map((it) => ({ file: it.file, path: it.path, handle: it.handle || null, dir: it.dir || null })) };
  };
  // Forgets kept files no tab shows any more (or all of them).
  function localPrune(all) {
    if (!window.indexedDB || !load('pd-local-kept', 0)) return;
    const keep = new Set();
    if (!all) tabs.forEach((t) => (t.history || []).concat(t.url).forEach((u) => { if (isFileUrl(u)) keep.add(String(u).split('#')[0]); }));
    localStore('readwrite', (s) => {
      const r = s.getAllKeys();
      r.onsuccess = () => r.result.forEach((k) => { if (!keep.has(k)) s.delete(k); });
      return r;
    });
    if (all || !keep.size) { try { localStorage.removeItem('pd-local-kept'); } catch (e) {} }
  }

  // ----- Dropping files on the window or a page -----
  const hasFiles = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  document.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || e.defaultPrevented) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('drop', (e) => {
    if (!hasFiles(e) || e.defaultPrevented) return;
    e.preventDefault();
    // On the tab strip: new tabs. Anywhere else: this tab.
    const onStrip = e.target && e.target.closest && e.target.closest('.tabbar');
    const tab = onStrip ? null : active();
    localDropped(e.dataTransfer).then((r) => openLocalItems(r.items, tab, false, r.folder));
  });
  // Pages that take dropped files themselves (upload boxes) handle the drop first.
  function hookFrameFiles(tab) {
    let win;
    try { win = tab.frame.contentWindow; if (!win.document || win.__pdFiles) return; } catch (e) { return; }
    win.__pdFiles = true;
    win.addEventListener('dragover', (e) => { if (hasFiles(e) && !e.defaultPrevented) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    win.addEventListener('drop', (e) => {
      if (!hasFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      localDropped(e.dataTransfer).then((r) => openLocalItems(r.items, tab, false, r.folder));
    });
    win.addEventListener('keydown', fileKey, true);
  }
  // Ctrl+O (Cmd+O): Open file.
  function fileKey(e) {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.key || '').toLowerCase() !== 'o') return;
    e.preventDefault();
    e.stopPropagation();
    openFilePicker(active());
  }
  document.addEventListener('keydown', fileKey, true);
  filesReady = true;

  // =====================================================================
  // ---------- Gecko: Firefox features ----------
  // Only while the Gecko brand is on: Firefox's right-click menus (pages, links, images,
  // video and audio, selected text, text boxes, tabs and the toolbar), Reader View,
  // reopening closed tabs, middle-click and Ctrl+click links, autoscroll, a
  // picture-in-picture button on videos, pop-up and autoplay blocking, query stripping,
  // session restore, and the settings for them (Settings > General, Home, and
  // Privacy and security > Permissions). Everything checks false when it runs, so
  // switching browser style turns it all off live.
  var gkReady = false;
  const gkClosed = []; // recently closed tabs, newest first
  const GK_NEW_WINDOW = new URLSearchParams(location.search).has('window');

  function gkCleanIfOn(real) { return (real); }

  // The real address behind a URL from a proxied page (its links, images and video point at /p/...).
  function gkReal(href, tab) {
    if (!href) return null;
    try {
      const u = new URL(href, location.href);
      if (u.origin !== location.origin) return /^(?:https?|mailto|tel):$/.test(u.protocol) ? u.href : null;
      if (u.pathname.startsWith('/p/')) return fromProxy(u.pathname + u.search + u.hash);
      if (u.pathname.startsWith('/__pd/') || u.pathname === '/') return null;
      // A path the page wrote itself that wasn't rewritten: it belongs to the page's site.
      return tab && /^https?:/.test(tab.url || '') ? new URL(u.pathname + u.search + u.hash, tab.url).href : null;
    } catch (e) { return null; }
  }
  // An address the page can load from here (proxied), for downloading or copying a file.
  function gkLocal(href) {
    try {
      const u = new URL(href, location.href);
      if (u.origin === location.origin || u.protocol === 'data:' || u.protocol === 'blob:') return u.href;
      if (/^https?:$/.test(u.protocol)) return toProxy(u.href);
    } catch (e) {}
    return null;
  }
  const gkIsWeb = (u) => /^https?:\/\//i.test(u || '');
  function gkFileName(url, fallback) {
    try {
      const last = decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() || '');
      if (last && /\.[a-z0-9]{2,5}$/i.test(last)) return last.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 120);
    } catch (e) {}
    return fallback;
  }

  // ----- Clipboard -----
  function gkCopyText(text, msg) {
    const done = () => { if (msg) showToast(msg); };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-100px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      if (ok) done(); else showToast("Couldn't copy to the clipboard");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  // Draws an image (or a video frame) to a PNG.
  function gkToPng(src, isVideo) {
    return new Promise((resolve, reject) => {
      const draw = (el, w, h) => {
        try {
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(el, 0, 0, w, h);
          c.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png');
        } catch (e) { reject(e); }
      };
      if (isVideo) return draw(src, src.videoWidth, src.videoHeight);
      const img = new Image();
      img.onload = () => draw(img, img.naturalWidth, img.naturalHeight);
      img.onerror = reject;
      img.src = src;
    });
  }
  function gkSaveBlob(blob, name) {
    const href = URL.createObjectURL(blob);
    downloadHref(href, name);
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  }

  // ----- Opening tabs and windows -----
  // A tab for a link: next to the tab it came from (after others opened from it), in the
  // background unless Settings > General > "switch to it immediately" is on.
  function gkOpenTab(real, background) {
    const cur = active();
    const t = newTab(real);
    if (cur && cur !== t) {
      t.gkOpener = cur.id;
      if (settings.gkInsertAfter) {
        tabs.splice(tabs.indexOf(t), 1);
        let at = tabs.indexOf(cur) + 1;
        while (at < tabs.length && tabs[at].gkOpener === cur.id) at++;
        tabs.splice(at, 0, t);
        if (groupOf(cur)) t.groupId = cur.groupId;
      }
      if (background) activeId = cur.id;
    }
    render();
    return t;
  }
  // New windows get the address through storage, so it never shows up in a URL.
  function gkOpenWindow(real, priv) {
    const q = ['window=new'];
    if (priv) q.unshift('private=1');
    if (real) {
      const id = Math.random().toString(36).slice(2);
      save('pd-gk-handoff', { id, url: real, at: Date.now() });
      q.push('open=' + id);
    }
    const w = window.open(location.origin + '/?' + q.join('&'), '_blank');
    if (!w) showToast('Your browser blocked the new window');
  }
  function gkBookmark(name, url) {
    if (favorites.some((f) => f.url === url)) { showToast('Already in your bookmarks'); return; }
    favorites.push({ name: (name || hostOf(url)).replace(/\s+/g, ' ').trim().slice(0, 40) || hostOf(url), url });
    save('pd-favorites', favorites);
    renderFavorites();
    showToast('Bookmarked');
  }

  const gkNotif = document.createElement('div');
  gkNotif.className = 'gk-notif';
  gkNotif.setAttribute('role', 'alert');
  gkNotif.setAttribute('data-brand-keep', '');
  gkNotif.hidden = true;
  viewport.appendChild(gkNotif);
  gkNotif.addEventListener('click', (e) => {
    const b = e.target.closest('[data-gkn]');
    const t = active();
    if (!b || !t || !t.gkPopups) return;
    const p = t.gkPopups;
    if (b.dataset.gkn === 'close') { p.dismissed = true; render(); return; }
    const r = b.getBoundingClientRect();
    gkCtxOpen([
      { label: `&Allow pop-ups for ${p.site}`, run: () => {
        if (!settings.gkPopupAllow.includes(p.site)) updateSetting('gkPopupAllow', settings.gkPopupAllow.concat(p.site));
        p.urls.splice(0).forEach((u) => gkOpenTab(u, true));
        render();
      } },
      { label: '&Hide This Message', run: () => { p.dismissed = true; render(); } },
      '-',
      ...p.urls.slice(0, 8).map((u) => ({ label: `Show ‘${gkLit(u.length > 60 ? u.slice(0, 60) + '…' : u)}’`, run: () => {
        p.urls.splice(p.urls.indexOf(u), 1);
        gkOpenTab(u, false);
      } })),
    ], r.left, r.bottom + 2);
  });

  // ----- Closed tabs -----
  function gkRememberClosed(t, pos) {
    if (!t.url) return;
    gkClosed.unshift({ url: t.url, title: t.title, history: t.history.slice(), index: t.index, pos });
    if (gkClosed.length > 25) gkClosed.length = 25;
  }
  function gkReopenClosed(i) {
    const c = gkClosed.splice(i || 0, 1)[0];
    if (!c) { showToast('No closed tabs to reopen'); return; }
    const t = newTab(c.url);
    t.history = c.history;
    t.index = Math.min(c.index, c.history.length - 1);
    t.docs = [];
    tabs.splice(tabs.indexOf(t), 1);
    tabs.splice(Math.min(c.pos, tabs.length), 0, t);
    render();
  }

  // ----- Startup, session restore, and quitting -----
  function gkStartup() {
    const params = new URLSearchParams(location.search);
    const handoff = params.get('open');
    if (handoff) {
      const h = load('pd-gk-handoff', null);
      try { localStorage.removeItem('pd-gk-handoff'); } catch (e) {}
      if (h && h.id === handoff && typeof h.url === 'string' && Date.now() - h.at < 60000) return void newTab(h.url);
    }
    if (!GK_NEW_WINDOW && !IS_PRIVATE && kbRestoreOn()) {
      const s = load('pd-gk-session', null);
      if (s && Array.isArray(s.tabs) && s.tabs.some((x) => x && x.url)) return gkRestoreSession(s);
    }
    if (!GK_NEW_WINDOW && !IS_PRIVATE) localPrune(true); // no tabs came back, so no files are needed
    newTab(((kbStartupTarget())) || undefined);
  }
  function gkRestoreSession(s) {
    s.tabs.forEach((x) => {
      if (!x || typeof x.url !== 'string') return;
      const web = !!x.url && !isInternal(x.url);
      const history = Array.isArray(x.history) && x.history.length && x.history.every((h) => typeof h === 'string') ? x.history : [x.url];
      let icon = null;
      if (web && gkIsWeb(x.url)) { try { icon = toProxy(new URL('/favicon.ico', x.url).href); } catch (e) {} }
      if (isFileUrl(x.url)) icon = LOCAL_ICON;
      tabs.push({
        id: nextId++, url: x.url, title: x.title || (x.url ? hostOf(x.url) : 'New Tab'), icon,
        history, index: Math.min(Math.max(0, x.index | 0), history.length - 1), docs: [], frame: null,
        loading: false, expect: false, blocked: 0, blockedBy: {}, lastActiveAt: Date.now(),
        hibernated: web, freedBytes: 0, pinned: !!x.pinned, gkMuted: !!x.muted,
      });
    });
    if (!tabs.length) return void newTab();
    const t = tabs[Math.min(Math.max(0, s.active | 0), tabs.length - 1)];
    activeId = t.id;
    // Built-in pages draw themselves; websites load when you go to them (Memory Saver's wake-up).
    tabs.forEach((x) => { if (!x.hibernated && x.url) show(x, x.url); });
    render();
  }
  let gkSessionTimer = 0;
  const gkSavesSession = () => !IS_PRIVATE && !GK_NEW_WINDOW && kbRestoreOn();
  function gkSaveSessionSoon() {
    if (!gkSavesSession() || gkSessionTimer) return;
    gkSessionTimer = setTimeout(gkSaveSession, 1000);
  }
  function gkSaveSession() {
    clearTimeout(gkSessionTimer);
    gkSessionTimer = 0;
    if (!gkSavesSession()) return;
    // Files from your device come back from the copies "Local files" keeps (localKeep()).
    const kept = tabs;
    localPrune(false);
    save('pd-gk-session', {
      active: Math.max(0, kept.indexOf(active())),
      tabs: kept.map((t) => {
        const start = Math.max(0, t.history.length - 30);
        return { url: t.url || '', title: t.title, history: t.history.slice(start), index: Math.max(0, t.index - start), pinned: !!t.pinned || undefined, muted: !!t.gkMuted || undefined };
      }),
    });
  }
  addEventListener('pagehide', gkSaveSession);
  addEventListener('beforeunload', (e) => {
    return;
  });

  // ----- The right-click menu -----
  // Items: '-' | { label ('&' marks the access key), key, run, disabled, checked, radio,
  // color, sub: [items] } | { row: [{ icon, title, run, disabled, on }] } (the icon row).
  const gkLayer = document.createElement('div');
  gkLayer.className = 'gk-ctx-layer';
  gkLayer.setAttribute('data-brand-keep', '');
  document.body.appendChild(gkLayer);
  let gkPanels = []; // open panels, root first: { el, items, btns }
  let gkSubTimer = 0;
  let gkAfterClose = null;

  const GK_CHECK = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const GK_DOT = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>';

  // Drops separators at either end and doubled ones.
  function gkTidy(items) {
    const out = [];
    items.forEach((it) => {
      if (!it) return;
      if (it === '-' && (!out.length || out[out.length - 1] === '-')) return;
      out.push(it);
    });
    while (out[out.length - 1] === '-') out.pop();
    return out;
  }
  // '&x' underlines x (the access key); '&&' is a plain '&'.
  function gkLabelHtml(label) {
    let out = '', done = false;
    for (let i = 0; i < label.length; i++) {
      const c = label[i];
      if (c === '&' && label[i + 1] === '&') { out += '&amp;'; i++; }
      else if (c === '&' && !done && i < label.length - 1) { out += '<u>' + esc(label[i + 1]) + '</u>'; done = true; i++; }
      else out += esc(c);
    }
    return out;
  }
  const gkLit = (text) => String(text).replace(/&/g, '&&'); // page text shown in a label, as is
  const gkAccessKey = (label) => { const m = /(?:^|[^&])&([^&])/.exec(label); return m ? m[1].toLowerCase() : ''; };
  function gkPanel(items, level) {
    const el = document.createElement('div');
    el.className = 'gk-ctx';
    el.setAttribute('role', 'menu');
    el.tabIndex = -1;
    const btns = [];
    gkTidy(items).forEach((it) => {
      if (it === '-') { el.insertAdjacentHTML('beforeend', '<div class="gk-ctx__sep" role="separator"></div>'); return; }
      if (it.row) {
        const row = document.createElement('div');
        row.className = 'gk-ctx__row' + (it.cls ? ' ' + it.cls : '');
        it.row.forEach((r) => {
          if (r.text) { row.insertAdjacentHTML('beforeend', `<span class="gk-ctx__rowtext">${esc(r.text)}</span>`); return; }
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'gk-ctx__icon' + (r.on ? ' is-on' : '');
          b.title = r.title;
          b.setAttribute('aria-label', r.title);
          b.setAttribute('role', 'menuitem');
          b.disabled = !!r.disabled;
          b.innerHTML = r.icon;
          b.addEventListener('click', () => { if (!b.disabled) { gkCtxClose(); r.run(); } });
          b.addEventListener('mouseenter', () => gkCloseFrom(level + 1));
          row.appendChild(b);
        });
        el.appendChild(row);
        return;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gk-ctx__item';
      b.setAttribute('role', it.checked != null ? (it.radio ? 'menuitemradio' : 'menuitemcheckbox') : 'menuitem');
      if (it.checked != null) b.setAttribute('aria-checked', String(!!it.checked));
      if (it.disabled) { b.setAttribute('aria-disabled', 'true'); b.classList.add('is-disabled'); }
      const key = gkAccessKey(it.label);
      if (key) b.dataset.key = key;
      b.innerHTML =
        `<span class="gk-ctx__check">${it.checked ? (it.radio ? GK_DOT : GK_CHECK) : it.color ? `<i class="gk-ctx__dot" style="background:${esc(it.color)}"></i>` : ''}</span>` +
        `<span class="gk-ctx__label">${gkLabelHtml(it.label)}</span>` +
        (it.sub ? `<span class="gk-ctx__end">${CHEV}</span>` : it.key ? `<span class="gk-ctx__key">${esc(it.key)}</span>` : '');
      if (it.sub) b.setAttribute('aria-haspopup', 'menu');
      b._gk = it;
      b.addEventListener('mouseenter', () => {
        clearTimeout(gkSubTimer);
        gkFocusItem(level, b);
        if (it.sub && !it.disabled) gkSubTimer = setTimeout(() => gkOpenSub(level, b), 180);
        else gkSubTimer = setTimeout(() => gkCloseFrom(level + 1), 180);
      });
      b.addEventListener('click', () => gkActivate(level, b));
      btns.push(b);
      el.appendChild(b);
    });
    el.addEventListener('mousedown', (e) => e.preventDefault()); // keeps the page's selection and focus
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return { el, btns };
  }
  function gkPlace(el, x, y, anchor) {
    gkLayer.appendChild(el);
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = x, top = y;
    if (anchor) {
      left = anchor.right - 2;
      top = anchor.top - 5;
      if (left + w > innerWidth - 4) left = Math.max(4, anchor.left - w + 2);
    } else if (left + w > innerWidth - 4) left = Math.max(4, x - w);
    if (top + h > innerHeight - 4) top = anchor ? Math.max(4, innerHeight - h - 4) : Math.max(4, y - h);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }
  function gkCtxOpen(items, x, y, afterClose) {
    gkCtxClose();
    closeCtxMenu();
    const p = gkPanel(items, 0);
    if (!p.btns.length && !p.el.querySelector('.gk-ctx__row')) return;
    gkPanels = [p];
    gkPlace(p.el, x, y);
    gkAfterClose = afterClose || null;
    p.el.focus({ preventScroll: true });
  }
  function gkCloseFrom(level) {
    while (gkPanels.length > Math.max(level, 0)) {
      const p = gkPanels.pop();
      p.el.remove();
      if (p.opener) p.opener.classList.remove('is-open');
    }
  }
  function gkCtxClose() {
    clearTimeout(gkSubTimer);
    if (!gkPanels.length) return;
    gkCloseFrom(0);
    const after = gkAfterClose;
    gkAfterClose = null;
    if (after) try { after(); } catch (e) {}
  }
  function gkFocusItem(level, b) {
    const p = gkPanels[level];
    if (!p) return;
    p.btns.forEach((x) => x.classList.toggle('is-active', x === b));
    p.active = b;
  }
  function gkOpenSub(level, b) {
    const it = b._gk;
    if (!it.sub || it.disabled) return;
    if (gkPanels[level + 1] && gkPanels[level + 1].opener === b) return;
    gkCloseFrom(level + 1);
    const p = gkPanel(it.sub, level + 1);
    p.opener = b;
    b.classList.add('is-open');
    gkPanels.push(p);
    gkPlace(p.el, 0, 0, b.getBoundingClientRect());
    return p;
  }
  function gkActivate(level, b) {
    const it = b._gk;
    if (!it || it.disabled) return;
    if (it.sub) { const p = gkOpenSub(level, b); if (p && p.btns[0]) gkFocusItem(level + 1, p.btns.find((x) => !x._gk.disabled)); return; }
    gkCtxClose();
    try { it.run(); } catch (e) { showToast("That didn't work on this page"); }
  }
  document.addEventListener('keydown', (e) => {
    if (!gkPanels.length) return;
    const level = gkPanels.length - 1;
    const p = gkPanels[level];
    const live = p.btns.filter((x) => !x._gk.disabled);
    const i = live.indexOf(p.active);
    const k = e.key;
    e.preventDefault();
    e.stopPropagation();
    if (k === 'Escape' || (k === 'ArrowLeft' && level > 0)) { if (level === 0) gkCtxClose(); else gkCloseFrom(level); return; }
    if (k === 'Tab') { gkCtxClose(); return; }
    if (k === 'ArrowDown') return gkFocusItem(level, live[(i + 1) % live.length]);
    if (k === 'ArrowUp') return gkFocusItem(level, live[(i - 1 + live.length) % live.length]);
    if (k === 'Home') return gkFocusItem(level, live[0]);
    if (k === 'End') return gkFocusItem(level, live[live.length - 1]);
    if ((k === 'ArrowRight' && p.active && p.active._gk.sub) || k === 'Enter' || k === ' ') { if (p.active) gkActivate(level, p.active); return; }
    if (k.length === 1) {
      const hits = live.filter((x) => x.dataset.key === k.toLowerCase());
      if (hits.length === 1) gkActivate(level, hits[0]);
      else if (hits.length) gkFocusItem(level, hits[(hits.indexOf(p.active) + 1) % hits.length]);
    }
  }, true);
  document.addEventListener('mousedown', (e) => { if (gkPanels.length && !gkLayer.contains(e.target)) gkCtxClose(); }, true);
  addEventListener('blur', () => { if (gkPanels.length && !gkLayer.contains(document.activeElement)) gkCtxClose(); });
  addEventListener('resize', gkCtxClose);
  document.addEventListener('wheel', (e) => { if (gkPanels.length && !gkLayer.contains(e.target)) gkCtxClose(); }, { capture: true, passive: true });

  // ----- What was right-clicked -----
  const GK_TEXT_INPUT = /^(?:text|search|url|tel|email|password|number)$/;
  function gkEditableOf(el) {
    const f = el && el.closest && el.closest('input, textarea, [contenteditable]');
    if (!f) return null;
    if (f.tagName === 'INPUT') return GK_TEXT_INPUT.test(f.type || 'text') && !f.readOnly && !f.disabled ? f : null;
    if (f.tagName === 'TEXTAREA') return f.readOnly || f.disabled ? null : f;
    return f.isContentEditable ? f : null;
  }
  function gkCtxInfo(target, win, tab) {
    const doc = win.document;
    let el = target && target.nodeType === 1 ? target : target && target.parentElement;
    if (!el) el = doc.documentElement;
    const info = { win, doc, tab, el, selText: '' };
    let sel = '';
    try { sel = String(win.getSelection() || ''); } catch (e) {}
    const ed = gkEditableOf(el);
    if (ed) {
      info.editable = ed;
      info.isPassword = ed.type === 'password';
      if (typeof ed.value === 'string' && 'selectionStart' in ed) { try { info.selText = ed.value.slice(ed.selectionStart, ed.selectionEnd); } catch (e) {} }
      else info.selText = sel;
      return info;
    }
    if (sel.trim()) info.selText = sel;
    const a = el.closest('a[href], area[href]');
    if (a) {
      info.link = a;
      info.linkReal = a.dataset && a.dataset.real ? a.dataset.real : gkReal(a.href, tab);
      info.linkText = (a.textContent || a.getAttribute('aria-label') || '').trim();
    }
    if (el.tagName === 'IMG' && (el.currentSrc || el.src)) info.img = el;
    const media = el.closest('video, audio');
    if (media) info.media = media;
    return info;
  }

  function gkSelectAll(info) {
    // On Gecko's own pages, only the page you're on (not the toolbar around it).
    const root = info.win === window ? info.el.closest('#viewport > *') : info.doc.body;
    try { info.win.getSelection().selectAllChildren(root || info.doc.documentElement); } catch (e) {}
  }
  function gkContextMenu(e, tab, win) {
    return;
  }
  // The browser's own pages, the toolbar and the tab strip.
  document.addEventListener('contextmenu', (e) => {
    return;
  });

  // ----- Hooks inside each page -----
  // Called for every page event (applyPageLook), so it also catches pages early.
  function gkHookFrame(tab) {
    let win, doc;
    try { win = tab.frame.contentWindow; doc = win.document; } catch (e) { return; }
    if (!doc || !doc.documentElement) return;
    // Spell checking follows Settings > General > Language.
    if (false !== !!win.__gkSpell) {
      win.__gkSpell = false;
      doc.documentElement.removeAttribute('spellcheck');
    }
    if (win.__gkHooked) return;
    win.__gkHooked = true;
    gkHookMedia(tab, win, doc);
    win.addEventListener('contextmenu', (e) => gkContextMenu(e, tab, win));
    win.addEventListener('mousedown', gkCtxClose, true);
    win.addEventListener('mousedown', (e) => gkMouseDown(e, tab, win));
    win.addEventListener('click', (e) => gkLinkClick(e, tab, win));
    win.addEventListener('auxclick', (e) => gkLinkClick(e, tab, win));
    win.addEventListener('keydown', (e) => gkPageKey(e, tab, win));
    doc.addEventListener('play', (e) => gkOnPlay(e.target, win), true);
    doc.querySelectorAll('video, audio').forEach((m) => { if (!m.paused) gkOnPlay(m, win); });
    let queued = false;
    doc.addEventListener('mousemove', (e) => {
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(() => { queued = false; gkPipHover(e, win, doc); });
    }, { capture: true, passive: true });
  }

  // Middle-click and Ctrl+click open a link in a new tab, Shift+click in a new window.
  // With query stripping on, plain clicks on links with tracking parameters go to the clean address.
  function gkLinkClick(e, tab, win) {
    return;
  }

  // Quick Find (/) and "Search for text when you start typing".
  function gkPageKey(e, tab, win) {
    return;
  }

  // ----- Autoplay -----
  function gkOnPlay(m, win) {
    return;
  }

  function gkPipHover(e, win, doc) {
    const host = win.__gkPip;
    const off = () => { if (host) host.style.display = 'none'; };
    return off();
  }

  // ----- Autoscroll (middle-click on a page) -----
  let gkScroll = null;
  const gkScrollIcon = document.createElement('div');
  gkScrollIcon.className = 'gk-autoscroll';
  gkScrollIcon.hidden = true;
  gkScrollIcon.innerHTML = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="var(--gk-panel)" stroke="var(--gk-panel-line)"/><path d="m14 4-3 3.5h6zM14 24l-3-3.5h6zM4 14l3.5-3v6zM24 14l-3.5-3v6z" fill="currentColor"/><circle cx="14" cy="14" r="1.6" fill="currentColor"/></svg>';
  document.body.appendChild(gkScrollIcon);
  function gkMouseDown(e, tab, win) {
    if (gkScroll) { e.preventDefault(); gkStopScroll(); return; }
    return;
  }
  function gkStopScroll() {
    if (!gkScroll) return;
    cancelAnimationFrame(gkScroll.raf);
    if (gkScroll.cleanup) gkScroll.cleanup();
    gkScroll = null;
    gkScrollIcon.hidden = true;
  }
  document.addEventListener('mousedown', (e) => { if (gkScroll) { e.preventDefault(); gkStopScroll(); } }, true);
  document.addEventListener('keydown', (e) => { if (gkScroll && e.key === 'Escape') gkStopScroll(); }, true);

  // ----- Take Screenshot -----
  // Like Firefox Screenshots: drag to pick an area, click a part of the page to take just
  // that, or save everything that's visible; then copy or download it. A web page can't
  // read the screen's pixels by itself, so this uses the browser's screen capture (it asks
  // to share this tab each time), keeps a single frame, and stops sharing straight away.
  // That's a picture of what's on screen, so there's no full-page option.
  const gkShot = document.createElement('div');
  gkShot.className = 'gk-shot';
  gkShot.hidden = true;
  gkShot.setAttribute('data-brand-keep', '');
  gkShot.innerHTML =
    '<canvas class="gk-shot__img"></canvas>' +
    '<div class="gk-shot__dim"></div>' +
    '<div class="gk-shot__hover" hidden></div>' +
    '<div class="gk-shot__sel" hidden></div>' +
    '<div class="gk-shot__help"><span>Drag or click on the page to select a region. Press ESC to cancel.</span>' +
      '<button type="button" data-shot="visible">Save visible</button><button type="button" data-shot="cancel" aria-label="Cancel">✕</button></div>' +
    '<div class="gk-shot__bar" hidden><button type="button" data-shot="cancel" aria-label="Cancel">✕</button>' +
      '<button type="button" data-shot="copy">Copy</button><button type="button" data-shot="download" class="is-primary">Download</button></div>';
  viewport.appendChild(gkShot);
  const shotCanvas = gkShot.querySelector('.gk-shot__img');
  const shotSel = gkShot.querySelector('.gk-shot__sel');
  const shotHover = gkShot.querySelector('.gk-shot__hover');
  const shotBar = gkShot.querySelector('.gk-shot__bar');
  const shotHelp = gkShot.querySelector('.gk-shot__help');
  let shot = null; // { scale, w, h, sel: {x, y, w, h}, drag, hover }

  function gkShotClose() {
    shot = null;
    gkShot.hidden = true;
  }
  const shotPoint = (e) => {
    const r = gkShot.getBoundingClientRect();
    return { x: Math.min(Math.max(0, e.clientX - r.left), shot.w), y: Math.min(Math.max(0, e.clientY - r.top), shot.h) };
  };
  function gkShotBox(el, b) {
    el.style.left = b.x + 'px';
    el.style.top = b.y + 'px';
    el.style.width = b.w + 'px';
    el.style.height = b.h + 'px';
    el.hidden = false;
  }
  function gkShotSelect(b) {
    shot.sel = b;
    gkShotBox(shotSel, b);
    shotHover.hidden = true;
    shotHelp.hidden = true;
    gkShot.classList.add('has-sel');
    // The Copy / Download buttons sit under the selection (or inside it, at the bottom).
    shotBar.hidden = false;
    const bw = shotBar.offsetWidth, bh = shotBar.offsetHeight;
    const below = b.y + b.h + 8 + bh <= shot.h;
    shotBar.style.left = Math.max(8, Math.min(b.x + b.w - bw, shot.w - bw - 8)) + 'px';
    shotBar.style.top = (below ? b.y + b.h + 8 : Math.max(8, b.y + b.h - bh - 8)) + 'px';
  }
  // The part of the page under the pointer, for click-to-select (pages you can reach only).
  function gkShotElementBox(p) {
    const t = active();
    const vr = viewport.getBoundingClientRect();
    const cx = vr.left + p.x, cy = vr.top + p.y; // the point in this window
    let doc = document, fr = null;
    if (t && t.frame && t.frame.classList.contains('is-active')) {
      try { doc = t.frame.contentDocument; } catch (e) { doc = null; }
      fr = t.frame.getBoundingClientRect();
    }
    if (!doc) return null; // a local file's frame can't be looked into: drag instead
    let el = fr ? doc.elementFromPoint(cx - fr.left, cy - fr.top) : document.elementsFromPoint(cx, cy).find((x) => !gkShot.contains(x));
    while (el && el.parentElement) {
      const r = el.getBoundingClientRect();
      if (r.width >= 60 && r.height >= 30) break;
      el = el.parentElement;
    }
    if (!el || el === doc.body || el === doc.documentElement || (!fr && (el === viewport || !viewport.contains(el)))) return null;
    const r = el.getBoundingClientRect();
    const bx = r.left + (fr ? fr.left : 0) - vr.left, by = r.top + (fr ? fr.top : 0) - vr.top;
    const x = Math.max(0, bx), y = Math.max(0, by);
    const box = { x, y, w: Math.min(shot.w, bx + r.width) - x, h: Math.min(shot.h, by + r.height) - y };
    return box.w > 8 && box.h > 8 && !(box.w >= shot.w - 2 && box.h >= shot.h - 2) ? box : null;
  }
  gkShot.addEventListener('mousedown', (e) => {
    if (!shot || e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    shot.drag = { start: shotPoint(e), moved: false };
  });
  gkShot.addEventListener('mousemove', (e) => {
    if (!shot) return;
    const p = shotPoint(e);
    if (shot.drag) {
      const s = shot.drag.start;
      if (!shot.drag.moved && Math.abs(p.x - s.x) + Math.abs(p.y - s.y) < 5) return;
      shot.drag.moved = true;
      shotBar.hidden = true;
      shotHelp.hidden = true;
      gkShot.classList.add('has-sel');
      gkShotBox(shotSel, { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
      return;
    }
    if (shot.sel || e.target.closest('button')) return;
    shot.hover = gkShotElementBox(p);
    if (shot.hover) gkShotBox(shotHover, shot.hover); else shotHover.hidden = true;
  });
  addEventListener('mouseup', (e) => {
    if (!shot || !shot.drag) return;
    const d = shot.drag;
    shot.drag = null;
    if (d.moved) {
      const p = shotPoint(e), s = d.start;
      const b = { x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) };
      if (b.w > 4 && b.h > 4) return gkShotSelect(b);
      shotSel.hidden = true;
      gkShot.classList.remove('has-sel');
      return;
    }
    if (shot.hover) gkShotSelect(shot.hover);
  });
  function gkShotBlob() {
    const b = shot.sel || { x: 0, y: 0, w: shot.w, h: shot.h };
    const k = shot.scale;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.w * k));
    c.height = Math.max(1, Math.round(b.h * k));
    c.getContext('2d').drawImage(shot.src, Math.round(b.x * k), Math.round(b.y * k), c.width, c.height, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }
  function gkShotName() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const t = active();
    const title = ((t && t.title) || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    return `Screenshot ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} at ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}${title ? ' ' + title : ''}.png`;
  }
  gkShot.addEventListener('click', (e) => {
    const b = e.target.closest('[data-shot]');
    if (!b || !shot) return;
    const act = b.dataset.shot;
    if (act === 'cancel') return gkShotClose();
    if (act === 'visible') return gkShotSelect({ x: 0, y: 0, w: shot.w, h: shot.h });
    const blob = gkShotBlob();
    const name = gkShotName();
    gkShotClose();
    if (act === 'copy') {
      if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) return void showToast("Couldn't copy the screenshot");
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => showToast('Screenshot copied'), () => showToast("Couldn't copy the screenshot"));
    } else blob.then((bl) => { gkSaveBlob(bl, name); showToast('Screenshot saved'); });
  });
  document.addEventListener('keydown', (e) => {
    if (!shot) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gkShotClose(); }
    else if (e.key === 'Enter' && shot.sel) { e.preventDefault(); gkShot.querySelector('[data-shot="download"]').click(); }
  }, true);
  gkShot.tabIndex = -1;
  gkShot.addEventListener('contextmenu', (e) => e.preventDefault());

  // ----- Each render -----
  function gkOnRender(t) {
    gkSyncIdent(t);
    gkSyncStar();
    gkSaveSessionSoon();
  }
  function gkApplySettings() {
    if (gkSavesSession()) gkSaveSessionSoon();
    else if (!kbRestoreOn() && !GK_NEW_WINDOW && !IS_PRIVATE) { try { localStorage.removeItem('pd-gk-session'); } catch (e) {} localPrune(true); }
  }

  // ----- Firefox essentials: site information, pin and mute, all tabs, bookmark star, Clear Recent History -----
  const GKE = {
    lock: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
    unlock: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m2 2 12 12" stroke="#e22850" stroke-width="1.5" stroke-linecap="round"/></svg>',
    page: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M9.5 1.5v3h3" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
    search: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="m10.5 10.5 3.5 3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    gecko: '<img src="/__pd/ui/icon.svg" alt="" width="16" height="16">',
    star: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m8 1.8 1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="var(--gk-star-fill, none)" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>',
    shield: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 1.5 2.5 3.5v4c0 3.3 2.3 6.1 5.5 7 3.2-.9 5.5-3.7 5.5-7v-4z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
    chevDown: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tab: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 9.5h17" stroke="currentColor" stroke-width="1.6"/></svg>',
    soundOn: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 6h2.5L8 3v10l-3.5-3H2z" fill="currentColor"/><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    soundOff: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 6h2.5L8 3v10l-3.5-3H2z" fill="currentColor"/><path d="m10.5 6 4 4m0-4-4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  };
  const gkSiteOf = (t) => (t && gkIsWeb(t.url) ? hostOf(t.url) : '');

  // ----- Pin and mute tabs -----
  function gkPinTab(t, on) {
    if (!!t.pinned === on) return;
    if (on && groupOf(t)) detachFromGroup(t);
    tabs.splice(tabs.indexOf(t), 1);
    const lastPinned = tabs.reduce((n, x, i) => (x.pinned ? i : n), -1);
    t.pinned = on;
    tabs.splice(lastPinned + 1, 0, t);
    pruneGroups();
    render();
    gkSaveSessionSoon();
  }
  // Media in the page follows the tab (what the page set itself comes back on unmute).
  function gkMedia(t) {
    try { return [...t.frame.contentWindow.document.querySelectorAll('video, audio')]; } catch (e) { return []; }
  }
  function gkMuteTab(t, on) {
    t.gkMuted = on;
    gkMedia(t).forEach((m) => gkMuteMedia(m, on));
    gkCheckAudible(t);
    render();
    gkSaveSessionSoon();
  }
  function gkMuteMedia(m, on) {
    if (on) { if (!m.__gkForced) { m.__gkOwnMuted = m.muted; m.__gkForced = true; } m.muted = true; }
    else if (m.__gkForced) { m.__gkForced = false; m.muted = !!m.__gkOwnMuted; }
  }
  function gkCheckAudible(t) {
    const was = !!t.gkAudible;
    t.gkAudible = gkMedia(t).some((m) => !m.paused && !m.ended && m.volume > 0 && !(m.__gkForced ? m.__gkOwnMuted : m.muted));
    if (was !== t.gkAudible) scheduleRender();
  }
  function gkHookMedia(tab, win, doc) {
    const onEvent = (e) => {
      const m = e.target;
      if (!m || (m.tagName !== 'VIDEO' && m.tagName !== 'AUDIO')) return;
      if (e.type === 'volumechange' && m.__gkForced && !m.muted) { m.__gkOwnMuted = false; m.muted = true; } // the page unmuted: keep the tab muted
      if (tab.gkMuted && !m.__gkForced) gkMuteMedia(m, true);
      gkCheckAudible(tab);
    };
    ['play', 'playing', 'pause', 'ended', 'volumechange', 'emptied'].forEach((n) => doc.addEventListener(n, onEvent, true));
  }

  // ----- Site information (the padlock at the start of the address bar) -----
  const gkIdent = document.createElement('button');
  gkIdent.type = 'button';
  gkIdent.className = 'address__go gk-only gk-ident';
  gkIdent.id = 'gkIdent';
  gkIdent.setAttribute('aria-haspopup', 'dialog');
  gkIdent.setAttribute('aria-expanded', 'false');
  $('addressForm').prepend(gkIdent);
  const gkSI = document.createElement('div');
  gkSI.className = 'gk-si';
  gkSI.hidden = true;
  gkSI.setAttribute('role', 'dialog');
  gkSI.setAttribute('aria-label', 'Site information');
  gkSI.setAttribute('data-brand-keep', '');
  document.body.appendChild(gkSI);
  function gkSyncIdent(t) {
    let kind = 'search', label = 'Search or enter address';
    if (t && t.url) {
      if (isInternal(t.url)) { kind = 'lock'; label = 'This is a secure built-in page'; }
      else if (isFileUrl(t.url)) { kind = 'page'; label = 'This page is stored on your device'; }
      else if (/^https:/i.test(t.url)) { kind = 'lock'; label = 'Site information for ' + hostOf(t.url); }
      else if (/^http:/i.test(t.url)) { kind = 'unlock'; label = 'Connection not secure'; }
      else kind = 'page';
    }
    if (gkIdent.dataset.kind !== kind) { gkIdent.dataset.kind = kind; gkIdent.innerHTML = GKE[kind]; }
    gkIdent.title = label;
    gkIdent.setAttribute('aria-label', label);
    gkIdent.disabled = kind === 'search';
    const perms = gkSiteOf(t) && gkSitePermList(t).length;
    gkIdent.classList.toggle('has-perms', !!perms);
    if (!gkSI.hidden && gkSI._tab !== t) gkSiteInfo(false);
  }
  // What's set for this site: saved permissions, this visit's answers, and pop-ups.
  function gkSitePermList(t) { return []; }

  function gkSiteInfo(open) {
    const t = active();
    if (open && (!t || !t.url)) open = false;
    gkSI.hidden = !open;
    gkIdent.setAttribute('aria-expanded', String(!!open));
    gkSI._tab = open ? t : null;
    if (!open) return;
    const site = gkSiteOf(t);
    let conn, sub, cls = '';
    if (isInternal(t.url)) { conn = 'Secure built-in page'; sub = 'This page is part of the browser itself.'; }
    else if (isFileUrl(t.url)) { conn = 'File on your device'; sub = 'This page was opened from your device and runs in a sandbox of its own.'; }
    else if (/^https:/i.test(t.url)) { conn = 'Connection secure'; sub = "The server reached this site over HTTPS, so what it sends can't be read on the way."; }
    else { conn = 'Connection not secure'; cls = ' is-bad'; sub = 'This site doesn\'t use HTTPS, so information you send (like passwords) could be seen on the way.'; }
    const list = gkSitePermList(t);
    const blocked = ublockOn() ? (t.blocked || 0) : null;
    gkSI.innerHTML =
      `<div class="gk-si__head">${GKE[gkIdent.dataset.kind] || ''}<strong>${esc(site || (isInternal(t.url) ? 'Browser' : localName(t.url) || 'This page'))}</strong></div>` +
      `<div class="gk-si__row${cls}">${/^https:/i.test(t.url) || isInternal(t.url) ? GKE.lock : /^http:/i.test(t.url) ? GKE.unlock : GKE.page}<div><b>${esc(conn)}</b><p>${esc(sub)}</p></div></div>` +
      (site ? `<div class="gk-si__row">${GKE.shield}<div><b>Enhanced Tracking Protection</b><p>${blocked == null ? 'uBlock Origin is off, so ads and trackers aren\'t blocked.' : blocked ? `${fmt(blocked)} ad${blocked === 1 ? '' : 's'} and tracker${blocked === 1 ? '' : 's'} blocked on this page.` : 'No trackers found on this page.'}</p></div></div>` : '') +
      (site ? `<div class="gk-si__sep"></div><div class="gk-si__label">Permissions</div>` +
        (list.length ? list.map((p, i) => `<div class="gk-si__perm"><span>${esc(p.name)}</span><em>${esc(p.state)}</em><button type="button" data-si-clear="${i}" title="Clear this permission" aria-label="Clear ${esc(p.name)}">${REMOVE_ICON}</button></div>`).join('')
          : '<p class="gk-si__none">You haven\'t given this site any special permissions.</p>') +
        `<div class="gk-si__sep"></div><button type="button" class="gk-si__btn" data-si="cookies">Clear cookies and site data…</button>` : '');
    gkSI._list = list;
    const r = gkIdent.getBoundingClientRect();
    gkSI.style.left = Math.max(8, Math.min(innerWidth - 360, r.left - 6)) + 'px';
    gkSI.style.top = r.bottom + 8 + 'px';
  }
  gkIdent.addEventListener('click', (e) => { e.preventDefault(); gkSiteInfo(gkSI.hidden); });
  gkSI.addEventListener('click', (e) => {
    const t = gkSI._tab;
    const clear = e.target.closest('[data-si-clear]');
    if (clear) { const p = gkSI._list[+clear.dataset.siClear]; if (p) p.clear(); gkSiteInfo(true); gkSyncIdent(t); return; }
    const b = e.target.closest('[data-si]');
    if (!b || !t) return;
    const site = gkSiteOf(t);
    if (b.dataset.si === 'cookies') {
      gkSiteInfo(false);
      if (!confirm(`Remove cookies and site data for ${site}?\n\nThis may sign you out of the site.`)) return;
      fetch(SITE_COOKIE_CLEAR + '?site=' + encodeURIComponent(site), { method: 'POST' }).then(() => {
        showToast('Cookies and site data cleared for ' + site);
        if (t.frame && !t.hibernated) show(t, t.url);
      }, () => showToast("Couldn't clear this site's data"));
    }
  });
  gkSI.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); gkSiteInfo(false); gkIdent.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!gkSI.hidden && !gkSI.contains(e.target) && !gkIdent.contains(e.target)) gkSiteInfo(false); }, true);

  // ----- Bookmark star (end of the address bar) -----
  const gkStar = document.createElement('button');
  gkStar.type = 'button';
  gkStar.className = 'address__go gk-only gk-star';
  gkStar.id = 'gkStar';
  gkStar.innerHTML = GKE.star;
  function gkSyncStar() {
    const t = active();
    const web = !!t && gkIsWeb(t.url);
    const on = web && favorites.some((f) => f.url === t.url);
    gkStar.hidden = !web;
    gkStar.classList.toggle('is-on', on);
    gkStar.setAttribute('aria-pressed', String(on));
    gkStar.title = on ? 'Remove bookmark' : 'Bookmark this page (Ctrl+D)';
    gkStar.setAttribute('aria-label', gkStar.title);
  }
  gkStar.addEventListener('click', (e) => {
    e.preventDefault();
    const t = active();
    if (!t || !gkIsWeb(t.url)) return;
    const i = favorites.findIndex((f) => f.url === t.url);
    if (i === -1) gkBookmark(t.title, t.url);
    else { favorites.splice(i, 1); save('pd-favorites', favorites); renderFavorites(); showToast('Bookmark removed'); }
    gkSyncStar();
  });

  // ----- List all tabs (end of the tab strip) -----
  const gkAllBtn = document.createElement('button');
  gkAllBtn.type = 'button';
  gkAllBtn.className = 'tool-btn gk-only gk-alltabs';
  gkAllBtn.id = 'gkAllTabs';
  gkAllBtn.title = 'List all tabs';
  gkAllBtn.setAttribute('aria-label', 'List all tabs');
  gkAllBtn.setAttribute('aria-haspopup', 'menu');
  gkAllBtn.setAttribute('aria-expanded', 'false');
  gkAllBtn.innerHTML = GKE.chevDown;
  document.querySelector('.tabbar__spacer').after(gkAllBtn);
  const gkAll = document.createElement('div');
  gkAll.className = 'gk-tl';
  gkAll.hidden = true;
  gkAll.setAttribute('role', 'menu');
  gkAll.setAttribute('aria-label', 'All tabs');
  gkAll.setAttribute('data-brand-keep', '');
  document.body.appendChild(gkAll);
  function gkAllTabs(open) {
    gkAll.hidden = !open;
    gkAllBtn.setAttribute('aria-expanded', String(open));
    if (!open) return;
    gkAll.innerHTML =
      `<button type="button" class="gk-item" data-tl="search">${GKE.search}<span class="gk-item__label">Search Tabs</span><span class="gk-item__key">%</span></button><div class="gk-sep"></div>` +
      tabs.map((t) => {
        const icon = t.icon ? `<img src="${esc(t.icon)}" alt="" width="16" height="16">` : '<img src="/__pd/ui/icon.svg" alt="" width="16" height="16">';
        const sound = t.gkMuted ? GKE.soundOff : t.gkAudible ? GKE.soundOn : '';
        return `<div class="gk-tl__row${t.id === activeId ? ' is-active' : ''}" data-tab="${t.id}">` +
          `<button type="button" class="gk-item" role="menuitem" data-tl="go">${t.pinned ? '<span class="gk-tl__pin" title="Pinned">📌</span>' : ''}${icon}<span class="gk-item__label">${esc(t.title || 'New Tab')}</span>${sound ? `<span class="gk-tl__sound">${sound}</span>` : ''}</button>` +
          `<button type="button" class="gk-icon-btn" data-tl="close" title="Close Tab" aria-label="Close ${esc(t.title || 'tab')}">${REMOVE_ICON}</button></div>`;
      }).join('');
    gkAll.querySelectorAll('img').forEach((img) => { img.onerror = () => { img.onerror = null; img.src = '/__pd/ui/icon.svg'; }; });
    const r = gkAllBtn.getBoundingClientRect();
    gkAll.style.top = r.bottom + 6 + 'px';
    gkAll.style.right = Math.max(8, innerWidth - r.right) + 'px';
    const cur = gkAll.querySelector('.gk-tl__row.is-active');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  gkAllBtn.addEventListener('click', () => gkAllTabs(gkAll.hidden));
  gkAll.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tl]');
    if (!b) return;
    if (b.dataset.tl === 'search') {
      gkAllTabs(false);
      addressInput.focus();
      addressInput.value = '% ';
      addressInput.dispatchEvent(new Event('input'));
      return;
    }
    const id = +b.closest('[data-tab]').dataset.tab;
    if (b.dataset.tl === 'close') { closeTab(id); gkAllTabs(true); }
    else { gkAllTabs(false); activate(id); }
  });
  gkAll.addEventListener('auxclick', (e) => {
    const row = e.button === 1 && e.target.closest('[data-tab]');
    if (row) { closeTab(+row.dataset.tab); gkAllTabs(true); }
  });
  gkAll.addEventListener('keydown', (e) => { if (e.key === 'Escape') { gkAllTabs(false); gkAllBtn.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!gkAll.hidden && !gkAll.contains(e.target) && !gkAllBtn.contains(e.target)) gkAllTabs(false); }, true);

  // ----- Clear Recent History (Ctrl+Shift+Delete) -----
  const GK_RANGES = [['hour', 'Last hour', 3600e3], ['2h', 'Last two hours', 7200e3], ['4h', 'Last four hours', 14400e3], ['today', 'Today', 0], ['all', 'Everything', 0]];
  function gkClearDialog() {
    gkSiteInfo(false);
    gkAllTabs(false);
    let back = document.getElementById('gkClearDlg');
    if (back) back.remove();
    back = document.createElement('div');
    back.className = 'gk-dlg-back';
    back.id = 'gkClearDlg';
    back.setAttribute('data-brand-keep', '');
    back.innerHTML = `<div class="gk-dlg" role="dialog" aria-modal="true" aria-labelledby="gkClearTitle">
      <h2 id="gkClearTitle">Clear browsing data and cookies</h2>
      <label class="gk-dlg__when"><span>When:</span><select class="select" data-c="range">${GK_RANGES.map(([v, n]) => `<option value="${v}"${v === 'hour' ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <p class="gk-dlg__label">Clear</p>
      <label class="check-row"><input type="checkbox" data-c="history" checked><span><span>History</span><small data-c="count"></small></span></label>
      <label class="check-row"><input type="checkbox" data-c="cookies" checked><span><span>Cookies and site data</span><small>May sign you out of websites. Cookies are cleared for every site, whatever the time range.</small></span></label>
      <label class="check-row"><input type="checkbox" data-c="cache" checked><span><span>Temporary cached files and pages</span></span></label>
      <label class="check-row"><input type="checkbox" data-c="site"><span><span>Site settings</span><small>Permissions and pop-up exceptions you set for websites.</small></span></label>
      <div class="gk-dlg__btns"><button type="button" data-c="cancel">Cancel</button><button type="button" class="is-primary" data-c="clear">Clear</button></div>
    </div>`;
    document.body.appendChild(back);
    const q = (s) => back.querySelector(`[data-c="${s}"]`);
    const since = () => {
      const r = q('range').value;
      if (r === 'all') return 0;
      if (r === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
      return Date.now() - GK_RANGES.find((x) => x[0] === r)[2];
    };
    const count = () => {
      const s = since();
      const n = historyItems.filter((h) => (h.at || 0) >= s).length;
      q('count').textContent = n ? `${n.toLocaleString()} page${n === 1 ? '' : 's'} visited` : 'Nothing visited in this time';
    };
    count();
    q('range').addEventListener('change', count);
    const close = () => back.remove();
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    back.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    q('cancel').addEventListener('click', close);
    q('clear').addEventListener('click', async () => {
      const s = since();
      const done = [];
      if (q('history').checked) {
        if (!s) clearHistory();
        else {
          historyItems = historyItems.filter((h) => (h.at || 0) < s);
          tabs.forEach((t) => { if (t.histEntry && !historyItems.includes(t.histEntry)) t.histEntry = null; });
          clearTimeout(historySaveTimer);
          save('pd-history', historyItems);
          if (!historyView.hidden) renderHistory();
        }
        done.push('history');
      }
      if (q('site').checked) {
        settings.gkPerms = {};
        settings.gkPopupAllow = [];
        updateSetting('gkExtInstallAllow', DEFAULT_SETTINGS.gkExtInstallAllow.slice());
        done.push('site settings');
      }
      const calls = [];
      if (q('cookies').checked) { calls.push(fetch(SITE_COOKIE_CLEAR, { method: 'POST' })); done.push('cookies'); }
      if (q('cache').checked) { calls.push(fetch('/__pd/clear-cache', { method: 'POST' })); done.push('cache'); }
      close();
      try { await Promise.all(calls); } catch (e) {}
      if (done.length) showToast('Cleared ' + done.join(', ').replace(/, ([^,]*)$/, ' and $1'));
    });
    q('range').focus();
  }

  // ----- Address bar: Switch to Tab, and @tabs / @bookmarks / @history (or %, *, ^) -----
  const GK_MODES = { '@tabs': 'tabs', '%': 'tabs', '@bookmarks': 'bookmarks', '*': 'bookmarks', '@history': 'history', '^': 'history' };
  const GK_MODE_CHIPS = [
    { fill: '@tabs ', text: '@tabs', desc: 'Search Tabs', icon: 'tab' },
    { fill: '@bookmarks ', text: '@bookmarks', desc: 'Search Bookmarks', icon: 'star' },
    { fill: '@history ', text: '@history', desc: 'Search History', icon: 'history' },
  ];
  function gkAddressMode(q) {
    const m = /^(@tabs|@bookmarks|@history|[%*^])(?:\s+(.*)|$)/i.exec(q);
    return m ? { mode: GK_MODES[m[1].toLowerCase()], q: (m[2] || '').trim().toLowerCase() } : null;
  }
  const gkHas = (q, ...parts) => !q || parts.some((p) => String(p || '').toLowerCase().includes(q));
  function gkTabItems(q, n) {
    return tabs.filter((t) => t.id !== activeId && t.url && gkHas(q, t.title, displayUrl(t.url)))
      .slice(0, n).map((t) => ({ text: t.title || hostOf(t.url), url: t.url, tabId: t.id }));
  }
  // Suggestions for the address bar in Gecko: null means "the usual ones".
  function gkSuggestItems(q) {
    if (q === '@') return GK_MODE_CHIPS.map((c) => Object.assign({ chip: true }, c));
    const m = gkAddressMode(q);
    if (!m) return null;
    if (m.mode === 'tabs') return gkTabItems(m.q, 12);
    if (m.mode === 'bookmarks') return favorites.filter((f) => gkHas(m.q, f.name, f.url)).slice(0, 12).map((f) => ({ text: f.name, url: f.url, bookmark: true }));
    const seen = new Set();
    return historyItems.filter((h) => !seen.has(h.url) && seen.add(h.url) && gkHas(m.q, h.title, h.url)).slice(0, 12).map((h) => ({ text: h.title || hostOf(h.url), url: h.url }));
  }

  // =====================================================================
  // browser features
  // =====================================================================
  // What a browser does that these three didn't yet. Gecko has its own, Firefox-style
  // versions of all of it, so everything here checks true when it runs, and switching
  // browser style is live.
  //  - Keyboard shortcuts (Chrome's), Find in page, and zoom for each tab (Ctrl +/-/0,
  //    Ctrl+scroll, and a zoom button in the address bar)
  //  - The main menu (☰), right-click menus on websites, and Ctrl+click / middle-click
  //    opening links in new tabs
  //  - Pin, mute, duplicate and reopen tabs
  //  - Settings > On startup: the start page, continuing where you left off, the Home button
  //  - Customize: the New Tab page's background, an accent colour, a clock, and what it shows
  var kbReady = false;
  var kbMenuPanel = null; // the main menu's panel, while it's open
  var kbMenuClosedAt = 0;

  // ----- On startup and the Home button -----
  // Session restore (gkStartup / gkSaveSession) follows whichever browser style is on.
  function kbRestoreOn() { return (settings.kbStartup === 'continue'); }
  function kbStartupTarget() { return settings.kbStartup === 'page' && !GK_NEW_WINDOW ? toUrlQuiet(settings.kbStartupUrl) || '' : ''; }
  function kbHomeTarget() { return settings.kbHome === 'page' ? toUrlQuiet(settings.kbHomeUrl) || '' : ''; }

  // ----- Tabs -----
  // A tab for a link goes right after the tab it came from (and the ones opened from it before), like Chrome.
  function kbOpenTab(real, background) {
    const cur = active();
    const t = newTab(real);
    if (cur && cur !== t) {
      t.gkOpener = cur.id;
      tabs.splice(tabs.indexOf(t), 1);
      let at = tabs.indexOf(cur) + 1;
      while (at < tabs.length && (tabs[at].pinned || tabs[at].gkOpener === cur.id)) at++;
      tabs.splice(at, 0, t);
      if (groupOf(cur) && !cur.pinned) t.groupId = cur.groupId;
      if (background) activeId = cur.id;
    }
    render();
    return t;
  }
  function kbDuplicate(t) {
    if (!t.url) return;
    activeId = t.id;
    const n = kbOpenTab(t.url, false);
    n.history = t.history.slice();
    n.index = t.index;
    n.docs = [];
    n.zoom = t.zoom;
    applyPageLook(n);
  }
  function kbCloseMany(list) {
    if (!list.length) return;
    if (settings.kbWarnClose && list.length > 1 && !confirm(`Close ${list.length} tabs?`)) return;
    list.slice().forEach((x) => closeTab(x.id));
  }
  function kbToggleBookmark(t) {
    if (!t || !gkIsWeb(t.url)) return false;
    if (!favorites.some((f) => f.url === t.url)) { gkBookmark(t.title, t.url); return true; }
    favorites = favorites.filter((f) => f.url !== t.url);
    save('pd-favorites', favorites);
    renderFavorites();
    showToast('Bookmark removed');
    return true;
  }
  // Ctrl+Tab and Ctrl+Shift+Tab go through the tabs you can see (not ones in collapsed groups).
  function kbCycleTab(dir) {
    const shown = tabs.filter((t) => t.id === activeId || !(groupOf(t) && groupOf(t).collapsed));
    if (shown.length < 2) return;
    const i = shown.findIndex((t) => t.id === activeId);
    activate(shown[(i + dir + shown.length) % shown.length].id);
  }
  function kbGoToTab(n) {
    const t = n === 9 ? tabs[tabs.length - 1] : tabs[n - 1];
    if (t) activate(t.id);
  }

  // ----- Zoom -----
  // Each tab keeps its own zoom (times Settings > Page zoom). Built-in pages don't zoom.
  const kbZoomable = (t) => !!(t && t.url && t.frame && !isInternal(t.url));
  const kbZoomBtn = $('kbZoomBtn');
  const kbZoomPop = document.createElement('div');
  kbZoomPop.className = 'kb-zoom-pop';
  kbZoomPop.setAttribute('role', 'dialog');
  kbZoomPop.setAttribute('aria-label', 'Zoom');
  kbZoomPop.hidden = true;
  kbZoomPop.innerHTML =
    '<span class="kb-zoom-pop__val" aria-live="polite"></span>' +
    '<button type="button" class="kb-zoom-pop__step" data-z="-1" aria-label="Zoom out" title="Zoom out (Ctrl+-)">−</button>' +
    '<button type="button" class="kb-zoom-pop__step" data-z="1" aria-label="Zoom in" title="Zoom in (Ctrl++)">+</button>' +
    '<button type="button" class="btn-outline kb-zoom-pop__reset" data-z="0">Reset</button>';
  document.body.appendChild(kbZoomPop);
  let kbZoomTimer = 0;
  function kbZoom(dir, quiet) {
    const t = active();
    if (!kbZoomable(t)) return false;
    const z = t.zoom || 100;
    const next = !dir ? 100 : dir > 0 ? ZOOM_STEPS.find((s) => s > z) : [...ZOOM_STEPS].reverse().find((s) => s < z);
    if (next != null && next !== z) setZoom(t, next);
    kbSyncZoom(t);
    if (!quiet) kbZoomBubble(true);
    return true;
  }
  function kbSyncZoom(t) {
    const z = (t && t.zoom) || 100;
    const show = (kbZoomable(t)) && z !== 100;
    kbZoomBtn.hidden = !show;
    kbZoomBtn.classList.toggle('is-out', z < 100);
    kbZoomBtn.title = `Zoom: ${z}%`;
    kbZoomBtn.setAttribute('aria-label', `Zoom: ${z}%`);
    kbZoomPop.querySelector('.kb-zoom-pop__val').textContent = z + '%';
    kbZoomPop.querySelector('[data-z="0"]').disabled = z === 100;
    if ((!kbZoomable(t))) kbZoomBubble(false);
  }
  // The bubble under the zoom button: shows for a moment after zooming, or until you click away.
  function kbZoomBubble(open, stay) {
    clearTimeout(kbZoomTimer);
    kbZoomPop.hidden = !open;
    if (!open) return;
    const r = (kbZoomBtn.hidden ? $('addressForm') : kbZoomBtn).getBoundingClientRect();
    const w = kbZoomPop.offsetWidth;
    kbZoomPop.style.top = r.bottom + 8 + 'px';
    kbZoomPop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
    if (!stay) kbZoomTimer = setTimeout(() => { if (!kbZoomPop.matches(':hover, :focus-within')) kbZoomPop.hidden = true; }, 2200);
  }
  kbZoomBtn.addEventListener('click', () => kbZoomBubble(kbZoomPop.hidden, true));
  kbZoomPop.addEventListener('click', (e) => {
    const b = e.target.closest('[data-z]');
    if (b) { kbZoom(+b.dataset.z, true); kbZoomBubble(true, true); }
  });
  kbZoomPop.addEventListener('mouseleave', () => { if (!kbZoomPop.hidden && !kbZoomPop.contains(document.activeElement)) kbZoomBubble(true); });
  document.addEventListener('mousedown', (e) => {
    if (!kbZoomPop.hidden && !kbZoomPop.contains(e.target) && !kbZoomBtn.contains(e.target)) kbZoomBubble(false);
  }, true);
  addEventListener('resize', () => kbZoomBubble(false));

  // ----- Keyboard shortcuts (Chrome's), also from inside pages -----
  const KB_KEYS = {
    ctrl: {
      t: 'new-tab', n: 'new-window', w: 'close-tab', f4: 'close-tab', tab: 'next-tab', pagedown: 'next-tab', pageup: 'prev-tab',
      l: 'address', e: 'address', k: 'address', r: 'reload', f: 'find', g: 'find-next', d: 'bookmark', h: 'history',
      p: 'print', '=': 'zoom-in', '+': 'zoom-in', '-': 'zoom-out', '0': 'zoom-reset',
    },
    ctrlShift: { t: 'reopen-tab', n: 'private-window', tab: 'prev-tab', g: 'find-prev', b: 'toggle-bm-bar', r: 'reload', delete: 'clear-data', '+': 'zoom-in' },
    alt: { arrowleft: 'back', arrowright: 'forward', home: 'home', d: 'address' },
    plain: { f5: 'reload', f6: 'address', f3: 'find-next', f12: 'devtools' },
    shift: { f3: 'find-prev' },
  };
  function kbKey(e) {
    if ((!kbReady) || e.defaultPrevented || e.isComposing) return;
    if (e.key === 'Escape') { kbZoomBubble(false); return; }
    const k = (e.key || '').toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;
    let act = null;
    if (ctrl && !e.altKey) act = (e.shiftKey ? KB_KEYS.ctrlShift : KB_KEYS.ctrl)[k] || (!e.shiftKey && /^[1-9]$/.test(k) ? 'tab-' + k : null);
    else if (e.altKey && !ctrl && !e.shiftKey) act = KB_KEYS.alt[k];
    else if (!ctrl && !e.altKey) act = (e.shiftKey ? KB_KEYS.shift : KB_KEYS.plain)[k];
    if (!act || !kbAction(act)) return;
    e.preventDefault();
    e.stopPropagation();
  }
  // Returns false when there's nothing to do here, so the key does what it normally would.
  function kbAction(act) {
    const t = active();
    const page = pageTab();
    switch (act) {
      case 'new-tab': newTab(); return true;
      case 'new-window': gkOpenWindow('', false); return true;
      case 'private-window': gkOpenWindow('', true); return true;
      case 'close-tab': if (t) closeTab(t.id); return true;
      case 'reopen-tab': gkReopenClosed(0); return true;
      case 'next-tab': kbCycleTab(1); return true;
      case 'prev-tab': kbCycleTab(-1); return true;
      case 'back': backBtn.click(); return true;
      case 'forward': fwdBtn.click(); return true;
      case 'reload': $('reloadBtn').click(); return true;
      case 'home': $('homeBtn').click(); return true;
      case 'address': addressInput.focus(); addressInput.select(); return true;
      case 'find': if (!page) return false; openFind(); return true;
      case 'find-next':
      case 'find-prev':
        if (!page) return false;
        if (findBar.hidden || !findInput.value) openFind(); else findNext(act === 'find-prev');
        return true;
      case 'bookmark': return kbToggleBookmark(t);
      case 'history': openInternal(HISTORY_URL); return true;
      case 'toggle-bm-bar': updateSetting('bookmarksBar', settings.bookmarksBar === 'always' ? 'never' : 'always'); return true;
      case 'print': if (!page) return false; printPage(); return true;
      case 'save': if (!page) return false; savePage(); return true;
      case 'zoom-in': return kbZoom(1);
      case 'zoom-out': return kbZoom(-1);
      case 'zoom-reset': return kbZoom(0);
      case 'clear-data': openSettings(); showSettingsPage('set-privacy'); return true;
      case 'devtools': kbOpenDevTools(); return true;
      default:
        if (/^tab-[1-9]$/.test(act)) { kbGoToTab(+act.slice(4)); return true; }
        return false;
    }
  }
  document.addEventListener('keydown', kbKey, true);

  // ----- Inside each page: right-click menu, links to new tabs, Ctrl+scroll zoom -----
  function kbHookFrame(tab) {
    let win;
    try { win = tab.frame.contentWindow; if (!win.document || win.__kbHooked) return; } catch (e) { return; }
    win.__kbHooked = true;
    win.addEventListener('contextmenu', (e) => kbContextMenu(e, tab, win));
    win.addEventListener('click', (e) => kbLinkClick(e, tab));
    win.addEventListener('auxclick', (e) => kbLinkClick(e, tab));
    let wheel = 0;
    let wheelTimer = 0;
    win.addEventListener('wheel', (e) => {
      if ((!e.ctrlKey || e.defaultPrevented) || tab !== active() || !kbZoomable(tab)) return;
      e.preventDefault();
      wheel += e.deltaY;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => { wheel = 0; }, 300);
      if (Math.abs(wheel) < 50) return;
      kbZoom(wheel < 0 ? 1 : -1);
      wheel = 0;
    }, { passive: false }); // after the page's own (maps zoom themselves with Ctrl+scroll)
  }
  // Middle-click and Ctrl+click open a link in a tab (in the background unless Settings says
  // otherwise; Shift flips that), Shift+click in a new window.
  function kbLinkClick(e, tab) {
    if ((e.defaultPrevented)) return;
    const middle = e.type === 'auxclick' && e.button === 1;
    const mod = e.type === 'click' && e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey);
    if (!middle && !mod) return;
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || a.hasAttribute('download') || typeof a.href !== 'string') return;
    const real = gkReal(a.href, tab);
    if (!gkIsWeb(real)) return;
    e.preventDefault();
    if (mod && e.shiftKey && !e.ctrlKey && !e.metaKey) return gkOpenWindow(real, IS_PRIVATE);
    kbOpenTab(real, e.shiftKey ? settings.kbSwitchNewTab : !settings.kbSwitchNewTab);
  }

  // ----- Right-click menus on websites -----
  const kbLang = () => (navigator.language || 'en').split('-')[0];
  function kbLangName() {
    try { return new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(kbLang()) || 'your language'; } catch (e) { return 'your language'; }
  }
  const kbTranslateUrl = (real) => 'https://translate.google.com/translate?sl=auto&tl=' + encodeURIComponent(kbLang()) + '&u=' + encodeURIComponent(real);
  function kbSearchItem(text) {
    const q = text.replace(/\s+/g, ' ').trim();
    const shown = q.length > 24 ? q.slice(0, 24) + '…' : q;
    return { label: `Search ${gkLit(currentEngine().name)} for “${gkLit(shown)}”`, run: () => kbOpenTab(fillEngine(currentEngine().search, q), false) };
  }
  function kbPageItems(info) {
    const t = info.tab || active();
    const web = !!t && gkIsWeb(t.url);
    const marked = web && favorites.some((f) => f.url === t.url);
    return [
      { label: 'Back', key: 'Alt+Left', disabled: !t || t.index <= 0, run: () => backBtn.click() },
      { label: 'Forward', key: 'Alt+Right', disabled: !t || t.index >= t.history.length - 1, run: () => fwdBtn.click() },
      { label: 'Reload', key: 'Ctrl+R', disabled: !t || !t.frame, run: () => $('reloadBtn').click() },
      '-',
      { label: 'Save as…', disabled: !info.tab, run: savePage },
      { label: 'Print…', key: 'Ctrl+P', disabled: !info.tab, run: () => printPage() },
      { label: `Translate to ${kbLangName()}`, disabled: !web, run: () => navigate(t, kbTranslateUrl(t.url)) },
      { label: 'Find…', key: 'Ctrl+F', disabled: !info.tab, run: openFind },
      '-',
      { label: marked ? 'Remove bookmark' : 'Bookmark this page', key: 'Ctrl+D', disabled: !web, run: () => kbToggleBookmark(t) },
      { label: 'Copy page address', disabled: !web, run: () => gkCopyText(t.url, 'Address copied') },
      { label: 'Select all', key: 'Ctrl+A', run: () => gkSelectAll(info) },
    ];
  }
  function kbLinkItems(info) {
    const real = info.linkReal;
    if (!real) return [];
    if (/^mailto:/i.test(real)) return [{ label: 'Copy email address', run: () => gkCopyText(decodeURIComponent(real.slice(7).split('?')[0]), 'Email address copied') }];
    if (/^tel:/i.test(real)) return [{ label: 'Copy phone number', run: () => gkCopyText(decodeURIComponent(real.slice(4)), 'Phone number copied') }];
    const local = gkLocal(info.link.href);
    return [
      { label: 'Open link in new tab', run: () => kbOpenTab(real, !settings.kbSwitchNewTab) },
      { label: 'Open link in new window', run: () => gkOpenWindow(real, false) },
      { label: 'Open link in private window', run: () => gkOpenWindow(real, true) },
      '-',
      { label: 'Save link as…', disabled: !local, run: () => downloadHref(local, gkFileName(real, hostOf(real) + '.html')) },
      { label: 'Copy link address', run: () => gkCopyText(real, 'Link copied') },
      { label: 'Bookmark link', run: () => gkBookmark(info.linkText || hostOf(real), real) },
    ];
  }
  function kbImageItems(info) {
    const src = info.img.currentSrc || info.img.src;
    const real = gkReal(src, info.tab);
    const local = gkLocal(src);
    const name = gkFileName(real || src, 'image.png');
    return [
      { label: 'Open image in new tab', disabled: !gkIsWeb(real), run: () => kbOpenTab(real, !settings.kbSwitchNewTab) },
      { label: 'Save image as…', disabled: !local, run: () => {
        fetch(local).then((r) => r.blob()).then((b) => gkSaveBlob(b, name), () => downloadHref(local, name));
      } },
      { label: 'Copy image', disabled: !local || !window.ClipboardItem, run: () => {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': gkToPng(local) })]).then(() => showToast('Image copied'), () => showToast("Couldn't copy this image"));
      } },
      { label: 'Copy image address', disabled: !real, run: () => gkCopyText(real, 'Image address copied') },
      { label: 'Search image with Google Lens', disabled: !gkIsWeb(real), run: () => kbOpenTab('https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(real), false) },
    ];
  }
  function kbMediaItems(info) {
    const m = info.media;
    const doc = info.doc;
    const video = m.tagName === 'VIDEO';
    const what = video ? 'video' : 'audio';
    const src = m.currentSrc || m.src;
    const real = gkReal(src, info.tab);
    const local = /^blob:/.test(src) ? null : gkLocal(src);
    const tryIt = (p) => Promise.resolve(p).catch(() => showToast(`Click the ${what} first, then try again`));
    const pip = doc.pictureInPictureElement === m;
    return [
      m.paused ? { label: 'Play', run: () => tryIt(m.play()) } : { label: 'Pause', run: () => m.pause() },
      { label: m.muted ? 'Unmute' : 'Mute', run: () => { m.muted = !m.muted; } },
      { label: 'Loop', checked: m.loop, run: () => { m.loop = !m.loop; } },
      { label: 'Show controls', checked: m.controls, run: () => { m.controls = !m.controls; } },
      { label: 'Playback speed', sub: [0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => ({
        label: v === 1 ? 'Normal' : v + '×', radio: true, checked: Math.abs(m.playbackRate - v) < 0.01, run: () => { m.playbackRate = v; },
      })) },
      video && doc.pictureInPictureEnabled && !m.disablePictureInPicture ? { label: 'Picture in picture', checked: pip, run: () => {
        if (pip) doc.exitPictureInPicture().catch(() => {});
        else tryIt(m.requestPictureInPicture());
      } } : null,
      video ? { label: 'Full screen', run: () => tryIt(m.requestFullscreen && m.requestFullscreen()) } : null,
      '-',
      { label: `Open ${what} in new tab`, disabled: !gkIsWeb(real), run: () => kbOpenTab(real, !settings.kbSwitchNewTab) },
      { label: `Save ${what} as…`, disabled: !local, run: () => downloadHref(local, gkFileName(real || src, video ? 'video.mp4' : 'audio.mp3')) },
      { label: `Copy ${what} address`, disabled: !gkIsWeb(real), run: () => gkCopyText(real, 'Address copied') },
      video ? { label: 'Copy video frame', disabled: !m.videoWidth || !window.ClipboardItem, run: () => {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': gkToPng(m, true) })]).then(() => showToast('Video frame copied'), () => showToast("Couldn't copy this video frame"));
      } } : null,
      video ? { label: 'Save video frame as…', disabled: !m.videoWidth, run: () => {
        gkToPng(m, true).then((b) => gkSaveBlob(b, 'video-frame.png'), () => showToast("Couldn't save this video frame"));
      } } : null,
    ];
  }
  function kbSelectionItems(info) {
    const text = info.selText;
    return [
      { label: 'Copy', key: 'Ctrl+C', run: () => gkCopyText(text) },
      kbSearchItem(text),
      { label: `Translate selection to ${kbLangName()}`, run: () => kbOpenTab('https://translate.google.com/?sl=auto&tl=' + encodeURIComponent(kbLang()) + '&op=translate&text=' + encodeURIComponent(text.slice(0, 4000)), false) },
      { label: 'Print…', key: 'Ctrl+P', disabled: !info.tab, run: () => printPage() },
    ];
  }
  function kbEditItems(info) {
    const ed = info.editable;
    const doc = info.doc;
    const has = !!info.selText;
    const pw = info.isPassword;
    const cmd = (name) => () => {
      try { ed.focus({ preventScroll: true }); } catch (e) {}
      try { doc.execCommand(name); } catch (e) {}
    };
    const paste = () => {
      if (!navigator.clipboard || !navigator.clipboard.readText) return showToast('Press Ctrl+V to paste');
      navigator.clipboard.readText().then((text) => {
        try { ed.focus({ preventScroll: true }); } catch (e) {}
        doc.execCommand('insertText', false, text);
      }, () => showToast('Press Ctrl+V to paste'));
    };
    return [
      { label: 'Undo', key: 'Ctrl+Z', run: cmd('undo') },
      { label: 'Redo', key: 'Ctrl+Y', run: cmd('redo') },
      '-',
      { label: 'Cut', key: 'Ctrl+X', disabled: !has || pw, run: () => { gkCopyText(info.selText); cmd('delete')(); } },
      { label: 'Copy', key: 'Ctrl+C', disabled: !has || pw, run: () => gkCopyText(info.selText) },
      { label: 'Paste', key: 'Ctrl+V', run: paste },
      { label: 'Select all', key: 'Ctrl+A', run: () => {
        try { ed.focus({ preventScroll: true }); if (typeof ed.select === 'function') ed.select(); else doc.execCommand('selectAll'); } catch (e) {}
      } },
      pw ? null : '-',
      pw ? null : { label: 'Spell check', checked: ed.spellcheck, run: () => { ed.spellcheck = !ed.spellcheck; ed.blur(); ed.focus(); } },
      has && !pw ? '-' : null,
      has && !pw ? kbSearchItem(info.selText) : null,
    ];
  }
  function kbContextMenu(e, tab, win) {
    if ((!settings.kbContextMenu) || e.shiftKey || e.defaultPrevented) return;
    const info = gkCtxInfo(e.target, win, tab);
    e.preventDefault();
    let items;
    if (info.editable) items = kbEditItems(info);
    else {
      const parts = [];
      if (info.link) parts.push(kbLinkItems(info));
      if (info.img) parts.push(kbImageItems(info));
      if (info.media) parts.push(kbMediaItems(info));
      if (info.selText) parts.push(kbSelectionItems(info));
      if (!parts.some((p) => p.length)) parts.push(kbPageItems(info));
      items = parts.reduce((all, p) => (p.length ? all.concat(all.length ? ['-'] : [], p) : all), []);
    }
    const r = tab.frame.getBoundingClientRect();
    const ed = info.editable;
    gkCtxOpen(items, e.clientX + r.left, e.clientY + r.top, ed ? () => { try { if (ed.isConnected) ed.focus({ preventScroll: true }); } catch (err) {} } : null);
  }

  // ----- Tab right-click menu -----
  function kbTabMenu(t, x, y) {
    const g = groupOf(t);
    const i = tabs.indexOf(t);
    const web = gkIsWeb(t.url);
    const others = groups.filter((o) => o !== g);
    gkCtxOpen([
      { label: 'New tab to the right', run: () => {
        const n = newTab();
        tabs.splice(tabs.indexOf(n), 1);
        tabs.splice(tabs.indexOf(t) + 1, 0, n);
        if (g) n.groupId = g.id;
        render();
      } },
      { label: g ? 'Move to new group' : 'Add tab to new group', disabled: !!t.pinned, run: () => createGroup(t) },
      others.length ? { label: g ? 'Move tab to group' : 'Add tab to group', disabled: !!t.pinned, sub: others.map((o) => ({
        label: gkLit(o.name || 'Unnamed group'), color: GROUP_COLORS[o.color], run: () => { detachFromGroup(t); addToGroup(t, o); },
      })) } : null,
      g ? { label: 'Remove from group', run: () => removeFromGroup(t) } : null,
      '-',
      { label: 'Reload', key: 'Ctrl+R', disabled: !t.url || isInternal(t.url), run: () => { if (t.hibernated) activate(t.id); else show(t, t.url); } },
      { label: 'Duplicate', disabled: !t.url, run: () => kbDuplicate(t) },
      { label: t.pinned ? 'Unpin' : 'Pin', run: () => gkPinTab(t, !t.pinned) },
      { label: t.gkMuted ? 'Unmute tab' : 'Mute tab', disabled: !t.url, run: () => gkMuteTab(t, !t.gkMuted) },
      { label: 'Bookmark tab', disabled: !web, run: () => gkBookmark(t.title, t.url) },
      (null),
      { label: 'Copy link', disabled: !web, run: () => gkCopyText(t.url, 'Link copied') },
      { label: 'Move tab to new window', disabled: !t.url, run: () => { gkOpenWindow(t.url, IS_PRIVATE); closeTab(t.id); } },
      '-',
      { label: 'Close', key: 'Ctrl+W', run: () => closeTab(t.id) },
      { label: 'Close other tabs', disabled: !tabs.some((x) => x !== t && !x.pinned), run: () => kbCloseMany(tabs.filter((x) => x !== t && !x.pinned)) },
      { label: 'Close tabs to the right', disabled: i === tabs.length - 1, run: () => kbCloseMany(tabs.slice(i + 1)) },
      '-',
      { label: 'Reopen closed tab', key: 'Ctrl+Shift+T', disabled: !gkClosed.length, run: () => gkReopenClosed(0) },
    ], x, y);
  }

  // ----- Main menu (☰) -----
  const KB_ICONS = {
    minus: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    full: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  function kbToggleMenu() {
    if (Date.now() - kbMenuClosedAt < 300) return; // pressing ☰ just closed it
    kbOpenMenu();
  }
  function kbOpenMenu() {
    const t = active();
    const page = pageTab();
    const web = !!t && gkIsWeb(t.url);
    const marked = web && favorites.some((f) => f.url === t.url);
    const z = (t && t.zoom) || 100;
    const zoomable = kbZoomable(t);
    const again = (fn) => () => { fn(); kbOpenMenu(); }; // zooming keeps the menu open, like Chrome
    const recent = gkClosed.slice(0, 8);
    closeExtMenu();
    setProfilePanel(false);
    gkCtxOpen([
      { label: 'New tab', key: 'Ctrl+T', run: () => newTab() },
      { label: 'New window', key: 'Ctrl+N', run: () => gkOpenWindow('', false) },
      { label: 'New private window', key: 'Ctrl+Shift+N', run: () => gkOpenWindow('', true) },
      '-',
      { label: 'History', sub: [
        { label: 'History', key: 'Ctrl+H', run: () => openInternal(HISTORY_URL) },
        { label: 'Reopen closed tab', key: 'Ctrl+Shift+T', disabled: !recent.length, run: () => gkReopenClosed(0) },
        recent.length ? '-' : null,
        ...recent.map((c, i) => ({ label: gkLit(c.title || hostOf(c.url)), run: () => gkReopenClosed(i) })),
      ] },
      { label: 'Bookmarks', sub: [
        { label: marked ? 'Remove bookmark' : 'Bookmark this tab', key: 'Ctrl+D', disabled: !web, run: () => kbToggleBookmark(t) },
        { label: 'Show bookmarks bar', key: 'Ctrl+Shift+B', checked: settings.bookmarksBar === 'always', run: () => kbAction('toggle-bm-bar') },
        favorites.length ? '-' : null,
        ...favorites.slice(0, 20).map((f) => ({ label: gkLit(f.name || hostOf(f.url)), run: () => navigate(active(), f.url) })),
      ] },
      { label: 'Passwords', run: () => openInternal(PASSWORDS_URL) },
      { label: 'Extensions', run: () => openInternal(EXTENSIONS_URL) },
      '-',
      { cls: 'kb-zoom-row', row: [
        { text: 'Zoom' },
        { icon: KB_ICONS.minus, title: 'Zoom out (Ctrl+-)', disabled: !zoomable, run: again(() => kbZoom(-1, true)) },
        { icon: `<span class="kb-zoom-row__val">${z}%</span>`, title: 'Reset zoom (Ctrl+0)', disabled: !zoomable, run: again(() => kbZoom(0, true)) },
        { icon: KB_ICONS.plus, title: 'Zoom in (Ctrl++)', disabled: !zoomable, run: again(() => kbZoom(1, true)) },
        { icon: KB_ICONS.full, title: 'Full screen', run: () => toggleTabFullscreen() },
      ] },
      '-',
      { label: 'Print…', key: 'Ctrl+P', disabled: !page, run: () => printPage() },
      { label: 'Find…', key: 'Ctrl+F', disabled: !page, run: openFind },
      { label: 'Save page as…', disabled: !page, run: savePage },
      { label: 'Open file…', key: 'Ctrl+O', run: () => openFilePicker(active()) },
      { label: 'Open folder…', run: () => openFilePicker(active(), false, true) },
      { label: 'Burn all tabs', run: burnAll },
      '-',
      { label: 'Customize', run: kbOpenCustomize },
      { label: 'Developer tools', key: 'F12', run: kbOpenDevTools },
      { label: 'Keyboard shortcuts', run: kbShowShortcuts },
      { label: 'Settings', run: openSettings },
    ], 0, 0, () => { kbMenuPanel = null; kbMenuClosedAt = Date.now(); menuBtn.setAttribute('aria-expanded', 'false'); });
    const p = gkPanels[0];
    if (!p) return;
    // Under ☰, lined up with its right edge.
    const r = menuBtn.getBoundingClientRect();
    const top = Math.round(r.bottom + 6);
    p.el.classList.add('kb-main-menu');
    p.el.style.maxHeight = innerHeight - top - 8 + 'px';
    p.el.style.top = top + 'px';
    p.el.style.left = Math.max(4, Math.min(r.right - p.el.offsetWidth, innerWidth - p.el.offsetWidth - 4)) + 'px';
    kbMenuPanel = p;
    menuBtn.setAttribute('aria-expanded', 'true');
  }

  // ----- Keyboard shortcuts list (☰ > Keyboard shortcuts, Settings > On startup) -----
  const KB_SHORTCUTS = [
    ['Tabs and windows', [
      ['New tab', 'Ctrl+T'], ['New window', 'Ctrl+N'], ['New private window', 'Ctrl+Shift+N'], ['Close tab', 'Ctrl+W'],
      ['Reopen closed tab', 'Ctrl+Shift+T'], ['Next tab', 'Ctrl+Tab', 'Ctrl+PgDn'], ['Previous tab', 'Ctrl+Shift+Tab', 'Ctrl+PgUp'],
      ['Go to tab 1 to 8', 'Ctrl+1 to 8'], ['Go to the last tab', 'Ctrl+9'],
    ]],
    ['Pages', [
      ['Back', 'Alt+Left'], ['Forward', 'Alt+Right'], ['Reload', 'Ctrl+R', 'F5'], ['Home page', 'Alt+Home'],
      ['Find in page', 'Ctrl+F'], ['Next or previous match', 'F3', 'Shift+F3'], ['Print', 'Ctrl+P'], ['Full screen', 'Ctrl+S'], ['Open a file', 'Ctrl+O'],
    ]],
    ['Address bar, bookmarks and history', [
      ['Go to the address bar', 'Ctrl+L', 'Alt+D', 'F6'], ['Bookmark this page', 'Ctrl+D'], ['Show or hide the bookmarks bar', 'Ctrl+Shift+B'],
      ['History', 'Ctrl+H'], ['Clear browsing data', 'Ctrl+Shift+Delete'],
    ]],
    ['Zoom', [['Zoom in', 'Ctrl++'], ['Zoom out', 'Ctrl+-'], ['Reset zoom', 'Ctrl+0'], ['Zoom with the mouse', 'Ctrl+scroll']]],
    ['Links', [
      ['Open in a background tab', 'Ctrl+click', 'Middle-click'], ['Open in a new tab and switch to it', 'Ctrl+Shift+click'],
      ['Open in a new window', 'Shift+click'], ["Your device's own right-click menu", 'Shift+right-click'],
    ]],
  ];
  const kbKeysDlg = document.createElement('div');
  kbKeysDlg.className = 'kb-keys-back';
  kbKeysDlg.hidden = true;
  kbKeysDlg.innerHTML =
    '<div class="kb-keys" role="dialog" aria-modal="true" aria-labelledby="kbKeysTitle">' +
    '<div class="kb-keys__head"><h2 id="kbKeysTitle">Keyboard shortcuts</h2>' +
    '<button type="button" class="tool-btn" data-keys-close aria-label="Close"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div>' +
    '<div class="kb-keys__body">' + KB_SHORTCUTS.map(([title, rows]) =>
      `<section><h3>${esc(title)}</h3><dl>` + rows.map(([what, ...keys]) =>
        `<div class="kb-keys__row"><dt>${esc(what)}</dt><dd>${keys.map((k) => `<kbd>${esc(k)}</kbd>`).join('<span>or</span>')}</dd></div>`).join('') +
      '</dl></section>').join('') + '</div></div>';
  document.body.appendChild(kbKeysDlg);
  function kbShowShortcuts() {
    kbKeysDlg.hidden = false;
    kbKeysDlg.querySelector('[data-keys-close]').focus();
  }
  kbKeysDlg.addEventListener('click', (e) => { if (e.target === kbKeysDlg || e.target.closest('[data-keys-close]')) kbKeysDlg.hidden = true; });
  kbKeysDlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); kbKeysDlg.hidden = true; } });

  // ----- Customize: the New Tab page and colours -----
  // Backgrounds are drawn with CSS (nothing to download), plus a colour or a picture of your
  // own. The accent colour is applied by window.__pdLook (index.html) before the first paint.
  const KB_STARS =
    'radial-gradient(1.2px 1.2px at 12% 18%, #fff 50%, transparent 51%) 0 0 / 170px 170px, ' +
    'radial-gradient(1px 1px at 63% 42%, rgba(255, 255, 255, .75) 50%, transparent 51%) 0 0 / 230px 230px, ' +
    'radial-gradient(1.6px 1.6px at 38% 77%, #fff 50%, transparent 51%) 0 0 / 290px 290px';
  const KB_WALLS = [
    { id: 'aurora', name: 'Aurora', dark: true, css: 'radial-gradient(ellipse 80% 60% at 15% 0%, rgba(52, 211, 153, .5), transparent 60%), radial-gradient(ellipse 70% 60% at 90% 15%, rgba(99, 102, 241, .6), transparent 60%), linear-gradient(180deg, #0b1124, #121a3a)' },
    { id: 'nebula', name: 'Nebula', dark: true, css: KB_STARS + ', radial-gradient(circle at 28% 35%, rgba(168, 85, 247, .55), transparent 42%), radial-gradient(circle at 76% 68%, rgba(34, 211, 238, .4), transparent 45%), #0a0718' },
    { id: 'sunset', name: 'Sunset', dark: true, css: 'linear-gradient(170deg, #2b1055 0%, #7f3a8f 45%, #f0806a 80%, #fdc58a 100%)' },
    { id: 'ocean', name: 'Ocean', dark: true, css: 'linear-gradient(165deg, #0f2027, #203a43 50%, #2c5364)' },
    { id: 'forest', name: 'Forest', dark: true, css: 'linear-gradient(170deg, #0f3d3e, #2d6a4f 55%, #74a57f)' },
    { id: 'ember', name: 'Ember', dark: true, css: 'radial-gradient(ellipse 90% 70% at 50% 110%, rgba(249, 115, 22, .75), transparent 60%), linear-gradient(180deg, #1a0f0a, #3b1d12)' },
    { id: 'graphite', name: 'Graphite', dark: true, css: 'linear-gradient(160deg, #232526, #414345)' },
    { id: 'peach', name: 'Peach', dark: false, css: 'linear-gradient(135deg, #ffecd2, #fcb69f)' },
    { id: 'lavender', name: 'Lavender', dark: false, css: 'linear-gradient(135deg, #e0c3fc, #8ec5fc)' },
    { id: 'mint', name: 'Mint', dark: false, css: 'linear-gradient(135deg, #d4fc79, #96e6a1)' },
    { id: 'sky', name: 'Sky', dark: false, css: 'linear-gradient(180deg, #a1c4fd, #c2e9fb)' },
    { id: 'paper', name: 'Paper', dark: false, css: 'radial-gradient(circle at 1px 1px, rgba(0, 0, 0, .09) 1px, transparent 1.5px) 0 0 / 22px 22px, #f6f3ec' },
  ];
  const KB_ACCENTS = [['#3b82f6', 'Blue'], ['#0ea5e9', 'Sky'], ['#14b8a6', 'Teal'], ['#22c55e', 'Green'], ['#eab308', 'Yellow'],
    ['#f97316', 'Orange'], ['#ef4444', 'Red'], ['#ec4899', 'Pink'], ['#8b5cf6', 'Purple']];
  const KB_LOOK_KEYS = ['kbAccent', 'kbTint', 'kbWall', 'kbWallColor', 'kbNtpClock', 'kbNtpShortcuts', 'kbNtpReport'];
  const kbHex = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v.toLowerCase() : '');
  function kbIsDark(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 < 0.58;
  }
  let kbCustomWall = load('pd-kb-wallpaper', null);
  let kbWallStamp = 0;
  let kbWallKey = '';
  function kbWall() {
    const id = settings.kbWall;
    if (id === 'custom') return kbCustomWall && kbCustomWall.data ? { css: `center / cover no-repeat url("${kbCustomWall.data}"), #111`, dark: !!kbCustomWall.dark } : null;
    if (id === 'color') { const c = kbHex(settings.kbWallColor) || DEFAULT_SETTINGS.kbWallColor; return { css: c, dark: kbIsDark(c) }; }
    return KB_WALLS.find((w) => w.id === id) || null;
  }

  // The clock and greeting at the top of the New Tab page.
  const kbClock = document.createElement('div');
  kbClock.className = 'kb-clock';
  kbClock.innerHTML = '<div class="kb-clock__time"></div><div class="kb-clock__hello"></div>';
  ntp.insertBefore(kbClock, ntp.firstChild);
  function kbTickClock() {
    if (ntp.hidden || !document.documentElement.classList.contains('kb-ntp-clock')) return;
    const now = new Date();
    const h = now.getHours();
    kbClock.firstChild.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    kbClock.lastChild.textContent = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : h < 22 ? 'Good evening' : 'Good night';
  }
  setInterval(kbTickClock, 10000);

  function kbApplyNtp() {
    const w = (kbWall());
    const key = w ? [settings.kbWall, settings.kbWallColor, kbWallStamp].join(':') : '';
    if (key !== kbWallKey) {
      kbWallKey = key;
      if (w) ntp.style.setProperty('--kb-wall', w.css); else ntp.style.removeProperty('--kb-wall');
      ntp.classList.toggle('kb-wall', !!w);
      ntp.classList.toggle('kb-wall--dark', !!w && w.dark);
      ntp.classList.toggle('kb-wall--light', !!w && !w.dark);
    }
    const root = document.documentElement;
    root.classList.toggle('kb-ntp-clock', (!!settings.kbNtpClock));
    root.classList.toggle('kb-ntp-noshortcuts', (!settings.kbNtpShortcuts));
    root.classList.toggle('kb-ntp-noreport', (!settings.kbNtpReport));
    kbTickClock();
  }

  // The Customize button (bottom right of the New Tab page) and its panel.
  const kbCustBtn = document.createElement('button');
  kbCustBtn.type = 'button';
  kbCustBtn.className = 'kb-cust-btn';
  kbCustBtn.setAttribute('aria-expanded', 'false');
  kbCustBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M14.5 4.5 19.5 9.5 10 19H5v-5l9.5-9.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m12.5 6.5 5 5" stroke="currentColor" stroke-width="1.7"/></svg><span>Customize</span>';
  viewport.appendChild(kbCustBtn);
  const kbCust = document.createElement('aside');
  kbCust.className = 'kb-cust';
  kbCust.setAttribute('aria-label', 'Customize');
  kbCust.hidden = true;
  viewport.appendChild(kbCust);
  const kbCustFile = document.createElement('input');
  kbCustFile.type = 'file';
  kbCustFile.accept = 'image/*';
  kbCustFile.hidden = true;
  viewport.appendChild(kbCustFile);

  const kbToggle = (key, label) =>
    `<label class="kb-cust__toggle"><span>${esc(label)}</span><span class="switch"><input type="checkbox" data-cust-key="${key}"><span class="switch__track"></span></span></label>`;
  const kbTile = (id, name, css, extra) =>
    `<button type="button" class="kb-tile" data-wall="${id}" aria-pressed="false" title="${esc(name)}">` +
    `<span class="kb-tile__pic" style="background:${esc(css)}">${extra || ''}</span><span class="kb-tile__name">${esc(name)}</span></button>`;
  function kbCustRender() {
    const pic = kbCustomWall && kbCustomWall.data;
    kbCust.innerHTML =
      '<div class="kb-cust__head"><h2>Customize</h2>' +
      '<button type="button" class="tool-btn" data-cust="close" aria-label="Close"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div>' +
      '<section class="kb-cust__sec"><h3>Background</h3><div class="kb-tiles">' +
      kbTile('', 'None', 'var(--page)', '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m7 17 10-10" stroke="currentColor" stroke-width="1.6"/></svg>') +
      KB_WALLS.map((w) => kbTile(w.id, w.name, w.css)).join('') +
      `<label class="kb-tile" data-wall="color" title="Colour"><span class="kb-tile__pic kb-tile__pic--color"><input type="color" data-cust-color="wall" aria-label="Background colour"></span><span class="kb-tile__name">Colour</span></label>` +
      (pic ? kbTile('custom', 'Your picture', `center / cover no-repeat url("${pic}")`) : '') +
      '<button type="button" class="kb-tile kb-tile--add" data-cust="upload"><span class="kb-tile__pic"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 15.5V5m-4.5 4.5L12 5l4.5 4.5M5 15v3.5h14V15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="kb-tile__name">Upload</span></button>' +
      '</div>' + (pic ? '<button type="button" class="link-btn kb-cust__remove" data-cust="remove-pic">Remove your picture</button>' : '') + '</section>' +
      '<section class="kb-cust__sec"><h3>Accent colour</h3><div class="kb-swatches" role="radiogroup" aria-label="Accent colour">' +
      '<button type="button" class="kb-swatch kb-swatch--default" role="radio" data-accent="" title="Default" aria-label="Default"></button>' +
      KB_ACCENTS.map(([hex, name]) => `<button type="button" class="kb-swatch" role="radio" data-accent="${hex}" style="--sw:${hex}" title="${name}" aria-label="${name}"></button>`).join('') +
      '<label class="kb-swatch kb-swatch--custom" title="Pick a colour"><input type="color" data-cust-color="accent" aria-label="Pick an accent colour"></label>' +
      '</div>' + kbToggle('kbTint', 'Colour the tab strip too') + '</section>' +
      '<section class="kb-cust__sec"><h3>New Tab page</h3>' +
      kbToggle('kbNtpClock', 'Clock and greeting') + kbToggle('kbNtpShortcuts', 'Shortcuts') + kbToggle('kbNtpReport', 'Protections Report') +
      '</section>' +
      '<div class="kb-cust__foot"><button type="button" class="btn-outline" data-cust="reset">Reset to default</button></div>';
    kbCustSync();
  }
  // Marks what's chosen without redrawing the panel (so focus and an open colour picker stay put).
  function kbCustSync() {
    const accent = kbHex(settings.kbAccent);
    const preset = !accent || KB_ACCENTS.some(([hex]) => hex === accent);
    const wallColor = kbHex(settings.kbWallColor) || DEFAULT_SETTINGS.kbWallColor;
    kbCust.querySelectorAll('[data-wall]').forEach((b) => {
      const on = b.dataset.wall === settings.kbWall;
      b.classList.toggle('is-on', on);
      if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', String(on));
    });
    const colorTile = kbCust.querySelector('.kb-tile__pic--color');
    if (colorTile) colorTile.style.background = wallColor;
    kbCust.querySelectorAll('[data-accent]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.accent === accent)));
    const custom = kbCust.querySelector('.kb-swatch--custom');
    if (custom) {
      custom.classList.toggle('is-on', !preset);
      custom.style.setProperty('--sw', preset ? '' : accent);
    }
    kbCust.querySelectorAll('input[type="color"]').forEach((inp) => {
      if (document.activeElement === inp) return;
      inp.value = inp.dataset.custColor === 'wall' ? wallColor : accent || '#3b82f6';
    });
    kbCust.querySelectorAll('[data-cust-key]').forEach((box) => {
      box.checked = !!settings[box.dataset.custKey];
      if (box.dataset.custKey === 'kbTint') box.disabled = !accent;
    });
  }
  function kbCustOpen(open) {
    const on = (!!open);
    kbCustBtn.setAttribute('aria-expanded', String(on));
    if (on === !kbCust.hidden) return;
    if (on) kbCustRender();
    kbCust.hidden = !on;
    if (on) kbCust.querySelector('[data-cust="close"]').focus({ preventScroll: true });
  }
  function kbOpenCustomize() {
    if (active().url) newTab();
    kbCustOpen(true);
  }
  kbCustBtn.addEventListener('click', () => kbCustOpen(kbCust.hidden));
  kbCust.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); kbCustOpen(false); kbCustBtn.focus(); } });
  kbCust.addEventListener('click', (e) => {
    const act = e.target.closest('[data-cust]');
    const wall = e.target.closest('[data-wall]');
    const accent = e.target.closest('[data-accent]');
    if (act) {
      const a = act.dataset.cust;
      if (a === 'close') { kbCustOpen(false); kbCustBtn.focus(); }
      if (a === 'upload') kbCustFile.click();
      if (a === 'remove-pic') {
        kbCustomWall = null;
        kbWallStamp++;
        try { localStorage.removeItem('pd-kb-wallpaper'); } catch (err) {}
        updateSetting('kbWall', settings.kbWall === 'custom' ? '' : settings.kbWall);
        kbCustRender();
      }
      if (a === 'reset') {
        KB_LOOK_KEYS.forEach((k) => { settings[k] = DEFAULT_SETTINGS[k]; });
        save('pd-settings', settings);
        applySettings();
      }
      return;
    }
    if (wall) updateSetting('kbWall', wall.dataset.wall); // the Colour tile also opens its picker
    if (accent) updateSetting('kbAccent', accent.dataset.accent);
  });
  // Colour pickers preview while you drag and save when you let go.
  kbCust.addEventListener('input', (e) => {
    const which = e.target.dataset && e.target.dataset.custColor;
    if (!which) return;
    if (which === 'accent') { settings.kbAccent = e.target.value; window.__pdLook(settings); }
    else { settings.kbWall = 'color'; settings.kbWallColor = e.target.value; kbApplyNtp(); }
    kbCustSync();
  });
  kbCust.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.custKey) return updateSetting(el.dataset.custKey, el.checked);
    if (el.dataset.custColor === 'accent') return updateSetting('kbAccent', el.value);
    if (el.dataset.custColor === 'wall') { settings.kbWall = 'color'; updateSetting('kbWallColor', el.value); }
  });
  function readWallpaper(file, key, saved) {
    if (!file) return;
    if (!/^image\//.test(file.type)) return showToast("That file isn't a picture");
    const src = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(src); showToast("Couldn't open that picture"); };
    img.onload = () => {
      URL.revokeObjectURL(src);
      const probe = document.createElement('canvas');
      probe.width = probe.height = 24;
      const px2 = probe.getContext('2d');
      px2.drawImage(img, 0, 0, 24, 24);
      const px = px2.getImageData(0, 0, 24, 24).data;
      let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      const dark = sum / (px.length / 4) < 0.58;
      for (const [edge, q] of [[2560, 0.85], [1920, 0.8], [1280, 0.75], [960, 0.7]]) {
        const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const pic = { data: c.toDataURL('image/jpeg', q), dark };
        try { localStorage.setItem(key, JSON.stringify(pic)); } catch (e) { continue; }
        return saved(pic);
      }
      showToast("That picture is too big to keep. Try a smaller one");
    };
    img.src = src;
  }
  kbCustFile.addEventListener('change', () => {
    const file = kbCustFile.files && kbCustFile.files[0];
    kbCustFile.value = '';
    readWallpaper(file, 'pd-kb-wallpaper', (pic) => {
      kbCustomWall = pic;
      kbWallStamp++;
      updateSetting('kbWall', 'custom');
      kbCustRender();
    });
  });

  // ----- Settings > On startup -----
  document.querySelectorAll('input[name="kbStartup"], input[name="kbHome"]').forEach((r) => {
    r.addEventListener('change', () => { if (r.checked) updateSetting(r.name, r.value); });
  });
  // The most recent website you were on (Settings is the tab in front while you're here).
  const kbLastWebTab = () => tabs.filter((t) => gkIsWeb(t.url)).sort((a, b) => (b.id === activeId) - (a.id === activeId) || b.lastActiveAt - a.lastActiveAt)[0];
  function kbUrlSetting(formId, inputId, currentId, key) {
    $(formId).addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $(inputId).value.trim();
      if (v && !/^https?:\/\//i.test(v) && !looksLikeUrl(v)) return showToast('Enter a web address, like example.com');
      updateSetting(key, v ? toUrlQuiet(v) : '');
      $(inputId).blur();
      showToast(v ? 'Saved' : 'Removed');
    });
    $(currentId).addEventListener('click', () => {
      const t = kbLastWebTab();
      if (!t) return showToast('Open a website first');
      updateSetting(key, t.url);
      showToast('Saved');
    });
  }
  kbUrlSetting('kbStartupForm', 'kbStartupUrl', 'kbStartupCurrent', 'kbStartupUrl');
  kbUrlSetting('kbHomeForm', 'kbHomeUrl', 'kbHomeCurrent', 'kbHomeUrl');
  bindSwitch('setKbContextMenu', 'kbContextMenu');
  bindSwitch('setKbSwitchNewTab', 'kbSwitchNewTab');
  bindSwitch('setKbWarnClose', 'kbWarnClose');
  $('kbShortcutsBtn').addEventListener('click', kbShowShortcuts);
  $('kbCustomizeBtn').addEventListener('click', kbOpenCustomize);

  function kbApplySettings() {
    ['kbStartup', 'kbHome'].forEach((name) => {
      document.querySelectorAll(`input[name="${name}"]`).forEach((r) => { r.checked = r.value === settings[name]; });
    });
    $('kbStartupForm').hidden = settings.kbStartup !== 'page';
    $('kbHomeForm').hidden = settings.kbHome !== 'page';
    if (document.activeElement !== $('kbStartupUrl')) $('kbStartupUrl').value = settings.kbStartupUrl;
    if (document.activeElement !== $('kbHomeUrl')) $('kbHomeUrl').value = settings.kbHomeUrl;
    $('setKbContextMenu').checked = settings.kbContextMenu;
    $('setKbSwitchNewTab').checked = settings.kbSwitchNewTab;
    $('setKbWarnClose').checked = settings.kbWarnClose;
    const home = (settings.showHome) && kbHomeTarget();
    if (home) $('homeDesc').textContent = hostOf(home);
    kbApplyNtp();
    if (!kbCust.hidden) kbCustSync();
    const t = active();
    if (t) kbSyncZoom(t);
  }
  function kbOnRender(t) {
    kbSyncZoom(t);
    if (t.url) kbCustOpen(false);
    else kbTickClock();
  }
  // The browser's own settings pages don't exist in Gecko.
  function kbFixSettingsPage() {  }
  kbFixSettingsPage();
  kbReady = true;

  // Gecko's own settings pages don't exist in the other browser styles.
  function gkFixSettingsPage() { if ((/^set-gk-/.test(settingsPage))) showSettingsPage('set-appearance'); }
  gkFixSettingsPage();

  gkReady = true;

  applySettings();

  // ---------- Start ----------
  renderFavorites();
  gkStartup(); // a new window's page, your last session, or the start page
})();
