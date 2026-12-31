// The site and its engine together: the wall around websites, big cookie jars, and an engine that dies while in use.
//   node --test test/engine.test.mjs      (starts a server of its own on free ports)
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const free = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
let app, port, view, site, sitePort, log = "";
const ask = (p, url, headers = {}, method = "GET") => new Promise((ok, no) => { const r = http.request({ host: "localhost", port: p, path: url, method, headers }, (x) => { let t = ""; x.setEncoding("utf8"); x.on("data", (d) => (t += d)); x.on("end", () => ok({ status: x.statusCode, headers: x.headers, text: t })); }); r.on("error", no); r.end(); });
const PAGE = { "sec-fetch-dest": "iframe", "sec-fetch-mode": "navigate", accept: "text/html", cookie: "__pd_sid=test1" }, FILE = { "sec-fetch-dest": "empty", cookie: "__pd_sid=test1" };

test.before(async () => {
  site = http.createServer((q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(`<!doctype html><head><title>Test site</title></head><body>${q.url}</body>`); }); await new Promise((r) => site.listen(0, "127.0.0.1", r)); sitePort = site.address().port;
  port = await free(); view = await free();
  app = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(port), VIEW_PORT: String(view), HALO_PORT: "", ALLOW_PRIVATE_HOSTS: "1", DISK_CACHE_MB: "0", DOH: "off" } }); app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 120; i++) { try { if ((await ask(port, "/healthz")).status === 200 && (await ask(view, "/healthz")).status === 200) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
});
test.after(async () => { const gone = new Promise((r) => app.once("exit", r)); app.kill(); await gone; site.close(); });
const at = (p = "/") => `/p/http/127.0.0.1:${sitePort}${p}`;

test("a page never opens on the site's own address", async () => {
  const r = await ask(port, at("/hello"), PAGE); assert.equal(r.status, 307); assert.equal(r.headers.location, `http://localhost:${view}${at("/hello")}`);
  const v = await ask(view, at("/hello"), PAGE); assert.equal(v.status, 200); assert.match(v.text, /Test site/); assert.match(v.text, new RegExp(`data-app="http://localhost:${port}"`));
});
test("files and lookups by the site's own pages still work", async () => { assert.equal((await ask(port, at("/data"), FILE)).status, 200); });
test("the pages' address serves nothing of the site itself", async () => { for (const p of ["/", "/desktop/", "/api/games", "/js/app.js", "/play/"]) assert.equal((await ask(view, p, { ...PAGE, cookie: "__pd_sid=nobody" })).status, 404, p); });
test("the site tells its pages where websites live", async () => {
  const r = await ask(port, "/play/", { accept: "text/html" }); assert.match(String(r.headers["set-cookie"]), new RegExp(`__pd_view=${view}`));
  const tunnel = await ask(port, "/play/", { accept: "text/html", host: "example.com" }); assert.equal(tunnel.headers["set-cookie"], undefined, "not behind a tunnel or host with one public port");
  assert.equal((await ask(port, at("/hello"), { ...PAGE, host: "example.com" })).status, 200, "there, pages stay on the one address");
});
test("reloading a page that shows its site's own path comes back to that site", async () => { await ask(view, at("/news?p=2"), PAGE); const r = await ask(view, "/news?p=2", PAGE); assert.equal(r.status, 307); assert.equal(r.headers.location, at("/news?p=2")); });
test("a very full cookie jar breaks nothing", async () => { const cookie = "__pd_sid=test1; " + Array.from({ length: 150 }, (_, i) => `pd~s${i}.com~c=${"x".repeat(600)}`).join("; "); for (const p of ["/healthz", "/play/", at("/x")]) assert.equal((await ask(port, p, { ...FILE, cookie })).status, 200, p); });
test("a visitor's claimed app address is ignored", async () => { assert.doesNotMatch((await ask(port, at("/x"), { ...FILE, "x-mh-app": "https://evil.example" })).text, /evil\.example/); });
test("the engine comes back by itself, and requests wait for it", async () => {
  const before = JSON.parse((await ask(port, "/api/engine")).text); process.kill(before.load[0].pid); await new Promise((r) => setTimeout(r, 120));
  assert.equal((await ask(port, at("/after"), FILE)).status, 200); assert.equal(JSON.parse((await ask(port, "/api/engine")).text).restarts, before.restarts + 1);
});
test("the computer's own numbers are only for someone sitting at it", async () => {
  const mine = await ask(port, "/api/system"), s = JSON.parse(mine.text); assert.equal(mine.status, 200); assert.ok(s.memory.total > 0 && s.cores > 0 && s.programs.length >= 2);
  for (const h of [{ host: "example.com" }, { "cf-connecting-ip": "1.2.3.4" }, { "x-forwarded-for": "1.2.3.4" }]) { assert.equal((await ask(port, "/api/system", h)).status, 404); assert.equal(JSON.parse((await ask(port, "/api/engine", h)).text).load, undefined); }
  assert.equal((await ask(view, "/api/system", { ...PAGE, cookie: "__pd_sid=nobody" })).status, 404, "nor for a website");
});
test("more visitors get more engines, and each keeps their own", async () => {
  const most = JSON.parse((await ask(port, "/api/engine")).text).most; if (most < 2) return; for (let i = 0; i < 60; i++) await ask(port, at("/v"), { "sec-fetch-dest": "empty", cookie: `__pd_sid=visitor${i}` });
  let s; for (let i = 0; i < 60; i++) { s = JSON.parse((await ask(port, "/api/engine")).text); if (s.engines > 1) break; await new Promise((r) => setTimeout(r, 200)); } assert.ok(s.engines > 1, JSON.stringify(s)); assert.ok(s.people >= 60);
});
