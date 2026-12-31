// Checks every game without playing it: reads its page, finds the files it can't start without (engine, data, scripts,
// inner page) and asks whether each one still exists. A few KB per game instead of the whole game.
//   node scripts/check-game-files.mjs [--only <text in url>] [--again]      writes data/games-files.json
//   --again asks only about the pages that had something missing last time
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "../lib/tune.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), out = path.join(root, "data", "games-files.json");
const again = process.argv.includes("--again"), before = again ? JSON.parse(fs.readFileSync(out, "utf8")).pages : {}, only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : "";
const games = JSON.parse(fs.readFileSync(path.join(root, "data", "games.json"), "utf8")).games.filter((g) => !g.cloud);
const pages = [...new Set(games.flatMap((g) => [g.url, ...(g.alts || [])]))].filter((u) => /^https:/.test(u) && !/youtube\.com|htmlgames\.com/.test(u) && u.includes(only) && (!again || !before[u] || before[u].page || before[u].gone?.length));

const IGNORE = /googletagmanager|google-analytics|googlesyndication|doubleclick|adservice|imasdk|gstatic|google\.com\/jsapi|fonts\.google|facebook|cloudflareinsights|histats|statcounter|adinplay|wgplayer|poki-sdk|gamedistribution\.com\/main|gamemonetize\.com\/sdk|crazygames.*sdk|cloak|\/ads?[./_-]|analytics|\/cdn-cgi\/|discord|jquery\.com|recaptcha|sentry/i;
const GH = /^https:\/\/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+?)(?:@([^/]+))?\/([^?#]+)/;
// The file on GitHub itself: jsDelivr refuses big files and githack refuses questions that come too fast, although both have them.
const HACK = /^https:\/\/(?:raw|rawcdn)\.githack\.com\/([^?#]+)/;
const raw = (u) => { const m = GH.exec(u), h = HACK.exec(u); return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3] || "HEAD"}/${m[4]}` : h ? "https://raw.githubusercontent.com/" + h[1] : null; };
const LIMIT = { "cdn.jsdelivr.net": 40, "raw.githubusercontent.com": 12 }, busy = new Map();
async function slot(host, job) { const h = busy.get(host) || busy.set(host, { n: 0, wait: [] }).get(host); if (h.n >= (LIMIT[host] || 6)) await new Promise((r) => h.wait.push(r)); h.n++; try { return await job(); } finally { h.n--; h.wait.shift()?.(); } }
async function ask(url, body) { // status, and the page's text when `body`
  for (let turn = 0; ; turn++) {
    const r = await slot(new URL(url).hostname, async () => { try { const x = await fetch(url, { method: body ? "GET" : "HEAD", redirect: "follow", signal: AbortSignal.timeout(body ? 20000 : 9000), headers: { "user-agent": "Mozilla/5.0 (compatible; MathhacksGameLoader/2)" } }); if (!body || !x.ok) { x.body?.cancel().catch(() => {}); return [x.status, ""]; } let t = ""; const d = new TextDecoder(); for await (const c of x.body) { t += d.decode(c, { stream: true }); if (t.length > 600000) break; } return [200, t, x.url]; } catch { return [0, ""]; } });
    if ((r[0] === 0 || r[0] === 429 || r[0] >= 500) && turn < 2) { await new Promise((z) => setTimeout(z, r[0] === 429 ? 5000 : 900)); continue; } return r;
  }
}
const seen = new Map(); // file address -> status, each asked once
const exists = (u) => { if (!seen.has(u)) seen.set(u, (async () => { let [s] = await ask(u); if ((s === 403 || s === 405 || s === 0) && raw(u)) [s] = await ask(raw(u)); else if (s === 405 || s === 501) s = 200; return s; })()); return seen.get(u); };

const attr = (t, re) => [...t.matchAll(re)].map((m) => m[1] ?? m[2] ?? m[3]);
function needs(html, at) {
  const t = html.replace(/<!--[\s\S]*?-->/g, ""), b = /<base\b[^>]*?href\s*=\s*["']?([^"'\s>]+)/i.exec(t); let base = at; try { if (b) base = new URL(b[1], at).href; } catch {}
  const list = []; const add = (u, why) => { if (!u || /^(data|blob|javascript|about):|^#|[<>${}\\"]|\s\+\s|'\)|^%22|^&quot;/i.test(u)) return; try { const x = new URL(u.replace(/&amp;/g, "&").trim(), base); if (/^https?:$/.test(x.protocol) && !IGNORE.test(x.href)) list.push([x.href.replace(/^http:/, "https:").split("#")[0], why]); } catch {} };
  for (const u of attr(t, /<script\b[^>]*?\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) add(u, "script");
  for (const u of attr(t, /<i?frame\b[^>]*?\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) add(u, "page");
  for (const u of attr(t, /EJS_gameUrl\s*=\s*(?:"([^"]+)"|'([^']+)')/g)) add(u, "game"); for (const u of attr(t, /EJS_pathtodata\s*=\s*(?:"([^"]+)"|'([^']+)')/g)) add(u.replace(/\/?$/, "/") + "loader.js", "emulator");
  const dir = /buildUrl\s*=\s*["']([^"']+)["']/.exec(t)?.[1]; if (dir) for (const u of attr(t, /buildUrl\s*\+\s*(?:"([^"]+)"|'([^']+)')/g)) add(dir.replace(/\/$/, "") + u, "unity");
  for (const u of attr(t, /UnityLoader\.instantiate\([^,]+,\s*(?:"([^"]+)"|'([^']+)')/g)) add(u, "unity"); for (const u of attr(t, /(?:swf|movie|\.load\(|url)["']?\s*[:=(]?\s*(?:"([^"]+\.swf)"|'([^']+\.swf)')/gi)) add(u, "flash");
  // Big files are often stored in pieces (game.data.part1 ...) and joined by a script on the page: the whole file isn't there, and needn't be.
  const pieces = /\.part\s*["'`$\d]|\.part\$\{|mergeFiles|fetchParts|mergeParts|getParts|part_?(?:count|num)/i.test(t); if (pieces) for (let i = list.length - 1; i >= 0; i--) if (list[i][1] === "unity") list.splice(i, 1);
  const uniq = new Map(); for (const [u, w] of list) if (!uniq.has(u)) uniq.set(u, w); return [...uniq].slice(0, 40);
}
async function check(url, depth = 0) {
  let [s, t, at] = await ask(url, true); if (s === 403 && raw(url)) { [s, t] = await ask(raw(url), true); at = url; } if (s !== 200) return { s, page: 1 }; if (t.trim().length < 40) return { s: 204, page: 1 };
  if (/<title>\s*(404|403|not found|page not found|site not found|account suspended|just a moment|access denied|forbidden)|there isn't a github pages site here|Couldn't find the requested/i.test(t)) return { s: 410, page: 1 };
  const list = needs(t, at || url), gone = [], inner = list.filter(([, w]) => w === "page"); const st = await Promise.all(list.filter(([, w]) => w !== "page").map(async ([u, w]) => [u, w, await exists(u)])); for (const [u, w, x] of st) if (x === 404 || x === 410 || x === 403 || x === 451) gone.push([w, u, x]);
  if (depth < 2) for (const [u] of inner.slice(0, 2)) { const r = await check(u, depth + 1); if (r.page) gone.push(["page", u, r.s]); else gone.push(...r.gone); }
  return { s: 200, n: list.length, gone, big: t.length > 500000 ? 1 : 0 };
}
const res = {}, queue = [...pages], t0 = Date.now(); let done = 0; const tick = setInterval(() => console.log(`${done}/${pages.length} ${((Date.now() - t0) / 1000) | 0}s, ${seen.size} files asked`), 20000);
await Promise.all(Array.from({ length: 70 }, async () => { while (queue.length) { const u = queue.shift(); res[u] = await check(u).catch((e) => ({ s: 0, page: 1, e: String(e).slice(0, 80) })); done++; } }));
clearInterval(tick); const old = (() => { try { return JSON.parse(fs.readFileSync(out, "utf8")).pages; } catch { return {}; } })(); fs.writeFileSync(out, JSON.stringify({ checked: new Date().toISOString().slice(0, 10), pages: only || again ? { ...old, ...res } : res }));
const v = Object.values(res); console.log(`${v.length} pages in ${((Date.now() - t0) / 1000) | 0}s: ${v.filter((x) => x.page).length} pages gone, ${v.filter((x) => x.gone?.length).length} missing files, ${v.filter((x) => !x.page && !x.gone?.length).length} complete`); process.exit();
