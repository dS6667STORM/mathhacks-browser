'use strict';
// Starts a real engine and a tiny upstream site, and checks them end to end.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 18080 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
let engine, site, sitePort, upstreamHits = 0;

function get(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    }).on('error', reject);
  });
}

async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    try { if (await fn()) return; } catch {}
    if (Date.now() > end) throw new Error('timed out waiting for the engine to start');
    await new Promise((r) => setTimeout(r, 150));
  }
}

test.before(async () => {
  site = http.createServer((req, res) => {
    upstreamHits++;
    if (req.url === '/app.js') {
      res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'public, max-age=3600' });
      return res.end('console.log("hello from the site");');
    }
    if (req.url === '/redirect') { res.writeHead(302, { location: '/page.html' }); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Hi</title></head><body><a href="/other">other</a><img src="https://cdn.example.com/a.png"></body></html>');
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  sitePort = site.address().port;
  engine = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), SHARDS: '0', VAULT_PORT: '0', ALLOW_PRIVATE_HOSTS: '1', RATE_LIMIT: '50', RATE_BURST: '60', CACHE_MB: '16' },
    stdio: 'ignore',
  });
  await waitFor(async () => (await get(`${BASE}/healthz`)).status === 200);
});

test.after(async () => {
  if (engine) {
    const closed = new Promise((r) => engine.once('exit', r));
    engine.kill('SIGTERM');
    await closed;
  }
  if (site) site.close();
});

test('health and readiness', async () => {
  const h = await get(`${BASE}/healthz`);
  assert.equal(h.status, 200);
  assert.equal(JSON.parse(h.body).status, 'ok');
  assert.equal((await get(`${BASE}/readyz`)).status, 200);
});

test('serves the browser UI', async () => {
  const r = await get(`${BASE}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /html/);
});

test('proxies a page and rewrites its links', async () => {
  const r = await get(`${BASE}/p/http/127.0.0.1:${sitePort}/page.html`);
  assert.equal(r.status, 200);
  assert.match(r.body, /<base id="__pd_base"/);
  assert.match(r.body, /href="\/p\/http\/127\.0\.0\.1:\d+\/other"|href="\/other"/);
  assert.match(r.body, /\/p\/https\/cdn\.example\.com\/a\.png/);
});

test('rewrites redirects', async () => {
  const r = await get(`${BASE}/p/http/127.0.0.1:${sitePort}/redirect`);
  assert.equal(r.status, 302);
  assert.match(r.headers.location, /^\/p\/http\/127\.0\.0\.1:\d+\/page\.html/);
});

test('caches static files: the second request never reaches the site', async () => {
  const url = `${BASE}/p/http/127.0.0.1:${sitePort}/app.js`;
  const first = await get(url);
  assert.equal(first.status, 200);
  const before = upstreamHits;
  const second = await get(url);
  assert.equal(second.status, 200);
  assert.equal(second.headers['x-halo-cache'], 'HIT');
  assert.equal(upstreamHits, before, 'served from cache');
  assert.equal(second.body, first.body);
});

test('metrics are protected from other machines but open to this one', async () => {
  const r = await get(`${BASE}/metrics`);
  assert.equal(r.status, 200);
  assert.match(r.body, /halo_requests_total/);
  const spoof = await get(`${BASE}/metrics`, { 'x-forwarded-for': '203.0.113.9' });
  assert.equal(spoof.status, 403);
});

test('stats report cache hits', async () => {
  const s = JSON.parse((await get(`${BASE}/__pd/stats`)).body);
  assert.ok(s.cache.hits >= 1);
  assert.ok(s.requests.total >= 1);
});

test('the browser API refuses requests from other websites', async () => {
  const r = await get(`${BASE}/__pd/stats`, { 'sec-fetch-site': 'cross-site' });
  assert.equal(r.status, 403);
});

test('private addresses stay blocked unless allowed (unit of the env switch)', async () => {
  const { isBlockedHost } = require('../proxy/net');
  assert.equal(isBlockedHost('127.0.0.1'), true, 'this test process did not set ALLOW_PRIVATE_HOSTS');
});
