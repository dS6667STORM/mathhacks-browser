// The browser extension runtime: a compatibility layer that gives Chrome Web Store
// extensions the chrome.* APIs they expect, inside the browser.
//
// Loaded in: proxied pages (for content scripts), and extension pages (background,
// pop-ups, options). Everything that needs the browser itself (tabs, messaging,
// the toolbar) goes through window.__pdExtHost in the browser UI, which all of
// these pages can reach because they share the browser's origin.
// APIs the browser can't provide quietly do nothing instead of throwing.
(function () {
  'use strict';
  if (window.__pdExtRuntime) return;

  function findHost() {
    var w = window;
    for (var i = 0; i < 10; i++) {
      try { if (w.__pdExtHost) return w.__pdExtHost; } catch (e) { return null; }
      if (w.parent === w) break;
      w = w.parent;
    }
    return null;
  }
  // The browser UI that answers chrome.* calls. Looked up again until it's found: a page can
  // start before the UI has finished setting itself up, and would otherwise stay cut off.
  var HOST_ = findHost();
  function H() { if (!HOST_) HOST_ = findHost(); return HOST_; }
  var ID_RE = /^[a-p]{32}$/;

  // ----- Content scripts' isolated world -----
  // In Chrome and Firefox a content script runs in a world of its own: when an extension
  // puts code into the page itself that changes the DOM's built-ins (Dark Reader hides its
  // own style sheets from the page by redefining Document.prototype.styleSheets), its
  // content script still sees the DOM as it really is. Here content scripts share the
  // page's world, so built-ins redefined with Object.defineProperty get two faces: the new
  // one for the page, the one from before for code in an extension's (isolated) content
  // script, told apart by where the call comes from (/__pd/ext/<id>/cs/<n>.js, without
  // &w=main). Runs before the page's own scripts (the server adds this file first).
  if (!/^\/__pd\//.test(location.pathname) && !window.__pdIsolated) (function () {
    window.__pdIsolated = true;
    var define = Object.defineProperty;
    var own = Object.getOwnPropertyDescriptor;
    var hasOwn = Object.prototype.hasOwnProperty;
    var fnToString = Function.prototype.toString;
    var DOM = /^(?:EventTarget|Node|Element|Document|DocumentFragment|ShadowRoot|CharacterData|Text|Attr|HTML\w*Element|HTMLDocument|SVG\w*Element|CSS\w*|StyleSheet|StyleSheetList|MediaList|CustomElementRegistry|MutationObserver|Range|Selection|NodeList|HTMLCollection|NamedNodeMap|DOMTokenList)$/;
    var CS = /\/__pd\/ext\/[a-p]{32}\/cs\/\d+\.js/;
    function domProto(o) {
      try {
        if (!o || typeof o !== 'object' || !hasOwn.call(o, 'constructor')) return false;
        var C = o.constructor;
        return typeof C === 'function' && C.prototype === o && DOM.test(C.name) && window[C.name] === C;
      } catch (e) { return false; }
    }
    // Is the code using the property an extension's isolated content script?
    function fromIsolated() {
      var lim = Error.stackTraceLimit;
      Error.stackTraceLimit = 6;
      var stack = String(new Error().stack || '');
      Error.stackTraceLimit = lim;
      var lines = stack.split('\n');
      for (var i = 1; i < lines.length; i++) {
        if (lines[i].indexOf('/__pd/ext-runtime.js') !== -1) continue;
        return CS.test(lines[i]) && lines[i].indexOf('w=main') === -1;
      }
      return false;
    }
    function twoFaced(before, after) {
      var out = { configurable: after.configurable !== false, enumerable: !!after.enumerable };
      if ('value' in after && typeof after.value === 'function' && typeof before.value === 'function') {
        var was = before.value, now = after.value;
        out.writable = after.writable !== false;
        out.value = function () { return (fromIsolated() ? was : now).apply(this, arguments); };
        return out;
      }
      if ((after.get || after.set) && (before.get || before.set || 'value' in before)) {
        var bGet = before.get || function () { return before.value; };
        var bSet = before.set;
        if (after.get) out.get = function () { return (fromIsolated() ? bGet : after.get).call(this); };
        else if (before.get) out.get = before.get;
        if (after.set) out.set = function (v) { var f = fromIsolated() && bSet ? bSet : after.set; return f.call(this, v); };
        else if (bSet) out.set = bSet;
        return out;
      }
      return after;
    }
    var wrapped = function defineProperty(o, p, d) {
      if (d && typeof d === 'object' && domProto(o)) {
        var before = own(o, p);
        if (before && before.configurable) d = twoFaced(before, d);
      }
      return define(o, p, d);
    };
    define(wrapped, 'toString', { value: function () { return fnToString.call(define); }, configurable: true, writable: true });
    define(Object, 'defineProperty', { value: wrapped, configurable: true, writable: true, enumerable: false });
  })();
  var made = {};

  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function syncJson(url) {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', url, false);
      x.send();
      return x.status === 200 ? JSON.parse(x.responseText) : null;
    } catch (e) { return null; }
  }

  // Remove everything this page registered with the host when it goes away.
  addEventListener('pagehide', function () { if (H()) try { H().forget(window); } catch (e) {} });

  function make(id, ctx) {
    var key = id + '|' + ctx;
    if (made[key]) return made[key];
    var base = location.origin + '/__pd/ext/' + id + '/files/';
    var manifest = null;
    var messages = null;
    var getManifest = function () { return manifest || (manifest = syncJson(base + 'manifest.json') || {}); };
    var getMessages = function () { return messages || (messages = syncJson('/__pd/ext/' + id + '/messages.json') || {}); };
    var local = {}; // events when there's no host (page opened outside the browser)

    var c = {}; // the chrome object

    // --- helpers: callback-or-promise APIs, and events ---
    function api(fn) {
      return function () {
        var args = Array.prototype.slice.call(arguments);
        var cb = typeof args[args.length - 1] === 'function' ? args.pop() : null;
        var p;
        try { p = Promise.resolve(fn.apply(null, args)); } catch (e) { p = Promise.reject(e); }
        if (!cb) return p;
        p.then(function (r) { cb(r); }, function (e) {
          c.runtime.lastError = { message: String((e && e.message) || e) };
          try { cb(); } finally { c.runtime.lastError = undefined; }
        });
      };
    }
    function event(name) {
      var list = [];
      return {
        addListener: function (fn) {
          if (typeof fn !== 'function' || list.indexOf(fn) >= 0) return;
          list.push(fn);
          if (H()) H().on(id, name, fn, window, ctx);
          else (local[name] = local[name] || []).push(fn);
        },
        removeListener: function (fn) {
          var i = list.indexOf(fn);
          if (i >= 0) list.splice(i, 1);
          if (H()) H().off(id, name, fn);
        },
        hasListener: function (fn) { return list.indexOf(fn) >= 0; },
        hasListeners: function () { return list.length > 0; },
        addRules: function () {}, removeRules: function () {}, getRules: function (a, cb) { if (typeof cb === 'function') cb([]); },
      };
    }
    function emit(name, args) {
      if (H()) return H().emit(id, name, args);
      (local[name] || []).forEach(function (fn) { try { fn.apply(null, args); } catch (e) { console.error(e); } });
    }
    function need() { if (!H()) throw new Error('Not running inside the browser'); return H(); }
    // Anything we don't implement: functions resolve to undefined, onX events never fire.
    // Any depth works: chrome.privacy.network.webRTCIPHandlingPolicy.get(...) is a no-op
    // too. Each member is callable (does nothing) and has stub members of its own.
    function stubMembers(t, p) {
      if (typeof p !== 'string' || p === 'then' || p === 'toJSON') return undefined;
      if (!(p in t)) t[p] = /^on[A-Z]/.test(p) ? event('stub.' + p) : new Proxy(api(function () { return undefined; }), { get: stubMembers });
      return t[p];
    }
    function stub() {
      return new Proxy({}, { get: stubMembers });
    }

    var sender = function () {
      // In Chrome an extension's own pages have the origin chrome-extension://<id>, which is
      // runtime.getURL('') without its final slash. Here that's .../__pd/ext/<id>/files.
      // Extensions (uBlock Origin's popup, for one) check it to trust their own pages.
      var s = { id: id, origin: ctx === 'content' ? location.origin : base.slice(0, -1), url: location.href };
      if (ctx === 'content') {
        try { s.url = window.__pdRealUrl ? window.__pdRealUrl() : location.href; } catch (e) {}
        if (H()) { s.tab = H().tabInfoFor(window); s.frameId = window.parent && window.parent.__pdExtHost ? 0 : 1; }
      }
      return s;
    };

    // --- runtime ---
    c.runtime = {
      id: id,
      lastError: undefined,
      getURL: function (p) { return base + String(p || '').replace(/^\/+/, ''); },
      getManifest: function () { return clone(getManifest()); },
      sendMessage: api(function (a, b) {
        var msg = (typeof a === 'string' && ID_RE.test(a) && b !== undefined) ? b : a;
        return need().sendMessage(id, msg, sender(), window, ctx);
      }),
      connect: function (a, b) {
        var info = (typeof a === 'object' && a) ? a : (b || {});
        return need().connect(id, info.name || '', sender(), window, ctx, null);
      },
      onMessage: event('runtime.onMessage'),
      onMessageExternal: event('runtime.onMessageExternal'),
      onConnect: event('runtime.onConnect'),
      onConnectExternal: event('runtime.onConnectExternal'),
      onInstalled: event('runtime.onInstalled'),
      onStartup: event('runtime.onStartup'),
      onSuspend: event('runtime.onSuspend'),
      onUpdateAvailable: event('runtime.onUpdateAvailable'),
      openOptionsPage: api(function () { need().openOptions(id); }),
      getPlatformInfo: api(function () { return { os: /Mac/.test(navigator.platform) ? 'mac' : /Win/.test(navigator.platform) ? 'win' : 'linux', arch: 'x86-64', nacl_arch: 'x86-64' }; }),
      getBackgroundPage: api(function () { return H() ? H().backgroundWindow(id) : null; }),
      setUninstallURL: api(function () {}),
      reload: function () { if (H()) H().reload(id); },
      requestUpdateCheck: api(function () { return ['no_update']; }),
      getContexts: api(function (filter) { return H() ? H().getContexts(id, filter || {}) : []; }),
      OnInstalledReason: { INSTALL: 'install', UPDATE: 'update', CHROME_UPDATE: 'chrome_update', SHARED_MODULE_UPDATE: 'shared_module_update' },
      PlatformOs: { MAC: 'mac', WIN: 'win', LINUX: 'linux', CROS: 'cros', ANDROID: 'android' },
    };

    // --- storage (saved in the browser's localStorage, one key per extension and area) ---
    function area(name) {
      var key = 'pdext:' + id + ':' + name;
      var read = function () {
        if (name === 'session') return H() ? H().session(id) : {};
        try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { return {}; }
      };
      var write = function (all) {
        if (name === 'session') return;
        try { localStorage.setItem(key, JSON.stringify(all)); } catch (e) {}
      };
      var changed = function (changes) {
        if (!Object.keys(changes).length) return;
        emit('storage.onChanged', [changes, name]);
        emit('storage.' + name + '.onChanged', [changes]);
      };
      return {
        get: api(function (keys) {
          var all = read();
          if (keys == null) return clone(all);
          var out = {};
          if (typeof keys === 'string') keys = [keys];
          if (Array.isArray(keys)) keys.forEach(function (k) { if (k in all) out[k] = clone(all[k]); });
          else Object.keys(keys).forEach(function (k) { out[k] = k in all ? clone(all[k]) : keys[k]; });
          return out;
        }),
        set: api(function (items) {
          var all = read();
          var changes = {};
          Object.keys(items || {}).forEach(function (k) {
            var v = clone(items[k]);
            if (JSON.stringify(all[k]) !== JSON.stringify(v)) changes[k] = { oldValue: all[k], newValue: v };
            all[k] = v;
          });
          write(all);
          changed(changes);
        }),
        remove: api(function (keys) {
          var all = read();
          var changes = {};
          (Array.isArray(keys) ? keys : [keys]).forEach(function (k) {
            if (k in all) { changes[k] = { oldValue: all[k] }; delete all[k]; }
          });
          write(all);
          changed(changes);
        }),
        clear: api(function () {
          var all = read();
          var changes = {};
          Object.keys(all).forEach(function (k) { changes[k] = { oldValue: all[k] }; });
          if (name === 'session') Object.keys(all).forEach(function (k) { delete all[k]; });
          write({});
          changed(changes);
        }),
        getBytesInUse: api(function () { try { return (localStorage.getItem(key) || '').length; } catch (e) { return 0; } }),
        getKeys: api(function () { return Object.keys(read()); }),
        setAccessLevel: api(function () {}),
        onChanged: event('storage.' + name + '.onChanged'),
        QUOTA_BYTES: 10485760,
      };
    }
    c.storage = { local: area('local'), sync: area('sync'), session: area('session'), managed: area('managed'), onChanged: event('storage.onChanged') };

    // --- i18n ---
    c.i18n = {
      getMessage: function (name, subs) {
        if (name === '@@extension_id') return id;
        if (name === '@@ui_locale') return (navigator.language || 'en').replace('-', '_');
        if (name === '@@bidi_dir') return 'ltr';
        var m = getMessages()[String(name).toLowerCase()];
        if (!m) return '';
        subs = subs == null ? [] : Array.isArray(subs) ? subs : [subs];
        var text = String(m.message || '');
        var ph = m.placeholders || {};
        text = text.replace(/\$(\w+)\$/g, function (all, p) {
          var e = ph[p.toLowerCase()] || ph[p];
          return e ? String(e.content || '') : all;
        });
        return text.replace(/\$(\d)/g, function (all, n) { return subs[n - 1] != null ? String(subs[n - 1]) : ''; }).replace(/\$\$/g, '$');
      },
      getUILanguage: function () { return navigator.language || 'en-US'; },
      getAcceptLanguages: api(function () { return navigator.languages || ['en-US']; }),
      detectLanguage: api(function () { return { isReliable: false, languages: [] }; }),
    };

    // --- tabs / windows / scripting (handled by the browser UI) ---
    c.tabs = {
      TAB_ID_NONE: -1,
      query: api(function (q) { return need().tabsQuery(q || {}); }),
      get: api(function (tabId) { return need().tabsGet(tabId); }),
      getCurrent: api(function () { return H() ? H().tabInfoFor(window) : undefined; }),
      create: api(function (props) { return need().tabsCreate(id, props || {}); }),
      update: api(function (a, b) { return typeof a === 'number' ? need().tabsUpdate(id, a, b || {}) : need().tabsUpdate(id, null, a || {}); }),
      reload: api(function (tabId) { return need().tabsReload(typeof tabId === 'number' ? tabId : null); }),
      remove: api(function (ids) { return need().tabsRemove(ids); }),
      sendMessage: api(function (tabId, msg) { return need().sendToTab(id, tabId, msg, sender(), window); }),
      connect: function (tabId, info) { return need().connect(id, (info && info.name) || '', sender(), window, ctx, tabId); },
      executeScript: api(function (a, b) {
        var tabId = typeof a === 'number' ? a : null;
        var d = (typeof a === 'number' ? b : a) || {};
        return need().executeScript(id, { target: { tabId: tabId, allFrames: d.allFrames }, code: d.code, files: d.file ? [d.file] : null })
          .then(function (r) { return r.map(function (x) { return x.result; }); });
      }),
      insertCSS: api(function (a, b) {
        var tabId = typeof a === 'number' ? a : null;
        var d = (typeof a === 'number' ? b : a) || {};
        return need().insertCSS(id, { target: { tabId: tabId }, css: d.code, files: d.file ? [d.file] : null });
      }),
      captureVisibleTab: api(function () { throw new Error("The browser can't capture tabs"); }),
      detectLanguage: api(function () { return 'en'; }),
      getZoom: api(function () { return 1; }),
      setZoom: api(function () {}),
      onUpdated: event('tabs.onUpdated'),
      onActivated: event('tabs.onActivated'),
      onCreated: event('tabs.onCreated'),
      onRemoved: event('tabs.onRemoved'),
      onReplaced: event('tabs.onReplaced'),
      onHighlighted: event('tabs.onHighlighted'),
      onZoomChange: event('tabs.onZoomChange'),
    };
    var win = { id: 1, focused: true, top: 0, left: 0, width: innerWidth, height: innerHeight, incognito: false, type: 'normal', state: 'normal', alwaysOnTop: false };
    c.windows = {
      WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2,
      get: api(function () { return win; }),
      getCurrent: api(function () { return win; }),
      getLastFocused: api(function () { return win; }),
      getAll: api(function () { return [win]; }),
      create: api(function (props) {
        var url = props && props.url && (Array.isArray(props.url) ? props.url[0] : props.url);
        return url ? need().tabsCreate(id, { url: url }).then(function () { return win; }) : win;
      }),
      update: api(function () { return win; }),
      remove: api(function () {}),
      onFocusChanged: event('windows.onFocusChanged'),
      onCreated: event('windows.onCreated'),
      onRemoved: event('windows.onRemoved'),
      onBoundsChanged: event('windows.onBoundsChanged'),
    };
    c.scripting = {
      executeScript: api(function (d) { return need().executeScript(id, d || {}); }),
      insertCSS: api(function (d) { return need().insertCSS(id, d || {}); }),
      removeCSS: api(function (d) { return need().removeCSS(id, d || {}); }),
      registerContentScripts: api(function () {}),
      unregisterContentScripts: api(function () {}),
      getRegisteredContentScripts: api(function () { return []; }),
      updateContentScripts: api(function () {}),
      ExecutionWorld: { ISOLATED: 'ISOLATED', MAIN: 'MAIN' },
    };

    // --- toolbar button ---
    var action = {
      setBadgeText: api(function (d) { need().action(id, 'badgeText', d || {}); }),
      getBadgeText: api(function (d) { return need().action(id, 'getBadgeText', d || {}); }),
      setBadgeBackgroundColor: api(function (d) { need().action(id, 'badgeColor', d || {}); }),
      getBadgeBackgroundColor: api(function () { return [0, 0, 0, 0]; }),
      setBadgeTextColor: api(function () {}),
      setIcon: api(function (d) { need().action(id, 'icon', d || {}); }),
      setTitle: api(function (d) { need().action(id, 'title', d || {}); }),
      getTitle: api(function () { return need().action(id, 'getTitle', {}); }),
      setPopup: api(function (d) { need().action(id, 'popup', d || {}); }),
      getPopup: api(function () { return need().action(id, 'getPopup', {}); }),
      enable: api(function () { need().action(id, 'enable', {}); }),
      disable: api(function () { need().action(id, 'disable', {}); }),
      openPopup: api(function () { need().action(id, 'open', {}); }),
      getUserSettings: api(function () { return { isOnToolbar: true }; }),
      isEnabled: api(function () { return true; }),
      show: api(function () {}), hide: api(function () {}),
      onClicked: event('action.onClicked'),
    };
    c.action = action;
    c.browserAction = action;
    c.pageAction = action;

    // --- small helpers extensions often use ---
    var timers = {};
    c.alarms = {
      create: api(function (a, b) {
        var name = typeof a === 'string' ? a : '';
        var info = (typeof a === 'string' ? b : a) || {};
        if (timers[name]) { clearTimeout(timers[name].t); clearInterval(timers[name].i); }
        var delay = info.when ? Math.max(0, info.when - Date.now()) : (info.delayInMinutes || info.periodInMinutes || 0) * 60000;
        var alarm = { name: name, scheduledTime: Date.now() + delay, periodInMinutes: info.periodInMinutes };
        var fire = function () { alarm.scheduledTime = Date.now() + (info.periodInMinutes || 0) * 60000; emit('alarms.onAlarm', [clone(alarm)]); };
        timers[name] = { alarm: alarm, t: setTimeout(function () {
          fire();
          if (info.periodInMinutes) timers[name].i = setInterval(fire, info.periodInMinutes * 60000);
        }, delay) };
      }),
      get: api(function (name) { var t = timers[name || '']; return t ? clone(t.alarm) : undefined; }),
      getAll: api(function () { return Object.keys(timers).map(function (k) { return clone(timers[k].alarm); }); }),
      clear: api(function (name) { var t = timers[name || '']; if (!t) return false; clearTimeout(t.t); clearInterval(t.i); delete timers[name || '']; return true; }),
      clearAll: api(function () { Object.keys(timers).forEach(function (k) { clearTimeout(timers[k].t); clearInterval(timers[k].i); }); timers = {}; return true; }),
      onAlarm: event('alarms.onAlarm'),
    };
    c.notifications = {
      create: api(function (a, b) {
        var o = (typeof a === 'string' ? b : a) || {};
        if (H()) H().notify(id, o.title, o.message);
        return typeof a === 'string' ? a : 'pd-' + Date.now();
      }),
      clear: api(function () { return true; }),
      update: api(function () { return true; }),
      getAll: api(function () { return {}; }),
      onClicked: event('notifications.onClicked'),
      onClosed: event('notifications.onClosed'),
      onButtonClicked: event('notifications.onButtonClicked'),
    };
    c.permissions = {
      contains: api(function () { return true; }),
      request: api(function () { return true; }),
      remove: api(function () { return true; }),
      getAll: api(function () { var m = getManifest(); return { permissions: m.permissions || [], origins: m.host_permissions || [] }; }),
      onAdded: event('permissions.onAdded'),
      onRemoved: event('permissions.onRemoved'),
    };
    c.extension = {
      getURL: c.runtime.getURL,
      getBackgroundPage: function () { return H() ? H().backgroundWindow(id) : null; },
      getViews: function () { return []; },
      inIncognitoContext: false,
      isAllowedIncognitoAccess: api(function () { return false; }),
      isAllowedFileSchemeAccess: api(function () { return false; }),
      sendMessage: c.runtime.sendMessage,
      onMessage: c.runtime.onMessage,
    };
    // Firefox add-ons (from Gecko's store, marked by the server with .pd-amo) can ask which
    // browser this is. Chrome extensions don't get it: some take it existing to mean Firefox.
    var firefoxAddon = null;
    Object.defineProperty(c.runtime, 'getBrowserInfo', {
      configurable: true,
      get: function () {
        if (firefoxAddon === null) {
          try { var x = new XMLHttpRequest(); x.open('GET', base + '.pd-amo', false); x.send(); firefoxAddon = x.status === 200; } catch (e) { firefoxAddon = false; }
        }
        return firefoxAddon ? api(function () { return { name: 'Firefox', vendor: 'Mozilla', version: '140.0', buildID: '20250701000000' }; }) : undefined;
      },
    });
    // Web pages can't list the fonts installed on a device, so this offers the generic ones
    // (an empty answer would break extensions that map over the list, like Dark Reader's pop-up).
    c.fontSettings = {
      getFontList: api(function () {
        return ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui'].map(function (f) { return { fontId: f, displayName: f }; });
      }),
      getFont: api(function () { return { fontId: '', levelOfControl: 'not_controllable' }; }),
      setFont: api(function () {}), clearFont: api(function () {}),
      getDefaultFontSize: api(function () { return { pixelSize: 16, levelOfControl: 'not_controllable' }; }),
      onFontChanged: event('fontSettings.onFontChanged'),
    };
    c.idle = { queryState: api(function () { return 'active'; }), setDetectionInterval: function () {}, onStateChanged: event('idle.onStateChanged') };
    c.contextMenus = {
      create: function (p, cb) { if (typeof cb === 'function') setTimeout(cb); return (p && p.id) || Math.random().toString(36).slice(2); },
      update: api(function () {}), remove: api(function () {}), removeAll: api(function () {}),
      onClicked: event('contextMenus.onClicked'),
      ContextType: { ALL: 'all', PAGE: 'page', SELECTION: 'selection', LINK: 'link', IMAGE: 'image', ACTION: 'action' },
    };
    c.menus = c.contextMenus;
    c.commands = { getAll: api(function () { return []; }), onCommand: event('commands.onCommand') };
    // Tab audio capture (used by volume/equaliser extensions). The browser routes the
    // tab's <video>/<audio> through Web Audio and hands the extension that stream;
    // like Chrome, the tab's normal output is then muted so only the extension plays it.
    c.tabCapture = {
      getMediaStreamId: api(function (o) { return need().tabCaptureId(o && o.targetTabId != null ? o.targetTabId : null); }),
      capture: function (o, cb) {
        var p = Promise.resolve().then(function () { return need().tabCaptureStream(need().tabCaptureId(null)); });
        if (typeof cb !== 'function') return p;
        p.then(function (s) { cb(s); }, function (e) { c.runtime.lastError = { message: String(e.message || e) }; try { cb(null); } finally { c.runtime.lastError = undefined; } });
      },
      getCapturedTabs: api(function () { return H() ? H().capturedTabs() : []; }),
      onStatusChanged: event('tabCapture.onStatusChanged'),
    };
    // declarativeNetRequest: The browser can't block requests for extensions (the server's own
    // blocking does that), but MV3 extensions keep their rules here and read them back on
    // start, so the rule lists are real: dynamic rules are saved, session rules last while
    // The browser is open. A stub answering `undefined` crashed Privacy Badger's start-up.
    var dnrKey = 'pdext:' + id + ':dnr';
    function dnrRead(kind) {
      if (kind === 'session') { var s = H() ? H().session('dnr:' + id) : {}; return s.rules || (s.rules = []); }
      try { return JSON.parse(localStorage.getItem(dnrKey) || '[]'); } catch (e) { return []; }
    }
    function dnrWrite(kind, rules) {
      if (kind === 'session') { if (H()) H().session('dnr:' + id).rules = rules; return; }
      try { localStorage.setItem(dnrKey, JSON.stringify(rules)); } catch (e) {}
    }
    function dnrGet(kind) {
      return api(function (filter) {
        var ids = filter && Array.isArray(filter.ruleIds) ? filter.ruleIds : null;
        return clone(dnrRead(kind).filter(function (r) { return !ids || ids.indexOf(r.id) !== -1; }));
      });
    }
    function dnrUpdate(kind) {
      return api(function (o) {
        o = o || {};
        var drop = (o.removeRuleIds || []).concat((o.addRules || []).map(function (r) { return r.id; }));
        var rules = dnrRead(kind).filter(function (r) { return drop.indexOf(r.id) === -1; });
        (o.addRules || []).forEach(function (r) {
          if (!r || typeof r.id !== 'number') throw new Error('Rule with id ' + (r && r.id) + ' is invalid');
          rules.push(clone(r));
        });
        dnrWrite(kind, rules);
      });
    }
    c.declarativeNetRequest = {
      getDynamicRules: dnrGet('dynamic'), updateDynamicRules: dnrUpdate('dynamic'),
      getSessionRules: dnrGet('session'), updateSessionRules: dnrUpdate('session'),
      getEnabledRulesets: api(function () {
        var res = ((getManifest().declarative_net_request || {}).rule_resources) || [];
        return res.filter(function (r) { return r && r.enabled; }).map(function (r) { return r.id; });
      }),
      updateEnabledRulesets: api(function () {}),
      updateStaticRules: api(function () {}),
      getDisabledRuleIds: api(function () { return []; }),
      getAvailableStaticRuleCount: api(function () { return 30000; }),
      getMatchedRules: api(function () { return { rulesMatchedInfo: [] }; }),
      isRegexSupported: api(function () { return { isSupported: true }; }),
      testMatchOutcome: api(function () { return { matchedRules: [] }; }),
      setExtensionActionOptions: api(function () {}),
      onRuleMatchedDebug: event('declarativeNetRequest.onRuleMatchedDebug'),
      DYNAMIC_RULESET_ID: '_dynamic', SESSION_RULESET_ID: '_session', GUARANTEED_MINIMUM_STATIC_RULES: 30000,
      MAX_NUMBER_OF_DYNAMIC_RULES: 30000, MAX_NUMBER_OF_SESSION_RULES: 5000, MAX_NUMBER_OF_UNSAFE_DYNAMIC_RULES: 5000,
      MAX_NUMBER_OF_UNSAFE_SESSION_RULES: 5000, MAX_NUMBER_OF_REGEX_RULES: 1000, MAX_NUMBER_OF_STATIC_RULESETS: 100,
      MAX_NUMBER_OF_ENABLED_STATIC_RULESETS: 50, MAX_GETMATCHEDRULES_CALLS_PER_INTERVAL: 20,
      RuleActionType: { BLOCK: 'block', REDIRECT: 'redirect', ALLOW: 'allow', UPGRADE_SCHEME: 'upgradeScheme', MODIFY_HEADERS: 'modifyHeaders', ALLOW_ALL_REQUESTS: 'allowAllRequests' },
      ResourceType: { MAIN_FRAME: 'main_frame', SUB_FRAME: 'sub_frame', STYLESHEET: 'stylesheet', SCRIPT: 'script', IMAGE: 'image', FONT: 'font', OBJECT: 'object', XMLHTTPREQUEST: 'xmlhttprequest', PING: 'ping', CSP_REPORT: 'csp_report', MEDIA: 'media', WEBSOCKET: 'websocket', WEBTRANSPORT: 'webtransport', WEBBUNDLE: 'webbundle', OTHER: 'other' },
      DomainType: { FIRST_PARTY: 'firstParty', THIRD_PARTY: 'thirdParty' },
      HeaderOperation: { APPEND: 'append', SET: 'set', REMOVE: 'remove' },
      RequestMethod: { CONNECT: 'connect', DELETE: 'delete', GET: 'get', HEAD: 'head', OPTIONS: 'options', PATCH: 'patch', POST: 'post', PUT: 'put', OTHER: 'other' },
      UnsupportedRegexReason: { SYNTAX_ERROR: 'syntaxError', MEMORY_LIMIT_EXCEEDED: 'memoryLimitExceeded' },
    };

    // cookies: the sites' cookies kept by the browser (see "Cookies and site data" in script.js).
    c.cookies = {
      get: api(function (d) { return need().cookies(id, 'get', d || {}); }),
      getAll: api(function (d) { return need().cookies(id, 'getAll', d || {}); }),
      set: api(function (d) { return need().cookies(id, 'set', d || {}); }),
      remove: api(function (d) { return need().cookies(id, 'remove', d || {}); }),
      getAllCookieStores: api(function () { return [{ id: '0', tabIds: H() ? H().tabsQuery({}).map(function (t) { return t.id; }) : [] }]; }),
      getPartitionKey: api(function () { return { partitionKey: {} }; }),
      onChanged: event('cookies.onChanged'),
      OnChangedCause: { EVICTED: 'evicted', EXPIRED: 'expired', EXPLICIT: 'explicit', EXPIRED_OVERWRITE: 'expired_overwrite', OVERWRITE: 'overwrite' },
      SameSiteStatus: { NO_RESTRICTION: 'no_restriction', LAX: 'lax', STRICT: 'strict', UNSPECIFIED: 'unspecified' },
    };

    c.offscreen = {
      createDocument: api(function (d) { return need().offscreen(id, d && d.url); }),
      closeDocument: api(function () { return need().offscreen(id, null); }),
      hasDocument: api(function () { return H() ? H().hasOffscreen(id) : false; }),
      Reason: new Proxy({}, { get: function (t, p) { return p; } }),
    };

    // Unknown namespaces (webRequest, proxy, ...) become harmless stubs.
    // Except Firefox-only ones: extensions check whether those exist and use their own
    // fallback when they don't (uBlock Origin's built-in public suffix list, for one).
    var FIREFOX_ONLY = { publicSuffix: 1, dns: 1, sidebarAction: 1, pkcs11: 1, captivePortal: 1 };
    var chromeObj = new Proxy(c, {
      get: function (t, p) {
        if (p in t) return t[p];
        if (typeof p !== 'string' || p === 'then' || p === 'toJSON' || FIREFOX_ONLY[p]) return undefined;
        t[p] = stub();
        return t[p];
      },
    });
    made[key] = chromeObj;
    return chromeObj;
  }

  // For extension pages (background, pop-up, options): make `chrome` and `browser` theirs.
  function install(id, ctx) {
    var c = make(id, ctx);
    try { Object.defineProperty(window, 'chrome', { value: c, configurable: true, writable: true }); } catch (e) { window.chrome = c; }
    try { Object.defineProperty(window, 'browser', { value: c, configurable: true, writable: true }); } catch (e) {}
    if (ctx === 'popup' && H()) window.close = function () { H().closePopup(id); };
    // getUserMedia({ audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId } } })
    // is how extensions turn a tabCapture stream ID into audio.
    if (H() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      var gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = function (cons) {
        var m = cons && ((cons.audio && cons.audio.mandatory) || (cons.video && cons.video.mandatory));
        if (m && m.chromeMediaSource === 'tab') {
          return Promise.resolve().then(function () { return H().tabCaptureStream(m.chromeMediaSourceId); });
        }
        return gum(cons);
      };
    }
    if (ctx === 'background') {
      // Service-worker style globals that background scripts use.
      var base = location.origin + '/__pd/ext/' + id + '/files/';
      window.importScripts = function () {
        Array.prototype.forEach.call(arguments, function (u) {
          var url = new URL(u, base).href;
          var x = new XMLHttpRequest();
          x.open('GET', url, false);
          x.send();
          (0, eval)(x.responseText + '\n//# sourceURL=' + url);
        });
      };
      window.skipWaiting = function () { return Promise.resolve(); };
      window.clients = { matchAll: function () { return Promise.resolve([]); }, claim: function () { return Promise.resolve(); }, get: function () { return Promise.resolve(); } };
      window.registration = { scope: base, active: null, showNotification: function (t, o) { if (H()) H().notify(id, t, o && o.body); return Promise.resolve(); } };
    }
  }

  window.__pdExtRuntime = { make: make, install: install };
})();
