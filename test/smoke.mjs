/**
 * Lightweight smoke tests for Math Hacks Browser 2.0
 * Run with server up: node test/smoke.mjs
 */
import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 3000);
const BASE = process.env.TEST_BASE || `http://127.0.0.1:${PORT}`;

let failed = 0;
function ok(name, cond, detail = "") {
  if (cond) console.log("  ✓", name);
  else { console.error("  ✗", name, detail); failed++; }
}

async function get(path, opts = {}) {
  const r = await fetch(BASE + path, { ...opts, redirect: "manual" });
  const text = await r.text().catch(() => "");
  return { status: r.status, headers: r.headers, text, json: () => { try { return JSON.parse(text); } catch { return null; } } };
}

console.log("Math Hacks smoke tests →", BASE);

try {
  const hz = await get("/healthz");
  ok("GET /healthz → 200", hz.status === 200 && hz.text.trim() === "ok", `status=${hz.status}`);

  const health = await get("/api/health");
  const hj = health.json();
  ok("GET /api/health → 200", health.status === 200 && hj?.ok === true);
  ok("health reports version", typeof hj?.version === "string" && hj.version.length > 0, String(hj?.version));

  const diag = await get("/api/diagnostics");
  const dj = diag.json();
  ok("GET /api/diagnostics → 200", diag.status === 200 && dj?.ok === true);
  ok("diagnostics has memory", !!(dj?.memory?.rss_mb > 0));
  ok("diagnostics has no obvious secrets", !dj || (!("key" in dj) && !("token" in dj)));

  const cinema = await get("/cinema");
  ok("GET /cinema redirects (302)", cinema.status === 302, `status=${cinema.status}`);
  ok("cinema redirect Cache-Control no-store", /no-store/i.test(cinema.headers.get("cache-control") || ""), String(cinema.headers.get("cache-control")));

  const cinemaSlash = await get("/cinema/");
  ok("GET /cinema/ serves HTML", cinemaSlash.status === 200 && /html/i.test(cinemaSlash.headers.get("content-type") || ""));

  const shell = await get("/");
  ok("GET / serves shell", shell.status === 200 && /Math Hacks|HALO/i.test(shell.text));

  const cloud = await get("/api/astra/games");
  const cj = cloud.json();
  ok("GET /api/astra/games → 200 with a catalog", cloud.status === 200 && Array.isArray(cj?.games) && cj.games.length > 0, `status=${cloud.status}`);
  ok("cloud games have id + name", !!cj?.games?.every((g) => g.id && g.name));
  ok("cloud catalog states its source", cj?.source === "live" || cj?.source === "snapshot", String(cj?.source));
  const old = await get("/api/cg/europe/health");
  ok("old CGAPI relay is gone", old.status === 404 || /text\/html/i.test(old.headers.get("content-type") || ""), `status=${old.status}`);

  const games = await get("/api/games");
  const gj = games.json();
  ok("GET /api/games lists the library", games.status === 200 && Array.isArray(gj) && gj.length >= 20000, `n=${gj && gj.length}`);

  const plain = (gj || []).filter((g) => /^https:\/\/(cdn\.jsdelivr\.net|raw\.githubusercontent\.com|gn-math\.dev)\//.test(g.url || ""));
  ok("games on text/plain hosts use the HTML re-serve path", plain.length > 0 && plain.every((g) => g.fetchGame === true), `unflagged=${plain.filter((g) => !g.fetchGame).length}`);

  const lib = await get("/library/");
  ok("/library/_.css is served", (await get("/library/_.css")).status === 200);

} catch (e) {
  console.error("Fatal:", e.message || e);
  failed++;
}

console.log(failed ? `\n${failed} failure(s)` : "\nAll smoke checks passed");
process.exit(failed ? 1 : 0);
