// Link Gen: more addresses for THIS site (public/links.html, after Achroma's). All of them lead to this server's own number.
//   sslip, nip   a name with the number in it, made up right here, so it points straight at this server. One of each is kept
//                ready. These can also be made to stop after 24 hours
//   freedns      a name from freedns.afraid.org: one the owner pointed at this server (LINKS_NAMES), or a new one from Linklet
//   envpm        a name on env.pm, which Linklet points at this server's number
//   surge, cloudflare, firebase, cdn (and Linklet's FreeDNS names)   hold the whole site in one file (lib/single.js), and
//                that file knows no other server than this one. cdn is Linklet's own
//
//   LINKLET_API_KEY    the key for Linklet's links. Only this server sees it; set it with  bash deploy/keys.sh
//   LINKS_IP           this server's public IPv4 address (default: what AWS says it is, or the number in SITE_NAME)
//   LINKS_NAMES        more names of this site, with commas between them. The one-file version tries them too
//   LINKS_PER_DAY      how many of Linklet's links all visitors together may make in a day (default 60)
//   LINKLET_PER_MIN    how many requests a minute the key allows (default 7, the Basic plan)
//
// A visitor only picks the kinds and how many. What a link shows is always this site, and nobody can upload anything: a public
// page that publishes strangers' files under this key would be used for scams within days.
import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { retryAfter } from "./jsonai.js";
import { MARK, singleFile } from "./single.js";

const env = (k) => (process.env[k] || "").trim(), num = (k, d) => (Number(env(k)) > 0 ? Number(env(k)) : d), base = () => (env("LINKLET_BASE_URL") || "https://api.linklet.workers.dev/v1").replace(/\/+$/, "");
const HOSTED = ["freedns", "surge", "cloudflare", "firebase", "cdn"], HERE = { sslip: "sslip.io", nip: "nip.io" }, KINDS = [...HOSTED, "envpm", ...Object.keys(HERE)], LABEL = { freedns: "FreeDNS", surge: "Surge", cloudflare: "Cloudflare", firebase: "Firebase", cdn: "Linklet CDN", envpm: "env.pm", ...HERE }, NEW_NAMES = 8; // a day, of each
const shuffle = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }, list = (l, and = "and") => (l.length > 1 ? l.slice(0, -1).join(", ") + " " + and + " " + l.at(-1) : l[0] || "");
const NAME = /^(?=.{4,200}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
export const publicIp = (s) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s || "")); if (!m) return ""; const [a, b, c, d] = m.slice(1).map(Number); if ([a, b, c, d].some((x) => x > 255) || a === 0 || a === 10 || a === 127 || a >= 224 || (a === 172 && b > 15 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b > 63 && b < 128)) return ""; return [a, b, c, d].join("."); };
// Every link leads to this server's number in the cloud. On AWS the server asks AWS for it, so links follow when it changes.
let cloud = ""; export async function askAws(reach = fetch) {
  const at = "http://169.254.169.254/latest/", go = (path, headers, method = "GET") => reach(at + path, { method, headers, signal: AbortSignal.timeout(2000) });
  try { const pass = await go("api/token", { "x-aws-ec2-metadata-token-ttl-seconds": "60" }, "PUT"); if (pass.ok) { const a = await go("meta-data/public-ipv4", { "x-aws-ec2-metadata-token": await pass.text() }); if (a.ok) cloud = publicIp((await a.text()).trim()) || cloud; } } catch {} return cloud;
}
export const siteIp = () => publicIp(env("LINKS_IP")) || cloud || publicIp((/(\d{1,3}(?:[.-]\d{1,3}){3})(?=\.(?:sslip|nip)\.io$|$)/.exec(env("SITE_NAME")) || [])[1]?.replaceAll("-", "."));
// Where the one-file version looks for this site. Only the owner's own settings count: a name from a visitor could lead somewhere else tomorrow.
export function homes() { const ip = siteIp(), names = [...env("LINKS_NAMES").split(","), env("SITE_NAME")].map((n) => n.trim().toLowerCase()).filter((n) => NAME.test(n)); return [...new Set([...names, ...(ip ? [ip.replaceAll(".", "-") + ".sslip.io", ip, ip + ".nip.io"] : [])])].map((n) => "https://" + n); }

const LIKE = "amber brave bright calm clever coral cosy early fair gentle golden happy hazel ivory jolly kind light lucky mellow merry misty noble olive plain proud quick quiet rapid royal sandy silver smooth snowy solar steady sunny swift tidy vivid warm".split(" "), THING = "acorn badger beacon birch breeze brook canyon cedar comet cove dune falcon fern finch forest garden harbor heron island lagoon lantern maple marble meadow meteor orchard otter pebble pine planet prairie puffin ridge river robin summit thicket valley willow wren".split(" ");
const pick = (l) => (l.length ? l[crypto.randomInt(l.length)] : undefined);

// The addresses in Linklet's answer, those written out in full first.
export function linksIn(results) {
  const full = [], bare = [], own = new URL(base()).hostname, look = (v, key, deep) => {
    if (typeof v === "string") { const m = /^(https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[\w.~%!$&'()*+,;=:@/-]*(?:\?[\w.~%!$&'()*+,;=:@/?-]*)?)?$/i.exec(v.trim()), host = m?.[2].toLowerCase(); if (!m || !NAME.test(host) || (host === own && /^\/(v1\/|$)/.test(m[3] || "/")) || host === "freedns.afraid.org") return; if (m[1]) full.push(m[1].toLowerCase() + host + (m[3] || "/")); else if ((!key || /^(url|link|href|name|domain|host|hostname|subdomain|address|fqdn)$/i.test(key)) && !/\.(svg|html?|zip)$/.test(host)) bare.push("https://" + host + (m[3] || "/")); }
    else if (v && typeof v === "object" && deep < 5) for (const [k, x] of Object.entries(v)) look(x, Array.isArray(v) ? key : k, deep + 1);
  };
  look(results, "", 0); return [...new Set([...full, ...bare])];
}

// Where does a name lead? Asked at the name's own servers, because an ordinary lookup that comes too early is remembered
// everywhere as "no such name" (for an hour, with FreeDNS's names). [] means there is no such name yet.
export async function named(host, d = dns) {
  const part = host.split("."); for (let i = 1; i < part.length - 1; i++) {
    const servers = await d.resolveNs(part.slice(i).join(".")).catch(() => []); if (!servers.length) continue;
    for (const s of servers.slice(0, 3)) {
      const ip = publicIp((await d.resolve4(s).catch(() => []))[0]); if (!ip) continue; const ask = new d.Resolver({ timeout: 3000, tries: 1 }); ask.setServers([ip]);
      try { const a = await ask.resolve4(host); if (a.length) return a; } catch (e) { if (e.code === "ENOTFOUND") return []; if (e.code !== "ENODATA") continue; } // no answer: the next server
      if (!(await ask.resolveCname(host).catch(() => [])).length) return []; break; // it only points to another name, so it exists, and the ordinary way is safe
    }
    break;
  }
  return d.resolve4(host).catch(() => []);
}

// Would a browser run what this address sends? A host can send scripts along and still forbid them.
const runs = (csp) => { const d = Object.fromEntries(String(csp || "").split(";").map((x) => x.trim().split(/\s+/)).filter((x) => x[0]).map(([k, ...v]) => [k.toLowerCase(), v.join(" ")])), s = d["script-src-elem"] ?? d["script-src"] ?? d["default-src"], c = d["connect-src"] ?? d["default-src"]; return (d.sandbox === undefined || /allow-scripts/.test(d.sandbox)) && (s === undefined || /'unsafe-inline'/.test(s)) && (c === undefined || /(^|\s)(\*|https:)(\s|$)/.test(c)); };
const start = async (r, most = 200000) => { let t = ""; const d = new TextDecoder(); for await (const c of r.body) { t += d.decode(c, { stream: true }); if (t.length > most) break; } return t; };
// Does this address show exactly the file that was sent for it? Follows a few redirects, never into a private network.
// "shy": it does, but not as a picture on another page, so public/js/links.js can't see it from a browser.
export async function shows(url, parts, { where = named, reach = fetch } = {}) {
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url), to = /^https?:$/.test(u.protocol) && !u.port && NAME.test(u.hostname) ? await where(u.hostname) : []; if (!to.length || !to.every(publicIp)) return false;
    const r = await reach(u.href, { redirect: "manual", headers: { accept: "text/html,image/svg+xml,*/*;q=0.8" }, signal: AbortSignal.timeout(12000) }).catch(() => null); if (!r) return false; const h = (k) => r.headers.get(k) || "";
    if (r.status >= 300 && r.status < 400 && h("location")) { await r.body?.cancel().catch(() => {}); url = new URL(h("location"), u).href; continue; }
    if (!r.ok || !/svg|html|xml/i.test(h("content-type")) || /^\s*attachment/i.test(h("content-disposition")) || !runs(h("content-security-policy"))) { await r.body?.cancel().catch(() => {}); return false; }
    const t = await start(r).catch(() => ""); return parts.every((p) => t.includes(p)) && (/image\/svg\+xml/i.test(h("content-type")) && !/same-/i.test(h("cross-origin-resource-policy")) ? true : "shy");
  }
  return false;
}

/* ---------- 24-hour links ---------- */
// The name keeps pointing here for good, so this server itself stops answering to it. First in line for every request (server.js).
const ending = new Map(); // name -> when it ends
export function ended(req, res, next) {
  const at = ending.get(req.hostname); if (!at || Date.now() < at) return next();
  res.status(410).set({ "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" }).type("html").send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>This link has ended</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:6px;padding:24px;text-align:center;background:#08080a;color:#f5f5f7;font:15px/1.5 system-ui,sans-serif}b{font-size:20px}p{margin:0;color:#ffffff99}</style><b>This link has ended</b><p>It was made to work for 24 hours.</p></html>');
}

// The settings in the last argument are only changed by the tests (test/links.test.mjs).
export function mountLinks(app, express, { where = named, zone = (d) => dns.resolveNs(d), reach = fetch, pace = 1, minute = 60000, aws = process.platform === "linux" ? askAws : null, file = path.join(process.env.CHAT_DATA_DIR || fileURLToPath(new URL("../chat-data", import.meta.url)), "links.json"), stock = true } = {}) {
  if (aws) { aws(); setInterval(aws, 36e5).unref(); }
  const key = () => env("LINKLET_API_KEY"), nap = (ms) => new Promise((r) => setTimeout(r, ms * pace).unref()), trust = () => env("LINKS_CHECK") === "0"; // the browser tests can't look at addresses on the internet
  const busy = (ms) => Object.assign(new Error("Linklet is busy"), { retry: ms }), soon = (ms) => (ms > 100000 ? Math.ceil(ms / 60000) + " minutes" : Math.max(1, Math.ceil(ms / 1000)) + " seconds"), tell = (t, why = t) => Object.assign(new Error(why), { tell: t });
  const made = new Map(), jobs = new Map(), hosted = { day: "", n: 0 }; let refused = 0; // made: visitor -> when; refused: until when Linklet isn't asked, because it turned the key down
  setInterval(() => { const old = Date.now() - 36e5; for (const [k, v] of made) if (!v.length || v.at(-1) < old) made.delete(k); for (const [k, j] of jobs) if (j.at < old) jobs.delete(k); }, 6e5).unref();

  /* ---------- names on sslip.io and nip.io ---------- */
  // What is written down: every name that worked once, whether somebody has it (g), and when it ends (e).
  const book = { day: "", made: {}, names: [] }; try { const b = JSON.parse(fs.readFileSync(file, "utf8")); if (Array.isArray(b.names)) Object.assign(book, { day: String(b.day), made: { ...b.made }, names: b.names.filter((n) => n && HERE[n.k] && NAME.test(n.h)) }); } catch {} for (const n of book.names) if (n.e) ending.set(n.h, n.e);
  const save = () => { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(book)); fs.renameSync(file + ".tmp", file); } catch (e) { console.error("[links] can't write down the names:", e.message); } };
  const tail = (k) => "." + siteIp().replaceAll(".", "-") + "." + HERE[k], resting = {}, naps = {};
  const alive = async (url, ms = 25000) => { const r = await reach(url + "healthz", { redirect: "manual", signal: AbortSignal.timeout(ms) }).catch(() => null); return !!r?.ok && (await start(r, 10).catch(() => "")) === "ok"; };
  const opens = async (url, waits) => { for (const ms of waits) { if (ms) await nap(ms); if (trust() || (await alive(url))) return true; } return false; };
  // A new one counts once it really opens; the first visit fetches its certificate. Those are limited, so there are only a few
  // new names a day, and a kind that gets none rests: ten minutes, then longer and longer.
  async function invent(k) {
    const today = new Date().toDateString(); if (book.day !== today) Object.assign(book, { day: today, made: {} }); if ((book.made[k] || 0) >= NEW_NAMES || resting[k] > Date.now()) return null; book.made[k] = (book.made[k] || 0) + 1;
    let h; do h = pick(LIKE) + "-" + pick(THING) + tail(k); while (book.names.some((n) => n.h === h)); if (!(await opens("https://" + h + "/", [0, 2500, 5000, 9000, 15000]))) { naps[k] = Math.min(6 * 36e5, (naps[k] || 3e5) * 2); resting[k] = Date.now() + naps[k]; console.error("[links]", h, "didn't open"); save(); return null; } naps[k] = 0;
    const n = { h, k }; book.names.push(n); save(); return n;
  }
  // One that is ready, or else a new one, or else one that somebody already has: it leads to the same place. Before anybody gets
  // one it is looked at again.
  async function take(k, temp, had) {
    const ok = (n) => n.k === k && !n.e && n.h.endsWith(tail(k)) && !had.has(n.h); const still = (o) => trust() || alive("https://" + o.h + "/", 8000);
    let n = book.names.find((x) => ok(x) && !x.g); if (n) { n.g = 1; had.add(n.h); if (!(await still(n))) n = null; } if (!n) { n = await invent(k); if (n) n.g = 1; }
    for (let i = 0; !n && !temp && i < 3; i++) { const o = pick(book.names.filter(ok)); if (!o) break; had.add(o.h); if (await still(o)) n = o; }
    if (!n) throw tell((book.made[k] || 0) < NEW_NAMES ? HERE[k] + " gives no new names right now. Try again later." : "Today's new names on " + HERE[k] + " are used up. Try again tomorrow" + (temp ? ", or turn off 24-hour links." : "."), "no name on " + HERE[k]); had.add(n.h); if (temp) { n.e = Date.now() + 864e5; ending.set(n.h, n.e); } save(); return { url: "https://" + n.h + "/", kind: k, ...(temp && { ends: n.e }) };
  }
  let filling = false; async function fill() { if (!stock || filling || !siteIp()) return; filling = true; try { for (const k of Object.keys(HERE)) if (!book.names.some((n) => n.k === k && !n.g && !n.e && n.h.endsWith(tail(k)))) await invent(k); } catch (e) { console.error("[links]", e.message); } filling = false; }
  if (stock) setTimeout(fill, 2e4 * pace).unref();
  // Names of the owner's own that lead here, like the ones made by hand at freedns.afraid.org.
  const owned = () => env("LINKS_NAMES").split(",").map((n) => n.trim().toLowerCase()).filter((n) => NAME.test(n));
  const atFreeDns = async (h) => { for (let p = h.split(".").slice(1); p.length > 1; p = p.slice(1)) { const ns = await zone(p.join(".")).catch(() => []); if (ns.length) return ns.some((n) => /(^|\.)afraid\.org\.?$/i.test(n)); } return false; };
  async function lend(had) { for (const h of shuffle(owned())) { if (had.has(h)) continue; had.add(h); if (!(await atFreeDns(h))) continue; if (trust() || ((await where(h)).includes(siteIp()) && (await alive("https://" + h + "/")))) return { url: "https://" + h + "/", kind: "freedns" }; } return null; }

  /* ---------- asking Linklet ---------- */
  // Every request waits for its turn, and after a "too many" nobody asks before the time it names. Whether looking at a job
  // counts too isn't written anywhere, so it does from the first time a look is turned away. A request's minute starts when
  // its answer is here: theirs started a little earlier.
  const sent = []; let rest = 0, strict = false;
  async function turn(look, until) {
    for (;;) { const now = Date.now(); while (sent.length && now - sent[0].at >= minute) sent.shift(); const pause = rest > now ? rest - now : (look && !strict) || sent.length < num("LINKLET_PER_MIN", 7) ? 0 : sent[0].at + minute - now; if (!pause) { const one = { at: now }; if (!look || strict) sent.push(one); return one; } if (now + pause > until) throw busy(pause); await new Promise((r) => setTimeout(r, Math.min(pause, 3000) + 5).unref()); }
  }
  async function call(to, body, until) {
    for (let no = 0; ; ) {
      const one = await turn(!body, until), r = await fetch(base() + to, { method: body ? "POST" : "GET", headers: { authorization: "Bearer " + key(), ...(body && { "content-type": "application/json" }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) }).finally(() => { one.at = Date.now(); });
      if (r.status === 429 || r.status === 503) { const said = r.headers.get("retry-after"), pause = said ? retryAfter(said) : 15000; await r.body?.cancel().catch(() => {}); rest = Math.max(rest, Date.now() + pause); if (!body) strict = true; if (++no > 3 || rest > until) throw busy(pause); continue; }
      const j = await r.json().catch(() => null); if (r.ok && j) return j; if (r.status === 401 || r.status === 403) { refused = Date.now() + 6e5; throw tell("Linklet turned the key down. The site's owner has to put in a new one.", "Linklet answered " + r.status); } throw new Error("Linklet answered " + r.status + " " + JSON.stringify(j?.error ?? j ?? "").slice(0, 200));
    }
  }
  async function order(k, had, until) {
    const today = new Date().toDateString(); if (hosted.day !== today) Object.assign(hosted, { day: today, n: 0 }); if (hosted.n >= num("LINKS_PER_DAY", 60)) throw tell("Today's " + list(HOSTED.map((x) => LABEL[x])) + " links are used up. " + list(Object.values(HERE), "and") + " still work."); hosted.n++; let j; const at = homes();
    try {
      j = await call("/generate", k === "envpm" ? { provider: k, ip: siteIp(), amount: 1 } : { provider: k, fileName: "math-hacks.svg", contentType: "image/svg+xml", contentBase64: Buffer.from(singleFile(at)).toString("base64"), amount: 1 }, until); const over = () => /^(complete|completed|failed)$/.test(j.status || ""), id = String(j.id || j.jobId || ""); if (!over() && !/^[\w-]{4,80}$/.test(id)) throw new Error("no job in the answer: " + JSON.stringify(j).slice(0, 200));
      for (let n = 0; !over(); n++) { if (Date.now() > until) throw tell("Linklet is taking too long. Try again later."); await nap(Math.min(10000, 2500 + n * 1500)); j = await call("/generate/" + encodeURIComponent(id), null, until); }
    } catch (e) { hosted.n--; throw e; }
    const url = linksIn(j.results).find((u) => !had.has(u)); if (!url) throw new Error((j.status === "failed" ? "Linklet couldn't make it: " : "no link in the answer: ") + JSON.stringify(j).slice(0, 300)); had.add(url);
    const u = new URL(url), host = u.hostname, waits = [0, 3000, 6000, 10000, 15000, 25000, 30000], parts = [MARK, JSON.stringify(at)]; if (trust()) return { url, kind: k };
    for (let i = 0; i < 12 && !(await where(host)).length; i++) await nap(4000); // from now on it's safe to look the name up
    if (k === "envpm") { if ((await where(host)).includes(siteIp()) && (await opens("https://" + host + "/", waits))) return { url: "https://" + host + "/", kind: k }; }
    else for (const [i, ms] of waits.entries()) { if (ms) await nap(ms); for (const way of ["https://", "http://"]) { const at2 = way + host + u.pathname + u.search; if ((way === "https://" || i > 3 || u.protocol === "http:") && (await shows(at2, parts, { where, reach }))) return { url: at2, kind: k }; } } // its certificate may still be on the way
    throw tell(host + " isn't open yet. Try it in a few minutes.");
  }

  /* ---------- making them ---------- */
  const able = (temp) => { const ip = siteIp(), ask = key() && refused < Date.now() && homes().length; return KINDS.filter((k) => (HERE[k] ? ip : !temp && ((k === "freedns" && ip && owned().length) || (ask && (k !== "envpm" || ip))))); };
  async function run(job) {
    const can = able(job.temp), some = job.kinds.filter((k) => can.includes(k)), any = !some.length, from = shuffle(any ? can : some), had = new Set(), until = Date.now() + 3e5;
    await Promise.all(Array.from({ length: job.want }, async (_, i) => {
      const first = from[i % from.length], then = shuffle(any ? Object.keys(HERE) : some).filter((k) => k !== first); // the type is up to us: whichever works
      for (const k of [first, ...then]) try { const l = HERE[k] ? await take(k, job.temp, had) : (k === "freedns" && (await lend(had))) || (key() ? await order(k, had, until) : null); if (!l) throw tell("There are no more FreeDNS names to give out. Pick another type."); job.links.push(l); return; }
      catch (e) { console.error("[links]", LABEL[k] + ":", e.message); job.wrong.push(e.tell || (e.retry ? "Linklet is busy. Try again in " + soon(e.retry) + "." : LABEL[k] + " didn't work this time. Try again, or pick another type.")); }
    }));
  }

  /* ---------- for the page ---------- */
  const json = express.json({ limit: "1kb" }), no = (res, code, error, retry) => { if (retry) res.set("Retry-After", String(Math.ceil(retry / 1000))); res.status(code).json({ error }); };
  const left = (req, n, most, what) => { const k = what + req.ip, mine = made.get(k) || []; while (mine.length && mine[0] <= Date.now() - 36e5) mine.shift(); if (mine.length + n > most) return { wait: (mine[0] || Date.now()) + 36e5 - Date.now(), had: mine.length }; for (let i = 0; i < n; i++) mine.push(Date.now()); made.set(k, mine); return { back: (m) => mine.splice(Math.max(0, mine.length - m), m) }; };
  app.get("/api/links", (req, res) => res.json({ ip: siteIp(), kinds: able(), day: Object.keys(HERE), why: !key() ? "needs a key" : refused > Date.now() ? "key refused" : "" }));
  app.post("/api/links", json, (req, res) => {
    const kinds = [...new Set(Array.isArray(req.body?.kinds) ? req.body.kinds : [])].filter((k) => KINDS.includes(k)), want = Math.min(5, Math.max(1, Math.floor(Number(req.body?.count)) || 1)), temp = req.body?.day === true;
    if (!able(temp).length) return no(res, 503, "This copy of the site runs at home, so it has no public address to link to."); if (!temp && kinds.length && !kinds.some((k) => able().includes(k))) return no(res, 503, list(kinds.map((k) => LABEL[k])) + (kinds.length > 1 ? " need" : " needs") + " a Linklet key, and this server doesn't have a working one.");
    const mine = left(req, want, 30, "make "); if (!mine.back) return no(res, 429, `You can make 30 links an hour, and you made ${mine.had}. Try again in ${soon(mine.wait)}.`, mine.wait);
    const job = { id: crypto.randomUUID(), kinds, temp, want, links: [], wrong: [], done: false, at: Date.now(), took: 0 }; jobs.set(job.id, job); res.status(202).json({ job: job.id });
    run(job).catch((e) => { console.error("[links]", e.message); }).finally(() => { mine.back(Math.max(0, want - job.links.length)); job.took = Date.now() - job.at; job.done = true; fill(); });
  });
  app.get("/api/links/job/:id", (req, res) => { const j = jobs.get(req.params.id); if (!j) return no(res, 404, "That job is gone."); const short = j.done && j.links.length < j.want; res.json({ done: j.done, want: j.want, links: j.links, instant: j.done && j.links.length > 0 && j.took < 1000, errors: short ? [...new Set(j.wrong.length ? j.wrong : ["No link came back. Try again."])] : [] }); });
  // A name somebody pointed at this server themselves, like one from freedns.afraid.org. The first visit fetches its
  // certificate. deploy/keys.sh asks this before it writes a name of the owner's down.
  app.post("/api/links/mine", json, async (req, res) => {
    const name = String(req.body?.name || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, ""), ip = siteIp(); if (!ip) return no(res, 503, "This site doesn't have a public address yet."); if (!NAME.test(name)) return no(res, 400, "That doesn't look like a name. It should look like yourname.mooo.com.");
    const mine = left(req, 1, 20, "mine "); if (!mine.back) return no(res, 429, `That's a lot of tries. Wait ${soon(mine.wait)}.`, mine.wait);
    try { const to = await where(name); if (!to.length) return no(res, 404, name + " doesn't exist yet. Save it at FreeDNS first, then check again."); if (!to.includes(ip)) return no(res, 409, name + " leads to " + to[0] + ". Put " + ip + " in the Destination field at FreeDNS."); res.json({ url: "https://" + name + "/", works: await opens("https://" + name + "/", [0, 4000, 4000]) }); }
    catch (e) { console.error("[links] by hand:", e.message); no(res, 502, "The name couldn't be checked. Try again."); }
  });
}
