// Joins every working copy of each title into data/games.json, which /api/games serves.
//   node scripts/check-games.mjs   finds dead links first (writes data/games-health.json)
//   node scripts/build-games.mjs   then builds the library
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allCopies, norm } from "../lib/games.js";
import { POPULAR, QUIET, NAMES, GENRE, RULES, CONSOLE, TWO } from "./games-curated.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const health = JSON.parse(fs.readFileSync(path.join(root, "data", "games-health.json"), "utf8"));
const status = (kind, u) => health[kind][u]?.[0];
const host = (u) => { try { return new URL(u).hostname; } catch { return ""; } };
const repo = (u) => (/jsdelivr|githubusercontent|githack/.test(host(u)) ? host(u) + u.split("/").slice(3, 6).join("/") : host(u));

/* ---------- names ---------- */
const MON = { firered: "FireRed", fireredrandomized: "FireRed Randomized", energizedemerald: "Energized Emerald", emerald: "Emerald", emeraldimperium: "Emerald Imperium", emeraldkaizo: "Emerald Kaizo", emeraldmini: "Emerald Mini", emeraldrouge: "Emerald Rogue", emeraldcrest: "Emerald Crest", emeraldseaglass: "Emerald Seaglass", gold: "Gold", rocketedition: "Rocket Edition", silver: "Silver" };
const clean = (n) => { n = n.replace(/\s*[,-]?\s*\(?webport\)?\s*$/i, "").replace(/\s*\((links? file|unblocked|gunspin|vex8)\)\s*$/i, "").replace(/_/g, " ").replace(/\s+/g, " ").trim(); const m = /^pokemonmon(?!ster)(.+)$/.exec(norm(n)); return m ? "Pokemon " + (MON[m[1]] || n.replace(/^Pokemon Mon/i, "")) : n; };
const SHORT = new Set("a i o vs of in to is on me my no io 3d 2d dr mr jr go up it be we do or so at by us ii iv vi xl tv td ds os pc ai ex dx tz hd fr re gt uh ok hi oh st la le el de da if an as am md xd xp fx vr yo ur bb ace".split(" "));
const ugly = (n) => n.replace(/['’](s|t|re|ll|d|m)\b/gi, "").split(/[\s:'!?.,&()-]+/).filter((t) => /^[A-Za-z]{1,2}$/.test(t) && !SHORT.has(t.toLowerCase())).length * 3 + (/^[a-z]/.test(n) ? 2 : 0) + (/^[A-Z0-9\s]{6,}$/.test(n) ? 1 : 0) + (/^\S{14,}$/.test(n) ? 2 : 0) + (/\b\d 0{2,}/.test(n) ? 2 : 0) + (/[a-z][A-Z]/.test(n) ? .5 : 0) + (/[A-Za-z]{13,}/.test(n) ? 2 : 0) - (/['’]/.test(n) ? 1 : 0) - (/[:.&]\s?\w/.test(n) ? .5 : 0);
const tidy = (n) => n.replace(/^Pokemon - /, "Pokemon ").replace(/’/g, "'").replace(/\s(io|IO|Io)$/, ".io").replace(/\bFnaf\b/g, "FNAF").replace(/\bFnf\b/g, "FNF").replace(/\bNba\b/g, "NBA").replace(/\bPokemon\b/g, "Pokémon").replace(/(\d) (\d{3})\b/g, "$1$2").replace(/^([a-z])/, (c) => c.toUpperCase());

/* ---------- group ---------- */
const FLAGGED = /(^|\.)frogiesarcade\.net$/i; // reported as a phishing site by antivirus software (AVG, December 2026): never linked to
const groups = new Map();
for (const c of allCopies(root)) {
  if (/^\[!\]/.test(c.name)) continue;
  const name = clean(c.name), k = norm(name); if (!k) continue;
  if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ ...c, name });
}
const hand = new Map(); for (const [g, list] of Object.entries(GENRE)) for (const n of list.split("|")) if (!hand.has(norm(n))) hand.set(norm(n), g);
const rank = new Map(POPULAR.map((n, i) => [norm(n), i]));
const canon = new Map(POPULAR.map((n) => [norm(n), n]));
const PLAIN = /^((cdn|fastly|gcore|testingcf)\.jsdelivr\.net|raw\.githubusercontent\.com|gn-math\.dev)$/i;
const trust = (c) => { const h = host(c.url); return (/youtube\.com$/.test(h) ? -20 : 0) + (/jsdelivr/.test(h) ? 5 : /github\.io|githack/.test(h) ? 4 : h === "gn-math.dev" ? 2 : 3) + (/GN-Math/.test(c.source) && /jsdelivr/.test(h) ? 2 : 0); };
const HINT = { arcade: "Arcade", platformer: "Platformer", adventure: "RPG & story", simulation: "Simulation", puzzle: "Puzzle", sports: "Sports" };

// data/games-tested.json: what happened when the popular games were really run. good: url that worked, bad: urls that
// showed a decoy page, a site block or nothing at all, shot: a picture of the game in public/img/games.
// data/games-files.json (scripts/check-game-files.mjs): which files of each copy no longer exist. 2: it can't start without
// them, 1: something is missing that may matter, 0: complete.
let files = {}; try { files = JSON.parse(fs.readFileSync(path.join(root, "data", "games-files.json"), "utf8")).pages; } catch {}
const CORE = /\/html5game\/|\/Build\/|UnityLoader|c[23]runtime|playcanvas|createjs|phaser|bundle|webgl|\.framework|\/(?:game|main|app|index|engine|runtime)(?:[.-][\w.-]+)?\.js(?:\?|$)/i, SIDE = /jsdelivr\.net\/(?!gh\/|npm\/)|\/js\/(?:main|all)\.js|cloak|loader-ui|sitelock|sdk|embed\.html|playsaurus\.com\/300|AppCacheUninstaller|\/ads?[./_-]|geoblocker|clicky|metarouter/i;
const lack = (u) => { const f = files[u]; if (!f) return 0; if (f.page) return 2; let worst = 0; for (const [why, x] of f.gone || []) { if (SIDE.test(x) || /^https?:\/\/[^/]+\/?$/.test(x)) continue; worst = Math.max(worst, why === "page" || why === "script" ? (why === "script" && !CORE.test(x) ? 1 : 2) : 2); } return worst; };
let covers = {}; try { covers = JSON.parse(fs.readFileSync(path.join(root, "data", "games-covers.json"), "utf8")); } catch {} // small local copies of covers
let tested = {}; try { tested = JSON.parse(fs.readFileSync(path.join(root, "data", "games-tested.json"), "utf8")); } catch {}
const badCopy = new Set(Object.values(tested).flatMap((t) => t.bad || [])), goodCopy = new Set(Object.values(tested).map((t) => t.good).filter(Boolean));
// Pictures of the game itself that look good across a whole screen, chosen by eye. The others show a menu or a loading bar.
const WIDE_ART = new Set(["gn-math_55","gn-math_116","gn-math_242","gn-math_23","halo-10644","gn-math_212","gn-math_10","gn-math_239","gn-math_7","gn-math_345","gn-math_89","gn-math_138","gn-math_521","gn-math_520","gn-math_244","gn-math_221","halo-10480","gn-math_88","gn-math_341","gn-math_75","halo-24305","halo-23908","gn-math_19","gn-math_551","gn-math_287","gn-math_329","gn-math_331","halo-24971"]);
const out = [], dropped = [], missing = [], count = {};
for (const [k, copies] of groups) {
  for (let i = copies.length - 1; i >= 0; i--) if (FLAGGED.test(host(copies[i].url))) copies.splice(i, 1); if (!copies.length) continue;
  const cloud = copies.every((c) => /raccoongame/.test(c.url)); // a streaming site that needs its own account
  // files on plain-text hosts only run when they are .html pages; anything else would show its source
  const live = copies.filter((c) => cloud || [200, 429].includes(status("pages", c.url)) && !badCopy.has(c.url) && !(PLAIN.test(host(c.url)) && !/\.html?$/i.test(new URL(c.url).pathname))).sort((a, b) => goodCopy.has(b.url) - goodCopy.has(a.url) || lack(a.url) - lack(b.url) || trust(b) - trust(a));
  if (live.length && !goodCopy.has(live[0].url) && live.every((c) => lack(c.url) === 2)) { missing.push(copies[0].name); continue; }
  for (let i = live.length - 1; i > 0; i--) if (lack(live[i].url) === 2) live.splice(i, 1); // no use as a backup
  if (!live.length) { dropped.push(copies[0].name); continue; }
  const names = new Map(); for (const c of copies) names.set(c.name, (names.get(c.name) || 0) + 1);
  if (/Tunning Steel|Cor Che Dsi|Vol Ve DS/i.test(copies[0].name)) { dropped.push(copies[0].name); continue; } // unreadable leftovers
  const name = tidy(NAMES[k] || canon.get(k) || [...names].sort((a, b) => ugly(a[0]) - ugly(b[0]) || b[1] - a[1])[0][0]).replace(/\s{2,}/g, " ").replace(/to Wer Defense/, "Tower Defense").replace(/Black 2html$/, "Black 2");
  const pics = [...new Set(copies.map((c) => c.image).filter((u) => u && [200, 429].includes(status("images", u))))].sort((a, b) => /jsdelivr/.test(b) - /jsdelivr/.test(a) || /githubusercontent/.test(b) - /githubusercontent/.test(a));
  const main = live[0], alts = [], used = new Set([main.url]);
  for (const c of [...live].sort((a, b) => (repo(a.url) === repo(main.url)) - (repo(b.url) === repo(main.url)))) if (!used.has(c.url) && alts.length < 4) { used.add(c.url); alts.push(c.url); }
  const genre = hand.get(k) || hand.get(norm(name)) || RULES.find(([, r]) => r.test(name))?.[0] || HINT[copies.map((c) => c.hint.toLowerCase()).find((h) => HINT[h])] || "";
  const spread = new Set(copies.map((c) => repo(c.url))).size, r = rank.get(k) ?? rank.get(norm(name));
  const g = { id: main.id, name, url: main.url, genre, pop: r !== undefined ? 1000 - r : Math.min(60, spread * 12) + (pics.length ? 6 : 0) + (genre ? 4 : 0) };
  const test = tested[norm(name)]; if (test?.shot && fs.existsSync(path.join(root, "public/img/games", test.shot + ".webp"))) { g.shot = test.shot; if (WIDE_ART.has(test.shot)) g.art = 1; } if (test?.good && test.good === main.url && test.shot) g.ok = 1; if (test && !test.good) g.pop = Math.min(g.pop, 40); // popular, but no copy of it ran
  if (pics.length) g.image = pics[0]; const own = copies.find((c) => covers[c.id]); if (own) g.image = `/img/games/${covers[own.id]}.webp`; if (alts.length) g.alts = alts;
  const aka = copies.filter((c) => c.id !== main.id && (c.image || !c.id.startsWith("halo-"))).map((c) => c.id); if (aka.length) g.aka = aka;
  if (PLAIN.test(host(main.url)) && /\.html?([?#]|$)/i.test(new URL(main.url).pathname)) g.fetchGame = true;
  if (cloud) g.cloud = 1; if (CONSOLE.test(name)) g.console = 1; if (TWO.test(name)) g.two = 1; if (QUIET.test(name)) g.quiet = 1;
  count[cloud ? "(cloud)" : genre || "(none)"] = (count[cloud ? "(cloud)" : genre || "(none)"] || 0) + 1; out.push(g);
}
out.sort((a, b) => b.pop - a.pop || a.name.localeCompare(b.name));
fs.writeFileSync(path.join(root, "data", "games.json"), JSON.stringify({ built: new Date().toISOString().slice(0, 10), checked: health.checked, games: out }));
console.log(`${out.length} games, ${dropped.length} titles left out because no copy answers, ${missing.length} because files they need are gone, ${out.filter((g) => g.alts).length} with a backup copy, ${out.filter((g) => g.image).length} with a cover`);
console.log(JSON.stringify(Object.entries(count).sort((a, b) => b[1] - a[1])));
if (process.argv.includes("--list")) { console.log("MISSING POPULAR:", POPULAR.filter((n) => !out.some((g) => g.pop > 700 && norm(g.name) === norm(n)) && !groups.has(norm(n)) ).join("|")); console.log("DEAD POPULAR:", dropped.filter((n) => rank.has(norm(n))).join("|")); console.log("NO GENRE:", out.filter((g) => !g.genre && !g.cloud).slice(0, 420).map((g) => g.name).join("|")); }
