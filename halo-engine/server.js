'use strict';
// Halo Engine server: a plain web browser UI that loads sites through this server.
// Serves the UI from /public and proxies sites under /p/.
// No dependencies. Run with:  node server.js   (PORT env var optional)

require('./proxy/dotenv').load(); // settings from .env, before anything reads them

const http = require('http');
const http2 = require('http2');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const os = require('os');

// Trust the certificates this computer trusts, the way its browsers do. Antivirus programs such as AVG and some offices
// check secure traffic with a certificate of their own; without this every site would be refused.
try { if (tls.setDefaultCACertificates) tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]); } catch { /* the built-in list still works */ }
const { pipeline, Transform, Readable } = require('stream');

const { toProxyPath, fromProxyPath, rewriteCss, rewriteRefresh, escapeAttr, HtmlRewriter } = require('./proxy/rewrite');
const { httpAgent, httpsAgent, safeLookup, isBlockedHost, dohStatus, dnsPrefs, keepDohWarm } = require('./proxy/net');
const safety = require('./proxy/safety');
const adblock = require('./proxy/adblock');
const extensions = require('./proxy/extensions');
const cache = require('./proxy/cache');
const { makeDoc, sendDoc, IMMUTABLE } = require('./proxy/docs');
const upstream = require('./proxy/upstream');
const codehost = require('./proxy/codehost');
const sites = require('./proxy/sites');
const traffic = require('./proxy/traffic');
const e2e = require('./proxy/e2e');
const { config, warnings: configWarnings } = require('./proxy/config');
const log = require('./proxy/log');
const metrics = require('./proxy/metrics');
const { createLimiter } = require('./proxy/ratelimit');
const { limitKey, clientIp: clientIpOf, sameSecret } = require('./proxy/clientip');
const { createAccess, loginPage, hostedOn } = require('./proxy/access');

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC = path.join(__dirname, 'public');
// Hooks for web workers (proxy/worker-hooks.js), joined into one line so they can go
// in front of a worker's script without moving its line numbers (see that file).
const WORKER_HOOKS = fs.readFileSync(path.join(__dirname, 'proxy', 'worker-hooks.js'), 'utf8')
  .split('\n').filter((line) => line.trim() && !/^\s*\/\//.test(line)).map((line) => line.trim()).join(' ');
const WORKER_PRELUDE = Buffer.from(`;${WORKER_HOOKS}(null);`);
// The page script carries them too, for the blob: workers a page builds itself.
const CLIENT_JS = Buffer.from(fs.readFileSync(path.join(__dirname, 'proxy', 'client.js'), 'utf8')
  .replace('"__PD_WORKER_HOOKS__"', () => JSON.stringify(WORKER_HOOKS)));
const CLIENT_VER = crypto.createHash('sha1').update(CLIENT_JS).digest('hex').slice(0, 10);
const CLIENT_PATH_RE = /^\/__pd\/_v[\w.-]+\/client\.js(?:[?#]|$)/; // the page script, version in the path
const CLIENT_DOC = makeDoc(CLIENT_JS);
// Injected at the top of every proxied page: a <base> so relative URLs stay in
// the proxy (even after the client script switches the address to the real path),
// the ad-hiding CSS for this site, then the hook script.
const DARK_CSS = fs.readFileSync(path.join(__dirname, 'public', 'dark.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim();

function injectFor(target, adOn, shards, darkOn, abOpts, app) {
  const p = toProxyPath(new URL(target.pathname + target.search, target));
  let out = `<base id="__pd_base" href="${escapeAttr(p)}">`;
  if (adOn) out += `<style id="__pd_hide">${adblock.css(target.hostname, abOpts)}</style>`;
  if (darkOn) out += `<style id="__pd_dark">${DARK_CSS}</style>`;
  // The version goes in the path, not the query: a CDN in front of the browser (Bunny,
  // Cloudflare...) may ignore query strings and keep serving an old copy forever.
  return out + `<script src="/__pd/_v${CLIENT_VER}/client.js"${adOn ? ' data-ab="1"' : ''}` +
    `${shards ? ` data-shards="${escapeAttr(shards.join(' '))}"` : ''}` +
    `${shards ? ' data-shards-open="1"' : ''}${app ? ` data-app="${escapeAttr(app)}"` : ''}${app && codehost.isCodeHost(target.hostname) ? ' data-code="1"' : ''}></script>`;
}

// ---------- spreading files across ports ----------
// Over plain HTTP, browsers open at most 6 connections to one address, so a page
// with 100 files loads them 6 at a time. When you run the browser on your own
// computer, it also listens on a few extra ports and spreads a page's static files
// (images, scripts, stylesheets, fonts) across them: 6 connections per port.
// Cookies are shared between ports of the same host, so nothing breaks.
// With HTTPS (HTTP/2) or on a host with one public port, this switches off.
const SHARD_COUNT = Math.max(0, Math.min(16, Number(process.env.SHARDS ?? 6) || 0));
const shardPorts = [];

function isLocalRequest(req) {
  const host = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

// ---------- requests from other websites ----------
// Every site's cookies live on the browser's own address, and the browser sends the ones
// marked SameSite=None even with requests another website makes. Without care, a page
// on evil.example could post a form to /p/https/bank.example/transfer, open a WebSocket
// to a chat site, or frame a signed-in page to trick clicks, all as you (The browser
// even fixes up the Origin header for the site). So requests that another website
// starts don't get your cookies (only top-level page loads do, like SameSite=Lax),
// WebSockets must come from the browser's own pages, and the browser's own API refuses them.
// The browser's own ports (pages, extra ports, the vault) are the same site; only the port differs.
const hostnameOf = (hostHeader) => String(hostHeader || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
function fromOurSite(req, origin) {
  if (!origin) return true;
  let host;
  try { host = hostnameOf(new URL(origin).host); } catch { return false; }
  // Behind a host's front proxy, the public name may only be in X-Forwarded-Host.
  const fwd = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  return host === hostnameOf(req.headers.host) || (!!fwd && host === hostnameOf(fwd));
}
function isCrossSite(req) {
  if (req.pdCross !== undefined) return req.pdCross;
  const site = req.headers['sec-fetch-site'];
  // Browsers without Fetch Metadata: go by Origin (sent with posts and with scripted
  // requests). "null" comes from sandboxed frames and privacy-sensitive redirects.
  return (req.pdCross = site ? site === 'cross-site' : (req.headers.origin !== 'null' && !fromOurSite(req, req.headers.origin)));
}
// The page load the user asked for in a tab is fine; everything else from another site goes without cookies.
function isTopLevelLoad(req) {
  return (req.method === 'GET' || req.method === 'HEAD') && req.headers['sec-fetch-dest'] === 'document';
}

function shardOrigins(req) {
  if (!shardPorts.length || req.socket.encrypted || !isLocalRequest(req)) return null;
  const host = (req.headers.host || 'localhost').replace(/:\d+$/, '');
  const list = shardPorts.map((port) => `http://${host}:${port}`);
  list.main = `http://${host}:${PORT}`; // the page's own port (see sharder)
  return list;
}

// Each file always gets the same port (so the browser cache still works), and a
// page's files spread evenly across all of them.
function sharder(origins) {
  if (!origins) return null;
  const shard = (proxyPath) => {
    const key = proxyPath.split('#')[0];
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return origins[(h >>> 0) % origins.length] + proxyPath;
  };
  // For files that must stay on the page's own port even inside a stylesheet served
  // from an extra port (fonts: see rewriteCss).
  shard.main = origins.main || null;
  // The extra ports also serve requests that carry no cookies (fonts, modules,
  // crossorigin files), so those can be spread out too.
  shard.open = true;
  return shard;
}

// ---------- ad blocking ----------
// Extensions can't block requests here, so the server does it for them (see
// proxy/extensions.js): uBlock Origin's filter lists apply while it's installed and on,
// and Privacy Badger's Do Not Track / Global Privacy Control signals while it's on.
function extOn(req, id) {
  if (!req.pdExts) req.pdExts = extensions.enabledIds(cookiesOf(req).__pd_exts);
  return req.pdExts.includes(id);
}
function errorJson(res, status, error) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ error }));
}

// What the filter engine needs to know about this browser (its privacy cookies).
function blockOpts(req) {
  const p = privacyPrefs(req);
  return p.adsOnly || p.lists.length || p.cf ? { adsOnly: p.adsOnly, lists: p.lists, cf: p.cf } : null;
}
// Shields up for a site: blocking isn't turned off for it (__pd_allow, the Shields toggle
// or uBlock Origin's power button). Turning Shields down drops every protection there.
function shieldsUp(req, pageHost) {
  let list = [];
  try { list = decodeURIComponent(cookiesOf(req).__pd_allow || '').split(','); } catch {}
  return !list.includes(String(pageHost || '').replace(/^www\./, ''));
}
// Lion Shields > Social media blocking: each platform's embeds and logins on other sites.
const SOCIAL = {
  fb: /(?:^|\.)(?:facebook\.com|facebook\.net|fbcdn\.net|fbsbx\.com)$/,
  x: /(?:^|\.)(?:twitter\.com|x\.com|twimg\.com|t\.co)$/,
  li: /(?:^|\.)(?:linkedin\.com|licdn\.com)$/,
};
function socialBlocked(prefs, host, pageHost) {
  if (!prefs.social) return false;
  for (const k of Object.keys(SOCIAL)) {
    if (!prefs.social[k] && SOCIAL[k].test(host) && !SOCIAL[k].test(pageHost)) return true;
  }
  return false;
}

// uBlock Origin's power button turns blocking off for one site (the __pd_allow cookie).
// __pd_shield turns on the same lists without uBlock Origin.
function adblockOn(req, pageHost) {
  if (!extOn(req, extensions.UBLOCK_ID) && cookiesOf(req).__pd_shield !== '1') return false;
  let list = [];
  try { list = decodeURIComponent(cookiesOf(req).__pd_allow || '').split(','); } catch {}
  return !list.includes(String(pageHost || '').replace(/^www\./, ''));
}

// Dark Mode extension: on when installed and switched on (cookie set by the UI),
// except for sites the user turned it off for.
function darkOn(req, pageHost) {
  if (/(^|\.)duck\.ai$/.test(pageHost)) return false; // already dark, and it refuses modified pages
  const cookies = cookiesOf(req);
  if (cookies.__pd_dark !== '1') return false;
  let skip = [];
  try { skip = decodeURIComponent(cookies.__pd_dark_skip || '').split(','); } catch {}
  return !skip.includes(pageHost.replace(/^www\./, ''));
}

// Blocked (and allowed) request counts per browser (the UI's __pd_sid cookie), collected
// by the UI for uBlock Origin's toolbar badge and pop-up.
const blockedLog = new Map(); // sid -> { at, counts: Map("b|page|domain" or "a|page|domain" -> n) }
function recordBlocked(req, page, domain, allowed) {
  const sid = cookiesOf(req).__pd_sid;
  if (!sid || sid.length > 64) return;
  let entry = blockedLog.get(sid);
  if (!entry) {
    if (blockedLog.size > 10000) return;
    blockedLog.set(sid, (entry = { at: Date.now(), counts: new Map() }));
  }
  entry.at = Date.now();
  const key = (allowed ? 'a|' : 'b|') + page + '|' + domain;
  if (entry.counts.size < 2000 || entry.counts.has(key)) entry.counts.set(key, (entry.counts.get(key) || 0) + 1);
}
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [sid, e] of blockedLog) if (e.at < cutoff) blockedLog.delete(sid);
}, 60 * 1000).unref();

function takeBlocked(req) {
  const sid = cookiesOf(req).__pd_sid;
  const entry = sid && blockedLog.get(sid);
  if (!entry) return [];
  const out = [];
  for (const [key, n] of entry.counts) {
    const i = key.indexOf('|', 2);
    const item = { page: key.slice(2, i), domain: key.slice(i + 1), n };
    if (key[0] === 'a') item.allowed = true;
    out.push(item);
  }
  blockedLog.delete(sid);
  return out;
}

function blockedResponse(req, res, target, dest) {
  req.resume();
  if (dest === 'iframe' || dest === 'frame' || dest === 'document') {
    // A link you clicked gets a short explanation; ad iframes just come up empty.
    const body = req.headers['sec-fetch-user'] === '?1'
      ? `<!doctype html><html><head><meta charset="utf-8"><title>Blocked</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1c1c1c;color:#f2f2f2;font:15px/1.5 system-ui,sans-serif;text-align:center;padding:16px;box-sizing:border-box}h1{font-size:22px;font-weight:600;margin:18px 0 6px}p{color:#a3a3a3;margin:0 auto;max-width:440px}</style></head><body><div><img src="/__pd/ui/icon.svg" width="72" height="72" alt=""><h1>Blocked by the browser</h1><p>${esc(target.hostname)} is on an ad or tracker list.</p></div></body></html>`
      : '<!doctype html><title></title>';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(body);
  }
  res.writeHead(204, { 'cache-control': 'no-store' });
  res.end();
}
// How long a site may take to start answering: 30 s for pages and files, so a dead
// site shows an error quickly. Calls a page's scripts make (fetch, XHR, EventSource),
// and anything that sends a body, may be held open by the site on purpose (long
// polling, slow uploads being processed), so those get as long as a browser would wait.
// Once the answer is coming, it may go quiet for up to 10 minutes (see proxy/upstream.js).
const UPSTREAM_TIMEOUT = 30000;
const API_TIMEOUT = 5 * 60 * 1000;
// Uploads: Node's default gives a whole request 5 minutes, which cuts off big uploads
// on slow connections. The headers still have to arrive within a minute.
const REQUEST_TIMEOUT = 60 * 60 * 1000;
const MAX_HEADER_SIZE = 512 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webp': 'image/webp',
};

// ---------- small helpers ----------
const noop = () => {};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function isSecureRequest(req) {
  if (req.socket.encrypted) return true;
  if ((req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') return true;
  const host = (req.headers.host || '').split(':')[0];
  return host === 'localhost' || host === '127.0.0.1';
}


// The address of the app around the pages, when it has one of its own (Math Hacks says so with each request).
const appOf = (req) => { const a = EMBEDDED && req ? String(req.headers['x-mh-app'] || '') : ''; return /^https?:\/\/[\w.:[\]-]{1,200}$/.test(a) ? a : ''; };
// Tells it that this frame shows a message of ours instead of the page.
const tellApp = (res, what) => { const app = appOf(res.req); return app ? `<script>try{parent!==window&&parent.postMessage(${JSON.stringify(what).replace(/</g, '\\u003c')},${JSON.stringify(app)})}catch{}</script>` : ''; };
function errorPage(res, status, title, detail) {
  if (res.headersSent) return res.destroy();
  const body = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#1c1c1c;color:#f2f2f2;font:15px/1.5 system-ui,sans-serif;text-align:center;padding:16px;box-sizing:border-box}h1{font-size:22px;font-weight:600;margin:18px 0 6px}p{color:#a3a3a3;margin:0 auto;max-width:440px}button{margin-top:22px;height:38px;padding:0 22px;border:0;border-radius:19px;background:#f2f2f2;color:#1c1c1c;font:600 14px system-ui,sans-serif;cursor:pointer}</style></head>
<body><div><img src="/__pd/ui/icon.svg" width="72" height="72" alt=""><h1>${esc(title)}</h1><p>${esc(detail)}</p>${status >= 500 ? '<button type="button" onclick="location.reload()">Try again</button>' : ''}</div>
${status >= 500 ? "<script>addEventListener('online',()=>location.reload())</script>" : ''}${tellApp(res, { __pd: 'error', status, title, detail })}</body></html>`;
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

// A request Node couldn't read. Headers over MAX_HEADER_SIZE almost always mean the
// cookie jar outgrew it (every site's cookies share this one address), so say so
// instead of just dropping the connection. Other unreadable requests get a plain 400.
function clientError(err, socket) {
  if (!socket.writable || socket.destroyed) return socket.destroy();
  if (err.code === 'HPE_HEADER_OVERFLOW') {
    const body = '<!doctype html><html><head><meta charset="utf-8"><title>Request too large</title></head>' +
      '<body style="font:15px/1.5 system-ui,sans-serif;text-align:center;padding:40px 16px">' +
      '<h1 style="font-size:22px;font-weight:600">Request too large</h1>' +
      '<p>This browser sent more cookies than the server accepts. Clear cookies and site data ' +
      '(Clear browsing data, Ctrl+Shift+Delete), then try again.</p></body></html>';
    return socket.end('HTTP/1.1 431 Request Header Fields Too Large\r\nContent-Type: text/html; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(body)}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n${body}`);
  }
  if (typeof err.code === 'string' && err.code.startsWith('HPE_')) {
    return socket.end('HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
  }
  socket.destroy();
}

function redirect(res, location) {
  res.writeHead(307, { location, 'cache-control': 'no-store' });
  res.end();
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

// The cookie header holds every proxied site's cookies, so it can be large; and a
// single request reads it many times. Parse it once per request.
function cookiesOf(req) {
  return req.pdCookies || (req.pdCookies = parseCookies(req.headers.cookie));
}

// ---------- cookies ----------
// Every site cookie is stored on our origin as  pd~<domain>~<name>=<value>
//   <domain> is the exact host for host-only cookies, or ".example.com" for
//   Domain= cookies (shared with subdomains, just like a normal browser).
// The client script applies the same scheme to document.cookie.
function cookieKeyMatches(key, host) {
  if (key[0] === '.') {
    const d = key.slice(1);
    return host === d || host.endsWith('.' + d);
  }
  return host === key;
}

// Profiles: each profile has its own cookie jar. The first (default) profile keeps the
// plain "pd~" prefix, so existing sign-ins stay where they are; another profile's
// cookies are "pd.<profile id>~<domain>~<name>". The UI says which profile is in use
// with the __pd_profile cookie. proxy/client.js does the same for document.cookie.
const PROFILE_ID = /^[a-z0-9]{1,16}$/;
function jarPrefix(req) {
  const p = cookiesOf(req).__pd_profile;
  return p && p !== 'default' && PROFILE_ID.test(p) ? `pd.${p}~` : 'pd~';
}

function rewriteSetCookie(str, target, secure, prefix = 'pd~') {
  const parts = str.split(';');
  const host = target.hostname;
  let key = host;
  const attrs = ['Path=/'];
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i].trim();
    if (!p) continue;
    const k = p.split('=')[0].trim().toLowerCase();
    if (k === 'path') continue;
    if (k === 'domain') {
      const d = p.slice(p.indexOf('=') + 1).trim().replace(/^\./, '').toLowerCase();
      if (!d) continue;
      if (host !== d && !host.endsWith('.' + d)) return null; // a browser would reject this too
      key = '.' + d;
      continue;
    }
    // Over plain http a browser drops cookies marked Secure, and Partitioned or
    // SameSite=None ones (those need Secure): keep them as plain cookies instead.
    if (!secure && (k === 'secure' || k === 'partitioned')) continue;
    if (!secure && k === 'samesite') { attrs.push('SameSite=Lax'); continue; }
    attrs.push(p);
  }
  return [`${prefix}${key}~${parts[0].trim()}`, ...attrs].join('; ');
}

function forwardCookies(header, host, prefix = 'pd~') {
  if (!header) return '';
  const out = [];
  const n = prefix.length;
  for (const c of header.split(/;\s*/)) {
    if (!c.startsWith(prefix)) continue;
    const i = c.indexOf('~', n);
    if (i !== -1 && cookieKeyMatches(c.slice(n, i), host)) out.push(c.slice(i + 1));
  }
  return out.join('; ');
}

// ---------- per-site cookie rules (Settings > Browsing data > Manage exceptions) ----------
// The UI keeps them in the __pd_ckrules cookie: "example.com=b,news.example=k,shop.example=s".
//   b  block: the site gets no cookies and can't set any, wherever it's loaded
//   k  allow: always gets its cookies, even where tracking protection would block them as
//      third-party, and keeps them when cookies are cleared on close
//   s  clear on exit: its cookies go when the browser closes (the UI asks for that)
// A rule for "example.com" covers its subdomains too, like Chrome's [*.]example.com.
// proxy/client.js applies the block rule to document.cookie.
const CK_RULE = /^([a-z0-9.-]{1,253})=([bks])$/;
function cookieRules(req) {
  if (req.pdCkRules) return req.pdCkRules;
  const out = new Map();
  for (const item of cookieList(cookiesOf(req).__pd_ckrules)) {
    const m = CK_RULE.exec(item);
    if (m) out.set(m[1], m[2]);
  }
  return (req.pdCkRules = out);
}
function cookieRuleFor(rules, host) {
  if (!rules.size || !host) return '';
  let h = String(host).toLowerCase();
  for (;;) {
    const r = rules.get(h);
    if (r) return r;
    const i = h.indexOf('.');
    if (i === -1) return '';
    h = h.slice(i + 1);
  }
}
// What the site rules say about a request's cookies: true (blocked), false (allowed, whatever
// tracking protection says), or null (no rule: the usual settings decide).
function siteCookieRule(req, host, pageHost) {
  const rules = cookieRules(req);
  if (!rules.size) return null;
  const r = cookieRuleFor(rules, host);
  if (r === 'b') return true;
  if (r === 'k' || cookieRuleFor(rules, pageHost) === 'k') return false;
  return null;
}

// ---------- the cookie budget ----------
// Every site's cookies live on the browser's one address, and browsers keep only about 180
// cookies per address (Chrome and Firefox alike). Past that they throw some away, and since
// every cookie here goes with every request, which ones is anyone's guess: often a sign-in.
// So when the jar gets close to that, analytics cookies (nothing breaks without them) go first.
const COOKIE_SOFT_LIMIT = 150;
const COOKIE_TARGET = 120;
const COOKIE_SOFT_BYTES = 20 * 1024; // they go with every request: past this, analytics cookies only slow things down
const TRACKER_COOKIE = /^(?:_ga(?:_\w+)?|_gid|_gat\w*|_gcl_\w+|__utm[a-z]|_fbp|_fbc|_hj\w+|_clck|_clsk|_uet\w+|_scid\w*|_tt_\w*|_ttp|_pin_unauth|_rdt_uuid|ajs_\w+|amplitude_id\w*|AMP_\w+|mp_\w+_mixpanel|_ym_\w+|__qca|_cs_\w+|_vwo\w*|_parsely\w*|__gads|__gpi|__eoi|_lr_\w+|_dc_gtm_\w+|_sp_(?:id|ses)\.\w+|_mkto_trk|hubspotutk|__hs\w+|_pk_\w+|cto_\w+|_au_\w+|_derived_epik|IDE|MUID|_shopify_[sy])$/;
const JAR_COOKIE = /^pd(?:\.[a-z0-9]{1,16})?~[^~]*~(.+)$/;
function cookieBudget(req, setting) {
  const names = Object.keys(cookiesOf(req));
  const total = names.length + setting.length;
  const heavy = String(req.headers.cookie || '').length > COOKIE_SOFT_BYTES;
  if (total <= COOKIE_SOFT_LIMIT && !heavy) return [];
  // Not the ones this response is setting (an expiry next to them would fight over the name).
  const busy = new Set(setting.map((c) => c.slice(0, c.indexOf('='))));
  let drop = heavy ? Infinity : total - COOKIE_TARGET;
  const out = [];
  for (const name of names) {
    if (drop <= 0) break;
    const m = JAR_COOKIE.exec(name);
    if (!m || busy.has(name) || !TRACKER_COOKIE.test(m[1])) continue;
    out.push(`${name}=; Path=/; Max-Age=0`);
    drop--;
  }
  return out;
}

// ---------- request headers ----------
const DROP_REQ = new Set([
  'connection', 'keep-alive', 'proxy-connection', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding',
  'upgrade', 'host', 'accept-encoding', 'cookie', 'origin', 'referer', 'x-pd-page',
]);

// Headers that must never reach a site, on any kind of request (pages, files, WebSockets):
// - ones the host in front of the browser adds (Render, Railway, Fly.io, Vercel, Cloudflare,
//   Azure, App Engine...). Most carry your real IP address or location, which is exactly
//   what a proxy is there to hide.
// - high-entropy client hints (exact browser build, OS version, CPU, device model, screen
//   and network details). Every proxied site shares the browser's address, so one site asking
//   for them (Accept-CH, dropped in DROP_RES) would make the browser send them to all of them.
const PRIVATE_REQ = new Set([
  'x-mh-app',
  'forwarded', 'via', 'x-real-ip', 'true-client-ip', 'x-client-ip', 'x-cluster-client-ip', 'x-original-forwarded-for',
  'fastly-client-ip', 'x-nf-client-connection-ip', 'cdn-loop', 'rndr-id', 'render-proxy-ttl', 'x-request-start',
  'cf-connecting-ip', 'cf-connecting-ipv6', 'cf-pseudo-ipv4', 'cf-ipcountry', 'cf-ipcity', 'cf-ipcontinent',
  'cf-iplatitude', 'cf-iplongitude', 'cf-region', 'cf-region-code', 'cf-postal-code', 'cf-metro-code', 'cf-timezone',
  'cf-ray', 'cf-visitor', 'cf-worker', 'cf-ew-via', 'cf-warp-tag-id',
  'sec-ch-ua-full-version', 'sec-ch-ua-full-version-list', 'sec-ch-ua-platform-version', 'sec-ch-ua-arch',
  'sec-ch-ua-bitness', 'sec-ch-ua-model', 'sec-ch-ua-wow64', 'sec-ch-ua-form-factors', 'sec-ch-device-memory',
  'device-memory', 'sec-ch-dpr', 'dpr', 'sec-ch-viewport-width', 'sec-ch-viewport-height', 'viewport-width',
  'sec-ch-width', 'width', 'rtt', 'downlink', 'ect',
]);
const PRIVATE_REQ_PREFIX = /^(?:x-forwarded-|fly-|x-vercel-|x-appengine-|x-envoy-|x-railway-|x-azure-|x-arr-)/;
const isPrivateHeader = (k) => PRIVATE_REQ.has(k) || PRIVATE_REQ_PREFIX.test(k);

// What a browser sends as the Referer by default (strict-origin-when-cross-origin): the
// full address to the same site, only the origin to other sites, and nothing from an
// https page to an http one. The browser's pages all share one address, so the browser
// itself can't tell sites apart; without this, every ad and tracker on a page would be
// told the exact page you're reading (search words included).
function refererFor(ref, target) {
  if (ref.protocol === 'https:' && target.protocol !== 'https:') return null;
  if (ref.origin === target.origin) return ref.origin + ref.pathname + ref.search;
  return ref.origin + '/';
}

function lastSite(req) {
  const last = cookiesOf(req).__pd_last;
  if (!last) return null;
  try { return new URL(decodeURIComponent(last)).origin; } catch { return null; }
}

// Which site each document was loaded from, by the address it shows ("/nodejs/node").
// A frame from another site has its own entry, so its requests aren't taken for the page's.
const DOC_SITES_MAX = 20000;
const docSites = new Map(); // "sid|/path?query" -> origin
function noteDocument(req, target) {
  const sid = cookiesOf(req).__pd_sid;
  if (!sid) return;
  const key = sid + '|' + target.pathname + target.search;
  docSites.delete(key);
  if (docSites.size >= DOC_SITES_MAX) docSites.delete(docSites.keys().next().value);
  docSites.set(key, target.origin);
}
// Inside another app's window (Math Hacks) that never sends its own address with a request
// for a page, so an address of "/" is a site's front page, not the browser UI.
const EMBEDDED = process.env.HALO_EMBEDDED === '1';

// The page behind a script's request (XMLHttpRequest can't choose its Referer, so
// proxy/client.js names the page in a header of its own, which sites never see).
function pageOf(req) {
  const own = fromProxyPath(String(req.headers['x-pd-page'] || ''));
  return own || realUrlFromReferer(req);
}

// Work out which real page made this request, from the Referer.
// Proxied pages show their real path in the address (e.g. /nodejs/node), so a
// non-/p/ referer means "the site currently open", remembered in __pd_last.
function realUrlFromReferer(req) {
  if (req.pdReferer === undefined) req.pdReferer = refererUrl(req);
  return req.pdReferer;
}
function refererUrl(req) {
  const ref = req.headers.referer;
  if (!ref) return null;
  try {
    const r = new URL(ref);
    // Any port on our own host counts (pages on :8080 load files from the extra ports).
    if (r.hostname !== (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '')) return null;
    const direct = fromProxyPath(r.pathname + r.search);
    if (direct) return direct;
    // The app's own player page (film.html) shows YouTube's player. YouTube only plays when it is told which site embeds it: this one.
    // With an address of their own for pages, the browser only says the app's address, which no proxied page has.
    const app = appOf(req);
    if (app && r.origin === app && /^\/p\/https\/www\.youtube\.com\/embed\/[\w-]{11}(\?|$)/.test(req.url) && (r.pathname === '/film.html' || new URL(app).host !== req.headers.host)) return new URL(/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(process.env.SITE_NAME || '') ? 'https://' + process.env.SITE_NAME + '/' : app + '/');
    if (r.pathname === '/' && !r.search && !EMBEDDED) return null; // the browser UI itself
    const own = req.headers['x-pd-page'] && fromProxyPath(String(req.headers['x-pd-page']));
    if (own) return own;
    const site = docSites.get(cookiesOf(req).__pd_sid + '|' + r.pathname + r.search) || lastSite(req);
    return site ? new URL(r.pathname + r.search, site) : null;
  } catch { return null; }
}

// The compressions to ask a site for. Scripts, images and other files go to the browser
// exactly as the site sent them, so only ones this browser can undo (Chrome on a plain
// http:// address, for one, doesn't take Brotli). Never more than the browser can undo
// itself for pages and stylesheets (gzip, deflate, br: not zstd).
const UPSTREAM_ENCODINGS = ['gzip', 'deflate', 'br'];
function upstreamEncodings(req) {
  const accepted = new Set();
  for (const part of String(req.headers['accept-encoding'] || '').toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';');
    const q = params.map((p) => /^\s*q\s*=\s*([\d.]+)/.exec(p)).find(Boolean);
    if (name && !(q && Number(q[1]) === 0)) accepted.add(name.trim());
  }
  const out = accepted.has('*') ? UPSTREAM_ENCODINGS : UPSTREAM_ENCODINGS.filter((e) => accepted.has(e));
  return out.length ? out.join(', ') : 'identity';
}

function buildRequestHeaders(req, target) {
  const h = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (!DROP_REQ.has(k) && k[0] !== ':' && !isPrivateHeader(k)) h[k] = v;
  }
  const real = pageOf(req);
  // The app's own frame is, to the site, a normal top-level visit.
  if (!real && h['sec-fetch-mode'] === 'navigate') Object.assign(h, { 'sec-fetch-dest': 'document', 'sec-fetch-site': 'none', 'sec-fetch-user': '?1' });
  else if (real && h['sec-fetch-site'] && real.origin !== target.origin) {
    h['sec-fetch-site'] = real.protocol === target.protocol && adblock.baseDomain(real.hostname.toLowerCase()) === adblock.baseDomain(target.hostname.toLowerCase()) ? 'same-site' : 'cross-site';
  }
  h.host = target.host;
  h['accept-encoding'] = upstreamEncodings(req);
  const cookie = req.pdNoCookies ? '' : forwardCookies(req.headers.cookie, target.hostname, jarPrefix(req));
  if (cookie) h.cookie = cookie;
  // The site that made the request, as a browser would say it. (To the browser every site is
  // one address, so it leaves Origin off reads that really go to another site: add it.)
  if (req.headers.origin === 'null') h.origin = 'null';
  else if (req.headers.origin) h.origin = real ? real.origin : target.origin;
  else if (real && real.origin !== target.origin && h['sec-fetch-mode'] === 'cors') h.origin = real.origin;
  const ref = realUrlFromReferer(req);
  const referer = ref && refererFor(ref, target);
  if (referer) h.referer = referer;
  // "Tell websites not to sell or share my data" (Global Privacy Control).
  if (cookiesOf(req).__pd_gpc === '1') h['sec-gpc'] = '1';
  // Privacy Badger: ask sites not to track you (Do Not Track + Global Privacy Control).
  if (extOn(req, extensions.PRIVACY_BADGER_ID)) { h.dnt = '1'; h['sec-gpc'] = '1'; }
  return h;
}

// ---------- response headers ----------
const DROP_RES = new Set([
  'content-security-policy', 'content-security-policy-report-only', 'x-frame-options', 'strict-transport-security',
  'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'cross-origin-resource-policy', 'origin-agent-cluster',
  'report-to', 'reporting-endpoints', 'nel', 'alt-svc', 'clear-site-data', 'link', 'referrer-policy',
  'accept-ch', 'critical-ch', // client hints: see PRIVATE_REQ
  'connection', 'keep-alive', 'transfer-encoding', 'proxy-authenticate', 'proxy-connection', 'upgrade', 'http2-settings',
]);

// ---------- body transforms ----------
function makeDecoder(charset) {
  try { return new TextDecoder(charset || 'utf-8'); } catch { return new TextDecoder('utf-8'); }
}

// While a page streams through, connect to the other sites it loads from
// (DNS + TLS + HTTP/2), so the connections are ready when the browser asks.
// Open a connection to a site you're probably about to open (a link you point at, a
// top search result): DNS + TCP + TLS only, nothing is sent until you click.
// Never to private addresses, known phishing/malware sites or ad/tracker hosts,
function preconnectSite(real, pageHost) {
  let u;
  try { u = new URL(real); } catch { return; }
  if (u.protocol !== 'https:') return;
  const host = u.hostname.toLowerCase();
  if (!host || net.isIP(host.replace(/^\[|\]$/g, '')) || isBlockedHost(host)) return;
  if (safety.threatOf(host)) return;
  if (adblock.isBlocked(host, '/', pageHost || host)) return;
  httpsAgent.preconnect(host, Number(u.port) || 443);
}

// DuckDuckGo's results arrive as a script (links.duckduckgo.com/d.js) with each
// result's address in a "u" field. As it streams to the browser, pre-connect to the
// top few result sites, so clicking one skips the connection setup.
const SEARCH_PRECONNECT = 4;
function watchSearchResults(up, encoding) {
  const dec = decompressorFor(encoding);
  if (dec === undefined) return;
  const re = /"u":"https:\/\/([a-z0-9.-]+)[\/"?:]/gi;
  const hosts = new Set();
  let text = '';
  let pos = 0;
  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    up.removeListener('data', feed);
    up.removeListener('end', end);
    if (dec) dec.destroy();
    text = '';
  };
  const scan = (chunk) => {
    if (done) return;
    text += chunk.toString('latin1');
    re.lastIndex = pos;
    let m;
    let last = pos;
    while ((m = re.exec(text))) {
      last = re.lastIndex;
      const host = m[1].toLowerCase();
      if (/(^|\.)duckduckgo\.com$/.test(host) || hosts.has(host)) continue; // ads go through duckduckgo.com
      hosts.add(host);
      preconnectSite('https://' + host + '/', 'duckduckgo.com');
      if (hosts.size >= SEARCH_PRECONNECT) return stop();
    }
    pos = Math.max(last, text.length - 512); // a match may be split across chunks
    if (text.length > 400 * 1024) stop();     // results come early; don't read the whole script
  };
  const feed = dec ? (c) => { if (!done) dec.write(c); } : scan;
  const end = () => { if (dec && !done) dec.end(); };
  if (dec) {
    dec.on('data', scan);
    dec.on('error', stop);
    dec.on('end', stop);
  }
  up.on('data', feed);
  up.on('end', end);
  up.on('error', stop);
}

function prewarm(host, pageHost, adOn) {
  host = host.toLowerCase();
  if (isBlockedHost(host)) return;
  if (adOn && adblock.isBlocked(host, '/', pageHost)) return;
  safeLookup(host, {}, noop);
  upstream.preconnect('https://' + host);
}

// What the browser puts at the top of a page for this browser: see injectFor, plus the
// Chrome Web Store extensions it has switched on whose content scripts match the page.
function pageInject(req, target, adOn) {
  const extHtml = extensions.injectionFor(extensions.enabledIds(cookiesOf(req).__pd_exts), target.href);
  return injectFor(target, adOn, shardOrigins(req), darkOn(req, target.hostname), blockOpts(req), appOf(req)) + extHtml;
}

// ---------- checking a saved copy of a page ----------
// A rewritten page is the site's page plus what the browser adds for this browser, so its
// ETag carries both: a fingerprint of the added part and the site's own ETag. When the
// browser checks its copy (every time: pages are no-cache), the site is asked about its
// part; if neither changed, a 304 skips downloading and rewriting the whole page again.
// The rewriting itself is part of the fingerprint too, so a new version of the browser
// sends pages afresh.
const PAGE_VER = crypto.createHash('sha1').update(fs.readFileSync(__filename))
  .update(fs.readFileSync(path.join(__dirname, 'proxy', 'rewrite.js'))).digest('base64url');
const PAGE_TAG_RE = /^W\/"pk([\w-]{12})\.([\w-]{1,400})"$/;
const pageTag = (inject, siteTag) => 'W/"pk' + crypto.createHash('sha1').update(PAGE_VER).update(inject).update('\0').update(siteTag)
  .digest('base64url').slice(0, 12) + '.' + Buffer.from(siteTag).toString('base64url') + '"';
// Lion Shields > Block scripts on for this page (it then gets a new nonce each time, so no saved copies).
function scriptsBlocked(req, target) {
  return privacyPrefs(req).noScript && shieldsUp(req, target.hostname) && !/^(?:www\.)?duck\.ai$/.test(target.hostname);
}
// The browser's If-None-Match for a page: the site's ETag to ask about, if the rest still matches.
function checkPageTag(req, target) {
  const m = PAGE_TAG_RE.exec(String(req.headers['if-none-match'] || '').trim());
  if (!m || scriptsBlocked(req, target)) return null;
  const siteTag = Buffer.from(m[2], 'base64url').toString();
  const inject = pageInject(req, target, adblockOn(req, target.hostname));
  if (pageTag(inject, siteTag) !== m[0]) return null;
  req.pdPageInject = inject;
  return siteTag;
}

class HtmlTransform extends Transform {
  constructor(target, charset, adOn, req, inject) {
    super();
    this.charset = charset;
    this.dec = null;
    const early = shouldPrefetch(req, target);
    const origins = shardOrigins(req);
    if (inject == null) inject = pageInject(req, target, adOn);
    // Lion Shields > Block scripts: only the browser's own scripts carry the page's nonce.
    if (req.pdNonce) inject = inject.replace(/<script\b/g, `<script nonce="${req.pdNonce}"`);
    this.rw = new HtmlRewriter(target.href, inject, {
      host: (h) => prewarm(h, target.hostname, adOn),
      resource: early ? (u) => prefetch(req, target, u, adOn) : null,
      frame: (u) => noteFrame(req, target, u),
      shard: sharder(origins),
    });
  }
  _transform(chunk, _enc, cb) {
    if (!this.dec) {
      let cs = this.charset;
      if (!cs) {
        const head = chunk.toString('latin1', 0, Math.min(chunk.length, 2048));
        const m = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
        cs = m && m[1];
      }
      this.dec = makeDecoder(cs);
    }
    const out = this.rw.push(this.dec.decode(chunk, { stream: true }));
    cb(null, out || undefined);
  }
  _flush(cb) {
    const dec = this.dec || makeDecoder(this.charset);
    const out = this.rw.push(dec.decode()) + this.rw.end();
    cb(null, out || undefined);
  }
}

// A worker's script with the worker hooks (WORKER_PRELUDE) put in front. After a
// leading "use strict" if there is one, so the script keeps its strict mode.
const USE_STRICT = /^(?:﻿)?(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(['"])use strict\1[ \t]*;?/;
class PreludeTransform extends Transform {
  constructor(prelude) {
    super();
    this.prelude = prelude;
    this.head = [];
    this.headSize = 0;
    this.started = false;
  }
  start() {
    this.started = true;
    const head = Buffer.concat(this.head);
    this.head = null;
    // latin1: one character per byte, so the match length is a byte offset.
    const m = USE_STRICT.exec(head.toString('latin1'));
    const at = m ? m[0].length : 0;
    return Buffer.concat([head.subarray(0, at), this.prelude, head.subarray(at)]);
  }
  _transform(chunk, _enc, cb) {
    if (this.started) return cb(null, chunk);
    this.head.push(chunk);
    this.headSize += chunk.length;
    cb(null, this.headSize < 4096 ? undefined : this.start());
  }
  _flush(cb) {
    cb(null, this.started ? undefined : this.start());
  }
}

// Stylesheets are rewritten in pieces that end at a "}" (the end of a rule, so a url()
// or an @font-face block is never cut in half). A normal stylesheet is one piece; a
// huge one streams through instead of being held whole in memory.
const CSS_PIECE = 1024 * 1024;
const CSS_MEMO_MAX = 4 * 1024 * 1024; // larger rewritten copies aren't kept (see cache.setDerived)
class CssTransform extends Transform {
  constructor(url, charset, shard, onDone) {
    super();
    this.url = url;
    this.shard = shard;
    this.onDone = onDone;
    this.dec = makeDecoder(charset);
    this.text = '';
    this.pieces = []; // rewritten pieces, for onDone
    this.doneSize = 0;
  }
  rewritePiece(text) {
    const out = Buffer.from(rewriteCss(text, this.url, this.shard));
    if (this.onDone && this.pieces) {
      this.doneSize += out.length;
      if (this.doneSize > CSS_MEMO_MAX) this.pieces = null; else this.pieces.push(out);
    }
    return out;
  }
  _transform(chunk, _enc, cb) {
    this.text += this.dec.decode(chunk, { stream: true });
    if (this.text.length < CSS_PIECE) return cb();
    const cut = this.text.lastIndexOf('}') + 1;
    if (!cut) return cb();
    const piece = this.text.slice(0, cut);
    this.text = this.text.slice(cut);
    cb(null, this.rewritePiece(piece));
  }
  _flush(cb) {
    this.text += this.dec.decode();
    const out = this.rewritePiece(this.text);
    this.text = '';
    if (this.onDone && this.pieces) this.onDone(this.pieces.length === 1 ? this.pieces[0] : Buffer.concat(this.pieces));
    cb(null, out);
  }
}

function decompressorFor(encoding) {
  switch (encoding) {
    case '': case 'identity': return null;
    case 'gzip': case 'x-gzip': return zlib.createGunzip();
    case 'deflate': return zlib.createInflate();
    case 'br': return zlib.createBrotliDecompress();
    default: return undefined; // unknown: don't try to rewrite
  }
}

let localIsSlow = process.env.LOCAL_SQUEEZE === '1'; // set by the site around this engine once it has measured (lib/halo-gateway.js)
process.on('message', (m) => {
  if (m && m.squeeze !== undefined) localIsSlow = !!m.squeeze;
  if (m && m.ping && process.send) process.send({ pong: m.ping, rss: process.memoryUsage().rss, cpu: process.cpuUsage(), net: traffic.total() }); // still answering (the site watches: lib/halo-gateway.js)
});
function compressorFor(req) {
  const accept = req.headers['accept-encoding'] || '';
  // On your own computer the network is free and compressing only costs time...
  if (isLocalRequest(req)) {
    if (!localIsSlow) return [null, null];
    // ...unless something inspects local traffic too (antivirus web scanning): then every byte
    // counts, and the quickest compression still sends a page 5 times smaller.
    if (/\bbr\b/.test(accept)) return ['br', zlib.createBrotliCompress({ flush: zlib.constants.BROTLI_OPERATION_FLUSH, params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 1, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT } })];
    if (/\bgzip\b/.test(accept)) return ['gzip', zlib.createGzip({ level: 1, flush: zlib.constants.Z_SYNC_FLUSH })];
    return [null, null];
  }
  if (/\bbr\b/.test(accept)) {
    return ['br', zlib.createBrotliCompress({
      flush: zlib.constants.BROTLI_OPERATION_FLUSH,
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT },
    })];
  }
  if (/\bgzip\b/.test(accept)) return ['gzip', zlib.createGzip({ level: 5, flush: zlib.constants.Z_SYNC_FLUSH })];
  return [null, null];
}

// ---------- the proxy ----------
function friendlyError(err, host) {
  switch (err.code) {
    case 'EPD_BLOCKED': return [403, 'Address blocked', `${host} points to a private network, which the browser won't open.`];
    case 'EPD_DOH': return [502, "Secure DNS isn't available", `Couldn't look up ${host} with your secure DNS provider, and you asked to be warned instead of using normal DNS. You can change this in Settings > Privacy and security > DNS over HTTPS.`];
    case 'ENOTFOUND': case 'EAI_AGAIN': return [502, "Can't find this site", `We couldn't find ${host}. Check the address for typos.`];
    case 'ECONNREFUSED': return [502, 'Connection refused', `${host} refused the connection.`];
    case 'ETIMEDOUT': case 'EPD_TIMEOUT': return [504, 'Site took too long', `${host} didn't respond in time. Try again in a moment.`];
    default:
      if (/CERT|SSL|TLS/i.test(err.code || '')) return [502, 'Secure connection failed', `${host} has a problem with its security certificate.`];
      return [502, "Can't reach this site", `Something went wrong talking to ${host}.`];
  }
}

// ---------- privacy and security settings (cookies set by the UI) ----------
function cookieList(v) {
  try { return new Set(decodeURIComponent(v || '').split(',').filter(Boolean)); } catch { return new Set(); }
}
function privacyPrefs(req) {
  if (req.pdPrefs) return req.pdPrefs;
  const c = cookiesOf(req);
  const safe = c.__pd_safe || '111'; // [dangerous sites, dangerous downloads, unwanted software]
  const social = /^[01]{3}$/.test(c.__pd_social || '') ? c.__pd_social : '';
  return (req.pdPrefs = {
    // Extra privacy cookies (off unless set):
    cookies: ['3p', 'all', 'allow'].includes(c.__pd_ck) ? c.__pd_ck : '', // Block cookies
    noScript: c.__pd_noscript === '1',                                    // Block scripts
    adsOnly: c.__pd_adonly === '1',                                       // Adblock-Only mode
    social: social ? { fb: social[0] === '1', x: social[1] === '1', li: social[2] === '1' } : null, // allowed embeds
    lists: (() => { try { return decodeURIComponent(c.__pd_lists || ''); } catch { return ''; } })().split(',').filter((x) => /^[a-z]{2,12}$/.test(x)).slice(0, 20),
    cf: /^[a-f0-9]{16}$/.test(c.__pd_cf || '') ? c.__pd_cf : '',
    strict: c.__pd_etp === 'strict',
    httpsOnly: c.__pd_https === '1',
    httpOk: cookieList(c.__pd_http_ok),
    safeSites: safe[0] !== '0',
    safeDownloads: safe[0] !== '0' && safe[1] !== '0',
    warnUnwanted: safe[0] !== '0' && safe[1] !== '0' && safe[2] !== '0',
    safeSkip: cookieList(c.__pd_safe_skip),
  });
}
function dnsPrefsOf(req) {
  let p;
  try { p = JSON.parse(decodeURIComponent(cookiesOf(req).__pd_dns || '')) || {}; } catch { p = {}; }
  return p;
}
// Requests for these can go over HTTP/2 to the site (see proxy/upstream.js).
const STATIC_DEST = new Set(['script', 'style', 'image', 'font']);
// Requests that may share the site's HTTP/2 connection (see proxy/upstream.js): static
// files, and GET fetch()/XHR calls ("empty"), which would otherwise each wait for a new
// HTTP/1.1 connection (2-3 round trips) whenever the page has more than one going.
const isH2Dest = (dest) => STATIC_DEST.has(dest) || dest === 'empty';
// (Browsers leave Sec-Fetch-Dest out on plain http:// addresses other than localhost: go by what the page accepts.)
const isPageLoad = (req) => { const d = req.headers['sec-fetch-dest']; return d ? isNavDest(d) : /text\/html/.test(req.headers.accept || ''); };
const isNavDest = (dest) => dest === 'iframe' || dest === 'frame' || dest === 'document';
// A web worker's script: gets the worker hooks in front (see PreludeTransform).
const isWorkerDest = (dest) => dest === 'worker' || dest === 'sharedworker';

function sendWarning(res, status, page) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(safety.warningPage(page).replace('</body>', () => tellApp(res, { __pd: 'error', status, title: page.title, detail: page.text, warning: true }) + '</body>'));
}
const exceptionLink = (kind, host, to) =>
  `/__pd/exception?kind=${kind}&host=${encodeURIComponent(host)}&to=${encodeURIComponent(to)}`;

// HTTPS-Only Mode: the secure version of a page couldn't be loaded.
function httpsUnavailable(res, target) {
  const http = new URL(target.href);
  http.protocol = 'http:';
  sendWarning(res, 502, {
    title: 'Secure site not available',
    text: `You've turned on HTTPS-Only Mode for extra security, and an HTTPS version of ${target.hostname} isn't available.`,
    detail: 'Most likely, the website simply doesn\'t support HTTPS. If you continue, what you see and send on this site can be read or changed by others on the network.',
    buttons: [{ label: 'Go back', back: true, primary: true }, { label: 'Continue to HTTP site', href: exceptionLink('http', target.hostname, toProxyPath(http)) }],
  });
}

function proxyRequest(req, res) {
  const target = fromProxyPath(req.url);
  if (!target) return errorPage(res, 400, 'Bad address', "That doesn't look like a valid web address.");

  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHost(host)) {
    return errorPage(res, 403, 'Address blocked', `${host} is a private address, which the browser won't open.`);
  }

  const prefs = privacyPrefs(req);
  const dest = req.headers['sec-fetch-dest'];
  const isNav = isNavDest(dest);

  // "Download anyway" on a download warning: a one-time marker, not sent to the site.
  const dl = /([?&])__pd_dl=1(&|$)/.exec(target.search);
  if (dl) {
    target.search = target.search.slice(0, dl.index) + (dl[2] ? dl[1] : '') + target.search.slice(dl.index + dl[0].length);
    req.pdDownloadOk = true;
  }
  // Back/Forward in the tab UI: a one-time marker, not sent to the site (see histReplay).
  const hm = HIST_RE.exec(target.search);
  if (hm) {
    target.search = target.search.slice(0, hm.index) + (hm[2] ? hm[1] : '') + target.search.slice(hm.index + hm[0].length);
    req.pdHist = true;
  }

  // HTTPS-Only Mode: load the https:// version instead (unless you made an exception).
  let upgraded = false;
  if (prefs.httpsOnly && target.protocol === 'http:' && !prefs.httpOk.has(host)) {
    if (target.port === '80') target.port = '';
    target.protocol = 'https:';
    upgraded = true;
  }

  // Deceptive content and dangerous software protection: known phishing and malware sites.
  if (isNav && prefs.safeSites && !prefs.safeSkip.has(host)) {
    const threat = safety.threatOf(host);
    if (threat) {
      req.resume();
      const phishing = threat === 'phishing';
      return sendWarning(res, 403, {
        tone: 'danger',
        title: phishing ? 'Deceptive site ahead' : 'This site may harm your device',
        text: phishing
          ? `The browser blocked ${host} because it may trick you into doing something dangerous, like installing software or giving away personal information such as passwords or card numbers.`
          : `The browser blocked ${host} because it's known to spread malware: software that can steal your information or damage your device.`,
        detail: `This site is on a public list of ${phishing ? 'phishing sites (Phishing Army)' : 'malware sites (URLhaus by abuse.ch)'}. You can turn this protection off in Settings > Privacy and security.`,
        buttons: [{ label: 'Go back (recommended)', back: true, primary: true }, { label: 'Ignore the risk', href: exceptionLink('safe', host, toProxyPath(target)) }],
      });
    }
  }

  if (isNav) noteDocument(req, target);

  // Ad blocking: check the request against the filter lists, based on which page made it.
  // (Pages you open yourself from the address bar are never blocked.)
  let page = realUrlFromReferer(req);
  if (!page && !isNav) {
    const site = lastSite(req);
    if (site) page = new URL(site);
  }
  // A file an https page asks for over http://: a browser would upgrade it (or
  // block it), so fetch the https:// version. The browser runs on http://localhost,
  // so pages building URLs from location.protocol or "//host/..." end up here;
  // DuckDuckGo's results script did, and its http server took ~5 s to answer.
  if (target.protocol === 'http:' && dest && !isNav && page && page.protocol === 'https:' && !net.isIP(host)) {
    if (target.port === '80') target.port = '';
    target.protocol = 'https:';
  }
  // Cookies: Strict tracking protection (and Lion Shields' "Block third-party cookies")
  // means none for other sites' content on a page; "Block all cookies" means none at all.
  // Lion Shields down for the site: no cookie blocking there.
  const thirdParty = !!page && adblock.baseDomain(host.toLowerCase()) !== adblock.baseDomain(page.hostname.toLowerCase());
  const shieldSite = page ? page.hostname : isNav ? host : '';
  const lionUp = !!prefs.cookies && shieldsUp(req, shieldSite);
  const ckRule = siteCookieRule(req, host, page ? page.hostname : '');
  req.pdNoCookies = ckRule !== null ? ckRule : prefs.cookies
    ? lionUp && (prefs.cookies === 'all' || (prefs.cookies === '3p' && thirdParty))
    : prefs.strict && thirdParty;
  req.pdUpgraded = upgraded && isNav;
  const isAd = !!page && (adblock.isBlocked(host.toLowerCase(), (target.pathname + target.search).toLowerCase(), page.hostname, dest, prefs.strict && !prefs.adsOnly, blockOpts(req)) ||
    (socialBlocked(prefs, host.toLowerCase(), page.hostname.toLowerCase()) && shieldsUp(req, page.hostname)));
  if (isAd && adblockOn(req, page.hostname)) {
    recordBlocked(req, page.hostname, host.toLowerCase());
    return blockedResponse(req, res, target, dest);
  }
  if (page) recordBlocked(req, page.hostname, host.toLowerCase(), true);
  // With uBlock Origin off (removed, or off for this site), ads still load, but marked
  // "don't save", so the browser can't run a saved copy once uBlock Origin is back on.
  const noStore = isAd;

  // Back/Forward to a page this browser already has: replay it, like a browser's cache.
  if (req.pdHist && isNav && (req.method === 'GET' || req.method === 'HEAD') && histReplay(req, res, target)) return;
  // A normal load of the page that was just replayed (Reload, or a new search on the
  // same page): what it asks for comes fresh. Frames inside it have other paths.
  if (isNav && !req.pdHist) {
    const sid = cookiesOf(req).__pd_sid;
    const r = sid && histReplayed.get(sid);
    if (r && r.page === target.origin + target.pathname) histReplayed.delete(sid);
  }
  // The results data of a search page that was just replayed.
  if (!isNav && req.method === 'GET' && isSearchData(target) && histReplayData(req, res, target)) return;

  // Shared cache for static files.
  const cacheKey = target.origin + target.pathname + target.search;
  const hit = !noStore && cache.lookup(cacheKey, req);
  if (hit) {
    // Expired a little while ago? Still serve it now, and fetch a fresh copy for next time.
    if (hit.stale && cache.claimRefresh(hit.entry)) refreshInBackground(req, target, cacheKey);
    // Stylesheets are kept as the site sent them, so they're rewritten on the way out.
    if (/text\/css/i.test(hit.entry.raw['content-type'] || '')) {
      // The browser already has this version: no need to send (or rewrite) it again.
      const etag = hit.entry.raw.etag;
      if (etag && req.headers['if-none-match'] === etag) {
        res.writeHead(304, { etag, 'cache-control': hit.entry.raw['cache-control'] || '' });
        return res.end();
      }
      return handleResponse(req, res, cachedStream(hit.entry), target, cacheKey, false);
    }
    // A worker's script is kept as the site sent it too: the hooks go in on the way out.
    if (isWorkerDest(dest)) return handleResponse(req, res, cachedStream(hit.entry), target, cacheKey, false);
    return cache.send(hit.entry, req, res);
  }

  // `from`: where the file is fetched. Its own address, or GitHub when a code host refuses it (proxy/codehost.js).
  const fetchUpstream = (from = codehost.source(target), tried = 0) => {
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const headers = buildRequestHeaders(req, from);
    // A body of unknown length (sent chunked, or over HTTP/2 without a length): say it's
    // chunked. Node only does that by itself for some methods; a DELETE or PATCH body
    // would otherwise go out with nothing saying where it ends.
    if (hasBody && !req.headers['content-length'] &&
        (req.headers['transfer-encoding'] || (req.httpVersionMajor === 2 && !(req.stream && req.stream.endAfterHeaders)))) {
      headers['transfer-encoding'] = 'chunked';
    }
    const handle = upstream.send(from, {
      method: req.method,
      headers,
      body: hasBody ? req : null,
      timeout: hasBody || !dest || dest === 'empty' ? API_TIMEOUT : UPSTREAM_TIMEOUT,
      maxHeaderSize: MAX_HEADER_SIZE, // YouTube/Google send headers bigger than Node's 16KB default
      static: !hasBody && isH2Dest(dest),
      api: dest === 'empty',
    }, (up) => {
      up.pdSentCookies = !!headers.cookie; // see cache.js: answers to signed-in requests aren't shared
      const again = !hasBody && codehost.next(target, from, up.statusCode, tried);
      if (again) { up.on('error', noop); up.destroy(); return res.destroyed ? undefined : fetchUpstream(again, tried + 1); }
      if (from !== target && up.statusCode === 200) up.headers['cache-control'] = 'public, max-age=86400'; // GitHub says 5 minutes
      // HTTPS-Only Mode: a site that sends the secure page straight back to http:// has no secure version.
      if (req.pdUpgraded && up.statusCode >= 300 && up.statusCode < 400 && up.headers.location) {
        try {
          const to = new URL(up.headers.location, target);
          if (to.protocol === 'http:' && to.hostname === target.hostname) { up.destroy(); return httpsUnavailable(res, target); }
        } catch {}
      }
      handleResponse(req, res, up, target, cacheKey, noStore);
    }, (err) => {
      if (req.pdUpgraded && err.code !== 'EPD_BLOCKED' && err.code !== 'EPD_DOH') return httpsUnavailable(res, target);
      if (!['ENOTFOUND', 'EAI_AGAIN', 'EPD_BLOCKED', 'ECONNRESET', 'EPD_DOH'].includes(err.code)) {
        console.error(`[proxy] ${target.host}: ${err.code || ''} ${err.message}`);
      }
      const [status, title, detail] = friendlyError(err, target.host);
      errorPage(res, status, title, detail);
    });
    res.on('close', () => { if (!res.writableFinished) handle.destroy(); });
  };

  // A page from an https site: its own scripts, stylesheets and images go over a separate
  // HTTP/2 connection (see proxy/upstream.js). Open that one now, alongside the page
  // request, instead of once the page has arrived: the page's first files then skip a
  // TCP + TLS handshake (two round trips) on every site you open.
  if (isNav && req.method === 'GET' && target.protocol === 'https:') upstream.preconnect(target.origin);

  // The browser checking its saved copy of a page the browser rewrote (see checkPageTag):
  // ask the site about its own ETag, or, if this browser's settings changed since, for the whole page.
  const inm = req.headers['if-none-match'];
  if (inm && inm.startsWith('W/"pk')) {
    const siteTag = (req.method === 'GET' || req.method === 'HEAD') && checkPageTag(req, target);
    if (siteTag) { req.pdPageTag = inm; req.headers['if-none-match'] = siteTag; } else delete req.headers['if-none-match'];
  }

  // A page you open: start what it asked for right after it loaded last time (see followUps).
  // (A frame is both: something its page asked for, and a page with follow-ups of its own.)
  if (req.method === 'GET') {
    if (isWorkerDest(dest) && page) noteParent(req, page, target);
    learnFollowUp(req, target, dest, page);
    if (isNav) startFollowUps(req, target);
  }

  // Already being pre-fetched? Join that download (it streams; no waiting for it to finish).
  let early = req.method === 'GET' && !req.headers.range && takePrefetch(req, cacheKey);
  // A follow-up started ahead of time is only used if this request is exactly the one it
  // sent (same cookies, same headers); otherwise it's dropped and this one goes out as usual.
  if (early && early.sent && !sameRequest(early.sent, buildRequestHeaders(req, target))) { early.cancel(); early = null; }
  if (early) {
    return early.attach().then((up) => {
      if (res.destroyed) { if (up) up.destroy(); return; }
      if (!up) return fetchUpstream();
      const again = codehost.next(target, target, up.statusCode, 0);
      if (again) { up.on('error', noop); up.destroy(); return fetchUpstream(again, 1); }
      handleResponse(req, res, up, target, cacheKey, noStore);
    });
  }
  fetchUpstream();
}

// A cached copy, made to look like a fresh response from the site.
function cachedStream(e) {
  const s = new Readable({ read() {} });
  s.statusCode = 200;
  s.headers = e.raw;
  s.complete = true;
  s.fromCache = true;
  s.entry = e;
  s.push(e.body);
  s.push(null);
  return s;
}

// Fetch a fresh copy of a cached file without making anyone wait for it.
function refreshInBackground(req, target, cacheKey) {
  const headers = buildRequestHeaders(req, target);
  delete headers['if-none-match'];
  delete headers['if-modified-since'];
  delete headers.range;
  upstream.send(target, { method: 'GET', headers, body: null, timeout: UPSTREAM_TIMEOUT, maxHeaderSize: MAX_HEADER_SIZE, static: true }, (up) => {
    up.pdSentCookies = !!headers.cookie;
    const h = {};
    for (const [k, v] of Object.entries(up.headers)) if (!DROP_RES.has(k)) h[k] = v;
    cache.capture(cacheKey, req, up, h);
    up.on('error', noop);
    up.resume();
  }, noop);
}

// ---------- Back and Forward ----------
// A browser answers Back/Forward from its cache without asking the site again
// (unless the page said "no-store"). The browser's tabs move through their history
// with fresh loads, so the server keeps each page it rewrote for this browser and
// replays it when the tab UI asks for one with the one-time __pd_hist=1 marker.
// Per browser (__pd_sid) and per settings (the page depends on them); never for
// no-store pages, other methods or errors; for 30 minutes.
const HIST_TTL = 30 * 60 * 1000;
const HIST_PER_SID = 30;
const HIST_ITEM_MAX = 4 * 1024 * 1024;
const HIST_TOTAL_MAX = 128 * 1024 * 1024;
const HIST_RE = /([?&])__pd_hist=1(&|$)/;
const hist = new Map();    // key -> { sid, at, headers, body }
const histSid = new Map(); // sid -> keys, oldest first
let histBytes = 0;

function histKey(req, target) {
  const c = cookiesOf(req);
  const sid = c.__pd_sid;
  if (!sid || sid.length > 64) return null;
  const settings = Object.keys(c).filter((k) => k.startsWith('__pd_') && k !== '__pd_last' && k !== '__pd_sid')
    .sort().map((k) => k + '=' + c[k]).join(';');
  return sid + '|' + crypto.createHash('sha1').update(settings).digest('base64url').slice(0, 16) + '|' + target.href;
}
function histDrop(key) {
  const e = hist.get(key);
  if (!e) return;
  hist.delete(key);
  histBytes -= e.body.length;
  const keys = histSid.get(e.sid);
  if (!keys) return;
  const i = keys.indexOf(key);
  if (i !== -1) keys.splice(i, 1);
  if (!keys.length) histSid.delete(e.sid);
}
function histPut(key, sid, headers, body) {
  if (body.length > HIST_ITEM_MAX) return;
  histDrop(key);
  hist.set(key, { sid, at: Date.now(), headers, body });
  histBytes += body.length;
  let keys = histSid.get(sid);
  if (!keys) histSid.set(sid, (keys = []));
  keys.push(key);
  while (keys.length > HIST_PER_SID) histDrop(keys[0]);
  for (const k of hist.keys()) { if (histBytes <= HIST_TOTAL_MAX) break; histDrop(k); }
}
setInterval(() => {
  const cutoff = Date.now() - HIST_TTL;
  for (const [k, e] of hist) if (e.at < cutoff) histDrop(k);
}, 60 * 1000).unref();

// Keep the rewritten page as it streams to the browser.
function histCapture(req, target, up, transform, headers) {
  const key = histKey(req, target);
  if (!key) return;
  const sid = cookiesOf(req).__pd_sid;
  const chunks = [];
  let size = 0;
  transform.on('data', (c) => {
    if (size > HIST_ITEM_MAX) return;
    size += c.length;
    if (size > HIST_ITEM_MAX) chunks.length = 0; else chunks.push(c);
  });
  transform.on('end', () => {
    if (size > HIST_ITEM_MAX || up.complete === false) return;
    const h = { ...headers };
    for (const k of ['set-cookie', 'content-encoding', 'content-length']) delete h[k];
    histPut(key, sid, h, Buffer.concat(chunks));
  });
}

// A search results page also loads its results as data (DuckDuckGo: links.duckduckgo.com/d.js).
// A browser restores both on Back; so while a replayed search page loads, its results
// data is replayed too. Any normal page load (Reload, a new search) ends that.
const isSearchData = (t) => t.hostname === 'links.duckduckgo.com' && t.pathname === '/d.js';
// Its address carries IDs DuckDuckGo's script makes up on every page load (for its
// own performance tracking); they don't change the results, so they're left out
// when matching. Anything else that differs means it's not the same results.
const VOLATILE_PARAMS = ['perf_id', 'parent_perf_id', 'perf_sampled', 'journey_id'];
function searchDataKeyTarget(t) {
  const u = new URL(t.href);
  for (const p of VOLATILE_PARAMS) u.searchParams.delete(p);
  return u;
}
const histReplayed = new Map(); // sid -> { page, at }: the page last replayed for it
setInterval(() => {
  const cutoff = Date.now() - 60 * 1000;
  for (const [sid, r] of histReplayed) if (r.at < cutoff) histReplayed.delete(sid);
}, 60 * 1000).unref();

function histCaptureData(req, target, up, headers) {
  const key = histKey(req, searchDataKeyTarget(target));
  if (!key) return;
  const sid = cookiesOf(req).__pd_sid;
  const chunks = [];
  let size = 0;
  up.on('data', (c) => { size += c.length; if (size <= 512 * 1024) chunks.push(c); });
  up.on('end', () => {
    if (size > 512 * 1024 || up.complete === false) return;
    const h = { ...headers };
    delete h['set-cookie'];
    histPut(key, sid, h, Buffer.concat(chunks)); // kept exactly as sent (still compressed)
  });
}

function histReplayData(req, res, target) {
  const sid = cookiesOf(req).__pd_sid;
  const r = sid && histReplayed.get(sid);
  if (!r || Date.now() - r.at > 60 * 1000) return false;
  const key = histKey(req, searchDataKeyTarget(target));
  const e = key && hist.get(key);
  if (!e || Date.now() - e.at > HIST_TTL) return false;
  req.resume();
  res.writeHead(200, { ...e.headers, 'content-length': e.body.length, 'x-halo-history': '1' });
  res.end(req.method === 'HEAD' ? undefined : e.body);
  return true;
}

function histReplay(req, res, target) {
  const key = histKey(req, target);
  const e = key && hist.get(key);
  if (!e || Date.now() - e.at > HIST_TTL) return false;
  histReplayed.set(cookiesOf(req).__pd_sid, { page: target.origin + target.pathname, at: Date.now() });
  req.resume();
  const h = { ...e.headers, 'x-halo-history': '1' };
  const [enc, compressor] = compressorFor(req);
  if (!compressor) {
    h['content-length'] = e.body.length;
    res.writeHead(200, h);
    res.end(req.method === 'HEAD' ? undefined : e.body);
  } else {
    h['content-encoding'] = enc;
    res.writeHead(200, h);
    pipeline(Readable.from([e.body]), compressor, res, (err) => { if (err) res.destroy(); });
  }
  return true;
}

// ---------- pre-fetching ----------
// While a page's HTML streams through, start downloading its scripts and
// stylesheets straight away, so they're ready (or on the way) when the browser
// asks for them. Only for this browser (keyed by its __pd_sid), only on the
// first visit to a site in a while, and nothing the ad blocker would block.
const PREFETCH_TTL = 20 * 1000;
const PREFETCH_MAX = 4 * 1024 * 1024;
// All pre-fetches together may hold this much while they wait for the browser
// (anyone can ask for pre-loads, so without a total a few busy clients could fill memory).
const PREFETCH_TOTAL_MAX = (Number(process.env.PREFETCH_MB) || 128) * 1024 * 1024;
let prefetchBytes = 0;
const prefetches = new Map(); // "sid|url" -> Early
const recentVisits = new Map(); // "sid|origin" -> expiry

const sidOf = (req) => cookiesOf(req).__pd_sid;

function shouldPrefetch(req, page) {
  const sid = sidOf(req);
  if (!sid) return false;
  const key = sid + '|' + page.origin;
  const until = recentVisits.get(key);
  // Repeat visits: the browser's own cache usually has these files already.
  if (until && until > Date.now()) return false;
  if (recentVisits.size > 20000) recentVisits.clear();
  recentVisits.set(key, Date.now() + 30 * 60 * 1000);
  return true;
}

// A stylesheet's @imports are fetched one after another (each waits for the sheet that
// names it), a round trip to the site each. While a pre-fetched stylesheet comes in,
// read its @imports and pre-fetch those too, so the whole chain downloads at once.
const CSS_IMPORT_RE = /@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?/gi;
const IMPORT_DEPTH = 4;
// A chain of @imports also holds up the images its stylesheets name: the browser only asks
// for a background image once every sheet is in and it knows the image is used. So while
// a chain loads, its first few images are fetched too.
const CSS_IMAGE_RE = /url\(\s*(["']?)([^"')\s]+\.(?:png|jpe?g|gif|webp|avif|svg)(?:\?[^"')\s]*)?)\1\s*\)/gi;
const CHAIN_IMAGES = 4;
const IMAGE_ACCEPT = 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';
function prefetchImports(up, base, each, eachImage) {
  const dec = decompressorFor((up.headers['content-encoding'] || '').trim().toLowerCase());
  if (dec === undefined) return;
  let text = '';
  let done = false;
  const scan = () => {
    if (done) return;
    done = true;
    up.removeListener('data', feed);
    if (dec) dec.destroy();
    let m;
    let imports = 0;
    CSS_IMPORT_RE.lastIndex = 0;
    while ((m = CSS_IMPORT_RE.exec(text))) {
      if (/^data:/i.test(m[2])) continue;
      imports++;
      try { each(new URL(m[2], base).href); } catch {}
    }
    // Part of a chain (it imports, or was imported): its images, outside @font-face.
    if (eachImage && (imports || eachImage.inChain)) {
      CSS_IMAGE_RE.lastIndex = 0;
      while ((m = CSS_IMAGE_RE.exec(text))) {
        if (/@font-face[^}]*$/i.test(text.slice(Math.max(0, m.index - 300), m.index))) continue;
        let u;
        try { u = new URL(m[2], base).href; } catch { continue; }
        if (eachImage(u) === false) break;
      }
    }
    text = '';
  };
  // @import must come before any other rule, so the start of the file is enough.
  const add = (s) => { text += s; if (text.length > 64 * 1024) scan(); };
  const feed = dec ? (c) => { if (!done) dec.write(c); } : (c) => add(c.toString('latin1'));
  if (dec) {
    dec.on('data', (c) => { if (!done) add(c.toString('latin1')); });
    dec.on('error', () => { done = true; up.removeListener('data', feed); });
    dec.on('end', scan);
  }
  up.on('data', feed);
  up.once('end', () => (dec ? !done && dec.end() : scan()));
  up.once('error', () => { done = true; });
}

function prefetch(req, page, url, adOn, depth = 0, accept = '*/*', chain = null) {
  let target;
  try { target = new URL(url); } catch { return; }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') return;
  const host = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isBlockedHost(host)) return;
  if (adOn && adblock.isBlocked(host, (target.pathname + target.search).toLowerCase(), page.hostname, null, false, blockOpts(req))) return;
  const key = target.origin + target.pathname + target.search;
  if (cache.has(key)) return;
  const pk = sidOf(req) + '|' + key;
  if (prefetches.has(pk) || prefetches.size > 5000) return;

  const headers = {
    host: target.host,
    accept,
    'accept-encoding': upstreamEncodings(req),
  };
  const referer = refererFor(page, target);
  if (referer) headers.referer = referer;
  if (req.headers['user-agent']) headers['user-agent'] = req.headers['user-agent'];
  if (req.headers['accept-language']) headers['accept-language'] = req.headers['accept-language'];
  // Same cookie rules as the browser's own request for it will have (see proxyRequest).
  const prefs = privacyPrefs(req);
  const thirdParty = adblock.baseDomain(host) !== adblock.baseDomain(page.hostname.toLowerCase());
  const ckRule = siteCookieRule(req, host, page.hostname);
  const noCookies = ckRule !== null ? ckRule : prefs.cookies
    ? shieldsUp(req, page.hostname) && (prefs.cookies === 'all' || (prefs.cookies === '3p' && thirdParty))
    : prefs.strict && thirdParty;
  const cookie = noCookies ? '' : forwardCookies(req.headers.cookie, target.hostname, jarPrefix(req));
  if (cookie) headers.cookie = cookie;
  if (cookiesOf(req).__pd_gpc === '1') headers['sec-gpc'] = '1';
  if (extOn(req, extensions.PRIVACY_BADGER_ID)) { headers.dnt = '1'; headers['sec-gpc'] = '1'; }

  const early = new Early(() => prefetches.delete(pk));
  const from = codehost.source(target);
  headers.host = from.host;
  upstream.send(from, { method: 'GET', headers, body: null, timeout: UPSTREAM_TIMEOUT, maxHeaderSize: MAX_HEADER_SIZE, static: true },
    (up) => {
      up.pdSentCookies = !!cookie;
      early.start(up);
      if (depth < IMPORT_DEPTH && up.statusCode === 200 && /text\/css/i.test(up.headers['content-type'] || '')) {
        // One count of images for the whole chain.
        const c = chain || { images: 0 };
        const eachImage = (u) => {
          if (c.images >= CHAIN_IMAGES) return false;
          c.images++;
          prefetch(req, page, u, adOn, IMPORT_DEPTH, IMAGE_ACCEPT);
        };
        eachImage.inChain = depth > 0;
        prefetchImports(up, target, (u) => prefetch(req, page, u, adOn, depth + 1, '*/*', c), eachImage);
      }
    }, () => early.fail());
  prefetches.set(pk, early);
  setTimeout(() => { if (!early.taken) { early.cancel(); prefetches.delete(pk); } }, PREFETCH_TTL).unref();
}

// "Preload pages" (Settings > Performance): the UI (or a proxied page) says which page
// you're probably about to open: a link you're pointing at, the suggestion you picked,
// what you typed. Start downloading it now; when the tab really asks for it,
// proxyRequest() joins this download (takePrefetch) instead of starting from zero.
function preloadPage(req, res) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
  req.on('end', () => {
    res.writeHead(204, { 'cache-control': 'no-store' });
    res.end();
    let target;
    try { target = new URL(body.trim()); } catch { return; }
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return;
    target.hash = '';
    const host = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (isBlockedHost(host)) return;
    const prefs = privacyPrefs(req);
    // Same address the real request will end up with (see proxyRequest).
    if (prefs.httpsOnly && target.protocol === 'http:' && !prefs.httpOk.has(host)) {
      if (target.port === '80') target.port = '';
      target.protocol = 'https:';
    }
    if (prefs.safeSites && !prefs.safeSkip.has(host) && safety.threatOf(host)) return;
    const sid = sidOf(req);
    if (!sid) return;
    const key = target.origin + target.pathname + target.search;
    const pk = sid + '|' + key;
    if (prefetches.has(pk) || prefetches.size > 5000) return;

    // Ask for it the way the browser would when you open it in a tab.
    const from = codehost.source(target);
    const headers = buildRequestHeaders(req, from);
    for (const k of ['content-type', 'content-length', 'origin', 'referer', 'priority', 'sec-fetch-dest', 'sec-fetch-mode', 'sec-fetch-site', 'sec-fetch-user']) delete headers[k];
    Object.assign(headers, {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none', 'sec-fetch-user': '?1',
      'upgrade-insecure-requests': '1',
    });
    const early = new Early(() => prefetches.delete(pk));
    upstream.send(from, { method: 'GET', headers, body: null, timeout: UPSTREAM_TIMEOUT, maxHeaderSize: MAX_HEADER_SIZE, static: false },
      (up) => { up.pdSentCookies = !!headers.cookie; early.start(up); }, () => early.fail());
    prefetches.set(pk, early);
    setTimeout(() => { if (!early.taken) { early.cancel(); prefetches.delete(pk); } }, PREFETCH_TTL).unref();
  });
}

// ---------- follow-ups ----------
// A page often asks for more right after it loads: its frames, and data with fetch()/XHR.
// The browser only asks once the page is in, so a repeat visit costs two round trips to
// the site in a row (checking the page, then those). The browser remembers which of these
// GET requests each page made for this browser (__pd_sid), and on the next visit sends
// them alongside the page itself. When the browser's own request comes, it joins that
// download, but only if it's exactly the request that was sent (same headers, same
// cookies); anything else goes out as usual and the early copy is thrown away.
// Only the page's own site (never other sites, so never ads or trackers), never with
// Authorization headers or event streams, and only for requests made within a few
// seconds of the page loading.
const FOLLOW_WINDOW = 8000;
const FOLLOW_PER_PAGE = 12;
const FOLLOW_PAGES_MAX = 2000;
const FOLLOW_DEST = new Set(['empty', 'iframe', 'frame']);
// Headers that are about the browser's own copy (or are just hints): not part of "the same request".
const FOLLOW_SKIP = new Set(['if-none-match', 'if-modified-since', 'if-match', 'if-unmodified-since', 'if-range', 'cache-control', 'pragma', 'priority']);
const followUps = new Map(); // "sid|page" -> { at, items: Map(url -> { dest, headers, cookies }) }
const pageKeyOf = (u) => u.origin + u.pathname + u.search;

function sameRequest(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (FOLLOW_SKIP.has(k)) continue;
    if (String(a[k] ?? '') !== String(b[k] ?? '')) return false;
  }
  return true;
}

function startFollowUps(req, target) {
  const sid = sidOf(req);
  if (!sid || sid.length > 64) return;
  const key = sid + '|' + pageKeyOf(target);
  const last = followUps.get(key);
  // What this visit asks for is learned afresh (things the page stopped asking for drop out).
  followUps.delete(key);
  followUps.set(key, { at: Date.now(), items: new Map() });
  if (followUps.size > FOLLOW_PAGES_MAX) followUps.delete(followUps.keys().next().value);
  if (!last || Date.now() - last.at > 6 * 60 * 60 * 1000) return;
  for (const [url, item] of last.items) {
    let t;
    try { t = new URL(url); } catch { continue; }
    if (isBlockedHost(t.hostname.replace(/^\[|\]$/g, '').toLowerCase()) || cache.has(url) || codehost.source(t) !== t) continue;
    const pk = sid + '|' + url;
    if (prefetches.has(pk) || prefetches.size > 5000) continue;
    const headers = { ...item.headers };
    if (item.cookies) {
      const cookie = forwardCookies(req.headers.cookie, t.hostname, jarPrefix(req));
      if (cookie) headers.cookie = cookie;
    }
    const api = item.dest === 'empty';
    const early = new Early(() => prefetches.delete(pk));
    early.sent = headers;
    upstream.send(t, { method: 'GET', headers, body: null, timeout: api ? API_TIMEOUT : UPSTREAM_TIMEOUT, maxHeaderSize: MAX_HEADER_SIZE, static: api, api },
      (up) => { up.pdSentCookies = !!headers.cookie; early.start(up); }, () => early.fail());
    prefetches.set(pk, early);
    setTimeout(() => { if (!early.taken) { early.cancel(); prefetches.delete(pk); } }, PREFETCH_TTL).unref();
  }
}

// Which page each frame and worker belongs to. A frame's Referer often can't say: pages
// show their real path in the address, so a page at "/" sends just "/", like the browser's
// own start page (frames are noted from the page's HTML instead). A worker's requests
// name the worker's script; they count as its page's.
const frameRefs = new Map();  // "sid|frame address" -> page address
const workerRefs = new Map(); // "sid|worker script address" -> page address
function noteRef(map, req, page, u) {
  const sid = sidOf(req);
  if (!sid || sid.length > 64 || (u.protocol !== 'https:' && u.protocol !== 'http:')) return;
  const key = sid + '|' + pageKeyOf(u);
  map.delete(key);
  map.set(key, pageKeyOf(page));
  if (map.size > 20000) map.delete(map.keys().next().value);
}
const noteFrame = (req, page, u) => noteRef(frameRefs, req, page, u);
const noteParent = (req, page, u) => noteRef(workerRefs, req, page, u);

function learnFollowUp(req, target, dest, page) {
  if (!FOLLOW_DEST.has(dest) || req.headers.range || req.headers.authorization) return;
  if (/text\/event-stream/i.test(req.headers.accept || '')) return;
  const sid = sidOf(req);
  if (!sid) return;
  const parent = !page ? dest !== 'empty' && frameRefs.get(sid + '|' + pageKeyOf(target))
    : dest === 'empty' && workerRefs.get(sid + '|' + pageKeyOf(page));
  if (parent) { try { page = new URL(parent); } catch {} }
  if (!page) return;
  const entry = followUps.get(sid + '|' + pageKeyOf(page));
  if (!entry || entry.items.size >= FOLLOW_PER_PAGE || Date.now() - entry.at > FOLLOW_WINDOW) return;
  if (adblock.baseDomain(target.hostname.toLowerCase()) !== adblock.baseDomain(page.hostname.toLowerCase())) return;
  const url = target.origin + target.pathname + target.search;
  if (url.length > 2048 || url === pageKeyOf(page)) return;
  const headers = buildRequestHeaders(req, target);
  const cookies = 'cookie' in headers;
  delete headers.cookie;
  for (const k of FOLLOW_SKIP) delete headers[k];
  entry.items.set(url, { dest, headers, cookies });
}

// A pre-fetch in progress. Keeps what has arrived until the browser asks for it,
// then hands over a live stream: the stored bytes first, the rest as they come in.
class Early {
  constructor(drop) {
    this.drop = drop;
    this.up = null;
    this.chunks = [];
    this.size = 0;
    this.done = false;
    this.failed = false;
    this.taken = false;
    this.out = null;
    this.headReady = new Promise((resolve) => { this.resolveHead = resolve; });
  }
  start(up) {
    this.up = up;
    this.resolveHead(true);
    up.on('data', (c) => {
      // Handed over: pass it on at the browser's pace, instead of holding the rest of a
      // big file in memory because the browser reads it slower than the site sends it.
      if (this.out) { if (!this.out.push(c)) up.pause(); return; }
      if (!this.chunks) return; // cancelled
      this.size += c.length;
      prefetchBytes += c.length;
      if (this.size > PREFETCH_MAX || prefetchBytes > PREFETCH_TOTAL_MAX) { this.cancel(); this.drop(); return; }
      this.chunks.push(c);
    });
    up.on('end', () => {
      this.done = true;
      if (this.out) { this.out.complete = true; this.out.push(null); }
    });
    up.on('error', () => this.fail());
    up.on('close', () => { if (!this.done) this.fail(); });
  }
  // Give the stored bytes back to the total (handed to the browser, or thrown away).
  release() {
    prefetchBytes -= this.size;
    this.size = 0;
    if (!this.out) this.chunks = null;
  }
  fail() {
    if (this.done || this.failed) return;
    this.failed = true;
    this.resolveHead(false);
    this.release();
    if (this.out) this.out.destroy(new Error('pre-fetch failed'));
  }
  cancel() {
    if (this.up) this.up.destroy();
    this.release();
    this.fail();
  }
  // Resolves to a response-like stream, or null if the pre-fetch didn't work out.
  attach() {
    this.taken = true;
    return this.headReady.then((ok) => {
      if (!ok || (this.failed && !this.done) || !this.chunks) return null;
      const up = this.up;
      const out = new Readable({ read() { if (up.isPaused()) up.resume(); } });
      out.statusCode = up.statusCode;
      out.headers = up.headers;
      out.pdSentCookies = up.pdSentCookies;
      out.complete = false;
      // The browser went away before the end: stop the download too.
      out.on('close', () => { if (!this.done) up.destroy(); });
      for (const c of this.chunks) out.push(c);
      this.chunks = null;
      this.release();
      if (this.done) { out.complete = true; out.push(null); } else this.out = out;
      return out;
    });
  }
}

function takePrefetch(req, key) {
  const sid = sidOf(req);
  if (!sid) return null;
  const pk = sid + '|' + key;
  const p = prefetches.get(pk);
  if (p) prefetches.delete(pk);
  return p || null;
}

function handleResponse(req, res, up, target, cacheKey, noStore) {
  // The browser already gave up on this request: nothing to send it to.
  if (res.destroyed || res.writableEnded) { up.destroy(); return; }
  const status = up.statusCode;
  const secure = isSecureRequest(req);
  const h = {};
  for (const [k, v] of Object.entries(up.headers)) {
    if (!DROP_RES.has(k)) h[k] = v;
  }
  // Cookies only ever go out rewritten into the site's jar (below). Left in, a site's own
  // Set-Cookie would reach the browser untouched whenever none were kept (cookies blocked,
  // or all of them invalid), landing on the browser's address under the site's names.
  delete h['set-cookie'];
  if (noStore) {
    delete h.etag;
    delete h['last-modified'];
    delete h.expires;
    h['cache-control'] = 'no-store';
  }

  if (up.headers.location) {
    try { h.location = toProxyPath(new URL(up.headers.location, target)) || up.headers.location; } catch {}
  }
  if (up.headers.refresh) {
    const r = rewriteRefresh(up.headers.refresh, target.href);
    if (r) h.refresh = r;
  }
  // Strict tracking protection: other sites' content on a page can't set cookies.
  const cookies = req.pdNoCookies ? [] : (up.headers['set-cookie'] || []).map((c) => rewriteSetCookie(c, target, secure, jarPrefix(req))).filter(Boolean);
  if (cookies.length) cookies.push(...cookieBudget(req, cookies));
  // A file instead of a page: the page in the frame stays where it is, and nothing in it would ever say the wait is over.
  // So the browser around it is told, with a note that lasts a few seconds (js/engine.js reads it).
  if (EMBEDDED && /^(document|iframe|frame)$/.test(req.headers['sec-fetch-dest'] || '') && up.statusCode === 200 && safety.isDownload(up.headers)) cookies.push(`__pd_dl=${encodeURIComponent((safety.downloadName(up.headers, target) || 'file').slice(0, 120))}; Path=/; Max-Age=20; SameSite=Lax`);

  // Downloads you open in a tab: block ones from malware sites, and warn before program files.
  if (status === 200 && !req.pdDownloadOk && isNavDest(req.headers['sec-fetch-dest']) && safety.isDownload(up.headers)) {
    const prefs = privacyPrefs(req);
    const name = safety.downloadName(up.headers, target) || 'This file';
    const anyway = toProxyPath(target) + (target.search ? '&' : '?') + '__pd_dl=1';
    if (prefs.safeDownloads && safety.isMalware(target.hostname)) {
      up.destroy();
      return sendWarning(res, 403, {
        tone: 'danger',
        title: 'Dangerous download blocked',
        text: `The browser blocked ${name} because ${target.hostname} is known to spread malware.`,
        detail: 'This site is on URLhaus, a public list of malware sites run by abuse.ch.',
        buttons: [{ label: 'Go back (recommended)', back: true, primary: true }, { label: 'Download anyway', href: anyway }],
      });
    }
    if (prefs.warnUnwanted && safety.RISKY_EXT.test(name)) {
      up.destroy();
      return sendWarning(res, 200, {
        title: 'This file could harm your device',
        text: `${name} is a program or installer from ${target.hostname}. Programs you don't recognise can contain unwanted or harmful software.`,
        detail: 'Only download it if you trust this site and were expecting this file.',
        buttons: [{ label: 'Cancel', back: true, primary: true }, { label: 'Download anyway', href: anyway }],
      });
    }
  }

  let type = (up.headers['content-type'] || '').toLowerCase();
  // Pages and scripts from code hosts arrive labelled as plain text (see proxy/codehost.js).
  const better = status === 200 || status === 206 ? codehost.typeFor(target, type, isPageLoad(req)) : '';
  if (better) type = h['content-type'] = better;
  const isHtml = /text\/html|application\/xhtml\+xml/.test(type);
  const isCss = type.includes('text/css');
  const noBody = req.method === 'HEAD' || status === 204 || status === 304 || status < 200;
  const encoding = (up.headers['content-encoding'] || '').trim().toLowerCase();
  const decompress = decompressorFor(encoding);

  // A web worker's script: the worker hooks go in front (proxy/worker-hooks.js), so its
  // own requests go through the browser too. The script itself isn't changed.
  if (isWorkerDest(req.headers['sec-fetch-dest']) && status === 200 && !isHtml && !isCss && !noBody && decompress !== undefined) {
    if (cookies.length) h['set-cookie'] = cookies;
    // Cached as the site sent it, under the headers that go with that (a <script> may
    // load the same file later, straight from the cache).
    if (!cookies.length && !noStore && !up.fromCache) cache.capture(cacheKey, req, up, { ...h });
    delete h['content-length'];
    delete h['content-encoding'];
    delete h['content-md5'];
    const [outEncoding, compressor] = compressorFor(req);
    if (outEncoding) h['content-encoding'] = outEncoding;
    h.vary = 'Accept-Encoding';
    try { res.writeHead(status, h); } catch { return errorPage(res, 502, "Can't show this page", 'The site sent an invalid response.'); }
    const streams = [up];
    if (decompress) streams.push(decompress);
    streams.push(new PreludeTransform(WORKER_PRELUDE));
    if (compressor) streams.push(compressor);
    streams.push(res);
    return pipeline(...streams, (err) => { if (err) res.destroy(); });
  }

  // Fast path: stream untouched (images, video, JS, JSON, fonts...). Stays compressed.
  if (!(isHtml || isCss) || noBody || decompress === undefined) {
    if (cookies.length) h['set-cookie'] = cookies;
    // The site's page hasn't changed, and neither has what the browser adds: the browser's copy is current.
    if (status === 304 && req.pdPageTag) {
      h.etag = req.pdPageTag;
      h['cache-control'] = 'no-cache';
      delete h['last-modified'];
      delete h.expires;
    }
    try { res.writeHead(status, h); } catch { return errorPage(res, 502, "Can't show this page", 'The site sent an invalid response.'); }
    if (!cookies.length && !noStore && !up.fromCache) cache.capture(cacheKey, req, up, h);
    if (status === 200 && isSearchData(target)) {
      watchSearchResults(up, encoding);
      if (req.method === 'GET' && !noStore && !cookies.length) histCaptureData(req, target, up, h);
    }
    return pipeline(up, res, noop);
  }

  // Rewrite path: HTML is streamed through the rewriter, CSS is rewritten whole.
  const charsetMatch = /charset\s*=\s*["']?([\w-]+)/.exec(type);
  const charset = charsetMatch && charsetMatch[1];
  delete h['content-length'];
  delete h['content-encoding'];
  delete h['content-md5'];
  let inject = null;
  if (isHtml) {
    // Rewritten pages depend on your settings (like the ad blocker switch), so the
    // browser checks its copy every time, with an ETag that covers them (see checkPageTag).
    const siteTag = up.headers.etag;
    delete h.etag;
    delete h['last-modified'];
    delete h.expires;
    h['cache-control'] = noStore ? 'no-store' : 'no-cache';
    // Lion Shields > Block scripts: the site's own scripts (inline, files and event
    // handlers) don't run. The browser's page script gets the nonce (HtmlTransform).
    if (scriptsBlocked(req, target)) {
      req.pdNonce = crypto.randomBytes(12).toString('base64').replace(/[^a-zA-Z0-9]/g, '');
      h['content-security-policy'] = `script-src 'nonce-${req.pdNonce}'; worker-src 'none'`;
    }
    inject = req.pdPageInject || pageInject(req, target, adblockOn(req, target.hostname));
    // (Not with a nonce: a saved copy would carry an old one. Not for no-store pages.)
    if (siteTag && status === 200 && !req.pdNonce && !noStore && siteTag.length <= 300) h.etag = pageTag(inject, siteTag);
    // Let file requests to the extra ports say which page they came from.
    h['referrer-policy'] = 'no-referrer-when-downgrade';
  }
  h.vary = 'Accept-Encoding';
  h['content-type'] = isHtml ? 'text/html; charset=utf-8' : 'text/css; charset=utf-8';
  if (cookies.length) h['set-cookie'] = cookies;

  const [outEncoding, compressor] = compressorFor(req);
  if (outEncoding) h['content-encoding'] = outEncoding;
  // Keep the site's original stylesheet, so the next visit skips the download.
  if (isCss && !cookies.length && !noStore && !up.fromCache) cache.capture(cacheKey, req, up, h);

  // A cached stylesheet that was already rewritten for these addresses: send that copy.
  const origins = isCss ? shardOrigins(req) : null;
  const derivedTag = isCss && up.entry ? 'css|' + (origins || []).join(' ') : null;
  const memo = derivedTag && cache.getDerived(up.entry, derivedTag);
  if (memo) {
    if (!compressor) h['content-length'] = memo.length;
    try { res.writeHead(status, h); } catch { return errorPage(res, 502, "Can't show this page", 'The site sent an invalid response.'); }
    if (!compressor) return res.end(memo);
    return pipeline(Readable.from([memo]), compressor, res, (err) => { if (err) res.destroy(); });
  }

  try { res.writeHead(status, h); } catch { return errorPage(res, 502, "Can't show this page", 'The site sent an invalid response.'); }

  const streams = [up];
  if (decompress) streams.push(decompress);
  const transform = isHtml
    ? new HtmlTransform(target, charset, adblockOn(req, target.hostname), req, inject)
    : new CssTransform(target.href, charset, sharder(origins),
      derivedTag ? (out) => cache.setDerived(up.entry, derivedTag, out) : null);
  streams.push(transform);
  // Pages you open: keep the rewritten copy for Back/Forward (not no-store ones).
  if (isHtml && status === 200 && req.method === 'GET' && !noStore && isNavDest(req.headers['sec-fetch-dest']) &&
      !/no-store/i.test(String(up.headers['cache-control'] || ''))) {
    histCapture(req, target, up, transform, h);
  }
  if (compressor) streams.push(compressor);
  streams.push(res);
  pipeline(...streams, (err) => { if (err) res.destroy(); });
}

// ---------- WebSockets: raw TCP pass-through after rewriting the handshake ----------
// Which site opened a WebSocket: the page script says so with a one-time
// __pd_origin marker (browsers send no Referer with WebSockets), removed here.
// Otherwise the page from the Referer, the site in front, or the server itself.
const WS_ORIGIN_RE = /([?&])__pd_origin=([^&]*)(&|$)/;
function wsPageOrigin(req, target) {
  const m = WS_ORIGIN_RE.exec(target.search);
  let origin = null;
  if (m) {
    target.search = target.search.slice(0, m.index) + (m[3] ? m[1] : '') + target.search.slice(m.index + m[0].length);
    try {
      const u = new URL(decodeURIComponent(m[2]));
      if ((u.protocol === 'https:' || u.protocol === 'http:') && u.origin === decodeURIComponent(m[2])) origin = u.origin;
    } catch {}
  }
  if (origin) return origin;
  const page = realUrlFromReferer(req);
  if (page) return page.origin;
  const site = lastSite(req);
  return site || target.origin;
}

function proxyUpgrade(req, socket, head) {
  const target = fromProxyPath(req.url);
  if (!target) return socket.destroy();
  req.pdWsOrigin = wsPageOrigin(req, target); // also takes the marker out of the address
  const host = target.hostname.replace(/^\[|\]$/g, '');
  if (isBlockedHost(host)) return socket.destroy();

  const secure = target.protocol === 'https:';
  const port = Number(target.port) || (secure ? 443 : 80);
  const opts = { host, port, lookup: safeLookup };
  const up = secure
    ? tls.connect({ ...opts, servername: net.isIP(host) ? undefined : host, ALPNProtocols: ['http/1.1'] })
    : net.connect(opts);
  pipeUpgrade(req, socket, head, target, up, secure);
}

// A site has this long to connect and answer a WebSocket handshake. After that the
// connection may stay quiet for as long as it likes (chats, games).
const WS_HANDSHAKE_MS = 20000;

function pipeUpgrade(req, socket, head, target, up, secure) {
  const kill = () => { up.destroy(); socket.destroy(); };
  up.on('error', kill);
  socket.on('error', kill);
  up.on('close', kill);
  socket.on('close', kill);
  up.setTimeout(WS_HANDSHAKE_MS, kill);

  const ready = (fn) => {
    up.once(secure ? 'secureConnect' : 'connect', fn);
  };
  ready(() => {
    up.setNoDelay(true);
    socket.setNoDelay(true);
    let lines = `GET ${target.pathname}${target.search} HTTP/1.1\r\nHost: ${target.host}\r\n`;
    const skip = new Set(['host', 'origin', 'cookie', 'referer']);
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      const kl = k.toLowerCase();
      if (skip.has(kl) || isPrivateHeader(kl)) continue;
      lines += `${k}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    lines += `Origin: ${req.pdWsOrigin || target.origin}\r\n`;
    const wsBlocked = siteCookieRule(req, target.hostname, '') === true;
    const cookie = wsBlocked ? '' : forwardCookies(req.headers.cookie, target.hostname, jarPrefix(req));
    if (cookie) lines += `Cookie: ${cookie}\r\n`;
    up.write(lines + '\r\n');
    if (head && head.length) up.write(head);
    // The site's answer to the handshake can set cookies. Passed on untouched, they'd
    // land on the browser's own address under their real names (where they could even
    // replace the browser's settings), so they're stored in the site's jar like any other.
    // After the handshake's headers, the connection is passed through as is.
    const secureReq = isSecureRequest(req);
    let buf = Buffer.alloc(0);
    const onHead = (chunk) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      const end = buf.indexOf('\r\n\r\n');
      if (end === -1) { if (buf.length > MAX_HEADER_SIZE) kill(); return; }
      up.removeListener('data', onHead);
      up.setTimeout(0);
      up.pause();
      const headLines = buf.subarray(0, end).toString('latin1').split('\r\n').map((line, i) => {
        const c = line.indexOf(':');
        if (i === 0 || c < 1 || line.slice(0, c).trim().toLowerCase() !== 'set-cookie') return line;
        if (wsBlocked) return null;
        const r = rewriteSetCookie(line.slice(c + 1).trim(), target, secureReq, jarPrefix(req));
        return r ? `Set-Cookie: ${r}` : null;
      }).filter((line) => line !== null);
      socket.write(headLines.join('\r\n') + '\r\n\r\n');
      const rest = buf.subarray(end + 4);
      if (rest.length) socket.write(rest);
      buf = null;
      up.pipe(socket);
    };
    up.on('data', onHead);
    socket.pipe(up);
  });
}

// ---------- static UI ----------
// UI files are kept in memory (re-read only when they change on disk), answered with
// 304 when the browser already has them, and compressed once for remote browsers
// (script.js and styles.css shrink to about a fifth).
const uiCache = new Map(); // file -> { mtimeMs, size, doc }

function loadUi(file, cb) {
  fs.stat(file, (err, st) => {
    if (err) return cb(err);
    const c = uiCache.get(file);
    if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) return cb(null, c);
    fs.readFile(file, (err2, data) => {
      if (err2) return cb(err2);
      const entry = { mtimeMs: st.mtimeMs, size: st.size, doc: makeDoc(data) };
      uiCache.set(file, entry);
      cb(null, entry);
    });
  });
}

function serveFile(req, res, file, cacheControl) {
  loadUi(file, (err, entry) => {
    if (err) return errorPage(res, 404, 'Not found', "This page doesn't exist.");
    // Links stamped with a version (/__pd/ui/_v<version>/name, or the older ?v=) never
    // change, so the browser and any CDN can keep them.
    const cc = cacheControl || (/[?&]v=[\w.-]+|^\/__pd\/ui\/_v[\w.-]+\//.test(req.url) ? IMMUTABLE : 'no-cache');
    sendDoc(req, res, entry.doc, MIME[path.extname(file)] || 'application/octet-stream', cc);
  });
}

// The start page, with each UI file's link stamped with its last-modified time
// (/__pd/ui/_v<time>/styles.css), so browsers always pick up a changed file instead of an
// old cached copy. The stamp is part of the path rather than a ?v= query, because CDNs
// such as Bunny can be set to ignore query strings, and then serve the first copy forever.
const STAMP_RE = /(["'])\/__pd\/ui\/([\w.-]+\.(?:css|js|svg))\1/g;
function serveIndex(req, res) {
  loadUi(path.join(PUBLIC, 'index.html'), (err, entry) => {
    if (err) return errorPage(res, 500, 'Something went wrong', "The browser's start page is missing.");
    const html = entry.html || (entry.html = entry.doc.data.toString('utf8'));
    const names = entry.names || (entry.names = [...new Set([...html.matchAll(STAMP_RE)].map((m) => m[2]))]);
    // Looking at ~20 files on every start-page load blocks the server for a moment; a
    // second-old answer is as good (edits still show up on the next reload).
    if (!entry.mtimes || Date.now() - entry.mtimesAt > 1000) {
      const fresh = {};
      for (const name of names) {
        try { fresh[name] = Math.floor(fs.statSync(path.join(PUBLIC, name)).mtimeMs); } catch {}
      }
      entry.mtimes = fresh;
      entry.mtimesAt = Date.now();
    }
    const mtimes = entry.mtimes;
    const key = JSON.stringify(mtimes);
    if (!entry.stamped || entry.stampKey !== key) {
      const out = html.replace(STAMP_RE, (m, q, name) => (name in mtimes ? `${q}/__pd/ui/_v${mtimes[name]}/${name}${q}` : m));
      entry.stamped = makeDoc(Buffer.from(out));
      entry.stampKey = key;
    }
    sendDoc(req, res, entry.stamped, 'text/html; charset=utf-8', 'no-cache');
  });
}

// UI files live under /__pd/ui/ so they never clash with a proxied site's own paths.
function uiFile(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0].slice('/__pd/ui'.length)); } catch { return null; }
  p = p.replace(/^\/_v[\w.-]+(?=\/)/, ''); // the version stamp (see serveIndex)
  const file = path.join(PUBLIC, path.normalize(p));
  if (!file.startsWith(PUBLIC + path.sep)) return null;
  try { return fs.statSync(file).isFile() ? file : null; } catch { return null; }
}

// ---------- end-to-end encryption ----------
// The UI sends its public key; we answer with ours and an ID for the shared key.
function e2eHandshake(req, res) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
  req.on('end', () => {
    let out;
    try { out = e2e.handshake(JSON.parse(body).pub); } catch {
      res.writeHead(400, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end('{"error":"bad key"}');
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(out));
  });
}

// The key behind an encrypted address is gone (server restarted, or idle for a day).
// Ask the tab UI to make a new key and load the page again.
function e2eExpired(res) {
  if (res.headersSent) return res.destroy();
  res.writeHead(410, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end('<!doctype html><meta charset="utf-8"><title>Reconnecting…</title>' +
    '<script>try{parent.__pdE2eExpired(window)}catch(e){}</script>' +
    '<p style="font:15px system-ui;text-align:center;margin-top:40vh;color:#888">Reconnecting securely…</p>');
}

// ---------- router ----------
// Every request runs with this browser's DNS over HTTPS choice (see proxy/net.js).
// A bug in one request's handling answers that request with an error page; it never
// takes the server (and everyone else's browsing) down with it.
const limiter = config.rateLimit ? createLimiter({ perSecond: config.rateLimit, burst: config.rateBurst }) : null;
let draining = false; // set when a shutdown has begun (see shutdown())

// The visitor's address (see proxy/clientip.js for how TRUST_PROXY is read).
function clientIp(req) { return clientIpOf(req, config.trustProxy); }
const isLoopback = (ip) => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';

// /healthz: is the process up (for restart checks). /readyz: should traffic be sent
// here (503 while shutting down). /metrics: Prometheus text, for this machine or with
// METRICS_TOKEN. Each answers before anything else touches the request.
function ops(req, res, url) {
  const send = (status, type, body, extra) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (url === '/healthz') return send(200, 'application/json', JSON.stringify({ status: 'ok', uptimeSec: Math.round(process.uptime()) })), true;
  if (url === '/readyz') {
    return draining ? send(503, 'application/json', '{"status":"draining"}') : send(200, 'application/json', '{"status":"ready"}'), true;
  }
  if (url === '/metrics') {
    const auth = req.headers.authorization || '';
    const allowed = config.metricsToken
      ? sameSecret(auth, `Bearer ${config.metricsToken}`)
      : isLoopback(req.socket.remoteAddress) && !req.headers['x-forwarded-for'] && !config.trustProxy;
    if (!allowed) return send(config.metricsToken ? 401 : 403, 'text/plain; charset=utf-8', 'Not allowed\n'), true;
    return send(200, 'text/plain; version=0.0.4; charset=utf-8', metrics.prometheus({ cache: cache.stats() })), true;
  }
  return false;
}

// ---------- optional password (ACCESS_PASSWORD) ----------
const access = createAccess(config.accessPassword);
const loginLimiter = access.enabled ? createLimiter({ perSecond: 1 / 6, burst: 6 }) : null;

function readForm(req, done) {
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
  req.on('end', () => done(new URLSearchParams(body)));
}

// Answers the request itself and returns true when the visitor isn't signed in.
function gate(req, res, url) {
  if (!access.enabled || access.check(req.headers.cookie)) return false;
  const send = (status, type, body, extra) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (url === '/__halo/login' && req.method === 'POST') {
    const verdict = loginLimiter.take(limitKey(clientIp(req)));
    if (!verdict.ok) {
      req.resume();
      return send(429, 'text/html; charset=utf-8', loginPage(`Too many tries. Wait ${verdict.retryAfter}s.`), { 'retry-after': String(verdict.retryAfter) }), true;
    }
    readForm(req, (form) => {
      if (access.passwordOk(form.get('password') || '')) {
        const secure = !!req.socket.encrypted || (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
        res.writeHead(303, { location: '/', 'set-cookie': access.setCookie(secure), 'cache-control': 'no-store' });
        return res.end();
      }
      send(401, 'text/html; charset=utf-8', loginPage('Wrong password.'));
    });
    return true;
  }
  req.resume();
  if (req.method === 'GET' && String(req.headers.accept || '').includes('text/html')) {
    return send(401, 'text/html; charset=utf-8', loginPage('')), true;
  }
  return send(401, 'text/plain; charset=utf-8', 'Sign in first.\n'), true;
}

function handle(req, res) {
  const t0 = Date.now();
  const url = req.url || '/';
  if (draining) res.setHeader('connection', 'close');
  if ((req.method === 'GET' || req.method === 'HEAD') && (url === '/healthz' || url === '/readyz' || url === '/metrics')) {
    if (ops(req, res, url)) return;
  }
  if (gate(req, res, url)) return;
  metrics.begin();
  res.once('close', () => {
    const ms = Date.now() - t0;
    metrics.end(url, res.statusCode, ms, !res.writableFinished);
    if (config.accessLog) log.info('access', `${req.method} ${url.slice(0, 160)} ${res.statusCode} ${ms}ms`);
  });
  if (limiter && url.startsWith('/p/')) {
    const verdict = limiter.take(limitKey(clientIp(req)));
    if (!verdict.ok) {
      metrics.limited();
      req.resume();
      res.writeHead(429, { 'content-type': 'text/plain; charset=utf-8', 'retry-after': String(verdict.retryAfter), 'cache-control': 'no-store' });
      return res.end(`Too many requests. Try again in ${verdict.retryAfter}s.\n`);
    }
  }
  try {
    dnsPrefs.run(dnsPrefsOf(req), route, req, res);
  } catch (err) {
    console.error(`[server] ${req.method} ${String(req.url).slice(0, 200)}:`, err);
    req.resume();
    if (res.headersSent) res.destroy();
    else errorPage(res, 500, 'Something went wrong', 'The browser ran into a problem with this page. Try again.');
  }
}

function route(req, res) {
  // HTTP/2 sends the host as ":authority".
  if (!req.headers.host && req.headers[':authority']) req.headers.host = req.headers[':authority'];
  let url = req.url;


  // End-to-end encrypted address (see proxy/e2e.js): decrypt it, then proxy as usual.
  if (url.startsWith('/p/e/')) {
    const real = e2e.decryptPath(url);
    if (real === false) return e2eExpired(res);
    if (!real) return errorPage(res, 400, 'Bad address', "This encrypted address couldn't be read.");
    url = req.url = toProxyPath(new URL(real));
  }
  if (url.startsWith('/p/')) {
    // Started by another website (see isCrossSite): as if this browser had no the browser
    // cookies at all, so none of your sign-ins, settings or saved pages are used.
    if (isCrossSite(req) && !isTopLevelLoad(req)) {
      delete req.headers.cookie;
      req.pdCookies = {};
    }
    return proxyRequest(req, res);
  }

  if (url.startsWith('/__pd/')) {
    // The browser's own API is only for the browser's pages. Its UI files and page script stay
    // loadable (a page another site frames still needs them).
    if (isCrossSite(req) && !((req.method === 'GET' || req.method === 'HEAD') &&
        (url.startsWith('/__pd/ui/') || url.startsWith('/__pd/client.js') || CLIENT_PATH_RE.test(url)))) {
      req.resume();
      return errorJson(res, 403, 'Requests from other websites are not allowed');
    }
    if (url.startsWith('/__pd/ext-runtime.js')) return serveFile(req, res, extensions.RUNTIME_FILE);
    if (url.startsWith('/__pd/ext/')) return extensions.handle(req, res, url);
    if (url.startsWith('/__pd/client.js') || CLIENT_PATH_RE.test(url)) {
      return sendDoc(req, res, CLIENT_DOC, 'text/javascript; charset=utf-8', 'public, max-age=31536000, immutable');
    }
    if (url === '/__pd/blocked') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(takeBlocked(req)));
    }
    if (url === '/__pd/adblock') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(adblock.info()));
    }
    if (url === '/__pd/stats') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ http: req.httpVersion, cache: cache.stats(), ...metrics.snapshot() }));
    }
    // The padlock: how the connection to a site is secured, and how many cookies it keeps here.
    if (url.startsWith('/__pd/site?')) {
      const host = String(new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('host') || '').toLowerCase().slice(0, 253);
      const base = adblock.baseDomain(host) || host, prefix = jarPrefix(req);
      const cookies = Object.keys(cookiesOf(req)).filter((n) => { if (!n.startsWith(prefix)) return false; const i = n.indexOf('~', prefix.length); return i !== -1 && adblock.baseDomain(n.slice(prefix.length, i).replace(/^\./, '').toLowerCase()) === base; }).length;
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ host, base, cookies, connection: sites.about(host), threat: safety.threatOf(host) }));
    }
    if (url === '/__pd/selftest') {
      const n = safety.counts(), rules = adblock.info();
      return void sites.selfTest({ safeLookup, isBlockedHost, dohStatus, threats: n.phishing + n.malware, adRules: rules.networkRules + rules.cosmeticRules }).then((list) => {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ checks: list, uptime: Math.round(process.uptime()) }));
      }, () => errorJson(res, 500, 'The check could not finish'));
    }
    if (url === '/__pd/warm') {
      warmSearch();
      res.writeHead(204, { 'cache-control': 'no-store' });
      return res.end();
    }
    if (url === '/__pd/preload' && req.method === 'POST') return preloadPage(req, res);
    if (url === '/__pd/preconnect' && req.method === 'POST') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy(); });
      req.on('end', () => {
        res.writeHead(204, { 'cache-control': 'no-store' });
        res.end();
        const page = realUrlFromReferer(req);
        preconnectSite(body.trim(), page && page.hostname);
      });
      return;
    }
    if (url === '/__pd/vault-info') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ port: vaultReady ? VAULT_PORT : null }));
    }
    if (url === '/__pd/cpu') {
      // Settings > Performance shows the CPU. Only someone on this machine is using
      // this machine's CPU, so others get nothing (their browser reports its own cores).
      const cpus = isLocalRequest(req) ? os.cpus() : [];
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(cpus.length ? { model: cpus[0].model.trim().replace(/\s+/g, ' '), cores: cpus.length } : { model: null, cores: null }));
    }
    if (url === '/__pd/e2e' && req.method === 'POST') return e2eHandshake(req, res);
    if (url === '/__pd/dns') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(dohStatus()));
    }
    // Breach messages: the newest known data breach for a site, if any.
    if (url.startsWith('/__pd/breach?')) {
      const host = new URLSearchParams(url.slice(url.indexOf('?') + 1)).get('host') || '';
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ breach: /^[a-z0-9.-]{1,253}$/i.test(host) ? safety.breachFor(host) : null }));
    }
    // "Continue to HTTP site" / "Ignore the risk" on a warning page: remember the site, then go on.
    if (url.startsWith('/__pd/exception?')) {
      const q = new URLSearchParams(url.slice(url.indexOf('?') + 1));
      const kind = q.get('kind');
      const host = (q.get('host') || '').toLowerCase();
      const to = q.get('to') || '';
      if (!['http', 'safe'].includes(kind) || !/^[a-z0-9.-]{1,253}$/.test(host) || !to.startsWith('/p/')) {
        return errorPage(res, 400, 'Bad request', "This link isn't valid.");
      }
      const name = kind === 'http' ? '__pd_http_ok' : '__pd_safe_skip';
      const list = [...cookieList(cookiesOf(req)[name])].filter((h) => h !== host);
      list.unshift(host);
      while (list.join(',').length > 2500) list.pop();
      // HTTP exceptions last (like a browser's); "ignore the risk" only until the browser closes.
      const life = kind === 'http' ? '; Max-Age=31536000' : '';
      res.writeHead(302, {
        location: to, 'cache-control': 'no-store',
        'set-cookie': `${name}=${encodeURIComponent(list.join(','))}; Path=/; SameSite=Lax${life}`,
      });
      return res.end();
    }
    // "Clear cookies and site data every time you close the browser": expire every
    // site cookie (pd~...), but keep the browser's own (__pd_...).
    // Only the profile in use (or, with ?profile=<id>, a profile being deleted).
    if ((url === '/__pd/clear-site-data' || url.startsWith('/__pd/clear-site-data?')) && req.method === 'POST') {
      const params = new URLSearchParams(url.split('?')[1] || '');
      const which = params.get('profile');
      const prefix = which ? (which === 'default' ? 'pd~' : PROFILE_ID.test(which) ? `pd.${which}~` : null) : jarPrefix(req);
      // ?site=example.com: only that site's cookies (and its subdomains'), for Gecko's site
      // information panel ("Clear cookies and site data"). Several sites: ?site=a.com,b.org
      // (the sites set to "clear on exit", when the browser closes).
      const sites = String(params.get('site') || '').toLowerCase().split(',')
        .map((s) => s.trim().replace(/^www\./, '')).filter((s) => /^[a-z0-9.-]{1,253}$/.test(s)).slice(0, 200);
      // Clearing on exit (?exit=1) leaves the sites you've set to "always allow" alone, like
      // Chrome; clearing by hand (Clear browsing data) still takes everything.
      const exit = params.get('exit') === '1';
      const rules = cookieRules(req);
      const keyOf = (name) => {
        const i = name.indexOf('~', prefix.length);
        return i === -1 ? '' : name.slice(prefix.length, i).replace(/^\./, '').toLowerCase();
      };
      const forSite = (name) => {
        const key = keyOf(name);
        if (!sites.length) return !exit || cookieRuleFor(rules, key) !== 'k';
        return sites.some((site) => key === site || key.endsWith('.' + site) || site.endsWith('.' + key));
      };
      const expired = prefix ? Object.keys(cookiesOf(req))
        .filter((name) => name.startsWith(prefix) && forSite(name))
        .map((name) => `${name}=; Path=/; Max-Age=0`) : [];
      res.writeHead(204, { 'cache-control': 'no-store', ...(expired.length ? { 'set-cookie': expired } : {}) });
      return res.end();
    }
    // Settings > Browsing data > See all cookies and site data: the cookies in this profile's
    // jar, by site. Names and sizes only: HttpOnly cookies stay out of reach of scripts (the
    // UI fills in the values it can read itself, from document.cookie).
    if (url === '/__pd/cookies' && req.method === 'GET') {
      const all = cookiesOf(req);
      const prefix = jarPrefix(req);
      const sites = {};
      let count = 0, bytes = 0, jarCount = 0;
      for (const [name, value] of Object.entries(all)) {
        count++;
        bytes += name.length + value.length + 2;
        if (!name.startsWith(prefix)) continue;
        const i = name.indexOf('~', prefix.length);
        if (i === -1) continue;
        const domain = name.slice(prefix.length, i).toLowerCase();
        const site = adblock.baseDomain(domain.replace(/^\./, '')) || domain.replace(/^\./, '');
        jarCount++;
        (sites[site] || (sites[site] = [])).push({ key: name, domain, name: name.slice(i + 1), size: name.length - i - 1 + value.length });
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(JSON.stringify({ count, bytes, jarCount, softLimit: COOKIE_SOFT_LIMIT, browserLimit: 180, sites }));
    }
    // Remove single cookies from this profile's jar: ?key=<pd~domain~name> (repeatable).
    if (url.startsWith('/__pd/cookies/delete?') && req.method === 'POST') {
      const prefix = jarPrefix(req);
      const have = cookiesOf(req);
      const expired = new URLSearchParams(url.slice(url.indexOf('?') + 1)).getAll('key')
        .filter((k) => k.startsWith(prefix) && k.indexOf('~', prefix.length) !== -1 && k in have && !/[;,\s]/.test(k))
        .slice(0, 200)
        .map((k) => `${k}=; Path=/; Max-Age=0`);
      res.writeHead(204, { 'cache-control': 'no-store', ...(expired.length ? { 'set-cookie': expired } : {}) });
      return res.end();
    }
    // Clear Recent History > "Temporary cached files and pages": the browser's cache only.
    if (url === '/__pd/clear-cache' && req.method === 'POST') {
      res.writeHead(204, { 'clear-site-data': '"cache"', 'cache-control': 'no-store' });
      return res.end();
    }
    // 🔥: every cookie goes (the UI puts its own settings back), except other
    // profiles' sign-ins, which this profile's burn has nothing to do with.
    if (url === '/__pd/burn') {
      const mine = jarPrefix(req);
      const expired = Object.keys(cookiesOf(req))
        .filter((name) => name.startsWith(mine) || !/^pd[.~]/.test(name))
        .filter((name) => name !== '__pd_profile')
        .map((name) => `${name}=; Path=/; Max-Age=0`);
      res.writeHead(204, { 'clear-site-data': '"cache"', 'cache-control': 'no-store', ...(expired.length ? { 'set-cookie': expired } : {}) });
      return res.end();
    }
    const file = url.startsWith('/__pd/ui/') && uiFile(url);
    if (file) return serveFile(req, res, file);
    return errorPage(res, 404, 'Not found', "This page doesn't exist.");
  }

  // An extension's own page or script asked for a root path ("/src/js/x.js"): extensions
  // mean their own root by that, so send it to the extension's files.
  try {
    const ref = req.headers.referer && new URL(req.headers.referer);
    const m = ref && /^\/__pd\/ext\/([a-p]{32})\//.exec(ref.pathname);
    if (m) return redirect(res, `/__pd/ext/${m[1]}/files${url}`);
  } catch {}



  // A proxied page being reloaded: it shows its site's own path as its address, and we noted which site that was.
  if (isPageLoad(req)) {
    const at = docSites.get(cookiesOf(req).__pd_sid + '|' + url);
    if (at) return redirect(res, toProxyPath(new URL(url, at)));
  }

  // A proxied page asked for a root path like "/api/x" that slipped past rewriting.
  // Send it to the right site.
  const from = realUrlFromReferer(req);
  if (from) return redirect(res, toProxyPath(new URL(url, from.origin)));

  if (url === '/' || url.startsWith('/?')) {
    if (EMBEDDED) return errorPage(res, 404, 'Nothing here', 'This address is only for pages opened in the browser.');
    return serveIndex(req, res);
  }

  // Last resort (e.g. reloading a proxied page): the most recently visited site.
  const site = lastSite(req);
  if (site) return redirect(res, toProxyPath(new URL(url, site)));

  errorPage(res, 404, 'Not found', "This page doesn't exist.");
}

// With a certificate (TLS_CERT + TLS_KEY), serve HTTP/2 over HTTPS. Browsers then
// load all of a page's files at once instead of 6 at a time, which is much faster.
// Without one, plain HTTP/1.1 (fine locally, and hosts like Render add HTTPS + HTTP/2 for you).
const TLS_CERT = process.env.TLS_CERT;
const TLS_KEY = process.env.TLS_KEY;
const server = TLS_CERT && TLS_KEY
  ? http2.createSecureServer({
    cert: fs.readFileSync(TLS_CERT),
    key: fs.readFileSync(TLS_KEY),
    allowHTTP1: true,
    settings: { maxConcurrentStreams: 256, maxHeaderListSize: MAX_HEADER_SIZE },
    maxSessionMemory: 64,
  }, handle)
  : http.createServer({ noDelay: true, keepAliveTimeout: 65000, maxHeaderSize: MAX_HEADER_SIZE, requestTimeout: REQUEST_TIMEOUT }, handle);
server.on('upgrade', (req, socket, head) => {
  socket.on('error', noop); // a browser that drops the connection mid-handshake
  try {
    // WebSockets have no CORS: browsers send the opening page's Origin, so check it (see isCrossSite).
    if (access.enabled && !access.check(req.headers.cookie)) socket.destroy();
    else if (req.url.startsWith('/p/') && fromOurSite(req, req.headers.origin)) {
      dnsPrefs.run(dnsPrefsOf(req), proxyUpgrade, req, socket, head);
    } else socket.destroy();
  } catch (err) {
    console.error('[server] WebSocket:', err);
    socket.destroy();
  }
});
server.on('clientError', clientError);

// The extra ports only serve proxied files. Pages on the main port load from
// them, so responses say which origins may use them (needed for fonts and modules):
// The browser's own pages only. (Allowing any origin would let every website you visit
// read your signed-in pages through these ports.)
function handleShard(req, res) {
  const origin = req.headers.origin;
  const ours = origin && origin !== 'null' && fromOurSite(req, origin);
  const writeHead = res.writeHead;
  res.writeHead = function (status, headers) {
    const h = { ...(headers || {}) };
    if (ours) {
      h['access-control-allow-origin'] = origin;
      h['access-control-allow-credentials'] = 'true';
    }
    // Always, also without an Origin: the browser must not answer a crossorigin request
    // (a stylesheet a script adds with crossorigin, a font) with a copy it saved from a
    // plain request for the same file, which has no CORS headers. The New York Times'
    // stylesheets failed to load that way.
    const vary = Array.isArray(h.vary) ? h.vary.join(', ') : String(h.vary || '');
    if (!/(^|,)\s*(origin|\*)\s*(,|$)/i.test(vary)) h.vary = vary ? vary + ', Origin' : 'Origin';
    h['timing-allow-origin'] = '*';
    return writeHead.call(this, status, h);
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
      'access-control-allow-headers': req.headers['access-control-request-headers'] || '*',
      'access-control-max-age': '86400',
    });
    return res.end();
  }
  if (!req.url.startsWith('/p/')) return errorPage(res, 404, 'Not found', "This page doesn't exist.");
  handle(req, res);
}

// ---------- Password manager vault ----------
// Every site opened in the browser runs on the same origin as the browser's own UI (that's
// how a proxy like this works), so any site could read whatever the UI stores. Saved
// passwords therefore live on a separate origin, this extra port, which only serves the
// vault's three files (vault/). Websites can't read its storage or its encryption key,
// and it hands out a password only when you click a saved login inside it.
// The vault pages may not make any network request at all (connect-src 'none'): the
// passwords are encrypted and kept in your browser, and never sent to this server.
// VAULT_PORT=0 turns the password manager off. Hosts with a single public port need
// this port opened too (with TLS_CERT/TLS_KEY it's served over HTTPS like the main one).
const VAULT_PORT = process.env.VAULT_PORT === '0' ? 0 : (Number(process.env.VAULT_PORT) || PORT + 100);
const VAULT_DIR = path.join(__dirname, 'vault');
const VAULT_FILES = {
  '/': ['vault.html', 'text/html; charset=utf-8'],
  '/vault.js': ['vault.js', 'text/javascript; charset=utf-8'],
  '/vault.css': ['vault.css', 'text/css; charset=utf-8'],
};
let vaultReady = false;
const openServers = []; // every listening server, so a shutdown can close them all

// The browser UI origins allowed to embed the vault (same host, main port).
function vaultUiOrigins(req) {
  const host = (req.headers.host || 'localhost').replace(/:\d+$/, '');
  const out = [`http://${host}:${PORT}`, `https://${host}:${PORT}`];
  if (PORT === 80) out.push(`http://${host}`);
  if (PORT === 443) out.push(`https://${host}`);
  return out;
}

function handleVault(req, res) {
  const f = VAULT_FILES[(req.url || '/').split('?')[0]];
  if ((req.method !== 'GET' && req.method !== 'HEAD') || !f) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    return res.end('Not found');
  }
  const ui = vaultUiOrigins(req);
  fs.readFile(path.join(VAULT_DIR, f[0]), (err, data) => {
    if (err) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('The password manager is missing from this server.');
    }
    if (f[0] === 'vault.html') data = Buffer.from(data.toString('utf8').replace('%UI_ORIGINS%', escapeAttr(ui.join(' '))));
    res.writeHead(200, {
      'content-type': f[1],
      'content-length': data.length,
      'cache-control': 'no-cache',
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
        `connect-src 'none'; font-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors ${ui.join(' ')}`,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

function startVault() {
  if (!VAULT_PORT) return;
  const vs = TLS_CERT && TLS_KEY
    ? https.createServer({ cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY) }, handleVault)
    : http.createServer(handleVault);
  vs.on('clientError', (err, socket) => socket.destroy());
  openServers.push(vs);
  vs.once('error', (err) => console.log(`Password manager is off: port ${VAULT_PORT} isn't available (${err.code}). Set VAULT_PORT to use another.`));
  vs.listen(VAULT_PORT, process.env.HOST, () => {
    vaultReady = true;
    console.log(`Password manager vault on port ${VAULT_PORT}`);
  });
}

// ---------- keeping search fast ----------
// The first search after connections go cold took ~400 ms to get results vs ~135 ms
// warm, all of it connection setup. So keep connections to DuckDuckGo open: on
// start, and whenever the UI says you're about to search (focusing the address bar
// or search box). Two to duckduckgo.com because the page and its scripts load together.
const SEARCH_HOSTS = [
  'https://duckduckgo.com/', 'https://duckduckgo.com/',
  'https://links.duckduckgo.com/', 'https://external-content.duckduckgo.com/',
];
let lastWarm = 0;
function warmSearch() {
  if (Date.now() - lastWarm < 20000) return;
  lastWarm = Date.now();
  upstream.warm(SEARCH_HOSTS);
}

// Something unexpected in a callback (a site sending something truly odd) is logged, and
// the server keeps going: one broken page must not stop browsing for everyone.
process.on('uncaughtException', (err) => console.error('[server] unexpected error (still running):', err));
process.on('unhandledRejection', (err) => console.error('[server] unhandled rejection (still running):', err));
// ...but not being able to start at all is fatal, and should say why. Once running, a
// server error (like running out of file handles under load) is only logged.
function startFailed(err) {
  console.error(err.code === 'EADDRINUSE'
    ? `Port ${PORT} is already in use. Stop the other program using it, or start it with another PORT.`
    : `The server couldn't start: ${err.message}`);
  process.exit(1);
}
server.once('error', startFailed);

// ---------- shutting down cleanly ----------
// On Ctrl+C or a stop from Docker/systemd/a host: stop taking new connections, say "not
// ready" so load balancers move traffic away, let requests in progress finish (up to
// SHUTDOWN_GRACE_MS), then close whatever is left. A second signal quits at once.
function shutdown(signal) {
  if (draining) { log.warn('halo', `${signal} again: quitting now`); return process.exit(1); }
  draining = true;
  log.info('halo', `${signal} received: finishing open requests (up to ${config.shutdownGraceMs / 1000}s)`);
  const all = [server, ...openServers];
  let left = all.length;
  const done = () => { if (--left <= 0) { log.info('halo', 'Stopped'); process.exit(0); } };
  for (const s of all) {
    try { s.close(done); } catch { done(); }
    if (typeof s.closeIdleConnections === 'function') s.closeIdleConnections();
  }
  setTimeout(() => {
    log.warn('halo', 'Some connections were still open; closing them');
    for (const s of all) if (typeof s.closeAllConnections === 'function') s.closeAllConnections();
    process.exit(0);
  }, config.shutdownGraceMs).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const w of configWarnings) log.warn('config', w);
{
  const platform = hostedOn();
  if (!access.enabled && platform && !config.allowOpenAccess) {
    console.error(`This looks like a public host (${platform}) and ACCESS_PASSWORD is not set, so anyone who finds the address could browse through your server and get it abused or banned.\nSet ACCESS_PASSWORD to a long password. (To really run it open, set ALLOW_OPEN_ACCESS=1.)`);
    process.exit(1);
  }
  if (!access.enabled) log.warn('halo', 'No ACCESS_PASSWORD: anyone who can reach this address can browse through it. Fine on your own machine; set one before hosting.');
}
adblock.start();
cache.restore().then((n) => { if (n) log.info('halo', `Picked up ${n} cached files from last time`); }, noop);
safety.start();
extensions.ensureDefaults();
warmSearch();
keepDohWarm();

startVault();
// HALO_SOCKET: a pipe or socket file to listen on instead of a port (inside Math Hacks).
server.listen(...(process.env.HALO_SOCKET ? [process.env.HALO_SOCKET] : [PORT, process.env.HOST]), () => {
  if (process.send) process.send({ ready: true });
  server.removeListener('error', startFailed);
  server.on('error', (err) => console.error('[server]', err.code || '', err.message));
  log.info('halo', process.env.HALO_SOCKET ? `Halo Engine ${process.env.HALO_ENGINE || ''} running (direct pipe)` : `Halo Engine running at ${TLS_CERT && TLS_KEY ? 'https' : 'http'}://localhost:${PORT}${TLS_CERT && TLS_KEY ? ' (HTTP/2)' : ''}`);
  if (limiter) log.info('halo', `Rate limit on: ${config.rateLimit} requests/s per address, bursts of ${config.rateBurst}`);
  if (TLS_CERT && TLS_KEY) return; // HTTP/2 already loads everything at once
  for (let i = 1; i <= SHARD_COUNT; i++) {
    const port = PORT + i;
    const s = http.createServer({ noDelay: true, keepAliveTimeout: 65000, maxHeaderSize: MAX_HEADER_SIZE, requestTimeout: REQUEST_TIMEOUT }, handleShard);
    s.on('clientError', clientError);
    s.once('error', () => {}); // port taken: just use fewer
    openServers.push(s);
    s.listen(port, process.env.HOST, () => {
      shardPorts.push(port);
      shardPorts.sort((a, b) => a - b);
      if (shardPorts.length === SHARD_COUNT) console.log(`Fast mode: files spread across ports ${PORT + 1}-${PORT + SHARD_COUNT}`);
    });
  }
});
