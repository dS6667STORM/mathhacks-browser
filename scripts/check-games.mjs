// Finds out which games in the catalog still answer, and writes data/games-health.json.
//   node scripts/check-games.mjs            check everything
//   node scripts/check-games.mjs --stale 30 only re-check links not looked at for 30 days
// It only asks for the first few KB of each page and keeps few connections open per site.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allCopies } from "../lib/games.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = path.join(root, "data", "games-health.json");
const stale = process.argv.includes("--stale") ? Number(process.argv[process.argv.indexOf("--stale") + 1]) || 30 : 0;
const old = (() => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return { pages: {}, images: {} }; } })();
const day = Math.floor(Date.now() / 864e5), fresh = (r) => stale && r && day - r[1] < stale;

const PER_HOST = { "cdn.jsdelivr.net": 36, "raw.githubusercontent.com": 8 }, limitOf = (h) => PER_HOST[h] || 5;
const GONE = /<title>\s*(404|403|not found|page not found|site not found|error|account suspended|domain (is )?for sale|index of|just a moment|access denied|forbidden)|there isn't a github pages site here|package size exceeded|couldn't find the requested/i;

async function look(url, image) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 12000);
  try {
    const r = await fetch(url, { signal: stop.signal, redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; MathhacksGameLoader/2)", accept: image ? "image/*,*/*;q=0.5" : "text/html,*/*;q=0.8" } });
    if (!r.ok) { r.body?.cancel().catch(() => {}); return r.status; }
    if (image) { r.body?.cancel().catch(() => {}); return /^(image\/|application\/octet-stream|binary)/i.test(r.headers.get("content-type") || "image/") ? 200 : 415; }
    let text = ""; const dec = new TextDecoder();
    for await (const chunk of r.body) { text += dec.decode(chunk, { stream: true }); if (text.length > 4096) break; }
    if (text.trim().length < 40) return 204;
    return GONE.test(text) ? 410 : 200;
  } catch (e) { return e.name === "AbortError" ? 408 : 0; } finally { clearTimeout(timer); }
}

async function run(urls, image, known) {
  const hosts = new Map(), out = {}; let left = 0, done = 0;
  for (const u of new Set(urls)) { if (fresh(known[u])) { out[u] = known[u]; continue; } let h; try { h = new URL(u).hostname; } catch { continue; } if (!hosts.has(h)) hosts.set(h, []); hosts.get(h).push(u); left++; }
  const total = left, tick = setInterval(() => console.log(`${image ? "images" : "pages"} ${done}/${total}`), 10000);
  await Promise.all([...hosts].flatMap(([h, list]) => Array.from({ length: Math.min(limitOf(h), list.length) }, async () => {
    while (list.length) {
      const u = list.pop(); let s = await look(u, image);
      if (s === 0 || s === 408 || s === 429 || s >= 500) { await new Promise((r) => setTimeout(r, s === 429 ? 4000 : 800)); s = await look(u, image); } // one more try before calling it dead
      out[u] = [s, day]; done++;
    }
  })));
  clearInterval(tick); return out;
}

const copies = allCopies(root);
const [pages, images] = await Promise.all([
  run(copies.map((c) => c.url).filter((u) => /^https:/.test(u)), false, old.pages),
  run(copies.map((c) => c.image).filter((u) => /^https:/.test(u || "")), true, old.images),
]);
fs.writeFileSync(file, JSON.stringify({ checked: new Date().toISOString().slice(0, 10), pages, images }));
const n = (o) => { const c = {}; for (const [s] of Object.values(o)) c[s] = (c[s] || 0) + 1; return JSON.stringify(c); };
console.log("pages", n(pages)); console.log("images", n(images));
