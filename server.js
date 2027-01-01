import "./lib/env.js"; // loads ai.env / .env
import "./lib/tune.js"; // keep ahead of everything else: sizes the libuv thread pool before anything uses it
import express from "express";
import compression from "compression";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dns from "node:dns";
import net from "node:net";

import { mountExtras, precompressedStatic, cachedJson, cinemaReady } from "./lib/extras.js";
import { uvPath } from "@titaniumnetwork-dev/ultraviolet";
import { mountWisp } from "./lib/wisp.js";
import { mountHalo } from "./lib/halo-gateway.js";
import { viewWall } from "./lib/view-wall.js";
import { system, atHome } from "./lib/system.js";
import { mountAi, takeQuota, configured as aiProviders } from "./lib/ai.js";
import { mountJsonAi } from "./lib/jsonai.js";
import { mountLinks, ended } from "./lib/links.js";
import { mountGifs } from "./lib/gifs.js";
import { mountSocial } from "./lib/social.js";
import { mountChat } from "./lib/chat.js";
import { mountCherry } from "./lib/cherry.js";
import { mountTunes } from "./lib/tunes.js";
import { loadHaloCatalog, normName } from "./lib/halo-catalog.js";
import { loadLibrary, libraryHosts } from "./lib/games.js";

// ---------------- Speed tuning ----------------
// Many hosts (including default EC2 VPCs) have no working IPv6 route: trying AAAA first adds seconds to every new site.
dns.setDefaultResultOrder("ipv4first");
const envNum = (k, d) => (Number.isFinite(Number(process.env[k])) && process.env[k] !== undefined && process.env[k] !== "" ? Number(process.env[k]) : d);
const envList = (k, d) => (process.env[k] === undefined ? d : process.env[k].split(",").map((x) => x.trim()).filter(Boolean));
// Never let one bad socket or request take the whole server down

const require = createRequire(import.meta.url);
const proxyaddr = require("proxy-addr");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, "package.json"), "utf8")).version;

const app = express();
// ---------------- Client IP behind Cloudflare / AWS ----------------
// Traffic path: browser -> Cloudflare -> (cloudflared tunnel | ALB | nginx) -> this server.
// Without this, every visitor looks like the same Cloudflare/tunnel address, which makes the
// per-IP Wisp/chat/AI limits and the "online" counter treat the whole site as ONE user.
// BEHIND_CLOUDFLARE=1 trusts the CF-Connecting-IP header. Only enable it when the origin can be
// reached ONLY through Cloudflare (Tunnel, or a security group limited to Cloudflare's IP ranges),
// otherwise anyone can spoof the header.
const BEHIND_CLOUDFLARE = /^(1|true|yes)$/i.test(process.env.BEHIND_CLOUDFLARE || "");
app.set("trust proxy", envNum("TRUST_PROXY_HOPS", 1));
const ipOk = (v) => typeof v === "string" && net.isIP(v.trim()) ? v.trim() : null;
function clientIp(req) {
  if (BEHIND_CLOUDFLARE) {
    const cf = ipOk(req.headers["cf-connecting-ip"]);
    if (cf) return cf;
  }
  try { const p = proxyaddr(req, app.get("trust proxy fn")); if (p) return String(p).slice(0, 64); } catch {}
  return String(req.socket.remoteAddress || "unknown").slice(0, 64);
}
// Websites get an address of their own, apart from this site's (lib/view-wall.js).
const wall = viewWall({ port: Number(process.env.PORT) || 3000, viewPort: envNum("VIEW_PORT", (Number(process.env.PORT) || 3000) + 1) });
app.use((req, res, next) => { Object.defineProperty(req, "ip", { value: clientIp(req), configurable: true }); wall.announce(req, res); next(); });
app.disable("x-powered-by"); app.use(ended);
// The single-file version (lib/single.src.js) runs on somebody else's address and asks this server for everything. Any
// address may: nothing here goes by cookies, who you are is a secret in the request's body. Not for websites (/p/), not for
// what only this computer may see, and not at all when the site runs at home, where a strange page could look around.
const HOMELY = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[|[^.]+$|.*\.local$)/i, SINGLE = process.env.SINGLE_FILE;
app.use((req, res, next) => {
  if (!req.headers.origin || SINGLE === "0" || (SINGLE !== "1" && HOMELY.test(String(req.headers.host || "").replace(/:\d+$/, ""))) || /^\/(?:p|__pd|eng(?!\/katex)|wisp)\/|^\/api\/(?:system|near|diagnostics|links)\b/.test(req.path)) return next();
  res.setHeader("Access-Control-Allow-Origin", "*"); if (req.method !== "OPTIONS") return next();
  res.setHeader("Access-Control-Allow-Methods", "GET, POST"); res.setHeader("Access-Control-Allow-Headers", "content-type"); res.setHeader("Access-Control-Max-Age", "86400"); res.status(204).end();
});
// Dynamic routes must never be cached by Cloudflare or a browser.
app.use(["/api"], (req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
app.get("/healthz", (req, res) => res.status(200).type("text").send("ok"));
app.get("/api/health", (req, res) => res.set("Cache-Control", "no-store").json({
  ok: true, service: "math-hacks-browser", version: VERSION, runtime: "node", halo: true,
  cinema: cinemaReady(),
  ai_configured: aiProviders().length > 0,
  uptime_seconds: Math.floor(process.uptime()), memory_mb: Math.round(process.memoryUsage().rss / 1048576),
  time: new Date().toISOString()
}));
// YouTube asks many servers to prove they aren't robots, and then no video plays through them. The answer is taken as it is: the
// browser then opens videos in YouTube's own player, straight from YouTube (js/engine.js, playerOf). Asked again every six hours.
const tube = { at: 0, refused: false }; async function askTube() { // the way a visitor's page goes, through Halo: the server's own questions may take another road out
  tube.at = Date.now(); const video = "www.youtube.com/watch?v=aqz-KE-bpKQ"; for (const u of [`http://127.0.0.1:${PORT}/p/https/${video}`, "https://" + video]) try { const a = await fetch(u, { headers: { accept: "text/html", "accept-language": "en", "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" }, signal: AbortSignal.timeout(20000) }), t = await a.text(), m = /"playabilityStatus":\{"status":"([A-Z_]+)"/.exec(t); if (a.status === 429 || /\/sorry\//.test(a.url) || /unusual traffic from your computer/.test(t)) return void (tube.refused = true); if (m) return void (tube.refused = m[1] === "LOGIN_REQUIRED"); } catch {}
}
if (process.env.YOUTUBE_CHECK !== "0") setTimeout(askTube, 3000).unref();
app.get("/api/engine", (req, res) => { if (process.env.YOUTUBE_CHECK !== "0" && Date.now() - tube.at > 6 * 36e5) askTube(); const site = (process.env.SITE_NAME || "").trim(); res.set("Cache-Control", "no-store").json({ ...halo.stats(), tube: tube.refused, site: /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(site) ? site : "", ...(atHome(req) ? {} : { load: undefined, net: undefined }), apart: !!wall.viewFor(req), near: wall.near(req), wisp: relay.stats().on, uptime: Math.floor(process.uptime()) }); });
app.get("/api/system", async (req, res) => (atHome(req) ? res.json(await system(halo)) : res.status(404).json({ error: "Only shown on the computer this site runs on." })));
// A visitor whose network blocks the pages' own address (js/engine.js found out) gets pages on this one, for a few hours.
app.post("/api/near", (req, res) => (wall.setNear(req, res, req.query.on !== "0") ? res.json({ ok: true }) : res.status(403).json({ error: "Only this site's own pages can ask for that." })));
app.get("/api/diagnostics", (req, res) => {
  const mem = process.memoryUsage(), here = atHome(req);
  res.set("Cache-Control", "no-store").json({
    ok: true,
    version: VERSION,
    service: "math-hacks-browser",
    time: new Date().toISOString(),
    uptime_seconds: Math.floor(process.uptime()),
    ...(here ? { node: process.version, platform: process.platform } : {}), // a visitor has no use for these, an attacker does
    memory: {
      rss_mb: Math.round(mem.rss / 1048576),
      heap_used_mb: Math.round(mem.heapUsed / 1048576),
      heap_total_mb: Math.round(mem.heapTotal / 1048576),
      external_mb: Math.round(mem.external / 1048576),
    },
    features: {
      cinema: cinemaReady(),
      ai_configured: aiProviders().length > 0,
      relay: relay.stats().on,
      websites_apart: !!wall.viewFor(req),
      behind_cloudflare: Boolean(process.env.BEHIND_CLOUDFLARE === "1"),
    },
    paths: {
      halo_engine: true,
      public: true,
    },
    note: "Client-side proxy, SW, WebRTC and game status are reported by the browser Diagnostics view. No secrets, cookies or private session data are included."
  });
});
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // The camera is for profile pictures on the desktop and for video calls in Cherry, and always asks first.
  res.setHeader("Permissions-Policy", `camera=(${/^\/($|desktop\/|cherry\/)/.test(req.path) ? "self" : ""}), microphone=(self), display-capture=(self), geolocation=()`);
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  next();
});
// Don't compress live streams (AI chat / live room): compression buffers them and delays every token.
app.use(compression({
  level: 4, threshold: 1024,
  filter: (req, res) => (String(res.getHeader("Content-Type") || "").includes("text/event-stream") ? false : compression.filter(req, res)),
}));
// express sets its own Cache-Control only if none exists yet, so we write the full value (fresh for N s, then serve stale while revalidating)
const cc = (sec) => (res) => res.setHeader("Cache-Control", `public, max-age=${sec}, stale-while-revalidate=86400`);

// HTTP server is created here (not at the bottom) so feature modules can attach WebSocket relays.
// noDelay: no Nagle buffering on small writes (SSE, API replies); keepAlive: reuse sockets.
// Every site opened in the proxy keeps its cookies on this one address, so requests can carry far more than Node's usual
// 16 KB of headers. With that limit everything, this site's own pages too, answered 400 after a while of browsing.
const server = createServer({ noDelay: true, keepAlive: true, keepAliveInitialDelay: 30000, maxHeaderSize: 512 * 1024 }, app);

// AI providers (see lib/ai.js)
mountAi(app, express); mountJsonAi(app, express, { quota: takeQuota }); mountLinks(app, express);

// Live "users online" counter (anonymous, in-memory)
const seen = new Map();
app.get("/api/online", (req, res) => {
  // One per browser, so a school sharing one IP isn't counted as 1. Capped per IP against inflation.
  const ip = String(req.ip || req.socket.remoteAddress || "unknown").slice(0, 64);
  const id = ip + "|" + String(req.query.id || "").slice(0, 24);
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 45000) seen.delete(k);
  if (seen.has(id) || [...seen.keys()].filter((k) => k.startsWith(ip + "|")).length < 100) seen.set(id, now);
  res.set("Cache-Control", "no-store").json({ count: seen.size });
});

// Game library: every folder in public/games with a game.json (or index.html) is listed.
// Built once, compressed once, refreshed in the background every 60 s, served with an ETag (repeat visits are 304s).
const LOCAL_GENRE = { 2048: "Puzzle", blocks: "Puzzle", memory: "Puzzle", minesweeper: "Puzzle", flap: "Platformer" };
function buildGames() {
  const dir = path.join(__dirname, "public", "games");
  const out = [];
  for (const id of fs.readdirSync(dir)) {
    const folder = path.join(dir, id);
    if (!fs.statSync(folder).isDirectory() || !fs.existsSync(path.join(folder, "index.html"))) continue;
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(folder, "game.json"), "utf8")); } catch {}
    out.push({
      id,
      name: meta.name || id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      category: meta.category || "Other",
      description: meta.description || "",
      color: meta.color || "#8fb7a5",
      icon: meta.icon || "🎮",
      url: `/games/${encodeURIComponent(id)}/index.html`,
    });
  }
  // The merged library: one entry per title, dead links removed, spare copies kept (npm run games).
  const library = loadLibrary(__dirname);
  if (library) return [...out.map((g) => ({ ...g, pop: 45, genre: g.genre || LOCAL_GENRE[g.id] || "Arcade" })), ...library];
  // Static catalog extracted from the user's Yahiazakiz OS upload.
  // External game URLs are opened by the browser's Scramjet/Wisp engine, never as direct player navigations.
  try {
    const imported = JSON.parse(fs.readFileSync(path.join(__dirname, "public", "data", "yahiazakiz-games.json"), "utf8"));
    if (Array.isArray(imported)) out.push(...imported.filter(g => g && typeof g.id === "string" && typeof g.name === "string" && /^https:\/\//i.test(g.url || "")));
  } catch (e) { console.error("[games] imported catalog unavailable", e.message); }
  // HALO OS catalog (v1.0 merge): ~77k entries; titles already present above are skipped.
  try {
    out.push(...loadHaloCatalog(path.join(__dirname, "data", "halo-games.json"), new Set(out.map((g) => normName(g.name)))));
  } catch (e) { console.error("[games] HALO catalog unavailable", e.message); }
  const unique = [...new Map(out.map(g => [g.id, g])).values()];
  const coll = new Intl.Collator();
  unique.sort((a, b) => coll.compare(a.name, b.name));
  return unique;
}
const gamesJson = cachedJson(async () => buildGames(), { ttlMs: envNum("GAMES_CACHE_SEC", 60) * 1000 });
app.get("/api/games", (req, res, next) => { res.setHeader("X-Halo", "1"); next(); }, gamesJson);

// ---------------- Live chat + GIFs (see lib/chat.js, lib/gifs.js) ----------------
mountGifs(app);
const chat = mountChat(app, express);
mountSocial(app, express);
mountCherry(app, express);
mountTunes(app);

// Cinema TMDB relay, game page loader, cloud catalog (see lib/extras.js)
const allowedGameHosts = new Set();
try {
  const imported = JSON.parse(fs.readFileSync(path.join(__dirname, "public", "data", "yahiazakiz-games.json"), "utf8"));
  for (const g of imported) { try { const u = new URL(g.url); if (u.protocol === "https:") allowedGameHosts.add(u.hostname.toLowerCase()); } catch {} }
} catch (e) { console.error("[games] host allowlist unavailable", e.message); }
try { for (const g of loadHaloCatalog(path.join(__dirname, "data", "halo-games.json"))) { try { const u = new URL(g.url); if (u.protocol === "https:") allowedGameHosts.add(u.hostname.toLowerCase()); } catch {} } }
catch (e) { console.error("[games] HALO host allowlist unavailable", e.message); }
for (const h of libraryHosts(loadLibrary(__dirname))) allowedGameHosts.add(h);
mountExtras(app, server, { clientIp, allowedGameHosts, root: __dirname });

// Cinema is served from an isolated prefix so its original root-level asset paths cannot
// collide with the browser's own CSS, scripts, or Scramjet service worker.
const cinemaDir = path.join(__dirname, "public", "cinema");
// Only redirect when the slash is actually missing. Express's non-strict routing makes app.get("/cinema")
// match "/cinema/" too, which redirected /cinema/ to itself forever (the Cinema never loaded).
app.use((req, res, next) => {
  const [p, q] = req.originalUrl.split("?");
  // 302 + no-store (not a cacheable 301/308): a browser can never get stuck replaying a stale redirect for this URL.
  if (p === "/cinema") { res.setHeader("Cache-Control", "no-store"); return res.redirect(302, "/cinema/" + (q ? "?" + q : "")); }
  next();
});
// App assets (shell JS/CSS/HTML, Cinema, AI page, game pages): served from memory, Brotli/gzip compressed once.
// Anything not text (images, fonts, video) falls through to express.static below.
const publicCC = (f) => (f.ext === ".html" || /(^|\/)sw\.js$/.test(f.rel) ? "no-cache"          // always revalidate (cheap 304)
  : f.rel.startsWith("/cinema/") ? "public, max-age=86400, stale-while-revalidate=604800"
  : "public, max-age=300, stale-while-revalidate=86400");   // short: fixes in the shell JS reach browsers within minutes
// /library holds ~22k tiny per-game stub pages. Keeping them out of this in-memory store cuts startup (no 22k-entry
// directory walk) and RAM (the store keeps every file it serves); express.static below serves them straight from disk.
const inLibrary = (r) => r === "/library" || r.startsWith("/library/");
app.use(precompressedStatic(path.join(__dirname, "public"), { prewarm: false, cacheControl: publicCC, exclude: inLibrary, viewFor: wall.viewFor }));
app.use("/cinema", express.static(cinemaDir, {
  index: "index.html",
  extensions: ["html"],
  setHeaders: (res, file) => {
    if (file.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
    else res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  },
}));

const STUB_POLICY = `default-src 'none'; img-src 'self' https:; style-src 'self' 'unsafe-inline'; script-src 'unsafe-hashes' 'sha256-${createHash("sha256").update("this.remove()").digest("base64")}'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`;
app.use(express.static(path.join(__dirname, "public"), {
  extensions: ["html"],
  setHeaders: (res, file) => {
    if (file.includes(path.sep + "library" + path.sep)) { res.setHeader("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400"); res.setHeader("Content-Security-Policy", STUB_POLICY); }
    else if (file.endsWith("sw.js") || file.endsWith(".html")) res.setHeader("Cache-Control", "no-cache"); // always revalidate (cheap 304)
    else if (/\.(jpe?g|png|webp|svg|woff2?)$/i.test(file)) res.setHeader("Cache-Control", "public, max-age=604800");
    else cc(3600)(res);
  },
}));

// Last-resort Express error handler: log it, answer 500, keep running
app.use((err, req, res, next) => { console.error("[express]", err); if (!res.headersSent) res.status(500).json({ error: "Server error." }); else res.end(); });

// Keep-alive must outlive the upstream proxy's idle timeout (AWS ALB 60s default) so it never reuses a socket we closed (502s)
server.keepAliveTimeout = 65000; server.headersTimeout = 66000;
server.on("clientError", (err, socket) => { if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"); else socket.destroy(); });
// PC emulator for the virtual machines in /desktop/ (see public/desktop/vm.js)
app.use("/eng/katex", express.static(path.join(__dirname, "node_modules/katex/dist"), { maxAge: "30d" })); // typeset math in the AI
app.use("/eng/v86", express.static(path.join(__dirname, "node_modules/v86/build"), { maxAge: "7d" }));
app.use("/eng/uv/dist", express.static(uvPath));
app.use("/eng/sj/dist", express.static(path.join(__dirname, "node_modules/@mercuryworkshop/scramjet/dist")));
app.use("/eng/baremux", express.static(path.join(__dirname, "node_modules/@mercuryworkshop/bare-mux/dist")));
app.use("/eng/epoxy", express.static(path.join(__dirname, "node_modules/@mercuryworkshop/epoxy-transport/dist")));
for (const p of ["sj2","sj3","sjc2","sjc3","epoxy3"]) app.use("/eng/pkg/" + p, express.static(path.join(__dirname, "node_modules", p, "dist")));
// The relay for Scramjet and Ultraviolet, with limits (lib/wisp.js). It has no login check, so it is off on a site with a password.
const relay = mountWisp(app, server, { clientIp });
const halo = mountHalo(server, __dirname, { clientIp, wall });
// An address this site doesn't have usually belongs to a page open in the proxy (a reload, or a link built by a script).
app.use((req, res, next) => { if (!halo.fallback(req, res)) next(); });
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
halo.openView(HOST).then((on) => on && console.log(`Websites open on port ${wall.port}, apart from this site`));
server.listen(PORT, HOST, () => console.log(`Mathhacks Browser + MATHHACKS CINEMA running on http://${HOST}:${PORT} (cloudflare=${BEHIND_CLOUDFLARE})`));
setTimeout(() => gamesJson.warm(), 250); // pre-build + compress the games list so the first visitor gets it instantly (healthz is already up)

// Graceful shutdown on container/instance restart
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { console.log(sig, "received, shutting down"); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 8000).unref(); });

// Memory log (an out-of-memory kill looks like a random shutdown)
setInterval(() => console.log(`[mem] rss ${Math.round(process.memoryUsage().rss / 1048576)} MB, chat ${chat.online()} online`), 5 * 60 * 1000).unref();
