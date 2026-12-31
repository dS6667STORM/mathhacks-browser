// npm run cf:build  ->  creates ./cf-public, the folder Cloudflare serves as static assets.
// It is `public/` plus the things the Node server used to produce at runtime:
// //   * _data/games.json, _data/library.json, _data/allowed-hosts.json, _data/astra.json (catalogs, built once here)
//   * a root _headers file (cache + security headers for static files)
// The 21,920 tiny per-game pages in public/library are NOT copied: the Worker renders them from _data/library.json,
// which brings the file count from ~22,000 down to ~150 (Cloudflare's free-plan limit is 20,000 files).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadHaloCatalog, rankedWeb, normName } from "../lib/halo-catalog.js";
import { libraryHosts, loadLibrary } from "../lib/games.js";
import { fill, policy } from "../lib/shield.js";
import { createHash } from "node:crypto";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = path.join(root, "public");
const out = path.join(root, "cf-public");
const require = createRequire(import.meta.url);
const posix = (p) => p.split(path.sep).join("/");
const MAX_FILE = 25 * 1024 * 1024; // Cloudflare static asset size limit

fs.rmSync(out, { recursive: true, force: true });

// 1. public/ without the library stubs and without per-folder _headers files (only a root _headers is honoured)
fs.cpSync(pub, out, {
  recursive: true,
  filter: (src) => {
    const rel = posix(path.relative(pub, src));
    if (rel === "library" || rel.startsWith("library/")) return false;
    if (rel.endsWith("_headers")) return false;
    return true;
  },
});

// Typeset math for the AI page
fs.cpSync(path.join(root, "node_modules/katex/dist"), path.join(out, "eng/katex"), { recursive: true, filter: (f) => !/contrib|\.mjs$|README/.test(f) });

// Halo needs a Node server. Here Scramjet and Ultraviolet open websites (js/engine.js notices), over the Worker's own relay.
const mod = (p) => path.join(root, "node_modules", p), engine = (from, to) => { if (!fs.existsSync(from)) { console.error("missing " + from + ". Run npm install first."); process.exit(1); } fs.cpSync(from, path.join(out, to), { recursive: true, filter: (f) => !/\.map$/.test(f) }); };
engine(mod("@titaniumnetwork-dev/ultraviolet/dist"), "eng/uv/dist"); engine(mod("@mercuryworkshop/scramjet/dist"), "eng/sj/dist"); engine(mod("@mercuryworkshop/bare-mux/dist"), "eng/baremux"); engine(mod("@mercuryworkshop/epoxy-transport/dist"), "eng/epoxy");
for (const p of ["sj2", "sj3", "sjc2", "sjc3", "epoxy3"]) engine(mod(p + "/dist"), "eng/pkg/" + p);

// 3. Catalogs (same logic as buildGames() in server.js)
const gamesDir = path.join(pub, "games");
const games = [];
for (const id of fs.readdirSync(gamesDir)) {
  const folder = path.join(gamesDir, id);
  if (!fs.statSync(folder).isDirectory() || !fs.existsSync(path.join(folder, "index.html"))) continue;
  let meta = {};
  try { meta = JSON.parse(fs.readFileSync(path.join(folder, "game.json"), "utf8")); } catch {}
  games.push({
    id, name: meta.name || id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    category: meta.category || "Other", description: meta.description || "", color: meta.color || "#8fb7a5",
    icon: meta.icon || "🎮", url: `/games/${encodeURIComponent(id)}/index.html`,
  });
}
let imported = [];
try {
  imported = JSON.parse(fs.readFileSync(path.join(pub, "data", "yahiazakiz-games.json"), "utf8"));
  if (Array.isArray(imported)) games.push(...imported.filter((g) => g && typeof g.id === "string" && typeof g.name === "string" && /^https:\/\//i.test(g.url || "")));
} catch (e) { console.warn("imported catalog unavailable:", e.message); }
const haloFile = path.join(root, "data", "halo-games.json");
const halo = loadHaloCatalog(haloFile, new Set(games.map((g) => normName(g.name))));
games.push(...halo);
const built = loadLibrary(root); // data/games.json, made by npm run games
const LOCAL_GENRE = { 2048: "Puzzle", minesweeper: "Puzzle", memory: "Puzzle" };
const local = games.filter((g) => g.url.startsWith("/games/")).map((g) => ({ ...g, pop: 45, genre: LOCAL_GENRE[g.id] || "Arcade" }));
const unique = built ? [...local, ...built] : [...new Map(games.map((g) => [g.id, g])).values()].sort((a, b) => new Intl.Collator().compare(a.name, b.name));

const hosts = new Set();
const addHost = (u) => { try { const x = new URL(u); if (x.protocol === "https:") hosts.add(x.hostname.toLowerCase()); } catch {} };
for (const g of imported) addHost(g.url);
for (const g of loadHaloCatalog(haloFile)) addHost(g.url);
for (const h of libraryHosts(built)) hosts.add(h);

// Library stub index: [slug, name, image, source, url, id]
const h32 = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/;
const used = new Set();
const slug = (g) => {
  let s = g.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "") || "game";
  if (RESERVED.test(s)) s = "g-" + s;
  if (used.has(s)) s = s.slice(0, 40) + "-" + h32(g.id).toString(36);
  used.add(s); return s;
};
const existing = new Set();
for (const id of fs.readdirSync(gamesDir)) {
  const f = path.join(gamesDir, id);
  if (!fs.statSync(f).isDirectory() || !fs.existsSync(path.join(f, "index.html"))) continue;
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(f, "game.json"), "utf8")); } catch {}
  existing.add(normName(meta.name || id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())));
}
for (const g of imported) if (g && typeof g.name === "string" && /^https:\/\//i.test(g.url || "")) existing.add(normName(g.name));
const LIB_COUNT = Number(process.env.LIBRARY_COUNT) || 21920;
const library = rankedWeb(haloFile, existing).slice(0, LIB_COUNT).map((g) => [slug(g), g.name, g.image, g.source, g.url, g.id]);

let astra = [];
try { astra = JSON.parse(fs.readFileSync(path.join(root, "data", "astra-games.json"), "utf8")); } catch {}

const data = path.join(out, "_data");
fs.mkdirSync(data, { recursive: true });
const put = (name, v) => fs.writeFileSync(path.join(data, name), JSON.stringify(v));
put("games.json", unique);
put("library.json", library);
put("allowed-hosts.json", [...hosts]);
put("astra.json", astra);

// 4. Scripts and styles get a fingerprint of their contents in their address, as the Node server does, and every page its policy.
const ver = (f) => createHash("sha1").update(fs.readFileSync(f)).digest("hex").slice(0, 10), pages = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), rel = "/" + posix(path.relative(out, p)); if (e.isDirectory()) { if (!/^\/(eng|_data|img|games)$/.test(rel)) walk(p); continue; } if (!e.name.endsWith(".html")) continue;
  let html = fs.readFileSync(p, "utf8"); if (!/<base\b/i.test(html)) { html = html.replace(/\b(src|href)="([^"?#:]+\.(?:js|css))(?:\?v=[\w.]*)?"/g, (all, a, name) => { const f = name.startsWith("/") ? path.join(out, name) : path.join(d, name); return fs.existsSync(f) ? `${a}="${name}?v=${ver(f)}"` : all; }); fs.writeFileSync(p, html); }
  pages.push([rel, fill(policy(rel, html), "", "", true)]); } })(out);
const ruleFor = ([rel, csp]) => (rel.endsWith("/index.html") ? [rel.slice(0, -10)] : [rel, rel.slice(0, -5)]).map((r) => `${encodeURI(r)}\n  Content-Security-Policy: ${csp}\n`).join("");

// 5. Headers for static files (Worker-generated responses set their own)
fs.writeFileSync(path.join(out, "_headers"), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(self), geolocation=()
  Strict-Transport-Security: max-age=15552000; includeSubDomains
/
  Cache-Control: no-cache
/*.html
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/js/*
  Cache-Control: public, max-age=300, stale-while-revalidate=86400
/css/*
  Cache-Control: public, max-age=300, stale-while-revalidate=86400
/img/*
  Cache-Control: public, max-age=604800
/cinema/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/_data/*
  Cache-Control: no-cache
${pages.map(ruleFor).join("")}`);

// 6. Report + limits check
let files = 0, big = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else { files++; if (fs.statSync(p).size > MAX_FILE) big.push(p); }
  }
})(out);
console.log(`cf-public ready: ${files} files, ${unique.length} games, ${library.length} library pages, ${hosts.size} allowed game hosts`);
if (files > 20000) console.warn(`WARNING: ${files} files exceeds the 20,000-file free-plan limit (100,000 on Workers Paid).`);
for (const b of big) console.warn("WARNING: over 25 MiB, Cloudflare will reject:", b);
if (big.length) process.exit(1);
