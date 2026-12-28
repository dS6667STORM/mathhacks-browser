'use strict';
// An optional password for the whole engine, so a publicly hosted copy is not an open
// proxy that anyone who finds the address can use.
//
// Turned on with ACCESS_PASSWORD. Visitors see a sign-in page once; after that a signed,
// HttpOnly cookie (30 days) lets them in. The cookie holds no password and no server
// state: it is an expiry time plus an HMAC made from the password, so it survives
// restarts (hosts restart often) and stops working the moment the password changes.
// The cookie is never sent on to the sites being browsed: only `pd~` cookies are.

const crypto = require('crypto');

const COOKIE = '__halo_access';
const DAYS = 30;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function createAccess(password, now = Date.now) {
  const enabled = !!password;
  const key = enabled ? crypto.createHash('sha256').update('halo-access:' + password).digest() : null;
  const mac = (text) => crypto.createHmac('sha256', key).update(text).digest('hex');
  const same = (a, b) => {
    const x = crypto.createHash('sha256').update(String(a)).digest();
    const y = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(x, y);
  };

  // A cookie value that is good for DAYS days.
  function issue() {
    const exp = Math.floor(now() / 1000) + DAYS * 86400;
    return `${exp}.${mac(String(exp))}`;
  }

  // Is this Cookie header signed in?
  function check(cookieHeader) {
    if (!enabled) return true;
    const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9]+)\\.([0-9a-f]{64})(?:;|$)`).exec(cookieHeader || '');
    if (!m) return false;
    if (Number(m[1]) < Math.floor(now() / 1000)) return false;
    return same(m[2], mac(m[1]));
  }

  const passwordOk = (given) => enabled && same(given, password);

  function setCookie(secure) {
    return `${COOKIE}=${issue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${secure ? '; Secure' : ''}`;
  }

  return { enabled, check, passwordOk, setCookie, COOKIE };
}

function loginPage(message) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Halo Engine: sign in</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1c1c1c;color:#f2f2f2;font:15px/1.5 system-ui,sans-serif;padding:16px;box-sizing:border-box}
form{width:100%;max-width:320px;text-align:center}h1{font-size:22px;font-weight:600;margin:14px 0 18px}
input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:8px;border:1px solid #444;background:#262626;color:inherit;font:inherit}
button{margin-top:10px;width:100%;padding:11px;border:0;border-radius:8px;background:#4f8cff;color:#fff;font:inherit;font-weight:600;cursor:pointer}
p{color:#ff8a8a;margin:10px 0 0;min-height:1.5em}</style></head>
<body><form method="post" action="/__halo/login"><img src="/__pd/ui/icon.svg" width="64" height="64" alt="">
<h1>Halo Engine</h1><input type="password" name="password" placeholder="Password" autocomplete="current-password" autofocus required>
<button type="submit">Sign in</button><p>${esc(message || '')}</p></form></body></html>`;
}

// Which hosting platforms set their own marker variable. Used only to notice that this
// copy is probably public, so it can insist on a password.
const HOST_MARKERS = ['RENDER', 'RAILWAY_ENVIRONMENT', 'RAILWAY_PROJECT_ID', 'FLY_APP_NAME', 'DYNO', 'K_SERVICE',
  'VERCEL', 'KOYEB_APP_NAME', 'WEBSITE_SITE_NAME', 'CF_PAGES', 'NETLIFY'];
function hostedOn(env = process.env) {
  return HOST_MARKERS.find((k) => env[k]) || '';
}

module.exports = { createAccess, loginPage, hostedOn, COOKIE };
