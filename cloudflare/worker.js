// Mathhacks Browser on Cloudflare Workers.
// Static files (cf-public/) are served by the assets binding before this code runs; the Worker only sees
// paths that are not files: /api/*, /wisp/, /healthz and the generated /library/<game>/ pages.
import { handleWisp } from "./wisp.js";
import { FILE_TYPES, HERE, preparePage } from "../lib/game-page.js";
export { Hub } from "./hub.js";

import { version as VERSION } from "../package.json";
const JSON_HDR = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { ...JSON_HDR, ...extra } });
const text = (s, status = 200, extra = {}) => new Response(s, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...extra } });

/* ---------- small helpers ---------- */
const buckets = new Map(); // per-isolate sliding windows. Best effort: add a Cloudflare rate limiting rule for hard limits.
function limited(name, ip, windowMs, max) {
  const k = name + "|" + ip, now = Date.now(), b = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  b.push(now); buckets.set(k, b);
  if (buckets.size > 5000) for (const [kk, v] of buckets) if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(kk);
  return b.length > max;
}
const num = (v, d) => (Number.isFinite(Number(v)) && v !== undefined && v !== "" ? Number(v) : d);

const dataCache = new Map(); // per-isolate cache of _data/*.json
async function loadData(env, name, origin) {
  if (dataCache.has(name)) return dataCache.get(name);
  const r = await env.ASSETS.fetch(new Request(new URL("/_data/" + name, origin)));
  if (!r.ok) throw new Error("missing _data/" + name);
  const v = await r.json();
  dataCache.set(name, v);
  return v;
}
async function fetchRetry(url, init, tries = 2, timeout = 10000) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) }); if (r.status < 500 || i === tries - 1) return r; last = new Error("upstream " + r.status); }
    catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 150 * (i + 1)));
  }
  throw last;
}

/* ---------- AI chat (key stays in a Worker secret) ---------- */
const SYSTEM = `You are Math Hacks AI, a brilliant, friendly assistant built into the Math Hacks Browser.
You are excellent at math, science, writing, coding, studying and everyday questions. Think carefully before answering.
- For math and logic, work step by step, double-check the arithmetic, and state the final answer clearly.
- Be direct and conversational. Match the length to the question; use Markdown (lists, code blocks) when it helps.
- If you are unsure or don't know something, say so instead of guessing. Never invent facts, sources or links.
- You help people learn: when asked for homework answers, give the answer AND a short explanation they can follow.
MEMORY: You can remember lasting facts about the user across chats (name, grade, interests, preferences, goals).
When you learn one, add it at the very END of your reply as <memory>short fact</memory> (one tag per fact, max 2 per reply).
Never mention the memory tags, and never store sensitive data (passwords, addresses, phone numbers, health details).`;

async function chat(request, env, ip) {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) return json({ error: "The AI isn't set up yet. The site owner needs to add ANTHROPIC_API_KEY as a Worker secret." }, 503);
  if (limited("chat", ip, 60000, num(env.AI_RATE_PER_MIN, 20))) return json({ error: "You're sending messages too fast. Wait a few seconds and try again." }, 429);
  const raw = await request.text();
  if (raw.length > 400 * 1024) return json({ error: "Message too large." }, 413);
  let body; try { body = JSON.parse(raw); } catch { body = {}; }
  const { messages, memories, model } = body || {};
  if (!Array.isArray(messages) || !messages.length) return json({ error: "No messages." }, 400);
  const clean = messages.slice(-40)
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 12000) }));
  while (clean.length && clean[0].role !== "user") clean.shift();
  if (!clean.length || clean[clean.length - 1].role !== "user") return json({ error: "Invalid conversation." }, 400);
  const mem = (Array.isArray(memories) ? memories : []).slice(0, 50).map((m) => String(m).slice(0, 300).replace(/[<>]/g, ""));
  const system = SYSTEM + `\n\nToday's date: ${new Date().toDateString()}.` + (mem.length ? `\n\nThings you remember about this user:\n- ${mem.join("\n- ")}` : "");
  const MODELS = { smart: env.AI_MODEL_SMART || "claude-sonnet-5-5", fast: env.AI_MODEL_FAST || "claude-haiku-5-5" };

  const ctrl = new AbortController();
  let up;
  try {
    up = await fetch((env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
      method: "POST", signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(90000)]),
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODELS[model] || MODELS.smart, max_tokens: 4096, stream: true, system, messages: clean }),
    });
  } catch { return json({ error: "Couldn't reach the AI service." }, 502); }
  if (!up.ok) {
    console.error("Anthropic error", up.status, (await up.text().catch(() => "")).slice(0, 300));
    return json({ error: up.status === 401 ? "The AI key on the server is invalid." : up.status === 429 || up.status === 529 ? "The AI is busy right now. Try again in a moment." : "The AI service returned an error." }, 502);
  }
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter(), enc = new TextEncoder();
  writer.closed.catch(() => ctrl.abort());
  const send = (o) => writer.write(enc.encode(`data: ${JSON.stringify(o)}\n\n`)).catch(() => {});
  (async () => {
    try {
      const dec = new TextDecoder(); let buf = "";
      for await (const chunk of up.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const ev = buf.slice(0, i); buf = buf.slice(i + 2);
          const line = ev.split("\n").find((l) => l.startsWith("data:")); if (!line) continue;
          let d; try { d = JSON.parse(line.slice(5)); } catch { continue; }
          if (d.type === "content_block_delta" && d.delta?.type === "text_delta") await send({ t: d.delta.text });
          else if (d.type === "error") await send({ error: "The AI stopped unexpectedly." });
        }
      }
      await send({ done: true });
    } catch { if (!ctrl.signal.aborted) await send({ error: "Connection to the AI was interrupted." }); }
    writer.close().catch(() => {});
  })();
  return new Response(readable, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}

/* ---------- TMDB relay for Cinema ---------- */
const TMDB_PATH = /^\/[a-zA-Z0-9_\-/]{1,120}$/;
const IMG_SIZE = /^(w\d{2,4}|h\d{2,4}|original)$/;
const IMG_FILE = /^\/[A-Za-z0-9_\-]{5,80}\.(jpg|jpeg|png|webp|svg)$/;

async function tmdb(url, env, ip) {
  const cred = (env.TMDB_TOKEN || env.TMDB_API_KEY || "").trim();
  if (!cred) return json({ status_message: "Cinema needs a TMDB key. Add TMDB_TOKEN as a Worker secret." }, 503);
  if (limited("tmdb", ip, 10000, num(env.TMDB_RATE_PER_10S, 400))) return json({ status_message: "Slow down a little." }, 429);
  const p = url.pathname.slice("/api/tmdb".length);
  if (!TMDB_PATH.test(p) || p.includes("..")) return json({ status_message: "Bad path." }, 400);
  const qs = new URLSearchParams();
  for (const [k, v] of url.searchParams) { if (k === "api_key" || v.length > 300) continue; qs.set(k, v); }
  qs.sort();
  const target = new URL("https://api.themoviedb.org/3" + p);
  for (const [k, v] of qs) target.searchParams.set(k, v);
  const headers = { accept: "application/json" };
  if (cred.startsWith("eyJ")) headers.authorization = "Bearer " + cred; else target.searchParams.set("api_key", cred);
  try {
    const r = await fetchRetry(target, { headers, cf: { cacheTtl: num(env.TMDB_CACHE_SEC, 600), cacheEverything: true } });
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": r.ok ? "public, max-age=300, stale-while-revalidate=3600" : "no-store" } });
  } catch { return json({ status_message: "TMDB is unreachable from the server." }, 502); }
}
async function tmdbImg(url, env, ip) {
  const m = url.pathname.match(/^\/api\/tmdb-img\/([^/]+)(\/[^/]+)$/);
  if (!m || !IMG_SIZE.test(m[1]) || !IMG_FILE.test(m[2])) return new Response(null, { status: 400 });
  if (limited("tmdb-pics", ip, 10000, num(env.TMDB_PICS_PER_10S, 1500))) return new Response(null, { status: 429 });
  try {
    const r = await fetchRetry("https://image.tmdb.org/t/p/" + m[1] + m[2], { headers: { accept: "image/*" }, cf: { cacheTtl: 2592000, cacheEverything: true } }, 2, 12000);
    if (!r.ok) return new Response(null, { status: r.status === 404 ? 404 : 502 });
    return new Response(r.body, { headers: { "content-type": r.headers.get("content-type") || "image/jpeg", "cache-control": "public, max-age=2592000, immutable" } });
  } catch { return new Response(null, { status: 502 }); }
}

/* ---------- Game page loader ---------- */
// jsDelivr refuses some GitHub accounts; the answer is kept for the life of this isolate.
const refused = new Map();
const ghBlocked = (owner, sample) => { const k = owner.toLowerCase(); if (!refused.has(k)) refused.set(k, (async () => { try { const r = await fetch(sample); return r.status === 403 && /is blocked/i.test((await r.text()).slice(0, 200)); } catch { refused.delete(k); return false; } })()); return refused.get(k); };
// /gh/owner/repo@ref/file: jsDelivr's copy when it has one, otherwise GitHub's. Only answers requests made by this site's own pages.
async function gameFile(request, url, ip) {
  const m = /^\/gh\/([\w.-]+)\/([\w.-]+?)(?:@([\w.-]+))?\/(.+)$/.exec(url.pathname), dest = request.headers.get("sec-fetch-dest") || "";
  if (!m || request.headers.get("sec-fetch-site") !== "same-origin" || dest === "document" || dest === "serviceworker") return text("Not found.", 404);
  if (limited("ghfile", ip, 60000, 1500)) return text("Too many files. Wait a moment.", 429);
  const [, owner, repo, ref = "HEAD", file] = m, cdn = `https://cdn.jsdelivr.net/gh/${owner}/${repo}${ref === "HEAD" ? "" : "@" + ref}/${file}`;
  try {
    if (!(await ghBlocked(owner, cdn)) && !/^(shared)?worker$/.test(dest) && (await fetch(cdn, { method: "HEAD", cf: { cacheTtl: 86400, cacheEverything: true } })).ok) return Response.redirect(cdn, 302);
    const headers = request.headers.get("range") ? { range: request.headers.get("range") } : {}, r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${file}`, { headers, cf: { cacheTtl: 86400 } });
    if (!r.ok) return text("GitHub answered " + r.status, r.status === 404 ? 404 : 502);
    const h = new Headers({ "content-type": FILE_TYPES[file.split(".").pop().toLowerCase()] || "application/octet-stream", "cache-control": "public, max-age=86400", "access-control-allow-origin": "*" }); for (const k of ["content-length", "content-range", "accept-ranges"]) if (r.headers.get(k) && !r.headers.get("content-encoding")) h.set(k, r.headers.get(k));
    return new Response(r.body, { status: r.status, headers: h });
  } catch { return text("The file couldn't be loaded.", 502); }
}
const frameErr = (status, msg) => new Response(`<!doctype html><meta charset=utf-8><body style="margin:0;display:grid;place-items:center;height:100vh;background:#05070b;color:#e8edf5;font:15px system-ui;text-align:center"><div><b style="font-size:18px">This game could not be loaded</b><p style="color:#9aa8ba">${msg}</p></div>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

async function gameFrame(request, url, env, ctx, ip) {
  if (limited("frame", ip, 10000, num(env.GAME_RATE_PER_10S, 40))) return text("Too many game loads. Wait a moment.", 429);
  let u; try { u = new URL(url.searchParams.get("url") || ""); } catch { return text("Bad URL.", 400); }
  const allowed = new Set(await loadData(env, "allowed-hosts.json", url.origin));
  if (u.protocol !== "https:" || !allowed.has(u.hostname.toLowerCase()) || u.username || u.password || (u.port && u.port !== "443")) return text("This game source is not in the catalog.", 403);

  const show = ({ html, at }) => at && url.pathname === "/api/gameframe" ? new Response(null, { status: 302, headers: { location: `${at}?url=${encodeURIComponent(u.href)}`, "cache-control": "no-cache" } }) : new Response(html.replaceAll(HERE, url.origin), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" } });
  const cacheKey = new Request("https://gameframe.cache.invalid/v2?u=" + encodeURIComponent(u.href)), cache = caches.default, hit = await cache.match(cacheKey);
  if (hit) return show(await hit.json());
  try {
    const r = await fetchRetry(u.href, { headers: { accept: "text/html,*/*;q=0.8", "user-agent": "Mozilla/5.0 (compatible; MathhacksGameLoader/2)" }, redirect: "follow" }, 2, 12000);
    if (!r.ok) return frameErr(r.status === 404 ? 404 : 502, `The game host answered HTTP ${r.status}. Pick another game or try again.`);
    const fin = new URL(r.url || u.href);
    if (!allowed.has(fin.hostname.toLowerCase())) return frameErr(403, "The game host redirected somewhere that isn't in the catalog.");
    const t = await r.text();
    if (!t || t.length < 40) return frameErr(502, "The game host sent an empty page.");
    const page = await preparePage(t, fin.href, { blocked: ghBlocked, seen() {} });
    ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(page), { headers: { "content-type": "application/json", "cache-control": "public, max-age=1800" } })));
    return show(page);
  } catch { return frameErr(502, "The game host answered with an error or timed out. Pick another game or try again."); }
}

/* ---------- Cloud catalog ---------- */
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
async function astra(url, env, ip) {
  if (limited("astra", ip, 60000, num(env.CLOUD_RATE_PER_MIN, 120))) return json({ error: "Too many cloud requests. Wait a minute." }, 429);
  let hit = null;
  if (/^https:\/\//i.test(env.ASTRA_API || "")) {
    try {
      const r = await fetchRetry(env.ASTRA_API, { headers: { accept: "application/json" }, cf: { cacheTtl: num(env.ASTRA_CACHE_SEC, 600), cacheEverything: true } }, 2, 8000);
      if (r.ok) { const j = await r.json(); const games = normAstra(Array.isArray(j) ? j : j && j.games); if (games.length) hit = { games, source: "live" }; }
    } catch {}
  }
  if (!hit) hit = { games: normAstra(await loadData(env, "astra.json", url.origin)), source: "snapshot" };
  return json({ ...hit, total: hit.games.length }, 200, { "cache-control": "public, max-age=300, stale-while-revalidate=3600" });
}

/* ---------- Library stub pages (replace 21,920 static files) ---------- */
const LIB_CSS = "body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070b;color:#e8edf5;font:16px system-ui,sans-serif}main{text-align:center;padding:24px;max-width:440px}.logo{position:relative;width:160px;height:160px;margin:0 auto 16px;border-radius:24px;overflow:hidden;background:linear-gradient(135deg,hsl(var(--h),60%,38%),#0b1114)}.logo:before{content:attr(data-i);position:absolute;inset:0;display:grid;place-items:center;font-size:64px;font-weight:700}.logo img{position:relative;width:100%;height:100%;object-fit:cover}h1{font-size:22px;margin:0 0 4px}p{margin:0;opacity:.6}.play{display:inline-block;margin-top:18px;padding:12px 30px;border-radius:12px;background:#2563eb;color:#fff;text-decoration:none;font-weight:600}small{display:block;margin-top:16px;opacity:.55;word-break:break-all}small a{color:inherit}";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
let libIndex = null;
async function library(url, env) {
  if (url.pathname === "/library/_.css") return new Response(LIB_CSS, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=86400" } });
  const m = url.pathname.match(/^\/library\/([a-z0-9-]{1,64})\/?(?:index\.html)?$/);
  if (!m) return null;
  if (!libIndex) libIndex = new Map((await loadData(env, "library.json", url.origin)).map((r) => [r[0], r]));
  const r = libIndex.get(m[1]);
  if (!r) return null;
  const [, name, image, source, link, id] = r;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(name)} · Mathhacks</title><link rel="stylesheet" href="/library/_.css"></head><body><main><div class="logo" style="--h:${h32(name) % 360}" data-i="${esc([...name.trim()][0] || "?")}"><img src="${esc(image)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()"></div><h1>${esc(name)}</h1><p>${esc(source)}</p><a class="play" href="/#play=${esc(id)}">▶ Play</a><small>Link: <a href="${esc(link)}" rel="noreferrer noopener" target="_blank">${esc(link)}</a></small></main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600, stale-while-revalidate=86400" } });
}

/* ---------- router ---------- */
const SECURITY = { "x-content-type-options": "nosniff", "x-frame-options": "SAMEORIGIN", "referrer-policy": "strict-origin-when-cross-origin", "permissions-policy": "camera=(), microphone=(self), geolocation=()", "strict-transport-security": "max-age=15552000; includeSubDomains" };
const withSecurity = (resp) => {
  if (resp.status === 101 || resp.webSocket) return resp;
  const r = new Response(resp.body, resp);
  for (const [k, v] of Object.entries(SECURITY)) if (!r.headers.has(k)) r.headers.set(k, v);
  return r;
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    const ip = (request.headers.get("cf-connecting-ip") || "unknown").slice(0, 64);
    const hub = () => {
      const h = new Headers(request.headers); h.set("x-client-ip", ip);
      return env.HUB.get(env.HUB.idFromName("global")).fetch(new Request(request, { headers: h }));
    };
    let resp;
    try {
      if (p === "/wisp" || p.startsWith("/wisp/")) return handleWisp(request, env); // WebSocket upgrades must not be re-wrapped
      else if (p === "/healthz") resp = text("ok");
      else if (p === "/api/health") resp = json({ ok: true, service: "math-hacks-browser", version: VERSION, runtime: "cloudflare-workers", ai_configured: Boolean(env.ANTHROPIC_API_KEY), wisp: env.WISP_UPSTREAM ? "upstream" : "workers-tcp", time: new Date().toISOString() });
      else if (p === "/api/diagnostics") resp = json({ ok: true, version: VERSION, service: "math-hacks-browser", time: new Date().toISOString(), runtime: "cloudflare-workers",
        features: { ai_configured: Boolean(env.ANTHROPIC_API_KEY), tmdb_configured: Boolean(env.TMDB_TOKEN || env.TMDB_API_KEY), chat_enabled: !env.CHAT_DISABLED, wisp_mode: env.WISP_UPSTREAM ? "upstream" : "workers-tcp" },
        paths: { halo_engine: true, public: true }, note: "Client-side proxy, SW, WebRTC and game status are reported by the browser Diagnostics view. No secrets, cookies or private session data are included." });
      else if (p === "/api/engine") resp = json({ halo: false, wisp: true, apart: false }); // js/engine.js: use Scramjet here
      else if (p === "/api/wisp") resp = json({ on: true, reason: "" });
      else if (p === "/api/near") resp = json({ error: "Not on this server." }, 404);
      else if (p === "/api/ai/status") resp = json({ ready: Boolean(env.ANTHROPIC_API_KEY) });
      else if (p === "/api/chat" && request.method === "POST") resp = await chat(request, env, ip);
      else if (p === "/api/online") resp = await hub();
      else if (/^\/api\/(acct|voice|cherry)\/|^\/api\/gifs?$/.test(p)) resp = await hub();
      else if (p.startsWith("/api/room/")) resp = env.CHAT_DISABLED ? json({ error: "Chat is turned off." }, 503) : await hub();
      else if (p === "/api/games") {
        resp = await env.ASSETS.fetch(new Request(new URL("/_data/games.json", url.origin), { headers: request.headers }));
        resp = new Response(resp.body, resp);
        resp.headers.set("content-type", "application/json; charset=utf-8");
        resp.headers.set("cache-control", "no-cache");
      }
      else if (p === "/api/astra/games") resp = await astra(url, env, ip);
      else if (p.startsWith("/api/tmdb-img/")) resp = await tmdbImg(url, env, ip);
      else if (p.startsWith("/api/tmdb/")) resp = await tmdb(url, env, ip);
      else if (p.startsWith("/gh/") && !p.endsWith("/~play")) resp = await gameFile(request, url, ip);
      else if (p === "/api/gameframe" || p.startsWith("/gh/")) resp = await gameFrame(request, url, env, ctx, ip);
      else if (p.startsWith("/library/")) resp = await library(url, env);
    } catch (e) {
      console.error("[worker]", e);
      resp = json({ error: "Server error." }, 500);
    }
    if (!resp) resp = await env.ASSETS.fetch(request); // anything else: static files / 404
    return withSecurity(resp);
  },
};
