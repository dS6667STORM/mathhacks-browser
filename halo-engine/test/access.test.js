'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');

const { createAccess, hostedOn } = require('../proxy/access');

test('access cookie: valid, tampered, expired, wrong password', () => {
  let t = 1_000_000_000_000;
  const a = createAccess('correct horse', () => t);
  const c = a.setCookie(true);
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Lax/); assert.match(c, /Secure/);
  const header = c.split(';')[0];
  assert.equal(a.check(header), true);
  assert.equal(a.check('x=1; ' + header + '; y=2'), true);
  assert.equal(a.check(header.slice(0, -1) + (header.endsWith('0') ? '1' : '0')), false);
  assert.equal(a.check(''), false);
  assert.equal(a.check(undefined), false);
  assert.equal(createAccess('other password', () => t).check(header), false); // password changed
  t += 31 * 86400 * 1000;
  assert.equal(a.check(header), false); // expired
  assert.equal(a.passwordOk('correct horse'), true);
  assert.equal(a.passwordOk('correct horsf'), false);
  assert.equal(createAccess('').enabled, false);
  assert.equal(createAccess('').check(''), true);
});

test('hosting platforms are recognised', () => {
  assert.equal(hostedOn({ RENDER: 'true' }), 'RENDER');
  assert.equal(hostedOn({ FLY_APP_NAME: 'x' }), 'FLY_APP_NAME');
  assert.equal(hostedOn({}), '');
});

const ROOT = path.join(__dirname, '..');
const base = { ...process.env, SHARDS: '0', VAULT_PORT: '0', LOG_FORMAT: 'text' };
for (const k of ['RENDER', 'RAILWAY_ENVIRONMENT', 'RAILWAY_PROJECT_ID', 'FLY_APP_NAME', 'DYNO', 'K_SERVICE', 'VERCEL', 'KOYEB_APP_NAME', 'WEBSITE_SITE_NAME', 'CF_PAGES', 'NETLIFY']) delete base[k];

test('refuses to start on a hosting platform without a password', () => {
  const r = spawnSync(process.execPath, ['server.js'], { cwd: ROOT, env: { ...base, PORT: '18211', RENDER: 'true' }, encoding: 'utf8', timeout: 15000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ACCESS_PASSWORD/);
});

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
      let data = ''; res.on('data', (c) => (data += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject); if (body) req.write(body); req.end();
  });
}

test('password gate end to end', async (t) => {
  const port = 18212;
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...base, PORT: String(port), ACCESS_PASSWORD: 'hunter2hunter2', RENDER: 'true' }, stdio: 'ignore' });
  t.after(() => child.kill());
  for (let i = 0; i < 50; i++) { try { await request(port, { url: '/healthz' }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

  assert.equal((await request(port, { url: '/healthz' })).status, 200, 'health check needs no password');
  const page = await request(port, { headers: { accept: 'text/html' } });
  assert.equal(page.status, 401); assert.match(page.body, /Sign in/);
  assert.equal((await request(port, { url: '/p/aHR0cHM6Ly9leGFtcGxlLmNvbS8' })).status, 401, 'proxy refused when signed out');
  assert.equal((await request(port, { url: '/__pd/ui/script.js' })).status, 401);

  const form = (pw) => ({ method: 'POST', url: '/__halo/login', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=' + encodeURIComponent(pw) });
  const bad = await request(port, form('nope'));
  assert.equal(bad.status, 401); assert.match(bad.body, /Wrong password/);
  const ok = await request(port, form('hunter2hunter2'));
  assert.equal(ok.status, 303);
  const cookie = ok.headers['set-cookie'][0].split(';')[0];
  assert.match(cookie, /^__halo_access=/);

  const inside = await request(port, { headers: { accept: 'text/html', cookie } });
  assert.equal(inside.status, 200);
  assert.doesNotMatch(inside.body, /name="password"/);
});

test('password gate: repeated wrong guesses are slowed down', async (t) => {
  const port = 18213;
  const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...base, PORT: String(port), ACCESS_PASSWORD: 'hunter2hunter2' }, stdio: 'ignore' });
  t.after(() => child.kill());
  for (let i = 0; i < 50; i++) { try { await request(port, { url: '/healthz' }); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  const codes = [];
  for (let i = 0; i < 9; i++) codes.push((await request(port, { method: 'POST', url: '/__halo/login', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=x' + i })).status);
  assert.ok(codes.includes(429), codes.join(','));
  assert.equal(codes[0], 401);
});
