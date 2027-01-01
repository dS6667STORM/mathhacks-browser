// Starts this site on free ports, and a small website next to it to browse, so tests need no internet.
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const free = () => new Promise((ok) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function website() {
  const seen = [], page = (title, body, head = "") => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}</head><body style="font:16px sans-serif;min-height:1400px">${body}</body></html>`;
  const s = http.createServer((q, r) => {
    const u = new URL(q.url, "http://x"), html = (t, b, h, code = 200) => { r.writeHead(code, { "content-type": "text/html; charset=utf-8" }); r.end(page(t, b, h)); }; seen.push(u.pathname + u.search);
    if (u.pathname === "/") return html("First page", `<h1>First page</h1><a id="two" href="/two">two</a> <a id="pop" target="_blank" href="/popup">popup</a> <a id="file" href="/file.txt">file</a><button id="win" onclick="window.open('/popup?by=script')">open</button>`);
    if (u.pathname === "/two") return html("Second page", `<h1>Second page</h1><a id="back" href="/">first</a>`);
    if (u.pathname === "/popup") return html("Popup page", "<h1>Popup</h1>");
    if (u.pathname === "/search") return html("Results for " + u.searchParams.get("q").replace(/[<>&]/g, ""), "<h1>Results</h1>");
    if (u.pathname === "/moved") { r.writeHead(302, { location: "/two" }); return r.end(); }
    if (u.pathname === "/slow") return void setTimeout(() => html("Slow page", "<h1>Slow</h1>"), 9000);
    if (u.pathname === "/broken") return html("Broken", "<h1>500 here</h1>", "", 500);
    if (u.pathname === "/file.txt") { r.writeHead(200, { "content-type": "text/plain", "content-disposition": 'attachment; filename="file.txt"' }); return r.end("a file"); }
    if (u.pathname === "/ads") return html("Ads page", `<div data-ad-slot="1">ad</div><p>text</p>`, `<script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>`);
    if (u.pathname === "/spy") return html("Spy page", `<script>var got=[];for(const k of ['document','localStorage'])try{top[k].length;void top[k].title;got.push(k)}catch(e){};document.title='spy:'+(got.join(',')||'nothing')</script>`);
    r.writeHead(404, { "content-type": "text/html" }); r.end(page("Not found", "<h1>404</h1>"));
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r)); return { at: `http://127.0.0.1:${s.address().port}`, port: s.address().port, seen, stop: () => { s.close(); s.closeAllConnections?.(); } };
}

export async function site(env = {}) {
  const port = await free(), view = await free(); let log = "";
  const p = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(port), VIEW_PORT: String(view), HOST: "127.0.0.1", HALO_PORT: "", ALLOW_PRIVATE_HOSTS: "1", DISK_CACHE_MB: "0", DOH: "off", YOUTUBE_CHECK: "0", CHAT_DATA_DIR: path.join(process.env.TMPDIR || process.env.TEMP || "/tmp", "mh-test-chat-" + port), ...env } });
  p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d)); const base = `http://localhost:${port}`, t = Date.now();
  for (;;) { try { if ((await fetch(base + "/healthz")).ok) break; } catch {} if (Date.now() - t > 30000 || p.exitCode !== null) throw new Error("the site didn't start:\n" + log.slice(-2000)); await wait(100); }
  const started = Date.now() - t; for (let i = 0; i < 100; i++) { const r = await fetch(base + "/__pd/stats").catch(() => null); if (r?.ok) break; await wait(100); } // the engine too
  return { base, port, view, started, get log() { return log; }, stop: () => new Promise((r) => { if (p.exitCode !== null) return r(); p.once("exit", r); p.kill(); }) };
}
