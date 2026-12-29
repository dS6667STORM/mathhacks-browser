// The browser page hooks. Injected at the top of every proxied HTML page.
//
// The page's JavaScript is NOT rewritten (that's what makes other proxies slow).
// Instead:
//  1. The address is switched to the site's real path (e.g. /nodejs/node), so
//     the site's own routing code sees what it expects in location.pathname.
//  2. An injected <base> tag keeps relative URLs pointing into the proxy.
//  3. Network APIs (fetch, XHR, WebSocket...) and URL setters are wrapped so
//     absolute and root-relative URLs go through the proxy too.
(function () {
  'use strict';
  if (window.__pdHooked) return;
  Object.defineProperty(window, '__pdHooked', { value: true });

  var ORIGIN = location.origin;
  var SKIP = /^(?:javascript|data|blob|about|mailto|tel|sms):/i;
  var OURS = /^\/(?:p|__pd)\//;
  // Extra local ports that serve this page's files (fast mode). They're part of the browser too.
  var SHARDS = {};
  var SHARD_LIST = []; // in the server's order, so a file gets the same port as the server picks
  // Without access codes, the extra ports also serve requests that carry no cookies.
  var SHARDS_OPEN = false;
  try { SHARDS_OPEN = document.currentScript.getAttribute('data-shards-open') === '1'; } catch (e) {}
  try {
    ((document.currentScript && document.currentScript.getAttribute('data-shards')) || '').split(' ').forEach(function (o) {
      if (o) { SHARDS[o] = true; SHARD_LIST.push(o); }
    });
  } catch (e) {}
  var SHARD_HOSTS = {}; // "localhost:8081": true
  SHARD_LIST.forEach(function (o) { SHARD_HOSTS[o.replace(/^https?:\/\//, '')] = true; });
  // The same port the server's sharder (server.js) gives this proxied path.
  function shardPath(p) {
    if (!SHARD_LIST.length || typeof p !== 'string' || p.indexOf('/p/') !== 0) return p;
    var key = p.split('#')[0];
    var h = 2166136261;
    for (var i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return SHARD_LIST[(h >>> 0) % SHARD_LIST.length] + p;
  }
  // A file on an extra port, moved back to the page's own port.
  function unshard(v) {
    var s = String(v), m = /^(https?:\/\/[^\/]+)(\/p\/.*)$/.exec(s);
    return m && SHARDS[m[1]] ? m[2] : v;
  }

  function fromProxy(path) {
    var m = /^\/p\/(https?)\/([^\/?#]+)(.*)$/.exec(path);
    if (!m) return null;
    var rest = m[3];
    if (rest.charAt(0) !== '/') rest = '/' + rest;
    try { return new URL(m[1] + '://' + m[2] + rest); } catch (e) { return null; }
  }

  // Opened through an end-to-end encrypted address: don't tell the server about links.
  var VIA_E2E = /^\/p\/e\//.test(location.pathname);
  var baseEl = document.getElementById('__pd_base');
  var start = fromProxy(location.pathname + location.search + location.hash);
  // The server put the real page address in the injected <base>. Use it when the
  // page was opened from an end-to-end encrypted address (/p/e/...), or when
  // HTTPS-Only Mode loaded the https:// version of an http:// address.
  var fromBase = baseEl && fromProxy(baseEl.getAttribute('href') || '');
  if (fromBase && (!start
    ? /^\/p\/e\//.test(location.pathname)
    : start.protocol === 'http:' && fromBase.protocol === 'https:' && start.hostname === fromBase.hostname)) {
    fromBase.hash = location.hash;
    start = fromBase;
  }
  if (!start) return;
  // Back/Forward in the tab UI adds a one-time marker (the server replays its copy of
  // the page); take it out of the address before the page's own scripts can see it.
  var histMark = /([?&])__pd_hist=1(&|$)/.exec(start.search);
  if (histMark) {
    start.search = start.search.slice(0, histMark.index) + (histMark[2] ? histMark[1] : '') +
      start.search.slice(histMark.index + histMark[0].length);
  }
  // The address this document was loaded from (later replaceState calls don't change
  // it): the tab UI asks for it again on Back/Forward, which the server can replay.
  window.__pdDocUrl = start.href.split('#')[0];
  window.__pdDocId = Math.random().toString(36).slice(2) + Date.now().toString(36); // tells documents apart
  var SITE = start.origin;                 // e.g. https://github.com
  var HOST = start.hostname;
  var PREFIX = '/p/' + start.protocol.slice(0, -1) + '/' + start.host;
  var pageBase = false;

  function guard(fn) { try { fn(); } catch (e) {} }

  // The real URL of this page, as the site sees it.
  function realHref() { return SITE + location.pathname + location.search + location.hash; }
  window.__pdRealUrl = realHref;

  function syncBase() {
    if (baseEl && !pageBase) baseEl.setAttribute('href', PREFIX + location.pathname + location.search);
  }
  // Called (via an inline script) when the page has its own <base href>.
  window.__pdSetBase = function (proxied) {
    pageBase = true;
    if (baseEl) baseEl.setAttribute('href', proxied);
  };

  function toProxy(u) { return '/p/' + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search + u.hash; }

  // An https site would never load http:// resources (the browser upgrades or
  // blocks them). Sites sometimes build http:// URLs from location.protocol,
  // which is http when the browser runs locally, so upgrade those.
  var UPGRADE = start.protocol === 'https:';

  function proxify(value, subresource) {
    if (value == null) return value;
    var s = String(value).trim();
    if (!s || s.charAt(0) === '#' || SKIP.test(s)) return value;
    var u;
    try { u = new URL(s, document.baseURI); } catch (e) { return value; }
    if (u.origin === ORIGIN) {
      if (OURS.test(u.pathname)) return value;
      return PREFIX + u.pathname + u.search + u.hash;
    }
    // The browser's own address under the other scheme, or one of its extra ports. A file URL
    // there: the same path on the main port (workers and fetches must be same-origin).
    // Anything else was built by a script from location or from its own script's address
    // on an extra port (Twitch's bot check does): it means this page's site, never a site
    // called "localhost:8081".
    if ((u.protocol === 'http:' || u.protocol === 'https:') && (u.host === location.host || SHARD_HOSTS[u.host])) {
      return (OURS.test(u.pathname) ? '' : PREFIX) + u.pathname + u.search + u.hash;
    }
    if (u.protocol === 'http:' && subresource && UPGRADE) u.protocol = 'https:';
    if (u.protocol === 'http:' || u.protocol === 'https:') return toProxy(u);
    return value;
  }
  function sub(value) { return proxify(value, true); }

  // For history.pushState: keep the address bar showing the real path.
  function toLocal(value) {
    var u;
    try { u = new URL(String(value), location.href); } catch (e) { return value; }
    if (u.origin === ORIGIN) {
      if (u.pathname.indexOf(PREFIX + '/') === 0) return u.pathname.slice(PREFIX.length) + u.search + u.hash;
      return value;
    }
    if (u.origin === SITE) return u.pathname + u.search + u.hash;
    return value;
  }

  function wsProxify(value) {
    var u;
    try { u = new URL(String(value), document.baseURI); } catch (e) { return value; }
    if (u.host === location.host || SHARDS[u.origin]) {
      if (OURS.test(u.pathname)) return value;
      u = new URL(u.pathname + u.search, SITE);
    }
    var secure = u.protocol === 'wss:' || u.protocol === 'https:' || UPGRADE;
    // Browsers send no Referer with a WebSocket, so tell the server which site opened
    // it: the server sends that as the Origin (Discord's gateways refuse any other)
    // and removes this one-time marker before connecting.
    var search = u.search + (u.search ? '&' : '?') + '__pd_origin=' + encodeURIComponent(SITE);
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host +
      '/p/' + (secure ? 'https' : 'http') + '/' + u.host + u.pathname + search;
  }

  function realFromAny(href) {
    try {
      var abs = new URL(proxify(href), location.href);
      var r = fromProxy(abs.pathname + abs.search + abs.hash);
      return r && r.href;
    } catch (e) { return null; }
  }

  // ----- switch the address to the real path -----
  guard(function () {
    history.replaceState(history.state, '', start.pathname + start.search + start.hash);
  });

  // ----- talk to the the browser tab UI (if we're inside it) -----
  // (Scripts that redirect the whole window, like parent.location = ..., are
  // caught by the tab UI and loaded inside the tab instead.)
  var UI = null;
  try { if (window.parent !== window && typeof window.parent.__pdFrameEvent === 'function') UI = window.parent; } catch (e) {}

  function notify(type, data) {
    try { if (UI) UI.__pdFrameEvent(window, type, data || {}); } catch (e) {}
  }
  function openTab(href) {
    try {
      if (window.top !== window && typeof window.top.__pdOpenTab === 'function') {
        var real = realFromAny(href);
        if (real) { window.top.__pdOpenTab(real); return true; }
      }
    } catch (e) {}
    return false;
  }

  // ----- privacy settings from the browser (cookies the tab UI sets) -----
  // Read before the cookie hooks below hide the browser's own cookies from the page.
  var RAW_COOKIE = '';
  guard(function () { RAW_COOKIE = document.cookie; });

  // "Tell websites not to sell or share my data": Global Privacy Control. The server
  // sends the Sec-GPC header; this is the same signal for the page's scripts.
  if (/(?:^|; )__pd_gpc=1(?:;|$)/.test(RAW_COOKIE)) guard(function () {
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: function () { return true; }, configurable: true });
  });

  // "Override CPU performance tier" (Settings > Performance): what the page is told
  // about this device's processor cores and memory.
  var cpuTier = /(?:^|; )__pd_cpu=([1-4])(?:;|$)/.exec(RAW_COOKIE);
  if (cpuTier) guard(function () {
    var t = +cpuTier[1];
    var cores = [0, 2, 4, 8, 16][t], memory = [0, 2, 4, 8, 8][t];
    Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: function () { return cores; }, configurable: true });
    if ('deviceMemory' in Navigator.prototype) {
      Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: function () { return memory; }, configurable: true });
    }
  });

  // ----- Background tab throttling  -----
  // Tabs are frames of one page, so the browser never slows down the ones you aren't
  // looking at the way it slows real background tabs: a busy site in a tab you left keeps
  // using the CPU. While the browser marks this page's tab as in the background
  // (window.__pdBg on the tab's frame, or on a frame this one is inside), its timers run
  // at most once a second, like Chrome's background tabs. Tabs playing sound aren't marked.
  if (/(?:^|; )__pd_bgthrottle=1(?:;|$)/.test(RAW_COOKIE)) guard(function () {
    var MIN = 1000;
    var bgUntil = 0, bgVal = false;
    function inBg() {
      var now = Date.now();
      if (now < bgUntil) return bgVal; // looked up at most every 250 ms
      bgUntil = now + 250;
      bgVal = false;
      try {
        for (var w = window; ; w = w.parent) {
          if (w.__pdBg) { bgVal = true; break; }
          if (w === w.parent || !w.parent.__pdHooked) break;
        }
      } catch (e) {}
      return bgVal;
    }
    var nativeTimeout = window.setTimeout, nativeInterval = window.setInterval;
    window.setTimeout = function (fn, delay) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof fn === 'function' && !(+delay >= MIN) && inBg()) args[1] = MIN;
      return nativeTimeout.apply(window, args);
    };
    window.setInterval = function (fn, delay) {
      if (typeof fn !== 'function' || +delay >= MIN) return nativeInterval.apply(window, arguments);
      var extra = Array.prototype.slice.call(arguments, 2), last = 0;
      return nativeInterval.call(window, function () {
        if (inBg()) {
          var now = Date.now();
          if (now - last < MIN) return; // skip runs until a second has passed
          last = now;
        }
        return fn.apply(this, extra);
      }, delay);
    };
  });

  // ----- No WebRTC address leaks -----
  // The proxy hides your address from sites, but WebRTC (calls, some games,
  // and trackers that misuse it) connects straight from this device and can tell the site
  // your real address. So WebRTC only uses relay (TURN) servers, which never show your
  // address. Calls still work on sites that have relay servers (most do); direct
  // peer-to-peer connections without one don't. On unless Settings > Privacy and security
  // > "Hide my IP address from WebRTC" is off (__pd_rtc=0).
  if (!/(?:^|; )__pd_rtc=0(?:;|$)/.test(RAW_COOKIE)) guard(function () {
    ['RTCPeerConnection', 'webkitRTCPeerConnection'].forEach(function (name) {
      var Orig = window[name];
      if (!Orig || Orig.__pdRelay) return;
      var relayOnly = function (config) {
        var c = Object.assign({}, config || {});
        c.iceTransportPolicy = 'relay';
        return c;
      };
      var Wrapped = new Proxy(Orig, {
        construct: function (T, args) {
          args = Array.prototype.slice.call(args);
          args[0] = relayOnly(args[0]);
          return Reflect.construct(T, args);
        },
        get: function (T, k) { return k === '__pdRelay' ? true : T[k]; }
      });
      var setConfiguration = Orig.prototype.setConfiguration;
      if (setConfiguration) Orig.prototype.setConfiguration = function (config) { return setConfiguration.call(this, relayOnly(config)); };
      window[name] = Wrapped;
    });
  });


  // ----- Password manager -----
  // Finds sign-in fields, tells the browser UI where they are (it shows the saved
  // logins from the password vault, which lives on a separate origin), fills in the
  // login you pick, and reports a sign-in so the UI can offer to save it. This script
  // never sees any saved password except the one you choose to fill in here.
  guard(function () {
    var PW = null;
    try { if (window.top !== window && typeof window.top.__pdPw === 'function') PW = window.top; } catch (e) {}
    if (!PW) return;
    // The real value setter, taken before the page's own scripts can replace it.
    var valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    var TEXTLIKE = /^(?:text|email|tel|)$/i;
    var USERNAME_HINT = /user|login|email|e-mail|account|identifier|phone|uname|signin/i;
    var current = null; // { el, user, pws } for the field you're in

    function tell(type, data) { try { PW.__pdPw(window, type, data || {}); } catch (e) {} }
    function shown(el) { return !!el && !el.disabled && !el.readOnly && el.getClientRects().length > 0; }
    function isPw(el) { return el && el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'password'; }
    function looksLikeUsername(el) {
      if (!el || el.tagName !== 'INPUT' || !TEXTLIKE.test(el.getAttribute('type') || '')) return false;
      var ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (/\b(?:username|email)\b/.test(ac)) return true;
      if ((el.type || '').toLowerCase() === 'email') return true;
      return USERNAME_HINT.test((el.name || '') + ' ' + (el.id || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.placeholder || ''));
    }
    // The sign-in fields around an input: its password field(s) and the username field
    // (the last text field before the first password field). Null if it isn't one.
    function fieldsFor(el) {
      var scope = el.form || (el.closest && el.closest('form')) || document;
      var inputs = [].slice.call(scope.querySelectorAll('input')).filter(shown);
      var pws = inputs.filter(isPw);
      var user = null;
      if (pws.length) {
        for (var i = 0; i < inputs.length && inputs[i] !== pws[0]; i++) {
          if (TEXTLIKE.test(inputs[i].getAttribute('type') || '')) user = inputs[i];
        }
        if (!isPw(el) && el !== user) return null; // some other field in the form
      } else {
        // A "username first" step (the password comes on the next page).
        if (!looksLikeUsername(el) || scope === document && !el.closest('form')) return null;
        user = el;
      }
      return { el: el, user: user, pws: pws };
    }
    function kindOf(f) {
      if (!isPw(f.el)) return 'username';
      var ac = (f.el.getAttribute('autocomplete') || '').toLowerCase();
      if (ac.indexOf('new-password') !== -1) return 'new-password';
      if (ac.indexOf('current-password') !== -1) return 'password';
      // A second password box (confirm) means signing up or changing a password.
      return f.pws.length >= 2 ? 'new-password' : 'password';
    }
    // Where the field is, relative to this tab's page (adding up any frames it's inside).
    function rectOf(el) {
      var r = el.getBoundingClientRect();
      var x = r.left, y = r.top, w = window;
      try {
        while (w.parent !== w.top && w.frameElement) {
          var fr = w.frameElement.getBoundingClientRect();
          x += fr.left + w.frameElement.clientLeft;
          y += fr.top + w.frameElement.clientTop;
          w = w.parent;
        }
      } catch (e) {}
      return { x: x, y: y, w: r.width, h: r.height };
    }
    var filling = false; // our own focus changes while filling in don't reopen the list
    function report(el) {
      if (filling) return;
      var f = fieldsFor(el);
      if (!f) return;
      current = f;
      tell('focus', { kind: kindOf(f), rect: rectOf(el), origin: SITE });
    }
    document.addEventListener('focusin', function (e) {
      var el = e.target;
      if (el && el.tagName === 'INPUT') report(el);
    }, true);
    // Clicking a field you're already in brings the list back (after Escape, say).
    document.addEventListener('mousedown', function (e) {
      var el = e.target;
      if (el && el.tagName === 'INPUT' && el === document.activeElement) report(el);
    }, true);
    document.addEventListener('focusout', function (e) {
      if (!filling && current && e.target === current.el) tell('blur');
    }, true);
    document.addEventListener('keydown', function (e) {
      if (!current || e.target !== current.el) return;
      if (e.key === 'ArrowDown' || e.key === 'Escape') tell('key', { key: e.key });
      if (e.key === 'Enter') capture(current.el);
    }, true);
    var scrollTimer = 0;
    addEventListener('scroll', function () {
      if (!current) return;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () { tell('hide'); }, 0);
    }, { capture: true, passive: true });

    function setValue(el, v) {
      if (!el) return;
      try { el.focus({ preventScroll: true }); } catch (e) {}
      valueDesc.set.call(el, v);
      // Pages built with React, Vue etc. only notice typed-in values through these events.
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    // Called by the UI with the login you picked in the vault's list.
    window.__pdPwFill = function (username, password, generated) {
      var f = current;
      if (!f || !f.el.isConnected) return false;
      filling = true;
      try { fillIn(f, username, password, generated); } finally { filling = false; }
      return true;
    };
    function fillIn(f, username, password, generated) {
      if (generated) {
        // A suggested password goes in the new password box and its confirmation.
        var targets = f.pws.filter(function (p) { return /new-password/i.test(p.getAttribute('autocomplete') || ''); });
        if (!targets.length) targets = f.pws.length === 3 ? f.pws.slice(1) : f.pws;
        targets.forEach(function (p) { setValue(p, password); });
      } else {
        if (f.user && typeof username === 'string') setValue(f.user, username);
        if (f.pws.length && typeof password === 'string') setValue(isPw(f.el) ? f.el : f.pws[0], password);
      }
      try { f.el.focus({ preventScroll: true }); } catch (e) {}
    }

    // ----- noticing a sign-in -----
    function capture(fromEl) {
      var f = fieldsFor(fromEl) || (current && current.el.isConnected ? current : null);
      if (!f) {
        // A sign-in button outside the form's fields: use the fields of its form.
        var form = fromEl && fromEl.closest && fromEl.closest('form');
        var pw = form && [].slice.call(form.querySelectorAll('input')).filter(function (i) { return isPw(i) && shown(i); })[0];
        f = pw ? fieldsFor(pw) : null;
      }
      if (!f) return;
      var filled = f.pws.filter(function (p) { return p.value; });
      if (!filled.length) {
        // Username-only step: remember the username for the password step.
        if (f.user && f.user.value && !f.pws.length) tell('username', { origin: SITE, username: f.user.value });
        return;
      }
      // Changing a password (current, new, confirm): save the new one.
      var password = f.pws.length === 3 ? f.pws[1].value || filled[0].value : filled[0].value;
      // Only offer to save once the sign-in goes through: the page moves on, or the form
      // goes away. Clicking "show password" or a sign-in that's refused leaves it there.
      pending = { field: filled[0], data: { origin: SITE, username: f.user ? f.user.value : '', password: password } };
      clearTimeout(pendingTimer);
      var tries = 0;
      (function check() {
        if (!pending) return;
        if (!pending.field.isConnected || !shown(pending.field)) return flush();
        if (++tries < 8) pendingTimer = setTimeout(check, 500);
        else pending = null; // still on the sign-in form after 4 s: it didn't work
      })();
    }
    var pending = null, pendingTimer = 0;
    function flush() {
      if (!pending) return;
      var p = pending;
      pending = null;
      clearTimeout(pendingTimer);
      tell('submit', p.data);
    }
    addEventListener('pagehide', flush);
    document.addEventListener('submit', function (e) {
      var form = e.target;
      var first = form && [].slice.call(form.querySelectorAll('input')).filter(function (i) { return shown(i) && (isPw(i) || looksLikeUsername(i)); })[0];
      if (first) capture(first);
    }, true);
    // Sites that sign in with JavaScript instead of submitting the form.
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('button, input[type="submit"], input[type="button"], [role="button"]');
      if (!b) return;
      var form = b.closest('form');
      if (form) { capture(b); return; }
      if (current && current.el.isConnected && (current.pws.length || current.user)) capture(current.el);
    }, true);
  });

  // A link you point at (or press) to another site:
  //  - "Preload pages" on (Settings > Performance): the page starts loading on the server.
  //  - otherwise: the server opens a connection to that site (DNS + TCP + TLS, nothing
  //    is sent), so the click skips ~150 ms of setup. Like Chrome's own preconnect.
  var PRELOAD = /(?:^|; )__pd_preload=1(?:;|$)/.test(RAW_COOKIE);
  if (!VIA_E2E) guard(function () {
    var ui = null;
    try { if (PRELOAD && typeof window.top.__pdPreload === 'function') ui = window.top; } catch (e) {}
    var timer = null, last = '', lastOrigin = '';
    function realOf(a) {
      if (!a || a.hasAttribute('download')) return null;
      var href = a.href;
      if (typeof href !== 'string' || !/^https?:/i.test(href)) return null;
      var p = proxify(href);
      if (typeof p !== 'string') return null;
      if (p.indexOf(ORIGIN) === 0) p = p.slice(ORIGIN.length);
      var u = fromProxy(p);
      if (!u) return null;
      u.hash = '';
      if (u.href === realHref().split('#')[0]) return null; // a link to this same page
      return u.href;
    }
    function send(a) {
      var real = realOf(a);
      if (!real || real === last) return;
      last = real;
      if (!PRELOAD) {
        var origin = real.replace(/^(https:\/\/[^\/?#]+).*$/, '$1');
        if (origin === real || origin === SITE || origin === lastOrigin) return; // http, or this site (already connected)
        lastOrigin = origin;
        try { fetch('/__pd/preconnect', { method: 'POST', body: origin + '/', keepalive: true }).catch(function () {}); } catch (e) {}
        return;
      }
      if (ui) { ui.__pdPreload(real); return; }
      try { fetch('/__pd/preload', { method: 'POST', body: real, keepalive: true }).catch(function () {}); } catch (e) {}
    }
    var linkOf = function (e) { return e.target && e.target.closest ? e.target.closest('a[href]') : null; };
    document.addEventListener('mouseover', function (e) {
      var a = linkOf(e);
      clearTimeout(timer);
      if (a) timer = setTimeout(function () { send(a); }, 65);
    }, { passive: true, capture: true });
    document.addEventListener('mouseout', function () { clearTimeout(timer); }, { passive: true, capture: true });
    var now = function (e) { send(linkOf(e)); };
    document.addEventListener('touchstart', now, { passive: true, capture: true });
    document.addEventListener('mousedown', now, { passive: true, capture: true });
  });

  function wrapCtor(name, mapUrl) {
    var Orig = window[name];
    if (!Orig) return;
    window[name] = new Proxy(Orig, {
      construct: function (T, args) {
        if (args.length) args[0] = mapUrl(args[0]);
        return Reflect.construct(T, args);
      }
    });
  }

  // ----- YouTube video ads -----
  // Video ads come from YouTube's own servers, so blocking addresses can't stop them.
  // Like uBlock Origin, remove the ad entries from the player data before the player reads it.
  var ADBLOCK = !!(document.currentScript && document.currentScript.getAttribute('data-ab') === '1');
  if (ADBLOCK && /(?:^|; )__pd_ytab=1(?:;|$)/.test(RAW_COOKIE) && /(^|\.)youtube\.com$/.test(HOST)) {
    guard(function () {
      var KEYS = ['adPlacements', 'adSlots', 'playerAds'];
      var prune = function (o) {
        if (!o || typeof o !== 'object') return o;
        var n = 0;
        [o, o.playerResponse].forEach(function (t) {
          if (!t || typeof t !== 'object') return;
          KEYS.forEach(function (k) {
            if (t[k] === undefined) return;
            if (k === 'adPlacements' && Array.isArray(t[k])) n += t[k].length;
            else if (!n) n = 1;
            delete t[k];
          });
        });
        if (n) notify('adblock', { n: n, domain: 'YouTube video ads' });
        return o;
      };
      var oParse = JSON.parse;
      JSON.parse = function () { return prune(oParse.apply(this, arguments)); };
      var oJson = Response.prototype.json;
      Response.prototype.json = function () { return oJson.call(this).then(prune); };
      // The first video's data arrives in an inline <script> as a global variable.
      var initial;
      Object.defineProperty(window, 'ytInitialPlayerResponse', {
        configurable: true,
        get: function () { return initial; },
        set: function (v) { initial = prune(v); }
      });
    });
  }

  // ----- network APIs -----
  guard(function () {
    var oFetch = window.fetch;
    var isStream = function (b) { return typeof ReadableStream !== 'undefined' && b instanceof ReadableStream; };

    window.fetch = function (input, init) {
      var self = this;
      try {
        if (input instanceof Request) {
          var p = sub(input.url);
          if (p !== input.url) {
            // Request bodies are streams. Chrome only allows streaming uploads over
            // HTTP/2, so collect the body first (YouTube's video requests need this).
            if (input.body && !(init && 'body' in init)) {
              var req = input;
              return req.clone().arrayBuffer().then(function (buf) {
                var copy = new Request(p, {
                  method: req.method, headers: req.headers, body: buf,
                  credentials: req.credentials, mode: req.mode === 'navigate' ? 'same-origin' : req.mode,
                  cache: req.cache, redirect: req.redirect, referrerPolicy: req.referrerPolicy,
                  integrity: req.integrity, keepalive: req.keepalive && buf.byteLength < 65536, signal: req.signal
                });
                return oFetch.call(self, copy, init);
              });
            }
            input = new Request(p, input);
          }
        } else {
          input = sub(input);
        }
        if (init && isStream(init.body)) {
          var opts = Object.assign({}, init);
          delete opts.duplex;
          return new Response(init.body).arrayBuffer().then(function (buf) {
            opts.body = buf;
            return oFetch.call(self, input, opts);
          });
        }
      } catch (e) {}
      return oFetch.call(this, input, init);
    };
  });

  guard(function () {
    var oOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      args[1] = sub(url);
      return oOpen.apply(this, args);
    };
  });

  guard(function () {
    var oBeacon = navigator.sendBeacon;
    if (oBeacon) navigator.sendBeacon = function (url, data) { return oBeacon.call(navigator, sub(url), data); };
  });

  wrapCtor('WebSocket', wsProxify);
  wrapCtor('EventSource', sub);

  // ----- web workers -----
  // Inside a worker, its own fetch, WebSocket, importScripts... need the same hooks as
  // this page (proxy/worker-hooks.js; the server puts that file's code here). A worker
  // loaded from an address gets them from the server, at the start of its script. One a
  // page builds from a blob: or data: address never comes from the server, so it's
  // rebuilt here with the hooks in front (data: ones become blob: ones, so they run on
  // this origin, as the browser's hooks need). The same address always gives the same
  // rebuilt one, so a SharedWorker started twice is still one worker.
  var WORKER_HOOKS = "__PD_WORKER_HOOKS__";
  var USE_STRICT_RE = /^(?:﻿)?(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(['"])use strict\1[ \t]*;?/;
  var builtWorkers = new Map();
  function workerUrl(url) {
    var s = String(url);
    if (!/^(?:blob|data):/i.test(s)) return sub(url);
    if (WORKER_HOOKS.indexOf('__pdWorkerHooks') === -1) return url; // client.js not served by the browser
    if (builtWorkers.has(s)) return builtWorkers.get(s);
    var code;
    try {
      var x = new XMLHttpRequest();
      x.open('GET', s, false);
      x.send();
      code = x.responseText;
    } catch (e) { return url; }
    var m = USE_STRICT_RE.exec(code);
    var at = m ? m[0].length : 0;
    var prelude = ';' + WORKER_HOOKS + '(' + JSON.stringify(realHref()) + ');';
    var out = URL.createObjectURL(new Blob([code.slice(0, at) + prelude + code.slice(at)], { type: 'text/javascript' }));
    builtWorkers.set(s, out);
    return out;
  }
  wrapCtor('Worker', workerUrl);
  wrapCtor('SharedWorker', workerUrl);
  // Worklets (audio processors, CSS paint) load a module from an address.
  guard(function () {
    var W = window.Worklet && Worklet.prototype;
    var oAdd = W && W.addModule;
    if (oAdd) W.addModule = function (url, opts) { return oAdd.call(this, sub(url), opts); };
  });

  guard(function () {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function () { return Promise.reject(new Error('Service workers are disabled in the browser')); };
    }
  });

  // ----- HTML and CSS that scripts add as text -----
  // The server rewrites the page's own HTML and stylesheets. HTML a script adds later
  // (innerHTML, insertAdjacentHTML, document.write...) and CSS it adds (style.cssText,
  // insertRule...) get the same treatment here, so absolute addresses in them
  // ("https://cdn.example/x.png") load through the browser instead of straight from the site.
  var ENT = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' };
  function unescapeAttr(s) {
    if (s.indexOf('&') === -1) return s;
    return s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|amp|quot|apos|lt|gt);/gi, function (m, dec, hex) {
      if (dec === undefined && hex === undefined) return ENT[m.toLowerCase()];
      var cp = dec !== undefined ? Number(dec) : parseInt(hex, 16);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    });
  }
  function escapeAttrValue(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }

  var CSS_URL_RE = /url\(\s*(["']?)([^"')]*?)\1\s*\)/gi;
  function cssUrls(css) {
    if (typeof css !== 'string' || css.indexOf('url(') === -1) return css;
    return css.replace(CSS_URL_RE, function (m, q, u) {
      var p = sub(u);
      return p === u ? m : 'url("' + p + '")';
    });
  }
  function isWsChar(c) { return c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f'; }
  function srcsetUrls(v) {
    if (typeof v !== 'string') return v;
    var out = [], i = 0, n = v.length;
    while (i < n) {
      while (i < n && (v.charAt(i) === ',' || isWsChar(v.charAt(i)))) i++;
      if (i >= n) break;
      var start = i;
      while (i < n && !isWsChar(v.charAt(i))) i++;
      var url = v.slice(start, i), desc = '';
      if (url.charAt(url.length - 1) === ',') url = url.replace(/,+$/, '');
      else {
        var d = i;
        while (i < n && v.charAt(i) !== ',') i++;
        desc = v.slice(d, i).trim();
        i++;
      }
      var p = sub(url);
      out.push(desc ? p + ' ' + desc : p);
    }
    return out.join(', ');
  }

  var HTML_TAG_RE = /<([a-zA-Z][^\s\/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  var HTML_ATTR_RE = /([^\s"'>\/=]+)(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>"'`=<]+))/g;
  var HTML_MAYBE = /(?:src|href|action|poster|data|background|srcset|srcdoc|style)\s*=|<style/i;
  var HTML_URL_ATTRS = { src: 1, href: 1, action: 1, formaction: 1, poster: 1, background: 1, 'xlink:href': 1 };
  var HTML_NAV_TAGS = { a: 1, area: 1, form: 1, iframe: 1, frame: 1, base: 1 };
  function rewriteHtml(html) {
    if (typeof html !== 'string' || html.indexOf('<') === -1 || !HTML_MAYBE.test(html)) return html;
    try {
      html = html.replace(HTML_TAG_RE, function (tag, name, attrs) {
        if (!attrs) return tag;
        var tagName = name.toLowerCase(), changed = false;
        var out = attrs.replace(HTML_ATTR_RE, function (full, an, eq, dq, sq, uq) {
          var a = an.toLowerCase();
          var v = unescapeAttr(dq !== undefined ? dq : sq !== undefined ? sq : uq), r = v;
          if (HTML_URL_ATTRS[a] || (a === 'data' && tagName === 'object')) {
            r = proxify(v, !HTML_NAV_TAGS[tagName] && a !== 'action' && a !== 'formaction');
          } else if (a === 'srcset' || a === 'imagesrcset') r = srcsetUrls(v);
          else if (a === 'style') r = cssUrls(v);
          else if (a === 'srcdoc' && tagName === 'iframe') r = rewriteHtml(v);
          else if (a === 'integrity') { changed = true; return ''; }
          if (r === v) return full;
          changed = true;
          return an + '="' + escapeAttrValue(r) + '"';
        });
        return changed ? '<' + name + out + '>' : tag;
      });
      if (/<style/i.test(html)) {
        html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style)/gi, function (m, open, css, close) { return open + cssUrls(css) + close; });
      }
    } catch (e) {}
    return html;
  }

  guard(function () {
    function hookSetter(C, prop, fix) {
      var d = C && C.prototype && Object.getOwnPropertyDescriptor(C.prototype, prop);
      if (!d || !d.set) return;
      Object.defineProperty(C.prototype, prop, {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (v) { d.set.call(this, fix.call(this, v)); }
      });
    }
    function hookMethod(obj, name, argIndex, fix) {
      var o = obj && obj[name];
      if (typeof o !== 'function') return;
      obj[name] = function () {
        var args = Array.prototype.slice.call(arguments);
        if (args.length > argIndex) args[argIndex] = fix.call(this, args[argIndex], args);
        return o.apply(this, args);
      };
    }
    // A <style>'s text is CSS, not HTML.
    var htmlFor = function (v) { return this instanceof HTMLStyleElement ? cssUrls(v) : rewriteHtml(v); };
    hookSetter(window.Element, 'innerHTML', htmlFor);
    hookSetter(window.Element, 'outerHTML', rewriteHtml);
    hookSetter(window.ShadowRoot, 'innerHTML', rewriteHtml);
    hookSetter(window.HTMLIFrameElement, 'srcdoc', rewriteHtml);
    hookMethod(window.Element && Element.prototype, 'insertAdjacentHTML', 1, rewriteHtml);
    hookMethod(window.Element && Element.prototype, 'setHTMLUnsafe', 0, rewriteHtml);
    hookMethod(window.ShadowRoot && ShadowRoot.prototype, 'setHTMLUnsafe', 0, rewriteHtml);
    hookMethod(window.Range && Range.prototype, 'createContextualFragment', 0, rewriteHtml);
    hookMethod(window.DOMParser && DOMParser.prototype, 'parseFromString', 0, function (v, args) {
      return String(args[1]).toLowerCase() === 'text/html' ? rewriteHtml(v) : v;
    });
    ['write', 'writeln'].forEach(function (m) {
      var o = Document.prototype[m];
      if (typeof o !== 'function') return;
      Document.prototype[m] = function () {
        return o.apply(this, Array.prototype.map.call(arguments, rewriteHtml));
      };
    });
    // <style> text set directly (CSS-in-JS libraries).
    hookSetter(window.Node, 'textContent', function (v) { return this instanceof HTMLStyleElement ? cssUrls(v) : v; });
    // ...or added as a text node (MediaWiki's loader, among others).
    var styleText = function (parent, node) {
      if (parent instanceof HTMLStyleElement && node && node.nodeType === 3 && node.data.indexOf('url(') !== -1) {
        var fixed = cssUrls(node.data);
        if (fixed !== node.data) node.data = fixed;
      }
    };
    ['appendChild', 'insertBefore', 'replaceChild'].forEach(function (m) {
      var o = Node.prototype[m];
      if (typeof o !== 'function') return;
      Node.prototype[m] = function (node) {
        if (this instanceof HTMLStyleElement) styleText(this, node);
        return o.apply(this, arguments);
      };
    });
    ['append', 'prepend'].forEach(function (m) {
      var o = Element.prototype[m];
      if (typeof o !== 'function') return;
      Element.prototype[m] = function () {
        if (!(this instanceof HTMLStyleElement)) return o.apply(this, arguments);
        var self = this;
        return o.apply(this, Array.prototype.map.call(arguments, function (a) {
          if (typeof a === 'string') return cssUrls(a);
          styleText(self, a);
          return a;
        }));
      };
    });
    // Stylesheets built in script.
    var SS = window.CSSStyleSheet && CSSStyleSheet.prototype;
    hookMethod(SS, 'insertRule', 0, cssUrls);
    hookMethod(SS, 'replace', 0, cssUrls);
    hookMethod(SS, 'replaceSync', 0, cssUrls);
    // Inline styles set in script. (Chrome keeps el.style.backgroundImage and the like on
    // each style object rather than a shared prototype, so there only cssText,
    // setProperty and setAttribute("style") are covered; Firefox gets all of these.)
    var styleProto = Object.getPrototypeOf(document.documentElement.style);
    hookMethod(styleProto, 'setProperty', 1, cssUrls);
    ['cssText', 'background', 'backgroundImage', 'borderImage', 'borderImageSource', 'listStyleImage', 'maskImage', 'content', 'cursor'].forEach(function (p) {
      var owner = styleProto;
      while (owner && !Object.getOwnPropertyDescriptor(owner, p)) owner = Object.getPrototypeOf(owner);
      var d = owner && Object.getOwnPropertyDescriptor(owner, p);
      if (!d || !d.set) return;
      Object.defineProperty(owner, p, {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (v) { d.set.call(this, cssUrls(v)); }
      });
    });
    // srcset set in script.
    hookSetter(window.HTMLImageElement, 'srcset', srcsetUrls);
    hookSetter(window.HTMLSourceElement, 'srcset', srcsetUrls);
    // Web fonts loaded in script: new FontFace(name, "url(...)").
    if (window.FontFace) {
      var OrigFontFace = window.FontFace;
      window.FontFace = new Proxy(OrigFontFace, {
        construct: function (T, args) {
          if (typeof args[1] === 'string') args[1] = cssUrls(args[1]);
          return Reflect.construct(T, args);
        }
      });
    }
  });
  // new Audio(url) sets its address without going through the src setter.
  wrapCtor('Audio', sub);

  // ----- elements created or changed by scripts -----
  guard(function () {
    var props = [
      ['HTMLAnchorElement', 'href'], ['HTMLAreaElement', 'href'], ['HTMLLinkElement', 'href'],
      ['HTMLImageElement', 'src'], ['HTMLScriptElement', 'src'], ['HTMLIFrameElement', 'src'],
      ['HTMLMediaElement', 'src'], ['HTMLSourceElement', 'src'], ['HTMLTrackElement', 'src'],
      ['HTMLEmbedElement', 'src'], ['HTMLObjectElement', 'data'], ['HTMLFormElement', 'action'],
      ['HTMLInputElement', 'formAction'], ['HTMLButtonElement', 'formAction'], ['HTMLVideoElement', 'poster']
    ];
    // Links, forms and frames navigate; everything else here loads a file, and an
    // https page's files are never fetched over http (the browser upgrades or
    // blocks them). Without the upgrade, "//host/x.js" would resolve against
    // The browser's own http://localhost address: DuckDuckGo's results script
    // then went to http://links.duckduckgo.com, which took ~5 s to answer.
    var NAV = { HTMLAnchorElement: 1, HTMLAreaElement: 1, HTMLIFrameElement: 1, HTMLFormElement: 1, HTMLInputElement: 1, HTMLButtonElement: 1 };
    // hCaptcha (Discord's login, and many other sites) tells its frame the page's
    // hostname, which here is the browser's own "localhost"; a site's captcha key only
    // works for the site's real hostname. Hand the frame the real one. (Its "origin"
    // stays as is: that's where the frame sends its messages.)
    function captchaFrame(v) {
      var s = String(v);
      if (s.indexOf('#') === -1 || !/hcaptcha\.com\//i.test(s)) return v;
      return s.replace(/([#&]host=)([^&]*)/, function (m, key, h) {
        var cur = decodeURIComponent(h);
        return cur === location.hostname || cur === location.host ? key + encodeURIComponent(HOST) : m;
      });
    }
    // Scripts, stylesheets and images that the page's own scripts add (webpack chunks:
    // half of Discord's ~500 files) are spread across the extra ports too, like the
    // server does for the page's HTML. Otherwise they all queue for the main port's 6
    // connections. Not files the browser fetches without cookies from another port
    // (modules, crossorigin, font/fetch preloads): with access codes on, the extra
    // ports refuse those, so they stay here.
    // Images a script creates stay here: scripts often draw them on a canvas and read the
    // pixels back, which the browser forbids for an image from another port.
    function shardable(el) {
      if (!SHARD_LIST.length) return false;
      var rel = '', as = '';
      if (el instanceof HTMLLinkElement) {
        rel = (el.getAttribute('rel') || '').toLowerCase();
        as = (el.getAttribute('as') || '').toLowerCase();
        if (!/\b(?:stylesheet|preload|icon)\b/.test(rel) || as === 'fetch' || as === 'image') return false;
      } else if (!(el instanceof HTMLScriptElement)) return false;
      // Modules never move (see keepHome in rewrite.js): one module, one address.
      if (/\bmodulepreload\b/.test(rel) || (el instanceof HTMLScriptElement && (el.getAttribute('type') || '').trim().toLowerCase() === 'module')) return false;
      if (SHARDS_OPEN) return true;
      if (el.hasAttribute('crossorigin') || as === 'font' || /\bmodulepreload\b/.test(rel)) return false;
      if (el instanceof HTMLScriptElement) return (el.getAttribute('type') || '').trim().toLowerCase() !== 'module';
      return true;
    }
    var SHARD_KIND = { HTMLScriptElement: 1, HTMLLinkElement: 1 };
    // A form's address as the page expects to see it: its real path on this origin (the
    // way location shows the real path), or the real address for another site. Pages
    // check it before sending (ChatGPT only sends a message if its form's action is
    // exactly /unauth-mweb/conversation on this origin). The attribute itself stays
    // proxied, so a plain form submission still goes through the browser, and a fetch to
    // this address is routed through it by the fetch hook.
    function pageFacing(abs) {
      if (typeof abs !== 'string' || abs.indexOf(ORIGIN + '/p/') !== 0) return abs;
      var r = fromProxy(abs.slice(ORIGIN.length));
      if (!r) return abs;
      return r.origin === SITE ? ORIGIN + r.pathname + r.search + r.hash : r.href;
    }
    var PAGE_FACING = { action: 1, formAction: 1 };
    props.forEach(function (pair) {
      var C = window[pair[0]];
      if (!C) return;
      var d = Object.getOwnPropertyDescriptor(C.prototype, pair[1]);
      if (!d || !d.set) return;
      var file = !NAV[pair[0]];
      var frame = pair[0] === 'HTMLIFrameElement';
      var shard = !!SHARD_KIND[pair[0]];
      var get = PAGE_FACING[pair[1]] && d.get ? function () { return pageFacing(d.get.call(this)); } : d.get;
      Object.defineProperty(C.prototype, pair[1], {
        configurable: true, enumerable: d.enumerable, get: get,
        set: function (v) {
          var p = proxify(frame ? captchaFrame(v) : v, file);
          if (shard && shardable(this)) p = shardPath(p);
          d.set.call(this, p);
        }
      });
    });
    // Code that makes an element fetch without cookies after giving it an address
    // (webpack sets crossOrigin when a chunk's address is on another origin), or turns
    // a script into a module: move its file back to this port.
    var oSetAttrRaw = Element.prototype.setAttribute;
    function moveHome(el) {
      var attr = el instanceof HTMLLinkElement ? 'href' : 'src';
      var cur = el.getAttribute(attr);
      if (cur && unshard(cur) !== cur) oSetAttrRaw.call(el, attr, unshard(cur));
    }
    [['HTMLScriptElement', 'crossOrigin'], ['HTMLLinkElement', 'crossOrigin'], ['HTMLImageElement', 'crossOrigin'], ['HTMLScriptElement', 'type']].forEach(function (pair) {
      var C = window[pair[0]];
      var d = C && Object.getOwnPropertyDescriptor(C.prototype, pair[1]);
      if (!d || !d.set) return;
      Object.defineProperty(C.prototype, pair[1], {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (v) { d.set.call(this, v); if (!shardable(this)) moveHome(this); }
      });
    });

    function isNavElement(el) {
      return el.localName === 'a' || el instanceof HTMLAreaElement || el instanceof HTMLIFrameElement ||
        el instanceof HTMLFormElement || el instanceof HTMLInputElement || el instanceof HTMLButtonElement ||
        (typeof HTMLFrameElement !== 'undefined' && el instanceof HTMLFrameElement);
    }
    var URL_ATTRS = { src: 1, href: 1, action: 1, formaction: 1, poster: 1 };
    var oSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      var n = String(name).toLowerCase();
      if (this === baseEl) return oSetAttr.call(this, name, value);
      if (URL_ATTRS[n] || (n === 'data' && this instanceof HTMLObjectElement)) {
        if (n === 'src' && this instanceof HTMLIFrameElement) value = captchaFrame(value);
        value = proxify(value, n !== 'action' && n !== 'formaction' && !isNavElement(this));
        if (((n === 'src' && (this instanceof HTMLScriptElement || this instanceof HTMLImageElement)) ||
            (n === 'href' && this instanceof HTMLLinkElement)) && shardable(this)) value = shardPath(value);
      } else if (n === 'integrity') return;
      else if (n === 'srcset' || n === 'imagesrcset') value = srcsetUrls(value);
      else if (n === 'style') value = cssUrls(value);
      else if (n === 'srcdoc' && this instanceof HTMLIFrameElement) value = rewriteHtml(value);
      var out = oSetAttr.call(this, name, value);
      if ((n === 'crossorigin' || n === 'type' || n === 'as' || n === 'rel') &&
          (this instanceof HTMLScriptElement || this instanceof HTMLLinkElement || this instanceof HTMLImageElement) && !shardable(this)) moveHome(this);
      return out;
    };
  });

  // ----- cookies: stored as "pd~<domain>~<name>" so each site only sees its own -----
  // Another profile than the first keeps its own jar: "pd.<profile>~<domain>~<name>".
  var JAR = (function () {
    var m = /(?:^|; )__pd_profile=([a-z0-9]{1,16})(?:;|$)/.exec(RAW_COOKIE);
    return m && m[1] !== 'default' ? 'pd.' + m[1] + '~' : 'pd~';
  })();
  function cookieMatches(key) {
    if (key.charAt(0) === '.') { var d = key.slice(1); return HOST === d || HOST.slice(-d.length - 1) === '.' + d; }
    return HOST === key;
  }
  // Sites you've blocked from using cookies (Settings > Browsing data > Manage exceptions;
  // the server applies the same rules, see siteCookieRule in server.js).
  var COOKIES_BLOCKED = (function () {
    var m = /(?:^|; )__pd_ckrules=([^;]*)/.exec(RAW_COOKIE);
    if (!m) return false;
    var list;
    try { list = decodeURIComponent(m[1]).split(','); } catch (e) { return false; }
    var h = String(HOST).toLowerCase();
    for (;;) {
      if (list.indexOf(h + '=b') !== -1) return true;
      var i = h.indexOf('.');
      if (i === -1) return false;
      h = h.slice(i + 1);
    }
  })();
  // Over plain http (The browser on a LAN address, say) a browser silently drops cookies marked
  // Secure, SameSite=None or Partitioned, so sign-ins set from scripts wouldn't stick. The
  // server drops those attributes from Set-Cookie headers in the same case.
  var INSECURE = location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  guard(function () {
    var d = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
    if (!d) return;
    // Opened directly (not in a the browser tab)? Remember this as the current site.
    if (window.top === window) d.set.call(document, '__pd_last=' + encodeURIComponent(SITE) + '; path=/; samesite=lax');
    Object.defineProperty(Document.prototype, 'cookie', {
      configurable: true, enumerable: true,
      get: function () {
        if (COOKIES_BLOCKED) return '';
        var out = [];
        d.get.call(this).split(/;\s*/).forEach(function (c) {
          if (c.indexOf(JAR) !== 0) return;
          var i = c.indexOf('~', JAR.length);
          if (i !== -1 && cookieMatches(c.slice(JAR.length, i))) out.push(c.slice(i + 1));
        });
        return out.join('; ');
      },
      set: function (v) {
        if (COOKIES_BLOCKED) return;
        var parts = String(v).split(';');
        var key = HOST;
        var attrs = ['path=/'];
        for (var i = 1; i < parts.length; i++) {
          var p = parts[i].trim();
          if (!p) continue;
          var k = p.split('=')[0].trim().toLowerCase();
          if (k === 'path') continue;
          if (INSECURE && (k === 'secure' || k === 'partitioned')) continue;
          if (INSECURE && k === 'samesite') { attrs.push('samesite=lax'); continue; }
          if (k === 'domain') {
            var dom = p.slice(p.indexOf('=') + 1).trim().replace(/^\./, '').toLowerCase();
            if (!dom) continue;
            if (HOST !== dom && HOST.slice(-dom.length - 1) !== '.' + dom) return;
            key = '.' + dom;
            continue;
          }
          attrs.push(p);
        }
        d.set.call(this, JAR + key + '~' + parts[0].trim() + '; ' + attrs.join('; '));
      }
    });
  });

  // ----- navigation -----
  guard(function () {
    ['pushState', 'replaceState'].forEach(function (m) {
      var orig = history[m];
      history[m] = function (state, title, url) {
        var res = url == null ? orig.call(this, state, title) : orig.call(this, state, title, toLocal(url));
        syncBase();
        notify('nav', { replace: m === 'replaceState' });
        return res;
      };
    });
  });

  guard(function () {
    var oWinOpen = window.open;
    window.open = function (url, target, features) {
      if (url != null && String(url) !== '') {
        if (openTab(url)) return null;
        return oWinOpen.call(window, proxify(url), target, features);
      }
      return oWinOpen.apply(window, arguments);
    };
  });

  // Links that would open a new window open a new the browser tab instead.
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    var a = e.target && e.target.closest ? e.target.closest('a[target]') : null;
    if (!a) return;
    var t = (a.getAttribute('target') || '').toLowerCase();
    if ((t === '_blank' || t === '_new') && /^https?:/i.test(a.href) && openTab(a.href)) e.preventDefault();
  });

  // Catch page navigations (location.href = ..., reloads, etc.) that would leave the proxy.
  if (window.navigation) {
    navigation.addEventListener('navigate', function (e) {
      if (e.hashChange || e.downloadRequest || e.destination.sameDocument) return;
      var d;
      try { d = new URL(e.destination.url); } catch (err) { return; }
      var leaving = !(d.origin === ORIGIN && OURS.test(d.pathname)) && (d.protocol === 'http:' || d.protocol === 'https:');
      if (leaving && e.cancelable && !e.formData) {
        var p = proxify(d.href);
        if (p !== d.href) {
          e.preventDefault();
          if (e.navigationType === 'replace') location.replace(p); else location.assign(p);
          return;
        }
      }
      notify('loading');
    });
  } else {
    addEventListener('beforeunload', function () { notify('loading'); });
  }

  addEventListener('popstate', function () { syncBase(); notify('nav', { replace: true }); });
  addEventListener('hashchange', function () { notify('nav', { replace: true }); });

  // ----- Dark Mode extension: leave sites that are already dark alone -----
  function darkCheck() {
    var st = document.getElementById('__pd_dark');
    if (!st) return;
    // Look at the site's own background, with our filter switched off for a moment.
    st.disabled = true;
    var bg = colorOf(document.body) || colorOf(document.documentElement);
    st.disabled = false;
    if (bg && (0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2]) / 255 < 0.4) st.remove();
  }
  function colorOf(el) {
    if (!el) return null;
    var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(getComputedStyle(el).backgroundColor);
    if (!m || (m[4] !== undefined && +m[4] < 0.5)) return null;
    return [+m[1], +m[2], +m[3]];
  }
  window.__pdDarkCheck = darkCheck;
  document.addEventListener('DOMContentLoaded', darkCheck);
  addEventListener('load', darkCheck);

  // ----- Chrome Web Store: "Add to Chrome" becomes "Add to browser" -----
  if (HOST === 'chromewebstore.google.com') guard(function () {
    var DETAIL = /\/detail\/(?:[^/]+\/)?([a-p]{32})/;
    var LABELS = /^(Add to Chrome|Remove from Chrome|Add to browser|Remove from browser|Adding…)$/;
    var extHost = function () { try { return UI && UI.__pdExtHost; } catch (e) { return null; } };
    var brandName = function () { return 'browser'; };
    var setLabel = function (btn, label) {
      var walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (walker.currentNode.nodeValue.trim()) { walker.currentNode.nodeValue = label; return; }
      }
    };
    var fix = function () {
      var host = extHost();
      if (!host) return;
      // Hide "Switch to Chrome" banners and "Install Chrome" buttons.
      var walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        var t = walker.currentNode.nodeValue;
        if (!/Switch to Chrome|Install Chrome/.test(t)) continue;
        var el = walker.currentNode.parentElement;
        var btn = el && el.closest('button, a');
        if (btn) { btn.style.display = 'none'; continue; }
        while (el && el.parentElement && el.parentElement.tagName !== 'SECTION' && el.parentElement.getBoundingClientRect().height < 120) el = el.parentElement;
        if (el) el.style.display = 'none';
      }
      var m = DETAIL.exec(location.pathname);
      if (!m) return;
      var label = (host.isInstalled(m[1]) ? 'Remove from ' : 'Add to ') + brandName();
      document.querySelectorAll('button').forEach(function (b) {
        if (!LABELS.test(b.textContent.trim())) return;
        if (b.textContent.trim() !== label) setLabel(b, label);
        b.disabled = false;
        b.removeAttribute('disabled');
        b.setAttribute('data-pd-ext', m[1]);
      });
    };
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button[data-pd-ext]') : null;
      if (!b) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      var host = extHost();
      if (!host) return;
      var id = b.getAttribute('data-pd-ext');
      var h1 = document.querySelector('h1');
      if (host.isInstalled(id)) host.requestUninstall(id);
      else host.requestInstall(id, h1 ? h1.textContent.trim() : '');
    }, true);
    var queued = false;
    new MutationObserver(function () {
      if (queued) return;
      queued = true;
      setTimeout(function () { queued = false; fix(); }, 120);
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    setInterval(fix, 1000);
  });


  // Keep the tab title in sync for single-page apps.
  document.addEventListener('DOMContentLoaded', function () {
    notify('title');
    if (!document.head) return;
    var timer;
    new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(function () { notify('title'); }, 150);
    }).observe(document.head, { childList: true, subtree: true, characterData: true });
  });
})();
