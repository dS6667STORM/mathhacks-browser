// node scripts/check-cloudflare.mjs https://proxy.example.com
// Read-only checks of a live deployment behind Cloudflare. Needs Node 22+ (global fetch + WebSocket).
const base = (process.argv[2] || process.env.TEST_BASE || "").replace(/\/+$/, "");
if (!/^https?:\/\//.test(base)) { console.error("usage: node scripts/check-cloudflare.mjs https://your-hostname"); process.exit(2); }
let fail = 0, warn = 0;
const ok = (n) => console.log("  PASS", n);
const bad = (n, d = "") => { fail++; console.log("  FAIL", n, d); };
const note = (n, d = "") => { warn++; console.log("  WARN", n, d); };
const check = (n, c, d) => (c ? ok(n) : bad(n, d));
const get = (p, init = {}) => fetch(base + p, { redirect: "manual", signal: AbortSignal.timeout(20000), ...init });

console.log("Checking", base);
try {
  const h = await get("/healthz");
  check("/healthz answers ok", h.status === 200 && (await h.text()).trim() === "ok", "status " + h.status);
  if (h.headers.get("cf-ray")) ok("served through Cloudflare (cf-ray present)");
  else note("no cf-ray header: this hostname is not going through Cloudflare");

  const api = await get("/api/health");
  const aj = await api.json().catch(() => null);
  check("/api/health JSON", api.status === 200 && aj?.ok === true, "status " + api.status);
  const cs = (api.headers.get("cf-cache-status") || "").toUpperCase();
  check("/api/* is not cached by Cloudflare", !["HIT", "STALE", "REVALIDATED"].includes(cs), "cf-cache-status=" + cs + " (add a Bypass cache rule for /api/*)");

  const html = await get("/");
  const text = await html.text();
  check("/ serves the app", html.status === 200 && /Math Hacks|HALO/i.test(text), "status " + html.status);
  if (/rocket-loader|email-decode|data-cf-beacon/i.test(text)) note("page contains Cloudflare-injected scripts (turn off Rocket Loader and Email Address Obfuscation)");
  else ok("no Cloudflare script injection in the page");

  const sw = await get("/sw.js");
  check("/sw.js served and revalidated", sw.status === 200 && /no-cache|max-age=0/.test(sw.headers.get("cache-control") || ""), String(sw.headers.get("cache-control")));

  const cloud = await get("/api/astra/games");
  const cj = await cloud.json().catch(() => null);
  check("cloud catalog", cloud.status === 200 && Array.isArray(cj?.games) && cj.games.length > 0, "status " + cloud.status);
  if (cj?.source === "snapshot") note("cloud catalog is the offline snapshot (set ASTRA_API for the live list)");
  const games = await get("/api/games");
  const gj = await games.json().catch(() => null);
  check("game library", games.status === 200 && Array.isArray(gj) && gj.length > 1000, "status " + games.status);

  await new Promise((resolve) => {
    const url = base.replace(/^http/, "ws") + "/wisp/";
    let done = false, ws;
    const end = (pass, d) => { if (done) return; done = true; clearTimeout(t); try { ws && ws.close(); } catch {} check("WebSocket upgrade on /wisp/", pass, d); resolve(); };
    const t = setTimeout(() => end(false, "timed out (check WebSockets = On and Bot Fight Mode / WAF rules for /wisp/*)"), 15000);
    try { ws = new WebSocket(url); } catch (e) { return end(false, String(e)); }
    ws.binaryType = "arraybuffer";
    ws.onmessage = () => end(true); // the Wisp server sends its first CONTINUE packet right after the upgrade
    ws.onopen = () => setTimeout(() => end(true), 1500);
    ws.onerror = () => end(false, "connection refused or blocked");
  });
} catch (e) { bad("request failed", e.message || String(e)); }
console.log(fail ? `\n${fail} FAIL, ${warn} warning(s)` : `\nAll checks passed, ${warn} warning(s)`);
process.exit(fail ? 1 : 0);
