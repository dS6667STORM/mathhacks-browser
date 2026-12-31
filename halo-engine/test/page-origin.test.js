'use strict';
// Sites are told which page really made a request (Origin, Referer, Sec-Fetch-Site).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 18700 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
let engine, site, sitePort, seen;

function send(method, url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(BASE + url, { method, headers: { cookie: '__pd_sid=t1', ...headers } }, (res) => { res.resume(); res.on('end', () => resolve(seen)); });
    req.on('error', reject);
    req.end();
  });
}
const here = () => `/p/http/127.0.0.1:${sitePort}`;

test.before(async () => {
  site = http.createServer((req, res) => { seen = { url: req.url, ...req.headers }; res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><p>hi'); });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  sitePort = site.address().port;
  engine = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), SHARDS: '0', VAULT_PORT: '0', ALLOW_PRIVATE_HOSTS: '1', HALO_EMBEDDED: '1', CACHE_MB: '16' }, stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { await send('GET', '/healthz'); return; } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  throw new Error('engine did not start');
});
test.after(async () => {
  const closed = new Promise((r) => engine.once('exit', r));
  engine.kill('SIGTERM');
  await closed;
  site.close();
});

test('a request to another site carries the page\'s own origin', async () => {
  const h = await send('POST', here() + '/api', { origin: BASE, referer: BASE + '/p/https/shop.example/cart?id=1', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' });
  assert.equal(h.origin, 'https://shop.example');
  assert.equal(h['sec-fetch-site'], 'cross-site');
});
test('a cross-site read gets an Origin; a same-site one does not', async () => {
  const cross = await send('GET', here() + '/a', { referer: BASE + '/p/http/shop.example/', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' });
  assert.equal(cross.origin, 'http://shop.example');
  assert.equal(cross.referer, 'http://shop.example/');
  const same = await send('GET', here() + '/b', { referer: BASE + here() + '/page', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' });
  assert.equal(same.origin, undefined);
  assert.equal(same['sec-fetch-site'], 'same-origin');
});
test('XMLHttpRequest\'s page header is used, and never reaches the site', async () => {
  const h = await send('POST', here() + '/x', { origin: BASE, referer: BASE + '/', 'x-pd-page': '/p/https/login.example/start', 'sec-fetch-mode': 'cors' });
  assert.equal(h.origin, 'https://login.example');
  assert.equal(h['x-pd-page'], undefined);
});
test('a document showing its site\'s own path is traced back to that site', async () => {
  await send('GET', here() + '/news?p=2', { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate' });
  const h = await send('GET', here() + '/pic', { referer: BASE + '/news?p=2', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' });
  assert.equal(h.referer, `http://127.0.0.1:${sitePort}/news?p=2`);
});
test('with nothing to go by, Origin falls back to the site itself', async () => {
  const h = await send('POST', here() + '/y', { origin: BASE, cookie: '__pd_sid=other' });
  assert.equal(h.origin, `http://127.0.0.1:${sitePort}`);
});
