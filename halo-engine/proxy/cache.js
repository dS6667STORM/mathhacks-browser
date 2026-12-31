'use strict';
// A shared in-memory cache for static files (scripts, stylesheets, fonts, images...).
//
// Only responses that are safe to share are stored, never anything personal: no
// Set-Cookie, no "private"/"no-store", no Vary beyond Accept-Encoding, static file
// types only. The body is kept exactly as the site sent it (still compressed), so a
// hit is just a memory copy.
//
// Speed-ups:
// - Files that only say Last-Modified get the standard "10% of their age" freshness
//   (RFC 9111 heuristic), so far more files are cached.
// - Stale-while-revalidate: a copy that expired recently is still served instantly,
//   and the server fetches a fresh one in the background for next time.
// - Stylesheets are cached in their original form; the server rewrites them on a hit,
//   which is much quicker than downloading them again.

const MAX_BYTES = (process.env.CACHE_MB !== undefined && process.env.CACHE_MB !== '' ? Number(process.env.CACHE_MB) : 256) * 1024 * 1024;
const MAX_ITEM = 4 * 1024 * 1024;
const MAX_TTL = 24 * 60 * 60;
const LONG_TTL = 7 * 24 * 60 * 60;      // files whose address changes with their contents (the site says "immutable")
const HEURISTIC_MAX = 6 * 60 * 60;      // cap for Last-Modified-based freshness
const STALE_MAX = 24 * 60 * 60;          // how long after expiry a copy may still be served, at most
// ...when the site doesn't say (stale-while-revalidate=N). Kept short: right after a
// site updates, a page could otherwise get its old scripts for up to a day.
const STALE_DEFAULT = 10 * 60;
const STATIC_TYPE = /^(?:application\/(?:javascript|x-javascript|ecmascript|wasm|font-woff2?|vnd\.ms-fontobject)|text\/(?:javascript|css)|font\/|image\/)/i;

const disk = require('./diskcache');

const store = new Map(); // key -> { headers, raw, body, storedAt, expires, staleUntil, encoding, refreshing }
let totalBytes = 0;
const counts = { hits: 0, staleHits: 0, misses: 0, evictions: 0 };

function ttlFrom(headers) {
  const cc = (headers['cache-control'] || '').toLowerCase();
  if (/(^|,)\s*(no-store|private|no-cache)\b/.test(cc)) return { ttl: 0, stale: 0 };
  // Sites that ask for every use to be checked again don't get served stale copies.
  const mustCheck = /must-revalidate|proxy-revalidate/.test(cc);
  const swr = /stale-while-revalidate\s*=\s*(\d+)/.exec(cc);
  const stale = mustCheck ? 0 : Math.min(swr ? Math.max(Number(swr[1]), STALE_DEFAULT) : STALE_DEFAULT, STALE_MAX);
  const m = /s-maxage\s*=\s*(\d+)/.exec(cc) || /max-age\s*=\s*(\d+)/.exec(cc);
  if (m) return { ttl: Math.min(Number(m[1]), /\bimmutable\b/.test(cc) ? LONG_TTL : MAX_TTL), stale };
  if (headers.expires) {
    const t = (Date.parse(headers.expires) - Date.now()) / 1000;
    return { ttl: t > 0 ? Math.min(t, MAX_TTL) : 0, stale };
  }
  if (headers['last-modified']) {
    const age = (Date.now() - Date.parse(headers['last-modified'])) / 1000;
    if (age > 0) return { ttl: Math.min(age / 10, HEURISTIC_MAX), stale };
  }
  return { ttl: 0, stale: 0 };
}

// Is this response safe to share between users? Returns its freshness, or null.
function cacheable(req, up) {
  if (req.method !== 'GET' || req.headers.range || req.headers.authorization) return null;
  if (up.statusCode !== 200 || up.headers['set-cookie']) return null;
  // Fetched with someone's cookies: it may be made for them (a private avatar, a script
  // with their details in it). Shared only when the site says anyone may have it.
  if (up.pdSentCookies && !/(^|[,\s])(public|immutable|s-maxage\s*=)/i.test(up.headers['cache-control'] || '')) return null;
  // Vary: Accept-Encoding is handled (see lookup). Vary: Accept (images sent as AVIF or
  // WebP to browsers that take them) is kept per Accept header. Anything else isn't stored.
  const vary = (up.headers.vary || '').toLowerCase().replace(/\s/g, '').split(',').filter(Boolean);
  if (vary.some((v) => v !== 'accept-encoding' && v !== 'accept')) return null;
  if (!STATIC_TYPE.test(up.headers['content-type'] || '')) return null;
  const len = Number(up.headers['content-length']);
  if (len > MAX_ITEM) return null;
  const f = ttlFrom(up.headers);
  return f.ttl > 0 ? f : null;
}

const sizeOf = (e) => e.body.length + (e.derived ? e.derived.body.length : 0);

function evict() {
  for (const [key, e] of store) {
    if (totalBytes <= MAX_BYTES) break;
    store.delete(key);
    totalBytes -= sizeOf(e);
    counts.evictions++;
  }
}

function drop(key, e) {
  store.delete(key);
  totalBytes -= sizeOf(e);
}

// A processed form of a cached file (a rewritten stylesheet), so a hit can skip the
// work. One per file; `tag` says which variant it is.
function getDerived(e, tag) {
  return e.derived && e.derived.tag === tag ? e.derived.body : null;
}
function setDerived(e, tag, body) {
  if (body.length > MAX_ITEM || store.get(e.key) !== e) return; // replaced or evicted meanwhile
  if (e.derived) totalBytes -= e.derived.body.length;
  e.derived = { tag, body };
  totalBytes += body.length;
  evict();
}

// Watch a response as it streams to the browser and keep a copy if it's cacheable.
// `headers` are the headers the browser sends for it; the site's own are kept too.
// Where a response that varies by the Accept header is kept.
const acceptKey = (key, req) => key + '\n' + (req.headers.accept || '');
const variesByAccept = (h) => /(^|,)\s*accept\s*(,|$)/i.test(h.vary || '');

function capture(key, req, up, headers) {
  const f = cacheable(req, up);
  if (!f) return;
  if (variesByAccept(up.headers)) key = acceptKey(key, req);
  const chunks = [];
  let size = 0;
  let ok = true;
  up.on('data', (c) => {
    if (!ok) return;
    size += c.length;
    if (size > MAX_ITEM) { ok = false; chunks.length = 0; return; }
    chunks.push(c);
  });
  up.on('end', () => {
    if (!ok || !up.complete) return;
    const body = Buffer.concat(chunks);
    const old = store.get(key);
    if (old) drop(key, old);
    const now = Date.now();
    const entry = {
      key,
      headers,
      raw: { ...up.headers },
      body,
      storedAt: now,
      expires: now + f.ttl * 1000,
      staleUntil: now + (f.ttl + f.stale) * 1000,
      encoding: (up.headers['content-encoding'] || '').toLowerCase(),
      refreshing: false,
    };
    store.set(key, entry);
    totalBytes += body.length;
    evict();
    disk.save(entry);
  });
}

// Find a usable copy. Returns { entry, stale } or null.
function lookup(key, req) {
  if (req.method !== 'GET' || req.headers.range) return null;
  const e = store.get(key) || store.get(acceptKey(key, req));
  if (!e) { counts.misses++; return null; }
  const now = Date.now();
  if (e.staleUntil < now) { drop(e.key, e); counts.misses++; return null; }
  if (e.encoding && e.encoding !== 'identity' && !(req.headers['accept-encoding'] || '').includes(e.encoding)) { counts.misses++; return null; }
  // Most recently used goes to the back of the line.
  store.delete(e.key);
  store.set(e.key, e);
  const stale = e.expires < now;
  if (stale) counts.staleHits++; else counts.hits++;
  return { entry: e, stale };
}

// Send a cached copy as-is. Returns true if the response was sent.
function send(e, req, res) {
  const age = String(Math.floor((Date.now() - e.storedAt) / 1000));
  const etag = e.headers.etag;
  if (etag && req.headers['if-none-match'] === etag) {
    res.writeHead(304, { etag, 'cache-control': e.headers['cache-control'] || '', age });
    res.end();
    return true;
  }
  res.writeHead(200, { ...e.headers, 'content-length': e.body.length, age, 'x-halo-cache': 'HIT' });
  res.end(e.body);
  return true;
}

// Only one background refresh per file at a time.
function claimRefresh(e) {
  if (e.refreshing) return false;
  e.refreshing = true;
  setTimeout(() => { e.refreshing = false; }, 30000).unref();
  return true;
}

function has(key) {
  const e = store.get(key);
  return !!e && e.expires > Date.now();
}

function stats() {
  const looked = counts.hits + counts.staleHits + counts.misses;
  return {
    items: store.size, mb: +(totalBytes / 1048576).toFixed(1), maxMb: MAX_BYTES / 1048576,
    disk: disk.stats(), ...counts, hitRate: looked ? +((counts.hits + counts.staleHits) / looked).toFixed(3) : 0,
  };
}

function clear() {
  store.clear();
  totalBytes = 0;
  disk.clear();
}

// At start: what the last run had cached (see diskcache.js), without replacing anything newer.
function restore() {
  return disk.restore((e) => {
    if (store.has(e.key) || totalBytes + e.body.length > MAX_BYTES) return false;
    store.set(e.key, e);
    totalBytes += e.body.length;
    return true;
  }, Math.min(MAX_BYTES * 0.75, 192 * 1024 * 1024));
}

module.exports = { restore, disk, capture, lookup, send, claimRefresh, has, stats, clear, getDerived, setDerived, _ttlFrom: ttlFrom };
