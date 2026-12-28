'use strict';
// Measures the engine on this machine: requests per second and latency for a cached
// file, an uncached file, and a rewritten HTML page, next to the same site directly.
//   node bench/bench.js [seconds-per-test] [connections]
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

const SECONDS = Number(process.argv[2]) || 4;
const CONNS = Number(process.argv[3]) || 32;
const PORT = 19000 + Math.floor(Math.random() * 500);

const JS = Buffer.from('/* ' + 'x'.repeat(40000) + ' */');
const HTML = Buffer.from('<!doctype html><html><head><title>t</title></head><body>' +
  Array.from({ length: 300 }, (_, i) => `<a href="/page/${i}">link ${i}</a><img src="https://cdn.example.com/i${i}.png">`).join('') + '</body></html>');

const site = http.createServer((req, res) => {
  if (req.url.startsWith('/cached.js')) { res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'public, max-age=3600' }); return res.end(JS); }
  if (req.url.startsWith('/uncached.js')) { res.writeHead(200, { 'content-type': 'application/javascript', 'cache-control': 'no-store' }); return res.end(JS); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(HTML);
});

function load(label, base, urlPath) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: CONNS });
  const lat = [];
  let done = 0, errors = 0, stop = false;
  const end = Date.now() + SECONDS * 1000;
  const one = () => new Promise((resolve) => {
    const t = process.hrtime.bigint();
    const req = http.get(base + urlPath, { agent }, (res) => {
      res.resume();
      res.on('end', () => {
        if (res.statusCode !== 200) errors++;
        lat.push(Number(process.hrtime.bigint() - t) / 1e6); done++; resolve();
      });
    });
    req.on('error', () => { errors++; resolve(); });
  });
  const worker = async () => { while (!stop && Date.now() < end) await one(); };
  const started = Date.now();
  return Promise.all(Array.from({ length: CONNS }, worker)).then(() => {
    stop = true; agent.destroy();
    lat.sort((a, b) => a - b);
    const secs = (Date.now() - started) / 1000;
    const p = (q) => (lat[Math.min(lat.length - 1, Math.floor(lat.length * q))] || 0).toFixed(2);
    return { label, rps: Math.round(done / secs), p50: p(0.5), p99: p(0.99), errors };
  });
}

(async () => {
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const sp = site.address().port;
  const engine = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), SHARDS: '0', VAULT_PORT: '0', ALLOW_PRIVATE_HOSTS: '1', CACHE_MB: '128' }, stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) { try { await load('warm', `http://127.0.0.1:${PORT}`, '/healthz').then(() => {}); break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
  await new Promise((r) => setTimeout(r, 1500));
  const E = `http://127.0.0.1:${PORT}/p/http/127.0.0.1:${sp}`;
  const D = `http://127.0.0.1:${sp}`;
  const rows = [];
  await load('warmup', E, '/cached.js?w=1'); // fills the cache
  rows.push(await load('direct to site: 40 KB script', D, '/cached.js'));
  rows.push(await load('Halo Engine: cached 40 KB script', E, '/cached.js'));
  rows.push(await load('Halo Engine: uncached 40 KB script', E, '/uncached.js'));
  rows.push(await load('Halo Engine: HTML page, 600 links rewritten', E, '/page'));
  console.log(`\n${CONNS} connections, ${SECONDS}s per test, ${require('node:os').cpus().length} CPUs, Node ${process.version}\n`);
  console.log('test'.padEnd(46), 'req/s'.padStart(8), 'p50 ms'.padStart(8), 'p99 ms'.padStart(8), 'errors'.padStart(7));
  for (const r of rows) console.log(r.label.padEnd(46), String(r.rps).padStart(8), String(r.p50).padStart(8), String(r.p99).padStart(8), String(r.errors).padStart(7));
  engine.kill('SIGTERM'); site.close(); setTimeout(() => process.exit(0), 300);
})();
