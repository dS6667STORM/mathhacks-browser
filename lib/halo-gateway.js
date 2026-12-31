// Runs Halo Engine in processes of its own and hands them their paths, so `npm start` serves everything on one address.
//
// * The engines are reached over a direct pipe between the two programs, not over the network. On some computers
//   everything that goes over the network is inspected, local traffic too (antivirus web scanning, some offices): there
//   each trip cost 3-10 ms, and every file of every page made it twice.
// * One engine is plenty for a few people. When more arrive, more engines start (up to about half the processor), and each
//   visitor keeps the one they started with, because it knows their open pages.
//     HALO_ENGINES       the most engines to run (default: by processor and memory; 1 on small servers)
//     RATE_LIMIT         requests a second from one address, over a longer time (default 300, 0 is no limit); RATE_BURST at once (4000)
//     PEOPLE_PER_ENGINE  how many visitors before another one starts (default 25)
// * Every few seconds each engine is asked for a sign of life. One that hangs is restarted, and one that has grown too big
//   is replaced by a fresh one while people carry on.
//     HALO_PORT          use a network port instead of a pipe (for looking at the engine itself)
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { isPage, keepPage, originOf } from "./view-wall.js";

const num = (k, d) => { const v = Number(process.env[k]); return process.env[k] && Number.isFinite(v) ? v : d; };
const CORES = os.cpus().length || 1, HEADERS = 512 * 1024, ACTIVE_MS = 5 * 60 * 1000;

function mostEngines() {
  if (process.env.HALO_ENGINES) return Math.max(1, Math.min(32, num("HALO_ENGINES", 1)));
  const cap = process.constrainedMemory?.() || 0, memory = cap > 0 && cap < os.totalmem() ? cap : os.totalmem(), cores = os.availableParallelism?.() || os.cpus().length;
  return Math.max(1, Math.min(8, Math.ceil(cores / 2), Math.floor(memory / (1.2 * 1024 ** 3))));
}

// How long 256 KB takes from this computer to itself. Normally well under a millisecond.
async function localTrip() {
  const body = Buffer.alloc(256 * 1024, 97), s = http.createServer((q, r) => { r.writeHead(200, { "content-length": body.length }); r.end(body); });
  await new Promise((ok, no) => { s.once("error", no); s.listen(0, "127.0.0.1", ok); }); const agent = new http.Agent({ keepAlive: true }), times = [];
  const one = () => new Promise((ok, no) => { const t = performance.now(); http.get({ host: "127.0.0.1", port: s.address().port, agent }, (r) => { r.resume(); r.on("end", () => ok(performance.now() - t)); }).on("error", no); });
  try { for (let i = 0; i < 7; i++) times.push(await one()); } finally { agent.destroy(); s.close(); s.closeAllConnections?.(); } return times.sort((a, b) => a - b)[3];
}

export function mountHalo(server, root, { clientIp = (req) => req.socket.remoteAddress, wall = null } = {}) {
  const TCP = num("HALO_PORT", 0), MOST = mostEngines(), PER = Math.max(1, num("PEOPLE_PER_ENGINE", 25)), run = `${process.pid}-${Date.now().toString(36)}`;
  // The proxy engine never needs the AI or GIF keys, so it doesn't get them.
  const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/(_API_KEY|_API_TOKEN|^HF_TOKEN|^CLOUDFLARE_ACCOUNT_ID)$/.test(k) || /^TMDB_/.test(k)));
  const engines = []; let closing = false, squeeze = false, made = 0, restarts = 0; const cap = process.constrainedMemory?.() || 0, TOO_BIG = Math.min(1.6 * 1024 ** 3, (cap > 0 && cap < os.totalmem() ? cap : os.totalmem()) * .5);

  function startEngine() {
    const n = made++, first = !engines.some((x) => x.first), e = { n, first, people: 0, ready: false, gone: false, wait: 500, child: null, asked: 0, missed: 0, big: 0, rss: 0, cpu: 0, spent: 0, seen: 0, net: [0, 0] }; engines.push(e);
    const at = TCP ? { host: "127.0.0.1", port: TCP + n } : { socketPath: process.platform === "win32" ? `\\\\.\\pipe\\mathhacks-halo-${run}-${n}` : path.join(os.tmpdir(), `mathhacks-halo-${run}-${n}.sock`) };
    e.at = at; e.agent = new http.Agent({ keepAlive: true, maxSockets: Infinity, maxFreeSockets: 256, scheduling: "lifo", timeout: 60000 });
    // Restart the engine if it ever dies, waiting longer after repeated crashes.
    const launch = () => {
      const born = Date.now(); if (at.socketPath && process.platform !== "win32") fs.rmSync(at.socketPath, { force: true });
      e.child = spawn(process.execPath, ["server.js"], {
        cwd: path.join(root, "halo-engine"), stdio: ["inherit", "inherit", "inherit", "ipc"],
        // Never on the network: visitors reach an engine through this server only, which says who they are (TRUST_PROXY).
        env: { ...safeEnv, PORT: String(at.port || 8089), HOST: "127.0.0.1", HALO_SOCKET: at.socketPath || "", SHARDS: "0", VAULT_PORT: "0", HALO_EMBEDDED: "1", TRUST_PROXY: "1", RATE_LIMIT: process.env.RATE_LIMIT || "300", RATE_BURST: process.env.RATE_BURST || "4000", HALO_ENGINE: first ? "0" : String(n || 1) },
      });
      e.asked = e.missed = 0;
      e.child.on("message", (m) => { if (m?.ready) { e.ready = true; if (squeeze) e.child.send({ squeeze }); } if (m?.pong) { e.asked = e.missed = 0; e.big = m.rss > TOO_BIG ? e.big + 1 : 0; const now = Date.now(), spent = ((m.cpu?.user || 0) + (m.cpu?.system || 0)) / 1000; if (e.seen && now - e.seen > 200) e.cpu = Math.max(0, (spent - e.spent) / (now - e.seen) * 100 / CORES); if (!e.seen || now - e.seen > 200) { e.spent = spent; e.seen = now; } e.rss = m.rss; e.net = m.net || [0, 0]; } });
      e.child.on("exit", (c) => {
        e.ready = false; if (closing || e.gone) return; restarts++; e.wait = Date.now() - born > 60000 ? 500 : Math.min(e.wait * 2, 15000);
        console.error(`[halo] engine ${n} stopped, code`, c, "- restarting in", e.wait, "ms"); setTimeout(launch, e.wait);
      });
    };
    launch(); return e;
  }
  startEngine();
  process.on("exit", () => { closing = true; for (const e of engines) e.child?.kill(); });
  localTrip().then((ms) => { squeeze = ms > 4; if (squeeze) { console.log(`[halo] local traffic is slow here (${ms.toFixed(1)} ms for 256 KB): compressing pages for this computer too`); for (const e of engines) if (e.ready) e.child.send({ squeeze }); } }).catch(() => {});

  // Signs of life.
  setInterval(() => {
    for (const e of [...engines]) {
      if (!e.ready || !e.child?.connected) continue; if (e.asked && ++e.missed >= 4) { console.error(`[halo] engine ${e.n} hangs: restarting it`); e.ready = false; e.child.kill("SIGKILL"); continue; }
      if (e.big >= 3) { console.log(`[halo] engine ${e.n} has grown big: a fresh one takes over`); e.gone = true; engines.splice(engines.indexOf(e), 1); startEngine(); setTimeout(() => { e.agent.destroy(); e.child?.kill(); }, 45000).unref(); continue; }
      if (!e.asked) { e.asked = Date.now(); try { e.child.send({ ping: 1 }); } catch {} }
    }
  }, 5000).unref();

  /* ---------- who goes where ---------- */
  const visitors = new Map(); // visitor id -> { e, at }
  const calm = () => engines.filter((e) => e.ready && !e.gone).sort((a, b) => a.people - b.people)[0] || engines[0];
  const active = () => { const since = Date.now() - ACTIVE_MS; let n = 0; for (const v of visitors.values()) if (v.at > since) n++; return n; };
  function engineFor(req) {
    const id = /(?:^|;\s*)__pd_sid=([^;]{1,64})/.exec(req.headers.cookie || "")?.[1]; if (!id) return engines[0];
    let v = visitors.get(id); if (v && !v.e.gone) { v.at = Date.now(); return v.e; }
    v = { e: calm(), at: Date.now() }; v.e.people++; visitors.set(id, v);
    const live = engines.filter((e) => !e.gone); if (live.length < MOST && active() > live.length * PER) { console.log(`[halo] ${active()} people: starting engine ${live.length + 1} of at most ${MOST}`); startEngine(); }
    return v.e;
  }
  setInterval(() => { // forget people who left, and stop the newest engine once nobody has used it for a while
    const now = Date.now(); for (const [id, v] of visitors) if (now - v.at > 2 * ACTIVE_MS) { visitors.delete(id); v.e.people--; }
    const last = engines[engines.length - 1]; if (engines.length > 1 && last.people <= 0 && active() < (engines.length - 1) * PER * .7) { last.gone = true; engines.pop(); last.agent.destroy(); last.child?.kill(); }
  }, 60 * 1000).unref();

  /* ---------- requests ---------- */
  // Proxy paths, plus root-relative requests made by an already proxied page.
  const mine = (req) => {
    if (/^\/(p|__pd)\//.test(req.url)) return true;
    // Proxied pages show their site's own path as their address, so a site's front page is at "/". This site never puts
    // its own home page in a frame, so a frame asking for exactly that is a proxied page being reloaded.
    if (req.url === "/" && /^i?frame$/.test(req.headers["sec-fetch-dest"] || "")) return true;
    try { return new URL(req.headers.referer).pathname.startsWith("/p/"); } catch { return false; }
  };
  const opts = (req, e) => { req.headers["x-forwarded-for"] = clientIp(req) || ""; const app = wall?.isView(req) ? wall.appFor(req) : originOf(req); if (app) req.headers["x-mh-app"] = app; else delete req.headers["x-mh-app"]; return { ...e.at, agent: e.agent, path: req.url, method: req.method, headers: req.headers, maxHeaderSize: HEADERS }; };
  const STARTING = /^(ECONNREFUSED|ENOENT)$/; // nobody listens at that port, or at that pipe, yet
  const app = server.listeners("request");
  server.removeAllListeners("request");
  const forward = (req, res) => {
    // While the engine is starting, a request without a body waits and tries again.
    const bodiless = req.method === "GET" || req.method === "HEAD", e = engineFor(req);
    let up;
    const send = (left) => {
      up = http.request(opts(req, e), (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on("error", () => res.destroy()); });
      up.setTimeout(0); // long polls and event streams may stay quiet for minutes
      up.on("error", (err) => {
        if (bodiless && left && STARTING.test(err.code) && !res.destroyed) return setTimeout(send, 100, left - 1);
        // A kept-open connection that had just closed: ask again on another one.
        if (bodiless && left && up.reusedSocket && (err.code === "ECONNRESET" || err.code === "EPIPE") && !res.headersSent && !res.destroyed) return send(left - 1);
        if (!res.headersSent) res.writeHead(502);
        res.end("Proxy engine is not running.");
      });
      if (bodiless) up.end(); else req.pipe(up);
    };
    res.on("close", () => up.destroy());
    send(100);
  };
  // The pages' own address (see view-wall.js): nothing but pages from the proxy and their files.
  const onView = (req, res) => {
    if (req.url === "/healthz") return void res.writeHead(200, { "content-type": "text/plain" }).end("ok");
    if (req.url === "/__pd/keep.html") return void res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": `frame-ancestors ${wall.appFor(req)}` }).end(keepPage(wall.appFor(req)));
    forward(req, res);
  };
  server.on("request", (req, res) => {
    if (wall?.isView(req)) return onView(req, res);
    if (!mine(req)) return app.forEach((f) => f.call(server, req, res));
    // A page never opens on this site's own address while it has another one to go to.
    const view = wall && isPage(req) && wall.viewFor(req); if (view && !req.url.startsWith("/__pd/")) return void res.writeHead(307, { location: view + req.url, "cache-control": "no-store" }).end();
    forward(req, res);
  });
  const ups = server.listeners("upgrade");
  server.removeAllListeners("upgrade");
  server.on("upgrade", (req, sock, head) => {
    if (!wall?.isView(req) && !mine(req)) return ups.length ? ups.forEach((f) => f.call(server, req, sock, head)) : sock.destroy();
    const up = http.request({ ...opts(req, engineFor(req)), agent: false });
    up.on("upgrade", (r, s, h) => {
      sock.write("HTTP/1.1 101 Switching Protocols\r\n" + r.rawHeaders.reduce((a, v, i) => a + v + (i % 2 ? "\r\n" : ": "), "") + "\r\n");
      if (h.length) sock.write(h);
      if (head.length) s.write(head);
      s.pipe(sock).pipe(s);
      s.on("error", () => sock.destroy()); sock.on("error", () => s.destroy());
    });
    up.on("response", () => sock.destroy());
    up.on("error", () => sock.destroy());
    up.end();
  });

  // For addresses this site doesn't have. Gives false when the request is this site's own (then it's a plain 404).
  const OWN = /^\/(?:play|desktop|ai|tv|manga|cinema|wallpapers|cloud|games|library|api|eng|music)(?:[/.]|$)/;
  const fallback = (req, res) => {
    const dest = req.headers["sec-fetch-dest"] || "", frame = /^i?frame$/.test(dest); if (dest === "document" || dest === "serviceworker" || !req.headers.cookie?.includes("__pd_sid=")) return false;
    let from = ""; try { from = new URL(req.headers.referer).pathname; } catch {}
    if (!frame && (!from || OWN.test(from))) return false; // a missing file of this site's own pages
    forward(req, res); return true;
  };
  // Opens the pages' address next to this site's (same computer, next port).
  const openView = (host) => new Promise((ok) => {
    if (!wall || !wall.port) return ok(false); const v = http.createServer({ noDelay: true, keepAlive: true, keepAliveInitialDelay: 30000, maxHeaderSize: HEADERS }, onView); v.keepAliveTimeout = 65000; v.headersTimeout = 66000;
    v.on("upgrade", (...a) => server.emit("upgrade", ...a)); v.on("clientError", (err, socket) => { if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"); else socket.destroy(); });
    v.once("error", (e) => { console.log(`[halo] port ${wall.port} isn't free (${e.code}), so pages share this site's address`); ok(false); }); v.listen(wall.port, host, () => { wall.open = true; ok(true); });
  });
  // Asks every engine how it is doing now, instead of at the next sign of life.
  const look = () => { for (const e of engines) if (e.ready && e.child?.connected && !e.asked) { e.asked = Date.now(); try { e.child.send({ ping: 1 }); } catch {} } };
  return { fallback, openView, look, stats: () => ({ load: engines.map((e) => ({ pid: e.child?.pid, rss: e.rss, cpu: e.cpu })), net: engines.reduce((a, e) => [a[0] + e.net[0], a[1] + e.net[1]], [0, 0]), engines: engines.length, most: MOST, people: active(), restarts, perEngine: engines.map((e) => e.people), squeeze }) };
}
