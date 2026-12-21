import "./lib/tune.js"; // must stay first: sizes the libuv thread pool before anything uses it
import express from "express";
import compression from "compression";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import dns from "node:dns";
import net from "node:net";

import { mountExtras, precompressedStatic, cachedJson } from "./lib/extras.js";
import { loadHaloCatalog, normName } from "./lib/halo-catalog.js";

// ---------------- Speed tuning ----------------
// Many hosts (including default EC2 VPCs) have no working IPv6 route: trying AAAA first adds seconds to every new site.
dns.setDefaultResultOrder("ipv4first");
const envNum = (k, d) => (Number.isFinite(Number(process.env[k])) && process.env[k] !== undefined && process.env[k] !== "" ? Number(process.env[k]) : d);
const envList = (k, d) => (process.env[k] === undefined ? d : process.env[k].split(",").map((x) => x.trim()).filter(Boolean));
// Never let one bad socket or request take the whole server down

const require = createRequire(import.meta.url);
const proxyaddr = require("proxy-addr");
const __dirname = path.dirname(fileURLToPath(import.meta.url));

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
app.use((req, res, next) => { Object.defineProperty(req, "ip", { value: clientIp(req), configurable: true }); next(); });
app.disable("x-powered-by");
// Dynamic routes must never be cached by Cloudflare or a browser.
app.use(["/api"], (req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
app.get("/healthz", (req, res) => res.status(200).type("text").send("ok"));
app.get("/api/proxy-config", (req, res) => res.set("Cache-Control", "no-store").json({ halo_backend_url: process.env.HALO_BACKEND_URL || "" }));
app.get("/api/health", (req, res) => res.set("Cache-Control", "no-store").json({
  ok: true, service: "math-hacks-browser", version: "2.1.0",
  cinema: fs.existsSync(path.join(__dirname, "public", "cinema", "index.html")),
  ai_configured: Boolean(process.env.ANTHROPIC_API_KEY),
  uptime_seconds: Math.floor(process.uptime()), memory_mb: Math.round(process.memoryUsage().rss / 1048576),
  time: new Date().toISOString()
}));
app.get("/api/diagnostics", (req, res) => {
  const mem = process.memoryUsage();
  res.set("Cache-Control", "no-store").json({
    ok: true,
    version: "2.1.0",
    service: "math-hacks-browser",
    time: new Date().toISOString(),
    uptime_seconds: Math.floor(process.uptime()),
    node: process.version,
    platform: process.platform,
    memory: {
      rss_mb: Math.round(mem.rss / 1048576),
      heap_used_mb: Math.round(mem.heapUsed / 1048576),
      heap_total_mb: Math.round(mem.heapTotal / 1048576),
      external_mb: Math.round(mem.external / 1048576),
    },
    features: {
      cinema: fs.existsSync(path.join(__dirname, "public", "cinema", "index.html")),
      ai_configured: Boolean(process.env.ANTHROPIC_API_KEY),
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
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-DNS-Prefetch-Control", "off");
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
const server = createServer({ noDelay: true, keepAlive: true, keepAliveInitialDelay: 30000 }, app);

const MODELS = {
  smart: process.env.AI_MODEL_SMART || "claude-sonnet-5-5",
  fast: process.env.AI_MODEL_FAST || "claude-haiku-5-5",
};
const SYSTEM = `You are Math Hacks AI, a brilliant, friendly assistant built into the Math Hacks Browser.
You are excellent at math, science, writing, coding, studying and everyday questions. Think carefully before answering.
- For math and logic, work step by step, double-check the arithmetic, and state the final answer clearly.
- Be direct and conversational. Match the length to the question; use Markdown (lists, code blocks) when it helps.
- If you are unsure or don't know something, say so instead of guessing. Never invent facts, sources or links.
- You help people learn: when asked for homework answers, give the answer AND a short explanation they can follow.
MEMORY: You can remember lasting facts about the user across chats (name, grade, interests, preferences, goals).
When you learn one, add it at the very END of your reply as <memory>short fact</memory> (one tag per fact, max 2 per reply).
Never mention the memory tags, and never store sensitive data (passwords, addresses, phone numbers, health details).`;

app.use("/api/chat", express.json({ limit: "400kb" }));
const buckets = new Map();
function limited(ip) {
  const now = Date.now(), b = (buckets.get(ip) || []).filter((t) => now - t < 60000);
  b.push(now); buckets.set(ip, b);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > 60000) buckets.delete(k);
  return b.length > (Number(process.env.AI_RATE_PER_MIN) || 20);
}

app.get("/api/ai/status", (req, res) => res.json({ ready: !!process.env.ANTHROPIC_API_KEY }));

app.post("/api/chat", async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({ error: "The AI isn't set up yet. The site owner needs to add ANTHROPIC_API_KEY on the server." });
  if (limited(req.ip)) return res.status(429).json({ error: "You're sending messages too fast. Wait a few seconds and try again." });

  const { messages, memories, model } = req.body || {};
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: "No messages." });
  const clean = messages.slice(-40)
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 12000) }));
  while (clean.length && clean[0].role !== "user") clean.shift();
  if (!clean.length || clean[clean.length - 1].role !== "user") return res.status(400).json({ error: "Invalid conversation." });

  const mem = (Array.isArray(memories) ? memories : []).slice(0, 50).map((m) => String(m).slice(0, 300).replace(/[<>]/g, ""));
  const system = SYSTEM + `\n\nToday's date: ${new Date().toDateString()}.` +
    (mem.length ? `\n\nThings you remember about this user:\n- ${mem.join("\n- ")}` : "");

  const ctrl = new AbortController();
  res.on("close", () => ctrl.abort());
  let up;
  try {
    up = await fetch((process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
      method: "POST", signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(90000)]),
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODELS[model] || MODELS.smart, max_tokens: 4096, stream: true, system, messages: clean }),
    });
  } catch (e) { return res.status(502).json({ error: "Couldn't reach the AI service." }); }
  if (!up.ok) {
    const txt = await up.text().catch(() => ""); console.error("Anthropic error", up.status, txt.slice(0, 300));
    const msg = up.status === 401 ? "The AI key on the server is invalid." : up.status === 429 || up.status === 529 ? "The AI is busy right now. Try again in a moment." : "The AI service returned an error.";
    return res.status(502).json({ error: msg });
  }
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  try {
    const dec = new TextDecoder(); let buf = "";
    for await (const chunk of up.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const ev = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = ev.split("\n").find((l) => l.startsWith("data:")); if (!line) continue;
        let d; try { d = JSON.parse(line.slice(5)); } catch { continue; }
        if (d.type === "content_block_delta" && d.delta?.type === "text_delta") send({ t: d.delta.text });
        else if (d.type === "error") send({ error: "The AI stopped unexpectedly." });
      }
    }
    send({ done: true });
  } catch { if (!ctrl.signal.aborted) send({ error: "Connection to the AI was interrupted." }); }
  res.end();
});

// Live "users online" counter (anonymous, in-memory)
const seen = new Map();
app.get("/api/online", (req, res) => {
  // Count one active visitor per server-observed client IP; never trust a caller-chosen ID.
  const id = String(req.ip || req.socket.remoteAddress || "unknown").slice(0, 64);
  const now = Date.now();
  seen.set(id, now);
  for (const [k, t] of seen) if (now - t > 45000) seen.delete(k);
  res.set("Cache-Control", "no-store").json({ count: seen.size });
});

// Game library: every folder in public/games with a game.json (or index.html) is listed.
// Built once, compressed once, refreshed in the background every 60 s, served with an ETag (repeat visits are 304s).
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
app.get("/api/games", gamesJson);

// ---------------- Live chat rooms (Discord-style: SSE + POST, in-memory) ----------------
const CHANNELS = ["general", "math-help", "games", "music", "off-topic"];
const history = Object.fromEntries(CHANNELS.map((c) => [c, []]));
const rooms = new Set(); let msgId = 0;
const cleanName = (n) => String(n || "").replace(/[^\w ]/g, "").trim().slice(0, 20) || "Guest";
const swear = /\b(f+u+c+k+\w*|s+h+i+t+\w*|b+i+t+c+h+\w*|c+u+n+t+\w*|n+i+g+g+\w*|f+a+g+\w*)\b/gi;
const evt = (res, name, data) => { try { res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`); } catch {} };
const pushMembers = () => { const m = [...new Map([...rooms].map((c) => [c.uid || c.name, { name: c.name }])).values()]; for (const c of rooms) evt(c.res, "members", m); };
const roomHits = new Map();
const roomLimited = (ip) => { const now = Date.now(), b = (roomHits.get(ip) || []).filter((t) => now - t < 10000); b.push(now); roomHits.set(ip, b); return b.length > 6; };
setInterval(() => { const now = Date.now(); for (const [k, v] of roomHits) if (!v.length || now - v[v.length - 1] > 10000) roomHits.delete(k); }, 60000).unref();

app.use("/api/room", (req, res, next) => (process.env.CHAT_DISABLED ? res.status(503).json({ error: "Chat is turned off." }) : next()));
app.get("/api/room/stream", (req, res) => {
  if (rooms.size >= 400) return res.status(503).json({ error: "Chat is full right now." });
  const ch = CHANNELS.includes(req.query.ch) ? req.query.ch : "general";
  const me = { ch, res, name: cleanName(req.query.name), uid: String(req.query.uid || "").slice(0, 32) };
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.write("retry: 3000\n\n"); rooms.add(me);
  evt(res, "history", history[ch].slice(-60)); pushMembers();
  const hb = setInterval(() => { try { res.write(": hb\n\n"); } catch {} }, 20000);
  // IncomingMessage "close" can fire as soon as the GET request is parsed. The
  // response close event is the correct lifecycle signal for a long-lived SSE stream.
  res.on("close", () => { clearInterval(hb); rooms.delete(me); pushMembers(); });
});
app.post("/api/room/send", express.json({ limit: "4kb" }), (req, res) => {
  const { ch, name, uid, text } = req.body || {};
  if (!CHANNELS.includes(ch) || typeof text !== "string") return res.status(400).json({ error: "Bad message." });
  if (roomLimited(req.ip)) return res.status(429).json({ error: "Slow down a little." });
  const t = text.replace(/\s+/g, " ").trim().slice(0, 500).replace(swear, (w) => "*".repeat(w.length));
  if (!t) return res.status(400).json({ error: "Empty message." });
  const m = { id: ++msgId, name: cleanName(name), uid: String(uid || "").slice(0, 32), text: t, ts: Date.now() };
  history[ch].push(m); if (history[ch].length > 100) history[ch].shift();
  for (const c of rooms) if (c.ch === ch) evt(c.res, "msg", m);
  res.json({ ok: true });
});

// Cinema TMDB relay, game page loader, cloud catalog (see lib/extras.js)
const allowedGameHosts = new Set();
try {
  const imported = JSON.parse(fs.readFileSync(path.join(__dirname, "public", "data", "yahiazakiz-games.json"), "utf8"));
  for (const g of imported) { try { const u = new URL(g.url); if (u.protocol === "https:") allowedGameHosts.add(u.hostname.toLowerCase()); } catch {} }
} catch (e) { console.error("[games] host allowlist unavailable", e.message); }
try { for (const g of loadHaloCatalog(path.join(__dirname, "data", "halo-games.json"))) { try { const u = new URL(g.url); if (u.protocol === "https:") allowedGameHosts.add(u.hostname.toLowerCase()); } catch {} } }
catch (e) { console.error("[games] HALO host allowlist unavailable", e.message); }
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
app.use(precompressedStatic(path.join(__dirname, "public"), { prewarm: false, cacheControl: publicCC, exclude: inLibrary }));
app.use("/cinema", express.static(cinemaDir, {
  index: "index.html",
  extensions: ["html"],
  setHeaders: (res, file) => {
    if (file.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
    else res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  },
}));

app.use(express.static(path.join(__dirname, "public"), {
  extensions: ["html"],
  setHeaders: (res, file) => {
    if (file.includes(path.sep + "library" + path.sep)) res.setHeader("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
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
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
server.listen(PORT, HOST, () => console.log(`Mathhacks Browser + MATHHACKS CINEMA running on http://${HOST}:${PORT} (cloudflare=${BEHIND_CLOUDFLARE})`));
setTimeout(() => gamesJson.warm(), 250); // pre-build + compress the games list so the first visitor gets it instantly (healthz is already up)

// Graceful shutdown on container/instance restart
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { console.log(sig, "received, shutting down"); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 8000).unref(); });

// Memory log (an out-of-memory kill looks like a random shutdown)
setInterval(() => console.log(`[mem] rss ${Math.round(process.memoryUsage().rss / 1048576)} MB, chat ${rooms.size} online`), 5 * 60 * 1000).unref();
