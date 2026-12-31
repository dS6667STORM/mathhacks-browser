'use strict';
// The file cache that survives a restart (proxy/diskcache.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const run = (dir, code, env = {}) => execFileSync(process.execPath, ['-e', code], { cwd: path.join(__dirname, '..'), env: { ...process.env, DISK_CACHE_DIR: dir, ...env }, encoding: 'utf8' }).trim();
const PUT = `const c=require('./proxy/cache'),{Readable}=require('stream');const up=Readable.from([Buffer.alloc(2000,65)]);up.statusCode=200;up.complete=true;up.headers={'content-type':'text/javascript','cache-control':CC};c.capture('https://a.example/x.js',{method:'GET',headers:{}},up,up.headers);up.resume();up.on('end',async()=>{await new Promise(r=>setTimeout(r,60));await c.disk.flush();console.log(c.disk.stats().files)});`;
const GET = `const c=require('./proxy/cache');c.restore().then(n=>{const h=c.lookup('https://a.example/x.js',{method:'GET',headers:{}});console.log(n,h?h.entry.body.length:0)});`;

test('disk cache: a cached file is there again after a restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-disk-'));
  assert.equal(run(dir, PUT.replace('CC', "'public, max-age=3600'")), '1');
  assert.equal(run(dir, GET), '1 2000');
  fs.rmSync(dir, { recursive: true });
});
test('disk cache: private and no-store files are never written', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-disk-'));
  for (const cc of ["'private, max-age=3600'", "'no-store'"]) assert.equal(run(dir, PUT.replace('CC', cc)), '0');
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true });
});
test('disk cache: damaged files are ignored, and 0 MB turns it off', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'halo-disk-'));
  fs.writeFileSync(path.join(dir, 'a'.repeat(28)), 'nonsense');
  assert.equal(run(dir, GET), '0 0');
  run(dir, PUT.replace('CC', "'public, max-age=3600'"));
  assert.equal(run(dir, GET, { DISK_CACHE_MB: '0' }), '0 0');
  fs.rmSync(dir, { recursive: true });
});
