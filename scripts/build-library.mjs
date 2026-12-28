// npm run library
// Creates public/library/<game>/index.html for the best games in the HALO OS catalog: one folder per game,
// ONE page per folder, holding the game's logo and its link, plus a single shared stylesheet (public/library/_.css).
// The count is sized so the whole project (everything except node_modules/.git) comes to LIBRARY_FILES_TARGET
// files (default 22,000). Cloudflare static assets cap at 20,000 files on the free plan and 100,000 on paid plans,
// so 22,000 needs a paid Workers plan there; the Node/Docker server has no such limit.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rankedWeb, normName } from "../lib/halo-catalog.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "public", "library");
const TARGET = Number(process.env.LIBRARY_FILES_TARGET) || 22000;

function countOthers(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (p === OUT) continue;
    n += e.isDirectory() ? countOthers(p) : 1;
  }
  return n;
}

const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;
const used = new Set();
function slug(g) {
  let s = g.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "") || "game";
  if (RESERVED.test(s)) s = "g-" + s;
  if (used.has(s)) s = s.slice(0, 40) + "-" + h32(g.id).toString(36);
  used.add(s); return s;
}
const CSS = "body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070b;color:#e8edf5;font:16px system-ui,sans-serif}main{text-align:center;padding:24px;max-width:440px}.logo{position:relative;width:160px;height:160px;margin:0 auto 16px;border-radius:24px;overflow:hidden;background:linear-gradient(135deg,hsl(var(--h),60%,38%),#0b1114)}.logo:before{content:attr(data-i);position:absolute;inset:0;display:grid;place-items:center;font-size:64px;font-weight:700}.logo img{position:relative;width:100%;height:100%;object-fit:cover}h1{font-size:22px;margin:0 0 4px}p{margin:0;opacity:.6}.play{display:inline-block;margin-top:18px;padding:12px 30px;border-radius:12px;background:#2563eb;color:#fff;text-decoration:none;font-weight:600}small{display:block;margin-top:16px;opacity:.55;word-break:break-all}small a{color:inherit}";
const page = (g) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${esc(g.name)} · Mathhacks</title><link rel="stylesheet" href="/library/_.css"></head><body><main><div class="logo" style="--h:${h32(g.name) % 360}" data-i="${esc([...g.name.trim()][0] || "?")}"><img src="${esc(g.image)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()"></div><h1>${esc(g.name)}</h1><p>${esc(g.source)}</p><a class="play" href="/#play=${esc(g.id)}">▶ Play</a><small>Link: <a href="${esc(g.url)}" rel="noreferrer noopener" target="_blank">${esc(g.url)}</a></small></main></body></html>`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "_.css"), CSS);
const others = countOthers(root);
const SHARED = 1; // public/library/_.css
const n = Math.max(0, TARGET - others - SHARED);
// Same de-duplication the server applies in buildGames(): titles already served from public/games or the
// imported Yahiazakiz catalog win, so every folder's #play id exists in /api/games.
const existing = new Set();
const gamesDir = path.join(root, "public", "games");
for (const id of fs.readdirSync(gamesDir)) {
  const f = path.join(gamesDir, id);
  if (!fs.statSync(f).isDirectory() || !fs.existsSync(path.join(f, "index.html"))) continue;
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(f, "game.json"), "utf8")); } catch {}
  existing.add(normName(meta.name || id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())));
}
try { for (const g of JSON.parse(fs.readFileSync(path.join(root, "public", "data", "yahiazakiz-games.json"), "utf8"))) if (g && typeof g.name === "string" && /^https:\/\//i.test(g.url || "")) existing.add(normName(g.name)); } catch {}
const games = rankedWeb(path.join(root, "data", "halo-games.json"), existing).slice(0, n);
for (const g of games) {
  const dir = path.join(OUT, slug(g));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), page(g));
}
console.log(`library: ${games.length} folders + 1 shared css (+${others} other files = ${games.length + SHARED + others} total, target ${TARGET})`);
