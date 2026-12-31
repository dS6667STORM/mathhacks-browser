'use strict';
// Sends requests to real sites.
//
// Static files from HTTPS sites that support HTTP/2 share ONE connection per site,
// with every request multiplexed over it: no extra TLS handshakes, compressed
// headers, and big flow-control windows so large files stream at full speed.
// Everything else uses keep-alive HTTP/1.1 connections (see H2_MODE).
//
// send() hands back a response object shaped like Node's IncomingMessage
// (statusCode, headers, complete, readable body), whichever protocol was used.

const http = require('http');
const https = require('https');
const http2 = require('http2');
const tls = require('tls');
const net = require('net');
const { httpAgent, httpsAgent, safeLookup } = require('./net');
const sites = require('./sites');
const traffic = require('./traffic');

const IDLE_MS = 90 * 1000;
const BODY_IDLE_MS = 10 * 60 * 1000; // a response may go this long without sending anything
const WINDOW = 16 * 1024 * 1024;

// Which requests use HTTP/2 (UPSTREAM_H2):
//   default ("static"): static files (scripts, stylesheets, images, fonts) and a
//     page's own GET fetch()/XHR calls. A page asks for dozens of these at once; over
//     HTTP/1.1 each one in flight needs its own connection (2-3 round trips to set up),
//     over HTTP/2 they share the one that's already open.
//     Pages, frames and requests with a body (form posts, API posts) stay on HTTP/1.1,
//     because some bot-protection services (BBC's, for example) refuse page requests
//     over Node's HTTP/2.
//   1: everything that can.   0: nothing.
// A host that answers a static file over HTTP/2 with 403/429 gets HTTP/1.1 from then on.
const H2_MODE = process.env.UPSTREAM_H2 === '1' ? 'all' : process.env.UPSTREAM_H2 === '0' ? 'off' : 'static';
const H2_ENABLED = H2_MODE !== 'off';
const NO_H2_MS = 30 * 60 * 1000;
const FIRST_RESPONSE_MS = 500;
const H2_FORBIDDEN = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'host', 'te', 'http2-settings']);

const sessions = new Map(); // origin -> { ready: Promise<session|null>, session }
const noH2 = new Map();     // origin -> time until which we don't retry HTTP/2
// Forget sites whose time out of HTTP/2 is over (one entry per site ever visited otherwise).
setInterval(() => {
  const now = Date.now();
  for (const [k, until] of noH2) if (until <= now) noH2.delete(k);
}, 10 * 60 * 1000).unref();

function session(target) {
  const key = target.origin;
  const skip = noH2.get(key);
  if (skip && skip > Date.now()) return Promise.resolve(null);
  const existing = sessions.get(key);
  if (existing) {
    const s = existing.session;
    if (!s || (!s.closed && !s.destroyed)) return existing.ready;
    sessions.delete(key);
  }

  const entry = { session: null, ready: null };
  entry.ready = new Promise((resolve) => {
    const host = target.hostname.replace(/^\[|\]$/g, '');
    const socket = tls.connect({
      host,
      port: Number(target.port) || 443,
      servername: net.isIP(host) ? undefined : host,
      ALPNProtocols: ['h2', 'http/1.1'],
      lookup: safeLookup,
    });
    socket.setNoDelay(true); traffic.watch(socket);
    socket.setTimeout(10000, () => socket.destroy(new Error('connect timeout')));
    const fail = (ms) => {
      if (sessions.get(key) === entry) sessions.delete(key);
      noH2.set(key, Date.now() + ms);
      resolve(null);
    };
    socket.once('error', () => fail(60 * 1000));
    socket.once('secureConnect', () => {
      socket.setTimeout(0);
      sites.note(host.toLowerCase(), socket);
      if (socket.alpnProtocol !== 'h2') { socket.destroy(); return fail(30 * 60 * 1000); }
      const s = http2.connect(key, {
        createConnection: () => socket,
        settings: { enablePush: false, initialWindowSize: WINDOW },
        maxHeaderListPairs: 512,
        maxSessionMemory: 64,
      });
      entry.session = s;
      s.on('error', () => {});
      const drop = () => { if (sessions.get(key) === entry) sessions.delete(key); };
      s.on('close', drop);
      s.on('goaway', drop);
      // Closed after a quiet spell, but never under a stream that's still open: a long
      // poll or event stream (fetch() goes over HTTP/2 too) may go quiet for minutes.
      s.pdActive = 0;
      const idle = () => { if (s.pdActive > 0) s.setTimeout(IDLE_MS, idle); else s.close(); };
      s.setTimeout(IDLE_MS, idle);
      s.once('connect', () => { try { s.setLocalWindowSize(WINDOW); } catch {} });
      resolve(s);
    });
  });
  sessions.set(key, entry);
  return entry.ready;
}

// Open the connection to a site early (when a page mentions it), so it's ready.
function preconnect(origin) {
  if (!H2_ENABLED) return;
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && !sessions.has(u.origin)) session(u);
  } catch {}
}

// A kept-alive connection the site already closed fails as soon as it's reused.
// For requests that are safe to repeat, quietly try once more on a new connection
// instead of showing an error page.
function viaH1(target, opts, onResponse, onError, retried) {
  const retry = (err, req) => !retried && !opts.body && (req.reusedSocket || (req.socket && req.socket.__pdWarm)) &&
    (opts.method === 'GET' || opts.method === 'HEAD') &&
    (err.code === 'ECONNRESET' || err.code === 'EPIPE' || err.code === 'ECONNABORTED');
  const isHttps = target.protocol === 'https:';
  const host = target.hostname.replace(/^\[|\]$/g, '');
  const agent = isHttps ? httpsAgent : httpAgent;
  const req = (isHttps ? https : http).request({
    hostname: host,
    port: target.port || (isHttps ? 443 : 80),
    path: target.pathname + target.search,
    method: opts.method,
    headers: opts.headers,
    agent,
    lookup: safeLookup,
    servername: net.isIP(host) ? undefined : host,
    timeout: opts.timeout,
    maxHeaderSize: opts.maxHeaderSize,
  });
  // Cancelled by the caller (the browser went away): never retry, never answer.
  const handle = { cur: req, cancelled: false, destroy() { this.cancelled = true; this.cur.destroy(); } };
  let responded = false;
  req.on('response', (res) => {
    responded = true;
    if (handle.cancelled) return res.destroy();
    // opts.timeout covers waiting for the answer. Once it's coming, long polls and
    // event streams can go quiet for a while between messages: allow that.
    req.setTimeout(BODY_IDLE_MS);
    onResponse(res);
  });
  req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'EPD_TIMEOUT' })));
  req.on('error', (err) => {
    if (handle.cancelled) return;
    if (!responded && retry(err, req)) {
      const next = viaH1(target, opts, onResponse, onError, true);
      handle.cur = next.cur;
      handle.destroy = () => { handle.cancelled = true; next.destroy(); };
    } else onError(err);
  });
  if (opts.body) opts.body.pipe(req);
  else req.end();
  return handle;
}

function viaH2(s, target, opts, onResponse, onError, retry) {
  const headers = {
    ':method': opts.method,
    ':path': target.pathname + target.search,
    ':authority': target.host,
    ':scheme': 'https',
  };
  for (const [k, v] of Object.entries(opts.headers)) {
    if (!H2_FORBIDDEN.has(k) && v !== undefined) headers[k] = v;
  }
  const hasBody = !!opts.body && opts.method !== 'GET' && opts.method !== 'HEAD';
  const idempotent = opts.method === 'GET' || opts.method === 'HEAD';
  const CANCEL = http2.constants.NGHTTP2_CANCEL;
  let stream;
  try {
    stream = s.request(headers, { endStream: !hasBody });
  } catch (err) {
    if (retry) retry(); else onError(err);
    return null;
  }
  s.pdActive = (s.pdActive || 0) + 1;
  stream.once('close', () => { s.pdActive--; });

  let settled = false;  // the caller has its response (or error), or cancelled
  let h2Over = false;   // the HTTP/2 stream finished without a usable response
  let timedOut = false;
  let hedge = null;     // an HTTP/1.1 copy of this request, racing a slow new connection
  let hedgeErr = null;
  const fail = (err) => { if (!settled) { settled = true; onError(err); } };

  // The HTTP/2 attempt didn't work out: fall back to HTTP/1.1 (or let the racing copy decide).
  const h2Failed = (err) => {
    if (h2Over) return;
    h2Over = true;
    clearTimeout(timer);
    clearTimeout(probe);
    if (settled) return;
    if (timedOut) err = Object.assign(new Error('timeout'), { code: 'EPD_TIMEOUT' });
    if (hedge) { if (hedgeErr) fail(hedgeErr); return; }
    // A refused/reset stream before any response: safe to retry GETs over HTTP/1.1.
    if (retry && idempotent && !timedOut) { settled = true; retry(); return; }
    fail(err);
  };

  const timer = setTimeout(() => { timedOut = true; stream.close(CANCEL); }, opts.timeout);

  // Some bot protection holds the first request on a new HTTP/2 connection for
  // seconds (BBC: ~4.4 s). Until a connection has answered once, a request that
  // gets no answer quickly is also sent over HTTP/1.1, and the first answer wins.
  // If HTTP/1.1 wins, the site gets HTTP/1.1 from then on.
  // (Not once the connection has answered anything meanwhile: it works, it's just busy
  // sending other files, and a copy would only download the same bytes twice.)
  // (Not for fetch()/XHR calls: a slow API or a long poll is normal, and a second copy
  // of the call could do whatever it does twice.)
  const probe = !s.pdProven && retry && idempotent && !opts.api ? setTimeout(() => {
    if (settled || h2Over || s.pdProven) return;
    hedge = viaH1(target, opts, (res) => {
      if (settled) return res.destroy();
      settled = true;
      noH2.set(target.origin, Date.now() + NO_H2_MS);
      stream.close(CANCEL);
      onResponse(res);
    }, (err) => {
      if (settled) return;
      hedgeErr = err;
      if (h2Over) fail(err);
    });
  }, FIRST_RESPONSE_MS) : null;

  stream.on('response', (h) => {
    clearTimeout(timer);
    clearTimeout(probe);
    if (settled) { stream.close(CANCEL); return; } // the HTTP/1.1 copy won, or cancelled
    const wasProven = s.pdProven;
    s.pdProven = true;
    // Turned away over HTTP/2 (often bot protection): use HTTP/1.1 for this site from now on.
    // (A fetch()/XHR call turned away on a connection that already works is the site's
    // own answer, like "not signed in": it goes to the page as it is.)
    const status = h[':status'];
    if ((status === 403 || status === 429) && retry && idempotent && !(opts.api && wasProven)) {
      noH2.set(target.origin, Date.now() + NO_H2_MS);
      h2Over = true;
      stream.close(CANCEL);
      if (hedge) { if (hedgeErr) fail(hedgeErr); return; }
      settled = true;
      retry();
      return;
    }
    settled = true;
    if (hedge) hedge.destroy();
    const out = {};
    for (const k in h) if (k[0] !== ':') out[k] = h[k];
    stream.statusCode = status;
    stream.headers = out;
    stream.complete = false;
    stream.once('end', () => { stream.complete = true; });
    onResponse(stream);
  });
  stream.on('error', (err) => h2Failed(err));
  stream.on('close', () => h2Failed(Object.assign(new Error('stream closed'), { code: 'ECONNRESET' })));
  if (hasBody) opts.body.pipe(stream);

  return {
    destroy() {
      settled = true;
      stream.destroy();
      if (hedge) hedge.destroy();
    },
  };
}

// opts: { method, headers, body (readable or null), timeout, maxHeaderSize, static }
//   static: a script/stylesheet/image/font or a GET fetch()/XHR (may use HTTP/2, see H2_MODE)
//   api:    it's a fetch()/XHR call (never raced against an HTTP/1.1 copy)
// Returns { destroy() } so the caller can cancel.
function send(target, opts, onResponse, onError) {
  let current = null;
  let cancelled = false;
  const h1 = () => { if (!cancelled) current = viaH1(target, opts, onResponse, onError); };
  const wantH2 = H2_MODE === 'all' || (H2_MODE === 'static' && opts.static && !opts.body);

  if (target.protocol !== 'https:' || !wantH2) {
    h1();
  } else {
    session(target).then((s) => {
      if (cancelled) return;
      if (!s || s.closed || s.destroyed) return h1();
      // (null when it already fell back to HTTP/1.1, which set `current` itself)
      const h2 = viaH2(s, target, opts, onResponse, onError, opts.body && opts.method !== 'GET' && opts.method !== 'HEAD' ? null : h1);
      if (h2) current = h2;
    });
  }
  return {
    destroy() {
      cancelled = true;
      if (current) current.destroy();
    },
  };
}

// Open connections to sites ahead of time (a tiny HEAD request each), so the
// next real request skips DNS + TCP + TLS. Used to keep search fast.
function warm(urls) {
  for (const url of urls) {
    let target;
    try { target = new URL(url); } catch { continue; }
    send(target, {
      method: 'HEAD',
      headers: { host: target.host, 'user-agent': 'Mozilla/5.0', accept: '*/*' },
      body: null,
      timeout: 10000,
      maxHeaderSize: 256 * 1024,
    }, (up) => up.resume(), () => {});
  }
}

module.exports = { send, preconnect, warm };
