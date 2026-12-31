'use strict';
// Networking helpers: keep-alive agents, a small DNS cache, and blocking of
// private/internal addresses so the proxy can't be used to reach your own
// network (or cloud metadata endpoints) when it's hosted publicly.

const http = require('http');
const https = require('https');
const http2 = require('http2');
const dns = require('dns');
const net = require('net');
const sites = require('./sites');
const traffic = require('./traffic');

// Keep connections to sites open and reuse them; remember TLS sessions so
// reconnecting skips most of the handshake.
const agentOptions = { keepAlive: true, keepAliveMsecs: 30000, maxSockets: 512, maxFreeSockets: 256, scheduling: 'lifo' };
const httpAgent = new http.Agent(agentOptions);

// Pre-connecting: open a connection to a site you're probably about to visit (a link
// you point at, a top search result), so the click skips DNS + TCP + TLS (~150 ms).
// Like a browser's <link rel=preconnect>, nothing is sent to the site until the real
// request, which then picks this connection up instead of opening its own.
const WARM_MS = 10 * 1000;
const WARM_MAX = 64;
class FastHttpsAgent extends https.Agent {
  constructor(opts) {
    super(opts);
    this.warm = new Map(); // agent key -> { socket, timer }
  }

  createConnection(options, cb) {
    const w = options && options._agentKey && this.warm.get(options._agentKey);
    if (w) {
      this.warm.delete(options._agentKey);
      clearTimeout(w.timer);
      if (!w.dead && !w.socket.destroyed) {
        w.socket.removeListener('error', w.onError);
        w.socket.__pdWarm = true; // a site that closed it meanwhile: safe to retry (see upstream.js)
        return w.socket;
      }
    }
    const socket = traffic.watch(super.createConnection(options, cb));
    const host = options && (options.servername || options.host);
    if (socket && host) socket.once('secureConnect', () => sites.note(String(host).toLowerCase(), socket));
    return socket;
  }

  preconnect(host, port) {
    const opts = { host, port: port || 443, servername: net.isIP(host) ? undefined : host, lookup: safeLookup };
    const key = this.getName(opts);
    if (this.warm.has(key) || this.warm.size >= WARM_MAX) return;
    // Already connected (idle or busy): nothing to gain.
    if ((this.freeSockets[key] || []).length || (this.sockets[key] || []).length) return;
    let socket;
    try { socket = traffic.watch(super.createConnection({ ...opts, _agentKey: key })); } catch { return; }
    const w = { socket, dead: false, timer: null, onError: null };
    const kill = () => { w.dead = true; if (this.warm.get(key) === w) this.warm.delete(key); };
    w.onError = () => { kill(); socket.destroy(); };
    socket.on('error', w.onError);
    socket.once('secureConnect', () => sites.note(host.toLowerCase(), socket));
    socket.once('close', kill);
    socket.once('end', kill);
    w.timer = setTimeout(() => { kill(); socket.destroy(); }, WARM_MS);
    w.timer.unref();
    this.warm.set(key, w);
  }
}
const httpsAgent = new FastHttpsAgent({ ...agentOptions, maxCachedSessions: 1000 });

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      // Only these two blocks of 192.0.x.x are reserved; the rest is public
      // (192.0.77.x is WordPress.com's file servers, used by millions of sites).
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 88 && c === 99) ||            // 6to4 relay anycast (deprecated)
      (a === 198 && (b === 18 || b === 19)) ||          // benchmarking
      (a === 198 && b === 51 && c === 100) ||           // TEST-NET-2 (documentation)
      (a === 203 && b === 0 && c === 113);              // TEST-NET-3 (documentation)
  }
  const g = ipv6Groups(ip);
  if (!g) return true; // not an address we can read: don't connect to it
  const v4 = (hi, lo) => isPrivate(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  const zeros = (from, to) => g.slice(from, to).every((x) => x === 0);
  // IPv6 addresses with an IPv4 address inside: judged by that address.
  if (zeros(0, 5) && g[5] === 0xffff) return v4(g[6], g[7]);                    // ::ffff:a.b.c.d (mapped)
  if (zeros(0, 6)) return v4(g[6], g[7]);                                      // ::a.b.c.d (old "compatible"), also :: and ::1
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return v4(g[6], g[7]);  // 64:ff9b::/96 NAT64
  if (g[0] === 0x2002) return v4(g[1], g[2]);                                  // 2002::/16 6to4
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true;              // 64:ff9b:1::/48 local NAT64
  if (g[0] === 0x2001 && g[1] === 0) return true;                              // 2001::/32 Teredo (tunnels to anywhere)
  if (g[0] === 0x100 && zeros(1, 4)) return true;                              // 100::/64 discard
  return (g[0] & 0xfe00) === 0xfc00 ||  // fc00::/7 unique local
    (g[0] & 0xffc0) === 0xfe80 ||       // fe80::/10 link-local
    (g[0] & 0xffc0) === 0xfec0 ||       // fec0::/10 old site-local
    (g[0] & 0xff00) === 0xff00;         // ff00::/8 multicast
}

// An IPv6 address as its eight 16-bit groups, or null.
function ipv6Groups(ip) {
  let s = String(ip).toLowerCase().replace(/%.*$/, ''); // zone ("%eth0")
  const m4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (m4) {
    const b = m4.slice(1).map(Number);
    if (b.some((x) => x > 255)) return null;
    s = s.slice(0, m4.index) + ((b[0] << 8) | b[1]).toString(16) + ':' + ((b[2] << 8) | b[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = head.concat(new Array(halves.length === 2 ? missing : 0).fill('0'), tail);
  if (parts.some((p) => !/^[0-9a-f]{1,4}$/.test(p))) return null;
  return parts.map((p) => parseInt(p, 16));
}

// Off by default. Turn on ONLY for a private install on a trusted network (an intranet,
// local development, the test suite). On a publicly hosted server this would let anyone
// reach your internal network through it.
const ALLOW_PRIVATE = process.env.ALLOW_PRIVATE_HOSTS === '1';

function isBlockedHost(host) {
  if (ALLOW_PRIVATE) return false;
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  return net.isIP(h) !== 0 && isPrivate(h);
}

// ---------- DNS over HTTPS ----------
// Settings > Privacy and security > DNS over HTTPS. Each browser picks its own mode
// (the UI's __pd_dns cookie; server.js runs each request inside dnsPrefs with it):
//   default: secure DNS (Cloudflare, then Google); normal DNS if it can't be reached
//   custom:  the chosen provider; with "warn", never fall back (the page shows an error)
//   off:     the server's normal DNS
// Lookups use the standard DoH format (RFC 8484), so any DoH server works.
// Set DOH=off on the server to always use normal DNS.
const { AsyncLocalStorage } = require('async_hooks');
const dnsPrefs = new AsyncLocalStorage();
const DOH_ON = process.env.DOH !== 'off';
const DOH_PROVIDERS = {
  cloudflare: { name: 'Cloudflare', url: 'https://1.1.1.1/dns-query' },
  google: { name: 'Google', url: 'https://8.8.8.8/dns-query' },
  quad9: { name: 'Quad9', url: 'https://dns.quad9.net/dns-query' },
  nextdns: { name: 'NextDNS', url: 'https://dns.nextdns.io/dns-query' },
};
const DEFAULT_CHAIN = [DOH_PROVIDERS.cloudflare.url, DOH_PROVIDERS.google.url];
const health = new Map(); // DoH URL -> { ok, retryAt }

// DoH servers named by hostname are found with normal DNS (and must be public).
function bootstrapLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isPrivate(a.address))) {
      return cb(Object.assign(new Error('Blocked private address'), { code: 'EPD_BLOCKED' }));
    }
    if (options.all) cb(null, addrs);
    else cb(null, addrs[0].address, addrs[0].family);
  });
}

// A user-entered DoH address: https only, and never a private/internal server.
function checkDohUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:' || u.username || u.password || isBlockedHost(u.hostname.replace(/^\[|\]$/g, ''))) return null;
    return u.href.length <= 300 ? u.href : null;
  } catch { return null; }
}

function encodeQuery(name, type) {
  const parts = [Buffer.from([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0])]; // id 0, recursion desired, 1 question
  for (const label of name.replace(/\.$/, '').split('.')) {
    const b = Buffer.from(label, 'ascii');
    if (!b.length || b.length > 63) throw new Error('bad name');
    parts.push(Buffer.from([b.length]), b);
  }
  parts.push(Buffer.from([0, 0, type, 0, 1])); // end of name, type, class IN
  return Buffer.concat(parts);
}
function skipName(buf, off) {
  for (;;) {
    const len = buf[off];
    if (len === undefined) throw new Error('bad DNS reply');
    if (len === 0) return off + 1;
    if ((len & 0xc0) === 0xc0) return off + 2;
    off += len + 1;
  }
}
function ipv6(bytes) {
  const g = [];
  for (let i = 0; i < 16; i += 2) g.push(bytes.readUInt16BE(i));
  // Shorten the longest run of zeros to "::" (so the private-address check sees the usual form).
  let best = -1, bestLen = 0;
  for (let i = 0; i < 8;) {
    if (g[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen && j - i > 1) { best = i; bestLen = j - i; }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (best === -1) return hex.join(':');
  return hex.slice(0, best).join(':') + '::' + hex.slice(best + bestLen).join(':');
}
function decodeReply(buf, type) {
  if (buf.length < 12) throw new Error('bad DNS reply');
  const rcode = buf[3] & 0x0f;
  if (rcode === 3) return []; // no such name
  if (rcode !== 0) throw new Error('DNS error ' + rcode);
  const qd = buf.readUInt16BE(4);
  const an = buf.readUInt16BE(6);
  let off = 12;
  for (let i = 0; i < qd; i++) off = skipName(buf, off) + 4;
  const out = [];
  for (let i = 0; i < an; i++) {
    off = skipName(buf, off);
    const t = buf.readUInt16BE(off);
    const ttl = buf.readUInt32BE(off + 4);
    const len = buf.readUInt16BE(off + 8);
    const data = buf.subarray(off + 10, off + 10 + len);
    off += 10 + len;
    if (t === 1 && type === 1 && len === 4) out.push({ address: [...data].join('.'), family: 4, ttl });
    if (t === 28 && type === 28 && len === 16) out.push({ address: ipv6(data), family: 6, ttl });
  }
  return out;
}

// DoH goes over HTTP/2 (some servers, like Quad9, accept nothing else), with one
// shared connection per server.
const dohSessions = new Map(); // origin -> ClientHttp2Session
function dohSession(origin) {
  let s = dohSessions.get(origin);
  if (s && !s.closed && !s.destroyed) return s;
  s = http2.connect(origin, { lookup: bootstrapLookup });
  const drop = () => { if (dohSessions.get(origin) === s) dohSessions.delete(origin); };
  s.on('error', drop);
  s.on('close', drop);
  s.on('goaway', drop);
  // Keep the connection open a while: a fresh one costs a TLS handshake on top of the lookup.
  s.setTimeout(5 * 60 * 1000, () => s.close());
  s.unref();
  dohSessions.set(origin, s);
  return s;
}

function dohQuery(url, name, type) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    u.searchParams.set('dns', encodeQuery(name, type).toString('base64url'));
    let req;
    const timer = setTimeout(() => { if (req) req.close(http2.constants.NGHTTP2_CANCEL); reject(new Error('DoH timeout')); }, 2500);
    try {
      req = dohSession(u.origin).request({ ':path': u.pathname + u.search, accept: 'application/dns-message' });
    } catch (e) { clearTimeout(timer); return reject(e); }
    let status = 0;
    const chunks = [];
    let size = 0;
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (c) => { chunks.push(c); size += c.length; if (size > 65536) req.close(http2.constants.NGHTTP2_CANCEL); });
    req.on('end', () => {
      clearTimeout(timer);
      try {
        if (status !== 200) throw new Error('DoH HTTP ' + status);
        resolve(decodeReply(Buffer.concat(chunks), type));
      } catch (e) { reject(e); }
    });
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
    req.end();
  });
}

async function dohLookup(urls, name) {
  for (const url of urls) {
    try {
      const [a, aaaa] = await Promise.all([dohQuery(url, name, 1), dohQuery(url, name, 28).catch(() => [])]);
      health.set(url, { ok: true, retryAt: 0 });
      return a.concat(aaaa);
    } catch {
      health.set(url, { ok: false, retryAt: Date.now() + 60000 });
    }
  }
  throw Object.assign(new Error('Secure DNS is not available'), { code: 'EPD_DOH' });
}

// This request's DNS choice, checked and filled in.
function currentPrefs() {
  const p = dnsPrefs.getStore() || {};
  const mode = ['default', 'custom', 'off'].includes(p.mode) ? p.mode : 'default';
  if (mode !== 'custom') return { mode };
  const known = DOH_PROVIDERS[p.provider];
  const url = known ? known.url : checkDohUrl(p.url);
  return { mode, url, name: known ? known.name : (url ? new URL(url).hostname : 'Custom'), warn: p.warn !== false };
}

// What the Settings page shows about secure DNS, for this browser's choice.
function dohStatus() {
  const p = currentPrefs();
  if (!DOH_ON) return { enabled: false, mode: p.mode, working: false, provider: null };
  if (p.mode === 'off') return { enabled: true, mode: 'off', working: false, provider: null };
  if (p.mode === 'custom') {
    const h = p.url && health.get(p.url);
    return { enabled: true, mode: 'custom', provider: p.name, valid: !!p.url, working: !!p.url && (!h || h.ok), warn: p.warn };
  }
  const up = DEFAULT_CHAIN.find((u) => { const h = health.get(u); return !h || h.ok || h.retryAt < Date.now(); });
  return { enabled: true, mode: 'default', working: !!up, provider: up === DOH_PROVIDERS.google.url ? 'Google' : 'Cloudflare' };
}

// Secure DNS first (when it's on and reachable); normal DNS otherwise, or when
// secure DNS has no answer (e.g. names only the server's own network knows) —
// except in Custom mode with "warn", which never falls back.
function resolveHost(hostname, cb) {
  const system = () => dns.lookup(hostname, { all: true }, cb);
  if (net.isIP(hostname)) return system();
  const p = currentPrefs();
  if (!DOH_ON || p.mode === 'off') return system();
  const strict = p.mode === 'custom' && p.warn;
  const fail = () => cb(Object.assign(new Error('Secure DNS is not available'), { code: 'EPD_DOH' }));
  let urls = p.mode === 'custom' ? (p.url ? [p.url] : []) : DEFAULT_CHAIN;
  if (!strict) urls = urls.filter((u) => !(health.get(u) && health.get(u).retryAt > Date.now()));
  if (!urls.length) return strict ? fail() : system();
  dohLookup(urls, hostname).then((addrs) => {
    if (addrs.length) return cb(null, addrs);
    if (strict) return cb(Object.assign(new Error('No addresses'), { code: 'ENOTFOUND' }));
    system();
  }, () => (strict ? fail() : system()));
}

// DNS lookup with a cache that refuses private addresses.
// Used for every outgoing connection, so DNS rebinding can't sneak past it.
//  - Answers are kept for their DNS TTL (at least 60s, at most 10 min).
//  - A recently expired answer is still used straight away while a fresh lookup
//    runs in the background, so nobody waits on DNS for a site they already use.
//  - Lookups for the same name at the same time share one query (a page that loads
//    40 files from a new host makes one lookup, not 40).
const DNS_MIN_TTL = 60 * 1000;
const DNS_MAX_TTL = 10 * 60 * 1000;
const DNS_STALE = 10 * 60 * 1000;
//  - Answers are kept per DNS choice (normal, the default secure DNS, or a custom
//    provider): someone who picked "secure DNS only" must never get an answer that
//    another browser's request looked up with normal DNS.
const dnsCache = new Map();   // "<DNS choice>|hostname" -> { addrs, exp }
const dnsPending = new Map(); // same key -> [callbacks]

function dnsChoiceKey() {
  const p = currentPrefs();
  if (!DOH_ON || p.mode === 'off') return 'sys';
  if (p.mode === 'custom') return (p.warn ? 'only:' : 'pref:') + (p.url || '');
  return 'doh';
}

function lookupFresh(hostname, done) {
  const key = dnsChoiceKey() + '|' + hostname;
  const waiting = dnsPending.get(key);
  if (waiting) { waiting.push(done); return; }
  const cbs = [done];
  dnsPending.set(key, cbs);
  resolveHost(hostname, (err, addrs) => {
    dnsPending.delete(key);
    if (!err && !addrs.length) err = Object.assign(new Error('No addresses'), { code: 'ENOTFOUND' });
    if (!err && !ALLOW_PRIVATE && addrs.some((a) => isPrivate(a.address))) {
      err = Object.assign(new Error('Blocked private address'), { code: 'EPD_BLOCKED' });
    }
    if (err) {
      // A name that now points somewhere private must not keep its old answer.
      if (err.code === 'EPD_BLOCKED' || err.code === 'ENOTFOUND') dnsCache.delete(key);
    } else {
      const ttls = addrs.map((a) => a.ttl).filter((t) => t > 0);
      const ttl = ttls.length ? Math.min(Math.max(Math.min(...ttls) * 1000, DNS_MIN_TTL), DNS_MAX_TTL) : DNS_MIN_TTL;
      if (dnsCache.size > 5000) dnsCache.clear();
      dnsCache.set(key, { addrs, exp: Date.now() + ttl });
    }
    for (const cb of cbs) cb(err, addrs);
  });
}

function safeLookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  const reply = (addrs) => {
    let list = options.family ? addrs.filter((a) => a.family === options.family) : addrs;
    if (!list.length) list = addrs;
    if (options.all) cb(null, list);
    else cb(null, list[0].address, list[0].family);
  };
  const hit = dnsCache.get(dnsChoiceKey() + '|' + hostname);
  const now = Date.now();
  if (hit && hit.exp > now) return process.nextTick(reply, hit.addrs);
  if (hit && hit.exp + DNS_STALE > now) {
    lookupFresh(hostname, () => {}); // refresh for next time
    return process.nextTick(reply, hit.addrs);
  }
  lookupFresh(hostname, (err, addrs) => (err ? cb(err) : reply(addrs)));
}

// Keep the connection to the default secure DNS provider open, so the first lookup
// after a quiet spell doesn't also pay for a TLS handshake (~90 ms).
function keepDohWarm() {
  if (!DOH_ON) return;
  const tick = () => {
    const url = DEFAULT_CHAIN.find((u) => { const h = health.get(u); return !h || h.ok || h.retryAt < Date.now(); });
    if (!url) return;
    try { dohSession(new URL(url).origin).ping(() => {}); } catch {}
  };
  tick();
  setInterval(tick, 4 * 60 * 1000).unref();
}

module.exports = { httpAgent, httpsAgent, safeLookup, isPrivate, isBlockedHost, dohStatus, dnsPrefs, DOH_PROVIDERS, keepDohWarm };
