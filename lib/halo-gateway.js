// Runs Halo Engine as a child process and forwards its paths, so `npm start` serves the proxy on one address.
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";

export function mountHalo(server, root) {
  const port = Number(process.env.HALO_PORT) || 8089;
  // The proxy engine never needs the AI or GIF keys, so it doesn't get them.
  const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/(_API_KEY|_API_TOKEN|^HF_TOKEN|^CLOUDFLARE_ACCOUNT_ID)$/.test(k) || /^TMDB_/.test(k)));
  // Restart the engine if it ever dies, waiting longer after repeated crashes.
  let child, wait = 500, closing = false;
  const start = () => {
    const born = Date.now();
    child = spawn(process.execPath, ["server.js"], {
      cwd: path.join(root, "halo-engine"), stdio: "inherit",
      env: { ...safeEnv, PORT: String(port), SHARDS: "0" },
    });
    child.on("exit", (c) => {
      if (closing) return;
      wait = Date.now() - born > 60000 ? 500 : Math.min(wait * 2, 15000);
      console.error("[halo] engine stopped, code", c, "- restarting in", wait, "ms");
      setTimeout(start, wait);
    });
  };
  start();
  process.on("exit", () => { closing = true; child.kill(); });

  // Proxy paths, plus root-relative requests made by an already proxied page.
  const mine = (req) => {
    if (/^\/(p|__pd)\//.test(req.url)) return true;
    try { return new URL(req.headers.referer).pathname.startsWith("/p/"); } catch { return false; }
  };
  const opts = (req) => ({ host: "localhost", port, path: req.url, method: req.method, headers: req.headers });
  const app = server.listeners("request");
  server.removeAllListeners("request");
  server.on("request", (req, res) => {
    if (!mine(req)) return app.forEach((f) => f.call(server, req, res));
    // While the engine is starting, a request without a body waits and tries again.
    const bodiless = req.method === "GET" || req.method === "HEAD";
    let up;
    const send = (left) => {
      up = http.request(opts(req), (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      up.on("error", (e) => {
        if (bodiless && left && e.code === "ECONNREFUSED" && !res.destroyed) return setTimeout(send, 400, left - 1);
        if (!res.headersSent) res.writeHead(502);
        res.end("Proxy engine is not running.");
      });
      if (bodiless) up.end(); else req.pipe(up);
    };
    res.on("close", () => up.destroy());
    send(10);
  });
  const ups = server.listeners("upgrade");
  server.removeAllListeners("upgrade");
  server.on("upgrade", (req, sock, head) => {
    if (!mine(req)) return ups.length ? ups.forEach((f) => f.call(server, req, sock, head)) : sock.destroy();
    const up = http.request(opts(req));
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
}
