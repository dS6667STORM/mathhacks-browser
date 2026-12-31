// The game library: joins every copy of the same title from the imported catalogs into one entry.
import fs from "node:fs";
import path from "node:path";

export const norm = (s) => { const l = String(s).toLowerCase(); return l.normalize("NFKD").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "") || l.replace(/\s+/g, ""); };

// Every https copy of every title that has a picture somewhere, or that a hand-made list carries.
export function allCopies(root) {
  const list = [];
  const yahia = JSON.parse(fs.readFileSync(path.join(root, "public", "data", "yahiazakiz-games.json"), "utf8"));
  for (const g of yahia) if (g && typeof g.name === "string" && /^https:\/\//i.test(g.url || "")) list.push({ id: g.id, name: g.name, url: g.url, image: g.image || "", source: g.source || "", hint: g.category || "" });
  const { sources, prefixes, genres, games } = JSON.parse(fs.readFileSync(path.join(root, "data", "halo-games.json"), "utf8"));
  games.forEach(([name, s, p, suffix, gi, , image], i) => {
    const pre = prefixes[p] || ""; if (typeof name !== "string" || !name || !pre.startsWith("https://")) return;
    list.push({ id: "halo-" + i, name, url: pre + suffix, image: /^https:\/\//i.test(image || "") ? image : "", source: sources[s] || "", hint: genres[gi] || "" });
  });
  const pictured = new Set(list.filter((c) => c.image).map((c) => norm(c.name)));
  return list.filter((c) => pictured.has(norm(c.name)));
}

/* ---- the built library (data/games.json, made by scripts/build-games.mjs) ---- */
let cached = { at: 0, games: null };
export function loadLibrary(root) {
  const file = path.join(root, "data", "games.json");
  let at; try { at = fs.statSync(file).mtimeMs; } catch { return null; } // not built: the caller falls back to the raw catalogs
  if (cached.at !== at) {
    // Covers that are heavy where they come from have a small copy here (public/img/covers/<id>.webp).
    let small = new Set(); try { small = new Set(fs.readdirSync(path.join(root, "public", "img", "covers"))); } catch {}
    const games = JSON.parse(fs.readFileSync(file, "utf8")).games; for (const g of games) { const f = String(g.id).replace(/[^\w.-]/g, "_") + ".webp"; if (small.has(f)) g.image = "/img/covers/" + f; } cached = { at, games };
  }
  return cached.games;
}
// Hosts /api/gameframe may fetch pages from.
export const libraryHosts = (games) => { const h = new Set(); for (const g of games || []) for (const u of [g.url, ...(g.alts || [])]) try { h.add(new URL(u).hostname.toLowerCase()); } catch {} return h; };
