// Measures the proxy as visitors use it: through the main server (gateway) and, for comparison, straight to the engine.
// Uses a throwaway local website, so the numbers are the proxy's own cost and not the internet's.
//   node scripts/bench-proxy.mjs [seconds-per-test] [connections]
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECONDS = Number(process.argv[2]) || 4, CONNS = Number(process.argv[3]) || 32;
const JS = Buffer.from("/* " + "x".repeat(40000) + " */");
const HTML = Buffer.from("<!doctype html><html><head><title>t</title></head><body>" +
  Array.from({ length: 300 }, (_, i) => `<a href="/page/${i}">link ${i}</a><img src="https://cdn.example.com/i${i}.png">`).join("") + "</body></html>");
const site = http.createServer((req, res) => {
  const js = req.url.endsWith(".js");
  res.writeHead(200, { "content-type": js ? "application/javascript" : "text/html; charset=utf-8", "cache-control": req.url.startsWith("/cached") ? "public, max-age=3600" : "no-store" });
  res.end(js ? JS : HTML);
});
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); }); });

async function load(base, url, conns, seconds) {
  const agent = new http.Agent({ keepAlive: true, maxSockets: conns }), lat = []; let errors = 0;
  const t0 = performance.now(), end = t0 + seconds * 1000;
  const one = () => new Promise((done) => {
    const t = performance.now();
    http.get(base + url, { agent }, (res) => { res.resume(); res.on("end", () => { if (res.statusCode !== 200) errors++; lat.push(performance.now() - t); done(); }); res.on("error", () => { errors++; done(); }); })
      .on("error", () => { errors++; done(); });
  });
  await Promise.all(Array.from({ length: conns }, async () => { while (performance.now() < end) await one(); }));
  const secs = (performance.now() - t0) / 1000; agent.destroy(); lat.sort((a, b) => a - b);
  const p = (q) => (lat[Math.floor((lat.length - 1) * q)] ?? NaN).toFixed(2);
  return [Math.round(lat.length / secs), p(.5), p(.99), errors];
}

await new Promise((r) => site.listen(0, "127.0.0.1", r));
const [port, halo] = [await freePort(), await freePort()];
const app = spawn(process.execPath, ["server.js"], { cwd: root, stdio: "ignore", env: { ...process.env, PORT: String(port), HALO_PORT: String(halo), HOST: "127.0.0.1", VAULT_PORT: "0", RATE_LIMIT: "0", ALLOW_PRIVATE_HOSTS: "1" } });
const page = `/p/http/127.0.0.1:${site.address().port}`;
const gateway = `http://127.0.0.1:${port}`, engine = `http://127.0.0.1:${halo}`;
try {
  for (let i = 0; i < 150; i++) { if ((await load(gateway, page + "/cached.js", 1, .05))[3] === 0) break; await new Promise((r) => setTimeout(r, 200)); }
  await new Promise((r) => setTimeout(r, 3000)); // let startup work (game list) finish
  console.log("test".padEnd(40), "req/s".padStart(8), "p50 ms".padStart(8), "p99 ms".padStart(8), "errors".padStart(7));
  for (const [name, url] of [["cached script", "/cached.js"], ["uncached script", "/live.js"], ["page, 600 links", "/page"]])
    for (const [where, base] of [["engine", engine], ["gateway", gateway]])
      for (const conns of [1, CONNS]) {
        await load(base, page + url, conns, .5);
        const r = await load(base, page + url, conns, SECONDS);
        console.log(`${name}, ${where}, ${conns} at once`.padEnd(40), ...r.map((v, i) => String(v).padStart(i === 3 ? 7 : 8)));
      }
} finally {
  if (process.platform === "win32") { try { execFileSync("taskkill", ["/pid", String(app.pid), "/t", "/f"], { stdio: "ignore" }); } catch {} } else app.kill("SIGTERM");
  site.close(); setTimeout(() => process.exit(0), 200);
}
