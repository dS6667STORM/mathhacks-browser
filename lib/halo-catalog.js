// Decodes the HALO OS compact game catalog (data/halo-games.json) into the browser's game schema.
// Only https:// pages (and bundled local hub files) are kept; plain-http entries would be blocked as mixed content.
//
// Speed: the 10 MB catalog is parsed ONCE per file version (mtime) and every row's sort keys (tier, hash, dedupe key)
// are computed once. The background games-list rebuild (every 60 s) and the library script reuse that work instead
// of re-parsing and re-sorting ~77k entries each time. Ordering is identical to the previous implementation.
import fs from "node:fs";

const norm = (s) => { const l = String(s).toLowerCase(); return l.normalize("NFKD").replace(/[^a-z0-9]+/g, "") || l.replace(/\s+/g, ""); };
const coll = new Intl.Collator(); // same ordering as String#localeCompare, without re-creating a collator per comparison

// Library size. Default 22,000: only games that have BOTH an https link and a logo, hand-picked hubs first,
// bulk feeds (Unb Games, GameMonetize) fill the rest. HALO_LIBRARY_LIMIT=0 keeps every entry.
export const DEFAULT_LIBRARY = 22000;
export function libraryLimit() {
  const raw = process.env.HALO_LIBRARY_LIMIT;
  const n = raw === undefined || raw === "" ? DEFAULT_LIBRARY : Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_LIBRARY;
}
// Hosts that serve .html as text/plain: opened directly they render as source code, so the proxy frame must be
// given the server-cleaned copy (/api/gameframe) instead. Same rule the Yahiazakiz import already applies.
const PLAIN_TEXT_HOSTS = new Set(["cdn.jsdelivr.net", "fastly.jsdelivr.net", "gcore.jsdelivr.net", "testingcf.jsdelivr.net", "raw.githubusercontent.com", "gn-math.dev"]);
const servesPlainText = (url) => { try { return PLAIN_TEXT_HOSTS.has(new URL(url).hostname.toLowerCase()); } catch { return false; } };
const tier = (src) => (/Unb Games/i.test(src) ? 1 : /GameMonetize/i.test(src) ? 2 : 0);
const h32 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ---- decode once per file version ---- */
const decodedCache = new Map(); // file -> { mt, rows }
function decoded(file) {
  const mt = fs.statSync(file).mtimeMs, hit = decodedCache.get(file);
  if (hit && hit.mt === mt) return hit.rows;
  const { sources, prefixes, genres, games } = JSON.parse(fs.readFileSync(file, "utf8"));
  const rows = [];
  games.forEach((r, i) => {
    const [name, s, p, suffix, gi, , image] = r;
    if (typeof name !== "string" || !name) return;
    const prefix = prefixes[p] || "";
    let url;
    if (prefix.startsWith("halo-local:")) url = prefix.slice("halo-local:".length) + suffix;
    else if (prefix.startsWith("https://")) url = prefix + suffix;
    else return;
    const g = { id: "halo-" + i, name, category: genres[gi] || "Other", source: sources[s] || "HALO OS", url };
    if (typeof image === "string" && /^https:\/\//i.test(image)) g.image = image;
    if (servesPlainText(url)) g.fetchGame = true;
    rows.push({ g, key: norm(name), web: /^https:\/\//i.test(url), tier: tier(g.source), h: h32(g.id) });
  });
  decodedCache.set(file, { mt, rows });
  return rows;
}

// Titles already served elsewhere (existingNames) win; first occurrence of a title in the catalog wins.
function loadRows(file, existingNames) {
  const out = [], seen = new Set(existingNames);
  for (const r of decoded(file)) { if (seen.has(r.key)) continue; seen.add(r.key); out.push(r); }
  return out;
}

/* ---- ranked list, memoised per (file version, existing-names fingerprint) ---- */
const fingerprint = (set) => { let h = set.size; for (const n of set) h = (Math.imul(h, 31) + h32(n)) >>> 0; return h; };
const rankedCache = new Map();
function rankedRows(file, existingNames) {
  const key = file + "|" + fs.statSync(file).mtimeMs + "|" + fingerprint(existingNames);
  let r = rankedCache.get(key);
  if (!r) {
    r = loadRows(file, existingNames).filter((x) => x.web && x.g.image);
    r.sort((a, b) => a.tier - b.tier || (a.tier === 0 ? coll.compare(a.g.name, b.g.name) : a.h - b.h));
    if (rankedCache.size >= 4) rankedCache.delete(rankedCache.keys().next().value);
    rankedCache.set(key, r);
  }
  return r;
}

// Every game with an https link AND a logo, best sources first (this is the order the library cap and the folders use).
export function rankedWeb(file, existingNames = new Set()) {
  return rankedRows(file, existingNames).map((x) => x.g);
}

export function loadHaloCatalog(file, existingNames = new Set(), limit = libraryLimit()) {
  if (!limit) return loadRows(file, existingNames).map((x) => x.g);
  const local = loadRows(file, existingNames).filter((x) => !x.web).map((x) => x.g); // bundled hub files always stay
  const keep = rankedWeb(file, existingNames).slice(0, Math.max(0, limit - local.length));
  return local.concat(keep).sort((a, b) => coll.compare(a.name, b.name));
}
export const normName = norm;
