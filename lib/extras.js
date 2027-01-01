// Server-side helpers for Mathhacks Browser: TMDB relay (Cinema), game page loader (Games),
// Cloud catalog (Achroma/Astra cloud) and pre-compressed engine assets (proxy speed).
import { fileWelcome, gameForFile } from "./single.js";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { FILE_TYPES, GH, HERE, preparePage } from "./game-page.js";
import { fill, policy } from "./shield.js";

const num = (k, d) => (Number.isFinite(Number(process.env[k])) && process.env[k] ? Number(process.env[k]) : d);

/* ------------------------------------------------------------------ */
/* Small LRU + TTL cache with in-flight de-duplication                 */
/* ------------------------------------------------------------------ */
class TtlCache {
  constructor(max, ttlMs) { this.max = max; this.ttl = ttlMs; this.map = new Map(); this.inflight = new Map(); }
  get(k) {
    const e = this.map.get(k); if (!e) return undefined;
    if (e.exp < Date.now()) { this.map.delete(k); return undefined; }
    this.map.delete(k); this.map.set(k, e); return e.v;
  }
  set(k, v, ttl = this.ttl) {
    this.map.set(k, { v, exp: Date.now() + ttl });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  async wrap(k, fn, ttl) {
    const hit = this.get(k); if (hit !== undefined) return hit;
    if (this.inflight.has(k)) return this.inflight.get(k);
    const p = Promise.resolve().then(fn).then((v) => { if (v !== undefined) this.set(k, v, ttl); return v; }).finally(() => this.inflight.delete(k));
    this.inflight.set(k, p); return p;
  }
}

/* Simple per-IP sliding-window limiter */
function makeLimiter(windowMs, max) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k); }, 60000).unref();
  return (ip) => {
    const now = Date.now(), b = (hits.get(ip) || []).filter((t) => now - t < windowMs); b.push(now); hits.set(ip, b);
    return b.length > max;
  };
}

/* ------------------------------------------------------------------ */
/* SSRF guard: public https hosts only                                  */
/* ------------------------------------------------------------------ */
const isPrivateIp = (ip) => {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
};
const dnsSafe = new TtlCache(2000, 5 * 60 * 1000);
async function hostIsPublic(host) {
  if (net.isIP(host)) return !isPrivateIp(host);
  return dnsSafe.wrap(host, async () => {
    try {
      const addrs = await dns.lookup(host, { all: true });
      return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
    } catch { return false; }
  });
}

/* ------------------------------------------------------------------ */
/* 1. TMDB relay for MATHHACKS CINEMA                                   */
/* ------------------------------------------------------------------ */
// The browser used to call api.themoviedb.org directly, which school/work filters block.
// Now the server calls TMDB (cached + de-duplicated) and the browser only talks to us.
// The key is a setting (TMDB_TOKEN in .env, free at themoviedb.org), never part of the code.
const tmdbCred = () => (process.env.TMDB_TOKEN || process.env.TMDB_API_KEY || "").trim();
export const cinemaReady = () => !!tmdbCred();
const tmdbCache = new TtlCache(3000, num("TMDB_CACHE_SEC", 600) * 1000);
const imgCache = new TtlCache(600, 60 * 60 * 1000);
const tmdbLimited = makeLimiter(10000, num("TMDB_RATE_PER_10S", 400)); // the front page of Movies alone asks for about 150 things; answers already kept here don't count
const picLimited = makeLimiter(10000, num("TMDB_PICS_PER_10S", 1500)); // pictures cost the movie database nothing and a page shows hundreds
const TMDB_PATH = /^\/[a-zA-Z0-9_\-/]{1,120}$/;
const IMG_SIZE = /^(w\d{2,4}|h\d{2,4}|original)$/;
const IMG_FILE = /^\/[A-Za-z0-9_\-]{5,80}\.(jpg|jpeg|png|webp|svg)$/;

async function fetchRetry(url, init, tries = 2, timeout = 10000) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) }); if (r.status < 500 || i === tries - 1) return r; last = new Error("upstream " + r.status); }
    catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 150 * (i + 1)));
  }
  throw last;
}

function mountTmdb(app) {
  app.get(/^\/api\/tmdb(\/.*)$/, async (req, res) => {
    if (!tmdbCred()) return res.status(503).json({ status_message: "Movies need a free TMDB key. Whoever runs this server adds TMDB_TOKEN to .env." });
    const p = req.params[0];
    if (!TMDB_PATH.test(p) || p.includes("..")) return res.status(400).json({ status_message: "Bad path." });
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query)) { if (k === "api_key" || Array.isArray(v) || typeof v !== "string" || v.length > 300) continue; qs.set(k, v); }
    qs.sort();
    const key = p + "?" + qs.toString();
    if (tmdbCache.get(key) === undefined && tmdbLimited(req.ip)) return res.status(429).json({ status_message: "Slow down a little." });
    try {
      const out = await tmdbCache.wrap(key, async () => {
        const cred = tmdbCred();
        const url = new URL("https://api.themoviedb.org/3" + p);
        for (const [k, v] of qs) url.searchParams.set(k, v);
        const headers = { accept: "application/json" };
        if (cred.startsWith("eyJ")) headers.authorization = "Bearer " + cred; else url.searchParams.set("api_key", cred);
        const r = await fetchRetry(url, { headers });
        const body = await r.text();
        // Only cache good answers; errors are returned once, uncached.
        if (!r.ok) return { status: r.status, body, nocache: true };
        return { status: 200, body };
      }, undefined);
      if (out.nocache) tmdbCache.map.delete(key);
      res.status(out.status).set({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": out.status === 200 ? "public, max-age=300, stale-while-revalidate=3600" : "no-store" }).send(out.body);
    } catch { res.status(502).json({ status_message: "TMDB is unreachable from the server." }); }
  });

  // Posters and backdrops: /api/tmdb-img/w500/abc.jpg
  app.get(/^\/api\/tmdb-img\/([^/]+)(\/[^/]+)$/, async (req, res) => {
    const [size, file] = [req.params[0], req.params[1]];
    if (!IMG_SIZE.test(size) || !IMG_FILE.test(file)) return res.status(400).end();
    const key = size + file;
    if (!imgCache.get(key) && picLimited(req.ip)) return res.status(429).end();
    try {
      let hit = imgCache.get(key);
      if (!hit) {
        const r = await fetchRetry("https://image.tmdb.org/t/p/" + size + file, { headers: { accept: "image/*" } }, 2, 12000);
        if (!r.ok) return res.status(r.status === 404 ? 404 : 502).end();
        const buf = Buffer.from(await r.arrayBuffer());
        hit = { buf, type: r.headers.get("content-type") || "image/jpeg" };
        if (buf.length < 600 * 1024) imgCache.set(key, hit);
      }
      res.set({ "Content-Type": hit.type, "Cache-Control": "public, max-age=2592000, immutable", "Content-Length": hit.buf.length }).end(hit.buf);
    } catch { res.status(502).end(); }
  });
}

/* ------------------------------------------------------------------ */
/* 2. Game page loader                                                  */
/* ------------------------------------------------------------------ */
// Many catalog games live on hosts that serve HTML as text/plain (jsDelivr, raw git hosts).
// The server fetches the page, removes ad loaders, pins <base> to the real folder and serves it
// as text/html. Because the result is a normal document inside the proxy frame, every game asset
// is still rewritten by Scramjet and tunnelled through Wisp (the old srcdoc approach was not).
const gameDocCache = new TtlCache(300, 30 * 60 * 1000);
const gameLimited = makeLimiter(10000, num("GAME_RATE_PER_10S", 40));

// jsDelivr refuses some GitHub accounts and any file over 20 MB, which left many games blank. /gh/owner/repo@ref/file
// sends the browser on to jsDelivr when jsDelivr has the file and otherwise passes on GitHub's own copy.
// Only repositories that a game page from the library uses are served.
const ghRepos = new Set(), ghWhere = new TtlCache(20000, 6 * 3600 * 1000), ghLimited = makeLimiter(60000, num("GAME_FILES_PER_MIN", 1500));
const ghBlocked = (owner, sample) => ghWhere.wrap("owner:" + owner.toLowerCase(), async () => {
  try { const r = await fetch(sample, { signal: AbortSignal.timeout(6000) }), t = r.status === 403 ? (await r.text()).slice(0, 200) : (r.body?.cancel(), ""); return /is blocked/i.test(t); } catch { return undefined; }
});
const here = (req) => { const h = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim(), p = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim(); return /^[\w.:\[\]-]+$/.test(h) ? `${/^https?$/.test(p) ? p : req.protocol}://${h}` : ""; };
export function mountGameFiles(app) {
  app.get(/^\/gh\/([\w.-]+)\/([\w.-]+?)(?:@([\w.-]+))?\/(.+)$/, async (req, res) => {
    const [owner, repo, ref = "HEAD", file] = [0, 1, 2, 3].map((i) => req.params[i]);
    if (ghLimited(req.ip)) return res.status(429).type("text").send("Too many files. Wait a moment.");
    if (!ghRepos.has((owner + "/" + repo).toLowerCase()) || file.split("/").includes("..")) return res.status(403).type("text").send("Not part of a game in the library.");
    const tail = file.split("/").map(encodeURIComponent).join("/"), cdn = `https://cdn.jsdelivr.net/gh/${owner}/${repo}${ref === "HEAD" ? "" : "@" + ref}/${tail}`;
    try {
      const fromCdn = !(await ghBlocked(owner, cdn)) && await ghWhere.wrap(cdn, async () => { try { const r = await fetch(cdn, { method: "HEAD", signal: AbortSignal.timeout(5000) }); return r.ok; } catch { return undefined; } });
      const worker = /^(shared)?worker$/.test(req.headers["sec-fetch-dest"] || ""); if (req.headers["sec-fetch-dest"] === "serviceworker") return res.status(404).end();
      if (fromCdn && !worker) return res.set("Cache-Control", "public, max-age=3600").redirect(302, cdn);
      const stop = new AbortController(), slow = setTimeout(() => stop.abort(), 15000); res.on("close", () => stop.abort());
      const headers = { "accept-encoding": "identity" }; if (req.headers.range) headers.range = req.headers.range;
      const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${tail}`, { headers, signal: stop.signal }); clearTimeout(slow);
      if (!r.ok) { r.body?.cancel(); return res.status(r.status === 404 ? 404 : 502).type("text").send("GitHub answered " + r.status); }
      res.status(r.status).set({ "Content-Type": FILE_TYPES[file.split(".").pop().toLowerCase()] || "application/octet-stream", "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" });
      if (!r.headers.get("content-encoding")) for (const h of ["content-length", "content-range", "accept-ranges"]) if (r.headers.get(h)) res.set(h, r.headers.get(h));
      await pipeline(Readable.fromWeb(r.body), res);
    } catch { if (!res.headersSent) res.status(502).type("text").send("The file couldn't be loaded."); else res.destroy(); }
  });
}

export function mountGameFrame(app, allowedHosts) {
  const allowed = new Set([...allowedHosts].map((h) => h.toLowerCase()));
  // Many engines build file addresses from location, so a page whose files are on GitHub is shown at /gh/<its folder>/~play.
  const playPage = async (req, res) => {
    const dest = req.headers["sec-fetch-dest"], site = req.headers["sec-fetch-site"];
    if (dest === "document" || (site && site !== "same-origin" && !(dest === "iframe" && fileWelcome(req)))) return res.status(403).type("text").send("Games open on the games page.");
    if (gameLimited(req.ip)) return res.status(429).type("text").send("Too many game loads. Wait a moment.");
    let u;
    try { u = new URL(String(req.query.url || "")); } catch { return res.status(400).type("text").send("Bad URL."); }
    if (u.protocol !== "https:" || !allowed.has(u.hostname.toLowerCase()) || u.username || u.password || (u.port && u.port !== "443"))
      return res.status(403).type("text").send("This game source is not in the catalog.");
    if (!(await hostIsPublic(u.hostname))) return res.status(403).type("text").send("Blocked host.");
    try {
      const { html, at } = await gameDocCache.wrap(u.href, async () => {
        // If jsDelivr fails, try its own mirrors before giving up.
        const tries = u.hostname === "cdn.jsdelivr.net" ? ["cdn.jsdelivr.net", "fastly.jsdelivr.net", "gcore.jsdelivr.net"] : [u.hostname];
        let r, lastErr;
        for (const host of tries) {
          const t2 = new URL(u.href); t2.hostname = host;
          try { r = await fetchRetry(t2.href, { headers: { accept: "text/html,*/*;q=0.8", "user-agent": "Mozilla/5.0 (compatible; MathhacksGameLoader/2)" }, redirect: "follow" }, 2, 8000); if (r.ok) break; }
          catch (e) { lastErr = e; }
        }
        const gh = new RegExp(GH.source, "i").exec(u.href); // the page itself may be on a refused account
        if ((!r || !r.ok) && gh) try { const r2 = await fetchRetry(`https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]?.slice(1) || "HEAD"}/${u.href.slice(gh[0].length)}`, {}, 1, 8000); if (r2.ok) r = r2; } catch {}
        if (!r) throw lastErr;
        if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
        // Follow-up redirects must stay on an allowed public host.
        const fin = new URL(r.url || u.href);
        if (/^raw\.githubusercontent\.com$/i.test(fin.hostname) && gh) fin.href = u.href;
        if (!(allowed.has(fin.hostname.toLowerCase()) || tries.includes(fin.hostname)) || !(await hostIsPublic(fin.hostname))) throw Object.assign(new Error("redirect blocked"), { status: 403 });
        let t = await r.text();
        if (!t || t.length < 40) throw Object.assign(new Error("empty"), { status: 502 });
        return preparePage(t, fin.href, { blocked: ghBlocked, seen: (repo) => ghRepos.add(repo) });
      });
      if (at && req.path === "/api/gameframe") return res.set("Cache-Control", "no-cache").redirect(302, `${at}?url=${encodeURIComponent(u.href)}`);
      res.status(200).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" }).send(html.replaceAll(HERE, here(req)));
    } catch (e) {
      const code = e && e.status && e.status < 600 ? (e.status === 404 ? 404 : 502) : 502;
      res.status(code).type("html").send(`<!doctype html><meta charset=utf-8><body style="margin:0;display:grid;place-items:center;height:100vh;background:#05070b;color:#e8edf5;font:15px system-ui;text-align:center"><div><b style="font-size:18px">This game could not be loaded</b><p style="color:#9aa8ba">The game host answered ${e && e.status ? "HTTP " + e.status : "with an error or timed out"}. Pick another game or try again.</p></div>`);
    }
  };
  app.get("/api/gameframe", playPage);
  app.get(/^\/gh\/.*~play$/, playPage);
  mountGameFiles(app);
}

/* ------------------------------------------------------------------ */
/* 3. Cloud catalog (Achroma / Astra cloud, ported from the svg project) */
/* ------------------------------------------------------------------ */
// The svg project's cloud has no streaming server of its own: the browser opens the cloud game's embed page
// (https://astra-education.top/embed/achroma/<id>) in an iframe through the proxy engine, and only needs a
// catalog: GET /api/astra/games -> { games: [{ id, name, image, tags }] }.
//   * ASTRA_API=https://...  relays + caches that catalog (the response must be {games:[...]} or a bare array).
//   * Without it (or when it is down) the bundled snapshot data/astra-games.json (svg project's 225 titles) is served.
const astraCache = new TtlCache(2, num("ASTRA_CACHE_SEC", 600) * 1000);
const astraLimited = makeLimiter(60000, num("CLOUD_RATE_PER_MIN", 120));
const EMBED_OK = /^[A-Za-z0-9_-]{1,40}$/;
function normAstra(list, cap = 5000) {
  const out = [], seen = new Set();
  for (const g of Array.isArray(list) ? list : []) {
    if (!g || typeof g !== "object") continue;
    const id = String(g.id ?? g.game_key ?? ""), name = typeof g.name === "string" ? g.name.trim() : "";
    if (!EMBED_OK.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    const e = { id, name: name.slice(0, 120) };
    if (typeof g.image === "string" && /^(https:\/\/|\/[^/])/.test(g.image)) e.image = g.image;
    if (Array.isArray(g.tags)) e.tags = g.tags.filter((t) => typeof t === "string").slice(0, 6).map((t) => t.slice(0, 32));
    out.push(e);
    if (out.length >= cap) break;
  }
  return out;
}
let astraSnapshot = null;
function snapshotGames(root) {
  if (astraSnapshot) return astraSnapshot;
  try { astraSnapshot = normAstra(JSON.parse(fs.readFileSync(path.join(root, "data", "astra-games.json"), "utf8"))); }
  catch (e) { console.error("[cloud] snapshot unavailable", e.message); astraSnapshot = []; }
  return astraSnapshot;
}
export function mountCloud(app, { root = process.cwd() } = {}) {
  const upstream = /^https:\/\//i.test(process.env.ASTRA_API || "") ? process.env.ASTRA_API : "";
  app.get("/api/astra/games", async (req, res) => {
    if (astraLimited(req.ip)) return res.status(429).json({ error: "Too many cloud requests. Wait a minute." });
    let hit = null;
    if (upstream) {
      hit = await astraCache.wrap("live", async () => {
        try {
          const r = await fetchRetry(upstream, { headers: { accept: "application/json" } }, 2, 8000);
          if (!r.ok) return null;
          const j = await r.json(); const games = normAstra(Array.isArray(j) ? j : j && j.games);
          return games.length ? { games, source: "live" } : null;
        } catch { return null; }
      }, 10 * 60 * 1000);
      if (!hit) astraCache.map.delete("live"); // do not pin a failure for the whole TTL
    }
    if (!hit) hit = { games: snapshotGames(root), source: "snapshot" };
    res.set("Cache-Control", "public, max-age=300, stale-while-revalidate=3600").json({ ...hit, total: hit.games.length });
  });
}

/* ------------------------------------------------------------------ */
/* 4. In-memory, pre-compressed static files                            */
/* ------------------------------------------------------------------ */
// Used for the proxy engine (Scramjet / controller / transports) AND the app's own text assets.
// Each file is read once, hashed for an ETag, and compressed once per encoding (Brotli q9 / gzip 9), then every
// request is just a memory write: no per-request compression CPU, smaller transfers than gzip level 4, 304s for
// repeat visits. Engine files are compressed at boot ("prewarm"); app files on first request (keeps boot light
// on small hosts), with concurrent first requests sharing one compression job.
const MIME = {
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json",
};
const brotli = (buf, type, q = 9) => new Promise((ok, no) => zlib.brotliCompress(buf, { params: {
  [zlib.constants.BROTLI_PARAM_QUALITY]: q, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
  [zlib.constants.BROTLI_PARAM_MODE]: type.startsWith("application/wasm") ? zlib.constants.BROTLI_MODE_GENERIC : zlib.constants.BROTLI_MODE_TEXT } }, (e, b) => (e ? no(e) : ok(b))));
const gzipBuf = (buf) => new Promise((ok, no) => zlib.gzip(buf, { level: 9 }, (e, b) => (e ? no(e) : ok(b))));
const etagMatch = (header, etag) => !!header && header.split(",").some((t) => { t = t.trim(); return t === "*" || t === etag || t === "W/" + etag; });

// A page names its scripts and styles with a fingerprint of their contents (?v=...), put in here, not by hand. A browser
// keeps such a file for good and asks for the new one the moment it changes.
export function precompressedStatic(dir, { maxAge = 86400, prewarm = true, cacheControl, exclude, viewFor } = {}) {
  const store = new Map(); // urlPath -> file record
  const walk = (d, rel = "") => {
    let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const abs = path.join(d, e.name), r = rel + "/" + e.name, ext = path.extname(e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules" && !e.name.startsWith(".") && !(exclude && exclude(r))) walk(abs, r); continue; } // exclude() also prunes whole directories
      if (!MIME[ext] || e.name.endsWith(".map") || (exclude && exclude(r))) continue;
      const f = { abs, rel: r, type: MIME[ext], ext };
      store.set(r, f);
      if (e.name === "index.html") store.set(rel + "/", f);                       // /dir/ -> index.html
      else if (ext === ".html") store.set(r.slice(0, -5), f);                      // /page -> page.html (like express.static extensions)
    }
  };
  walk(dir);
  const cc = cacheControl || ((f) => (f.ext === ".html" || /(^|\/)sw\.js$/.test(f.rel)
    ? "no-cache" : `public, max-age=${maxAge}, stale-while-revalidate=604800`));

  const stamp = async (html, rel) => {
    if (/<base\b/i.test(html)) return html; const names = new Map();
    for (const m of html.matchAll(/\b(?:src|href)="([^"?#:]+\.(?:js|css))(?:\?v=[\w.]*)?"/g)) names.set(m[1], store.get(path.posix.resolve(path.posix.dirname(rel), m[1])));
    for (const [name, f] of names) if (f) try { await load(f); } catch { names.delete(name); }
    return html.replace(/\b(src|href)="([^"?#:]+\.(?:js|css))(?:\?v=[\w.]*)?"/g, (all, a, name) => (names.get(name)?.ver ? `${a}="${name}?v=${names.get(name).ver}"` : all));
  };
  const load = (f) => (f.ready ||= fs.promises.readFile(f.abs).then(async (raw) => {
    if (f.ext === ".html") { const html = await stamp(raw.toString("utf8"), f.rel); raw = Buffer.from(html); f.policy = policy(f.rel, html); }
    f.ver = crypto.createHash("sha1").update(raw).digest("hex").slice(0, 10); f.raw = raw; f.etag = '"' + crypto.createHash("sha1").update(raw).digest("base64url").slice(0, 22) + '"'; f.cc = cc(f); return f;
  }));
  const variant = (f, enc) => {
    if (f[enc]) return Promise.resolve(f[enc]);
    return (f["p_" + enc] ||= (enc === "br" ? brotli(f.raw, f.type) : gzipBuf(f.raw)).then((b) => (f[enc] = b)));
  };
  if (prewarm) (async () => { // boot-time: sequential so we never hog the CPU/thread pool
    for (const f of new Set(store.values())) {
      try { await load(f); if (f.raw.length > 1024) { await variant(f, "br"); await variant(f, "gz"); } } catch { /* served uncompressed / by fallthrough */ }
    }
  })();

  return (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    let p; try { p = decodeURIComponent(req.path); } catch { return next(); }
    const f = store.get(p);
    if (!f) return next();
    load(f).then(async () => {
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("ETag", f.etag);
      res.setHeader("Cache-Control", f.ext !== ".html" && req.query.v === f.ver ? "public, max-age=31536000, immutable" : f.cc);
      res.setHeader("Content-Type", f.type);
      if (f.policy) res.setHeader("Content-Security-Policy", fill(f.policy, viewFor?.(req), /^[\w.:[\]-]{1,255}$/.test(req.headers.host || "") ? req.headers.host : "", /(?:^|;\s*)__mh_sj=1/.test(req.headers.cookie || "")).replace(gameForFile(req) ? "; frame-ancestors 'self'" : "\0", ""));
      if (etagMatch(req.headers["if-none-match"], f.etag)) return res.status(304).end();
      const ae = String(req.headers["accept-encoding"] || "");
      let buf = f.raw;
      if (f.raw.length > 1024) {
        if (/\bbr\b/.test(ae)) { buf = await variant(f, "br"); res.setHeader("Content-Encoding", "br"); }
        else if (/\bgzip\b/.test(ae)) { buf = await variant(f, "gz"); res.setHeader("Content-Encoding", "gzip"); }
      }
      res.setHeader("Content-Length", buf.length);
      res.end(req.method === "HEAD" ? undefined : buf);
    }).catch(() => { if (!res.headersSent) next(); else res.end(); });
  };
}

/* ------------------------------------------------------------------ */
/* 5. Cached compressed blob (used for /api/games)                      */
/* ------------------------------------------------------------------ */
// build(): async () => JSON-serialisable value. Rebuilt in the background at most every `ttlMs`; requests always
// get the last good copy instantly (stale-while-revalidate), compressed once, with an ETag so repeat visits are 304s.
export function cachedJson(build, { ttlMs = 60_000 } = {}) {
  let cur = null, building = null, at = 0;
  const make = async () => {
    const raw = Buffer.from(JSON.stringify(await build()));
    const etag = '"' + crypto.createHash("sha1").update(raw).digest("base64url").slice(0, 22) + '"';
    if (cur && cur.etag === etag) { at = Date.now(); return cur; } // unchanged: skip re-compressing ~7 MB every refresh
    const [br, gz] = await Promise.all([brotli(raw, "application/json", 9), gzipBuf(raw)]);
    cur = { raw, br, gz, etag }; at = Date.now(); return cur;
  };
  const refresh = () => (building ||= make().finally(() => { building = null; }));
  const handler = async (req, res) => {
    try {
      if (!cur) await refresh(); else if (Date.now() - at > ttlMs) refresh().catch(() => {});
      const v = cur;
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("ETag", v.etag);
      res.setHeader("Cache-Control", "no-cache"); // always revalidate; the answer is a cheap 304 when nothing changed
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      if (etagMatch(req.headers["if-none-match"], v.etag)) return res.status(304).end();
      const ae = String(req.headers["accept-encoding"] || "");
      let buf = v.raw;
      if (/\bbr\b/.test(ae)) { buf = v.br; res.setHeader("Content-Encoding", "br"); }
      else if (/\bgzip\b/.test(ae)) { buf = v.gz; res.setHeader("Content-Encoding", "gzip"); }
      res.setHeader("Content-Length", buf.length);
      res.end(buf);
    } catch (e) { console.error("[cachedJson]", e); if (!res.headersSent) res.status(500).json({ error: "Server error." }); }
  };
  handler.warm = () => refresh().catch((e) => console.error("[cachedJson] warm-up failed", e.message)); // build + compress before the first visitor
  return handler;
}

export function mountExtras(app, server, { clientIp, allowedGameHosts, root }) {
  mountTmdb(app);
  mountGameFrame(app, allowedGameHosts);
  mountCloud(app, { root });
}
