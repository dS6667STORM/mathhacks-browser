// Link Gen (lib/links.js), against a stand-in for Linklet and made-up name servers, so nothing leaves this computer.
//   node --test test/links.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import { services } from "./lib/keys.mjs";
import { askAws, publicIp, siteIp, homes, linksIn, named, shows, ended, mountLinks } from "../lib/links.js";
import { MARK, SIZE, singleFile } from "../lib/single.js";

const KEY = "test-key-0123456789", IP = "203.0.113.9", HOST = "198.51.100.7", wait = (ms) => new Promise((r) => setTimeout(r, ms)); let far;
const answer = (body, type = "image/svg+xml", more = {}, status = 200) => new Response(body, { status, headers: { "content-type": type, ...more } });
test.before(async () => { far = await services(); Object.assign(process.env, { LINKLET_API_KEY: KEY, LINKLET_BASE_URL: far.at, LINKS_IP: IP, SITE_NAME: "songs.example.com", LINKS_NAMES: "", LINKS_CHECK: "", LINKS_PER_DAY: "", LINKLET_PER_MIN: "" }); });
test.after(() => far.stop());

// A small server with only Link Gen on it. names: what the name servers say; reach: what the addresses show.
async function rig({ names = {}, reach, file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "links-")), "links.json"), ...opts } = {}) {
  const asked = [], app = express(); app.set("trust proxy", 1); app.use(ended);
  const where = async (h) => { asked.push(h); const v = names[h] ?? (far.files.has(h) ? [HOST] : far.points.has(h) ? [far.points.get(h)] : []); return typeof v === "function" ? v() : v; };
  const plain = async (u) => { const x = new URL(u); return far.files.has(x.hostname) && x.protocol === "https:" ? answer(far.files.get(x.hostname)) : x.pathname === "/healthz" ? answer("ok", "text/plain") : answer("no", "text/html", {}, 404); };
  mountLinks(app, express, { pace: .004, where, zone: async () => [], reach: reach || plain, aws: null, stock: false, file, ...opts }); app.get("/healthz", (q, r) => r.type("text").send("ok"));
  const s = http.createServer(app); await new Promise((r) => s.listen(0, "127.0.0.1", r)); const at = `http://127.0.0.1:${s.address().port}`;
  const get = async (p, h = {}) => { const r = await fetch(at + p, { headers: h }), t = await r.text(); let json; try { json = JSON.parse(t); } catch {} return { status: r.status, json, text: t }; };
  const post = async (p, b, h = {}) => { const r = await fetch(at + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b) }); return { status: r.status, retry: r.headers.get("retry-after"), json: await r.json() }; };
  const finish = async (id, ms = 15000) => { const t = Date.now(); for (;;) { const j = (await get("/api/links/job/" + id)).json; if (j.done) return j; if (Date.now() - t > ms) throw new Error("never done: " + JSON.stringify(j)); await wait(15); } };
  const order = async (b) => { const r = await post("/api/links", b); assert.equal(r.status, 202, JSON.stringify(r.json)); return finish(r.json.job); };
  return { get, post, finish, order, asked, file, stop: () => new Promise((r) => { s.closeAllConnections(); s.close(r); }) };
}
const posts = (from) => far.seen.slice(from).filter((x) => x.method === "POST"), HERE = /^https:\/\/[a-z]+-[a-z]+\.203-0-113-9\.(sslip|nip)\.io\/$/, ALL = ["freedns", "surge", "cloudflare", "firebase", "cdn", "envpm", "sslip", "nip"], text = (x) => Buffer.from(x.body.contentBase64, "base64").toString("utf8");

test("what goes to Linklet is this site's own file, whatever a visitor sends, and it knows only this server", async () => {
  const g = await rig(); try {
    assert.deepEqual((await g.get("/api/links")).json, { ip: IP, kinds: ALL, day: ["sslip", "nip"], why: "" }); const from = far.seen.length;
    const a = await g.post("/api/links", { kinds: ["freedns"], ip: "8.8.8.8", provider: "cdn", fileName: "evil.html", contentBase64: "PHNjcmlwdD4=", url: "https://evil.example" }, { "x-forwarded-host": "6.6.6.6" }); assert.equal(a.status, 202); const j = await g.finish(a.json.job);
    assert.equal(j.links.length, 1); assert.match(j.links[0].url, /^https:\/\/quiet-otter\d+\.freedns\.example\/$/); assert.deepEqual({ ...j, links: 0 }, { done: true, want: 1, links: 0, instant: j.instant, errors: [] }); assert.deepEqual(Object.keys(j.links[0]).sort(), ["kind", "url"]);
    const [sent] = posts(from); assert.equal(sent.auth, "Bearer " + KEY); assert.deepEqual(Object.keys(sent.body).sort(), ["amount", "contentBase64", "contentType", "fileName", "provider"]); assert.equal(sent.body.provider, "freedns"); assert.equal(sent.body.contentType, "image/svg+xml");
    const file = text(sent); assert.equal(file, singleFile(homes())); assert.ok(file.includes(MARK)); assert.deepEqual(homes(), ["https://songs.example.com", "https://203-0-113-9.sslip.io", "https://203.0.113.9", "https://203.0.113.9.nip.io"]); assert.doesNotMatch(file, /8\.8\.8\.8|6\.6\.6\.6|evil/); assert.match(file, new RegExp(`^<svg [^>]*width="${SIZE[0]}" height="${SIZE[1]}"`));
  } finally { await g.stop(); }
});

test("Linklet's other hosts get the same file, and env.pm gets this server's number", async () => {
  const g = await rig({ minute: 60 }); try {
    for (const k of ["surge", "cloudflare", "firebase", "cdn"]) { const from = far.seen.length, j = await g.order({ kinds: [k] }), [x] = posts(from); assert.equal(x.body.provider, k); assert.equal(text(x), singleFile(homes())); assert.equal(j.links[0].kind, k); if (k === "cdn") assert.match(j.links[0].url, /^https:\/\/quiet-otter\d+\.cdn\.example\/f\/links@1\/math-hacks\.svg\?v=1$/); }
    const from = far.seen.length, j = await g.order({ kinds: ["envpm"] }); assert.deepEqual(posts(from)[0].body, { provider: "envpm", ip: IP, amount: 1 }); assert.match(j.links[0].url, /^https:\/\/quiet-otter\d+\.envpm\.example\/$/);
  } finally { await g.stop(); }
  const lost = await rig({ names: new Proxy({}, { get: (t, h) => (typeof h === "string" && h.endsWith("envpm.example") ? ["192.0.2.7"] : undefined) }) }); try { const j = await lost.order({ kinds: ["envpm"] }); assert.equal(j.links.length, 0, "a name that leads somewhere else doesn't count"); assert.match(j.errors[0], /quiet-otter\d+\.envpm\.example isn't open yet/); } finally { await lost.stop(); }
});

test("any type: picked at random, and another one steps in when a host is down", async () => {
  const g = await rig({ minute: 60 }), got = new Set(); try { for (let i = 0; i < 5; i++) for (const l of (await g.order({ count: 5 })).links) got.add(l.kind); assert.ok(got.size >= 6, "only " + [...got]); } finally { await g.stop(); }
  const h = await rig(); far.state.odd = { status: "failed", results: [], failures: [{ reason: "no names left" }] }; try { const j = await h.order({ count: 5, kinds: "nonsense" }); assert.equal(j.links.length, 5); assert.deepEqual(j.errors, []); assert.ok(j.links.every((l) => HERE.test(l.url))); assert.equal(new Set(j.links.map((l) => l.url)).size, 5); } finally { far.state.odd = null; await h.stop(); }
});

test("chosen types: each in its turn, one that is down is replaced by another chosen one, never by something else", async () => {
  const g = await rig({ minute: 60 }); try {
    let j = await g.order({ kinds: ["surge", "sslip", "surge", "evil"], count: 4 }); assert.deepEqual(j.links.map((l) => l.kind).sort(), ["sslip", "sslip", "surge", "surge"]); far.state.down = "surge"; j = await g.order({ kinds: ["surge", "nip"], count: 2 }); assert.deepEqual(j.links.map((l) => l.kind), ["nip", "nip"]); assert.deepEqual(j.errors, []);
    j = await g.order({ kinds: ["surge"], count: 2 }); assert.equal(j.links.length, 0); assert.deepEqual(j.errors, ["Surge didn't work this time. Try again, or pick another type."]);
  } finally { far.state.down = ""; await g.stop(); }
});

test("a link counts only once it shows the file, on whichever kind of address really works", async () => {
  let n = 0; const g = await rig({ reach: async (u) => (++n > 6 && u.startsWith("http:") ? answer(far.files.get(new URL(u).hostname)) : answer("<h1>Nothing here yet</h1>", "text/html")) }); try { const j = await g.order({ kinds: ["freedns"] }); assert.match(j.links[0].url, /^http:/); assert.ok(n > 6); } finally { await g.stop(); }
  const never = await rig({ reach: async () => answer("<h1>Parked</h1>", "text/html") }); try { const j = await never.order({ kinds: ["freedns"] }); assert.equal(j.links.length, 0); assert.match(j.errors[0], /^quiet-otter\d+\.freedns\.example isn't open yet\. Try it in a few minutes\.$/); } finally { await never.stop(); }
  const late = await rig({ names: new Proxy({}, { get: (t, h) => (typeof h === "string" ? () => (late.asked.length > 8 ? [HOST] : []) : undefined) }), reach: async (u) => { assert.ok(late.asked.length > 8, "opened before its own servers knew the name"); return answer(far.files.get(new URL(u).hostname)); } }); try { assert.equal((await late.order({ kinds: ["freedns"] })).links.length, 1); } finally { await late.stop(); }
});

test("where a name leads is asked at its own servers", async () => {
  const no = (code) => Object.assign(new Error(code), { code }), asked = [], zone = { "here.mooo.com": [IP], "soon.mooo.com": no("ENOTFOUND"), "points.mooo.com": [], "empty.mooo.com": no("ENODATA"), "quiet.mooo.com": no("ETIMEOUT") };
  const api = (servers = ["ns1.afraid.example", "ns2.afraid.example"], at = HOST) => ({ resolveNs: async (d) => { if (d !== "mooo.com") throw no("ENODATA"); return servers; }, resolve4: async (h) => { asked.push("ordinary " + h); return h.startsWith("ns") ? [at] : h === "points.mooo.com" ? ["192.0.2.1"] : h === "quiet.mooo.com" ? ["192.0.2.2"] : Promise.reject(no("ENOTFOUND")); }, Resolver: class { setServers(l) { asked.push("server " + l); } async resolve4(h) { asked.push("direct " + h); if (zone[h] instanceof Error) throw zone[h]; return zone[h]; } async resolveCname(h) { return h === "points.mooo.com" ? ["elsewhere.example"] : Promise.reject(no("ENODATA")); } } });
  for (const [h, to, ordinary] of [["here.mooo.com", [IP], false], ["soon.mooo.com", [], false], ["empty.mooo.com", [], false], ["points.mooo.com", ["192.0.2.1"], true], ["quiet.mooo.com", ["192.0.2.2"], true]]) { asked.length = 0; assert.deepEqual(await named(h, api()), to, h); assert.equal(asked.includes("ordinary " + h), ordinary, h + ": " + asked); }
  asked.length = 0; assert.deepEqual(await named("here.mooo.com", api(["ns.bad.example"], "10.0.0.1")), []); assert.ok(!asked.some((x) => x.startsWith("server")), "never a server in a private network");
});

test("what counts as showing the file", async () => {
  const parts = [MARK, "xyz"], ok = MARK + " xyz", where = async (h) => ({ "a.example.org": [HOST], "b.example.org": ["198.51.100.8"], "in.example.org": ["10.0.0.5"] })[h] || [], go = (r, u = "https://a.example.org/") => shows(u, parts, { where, reach: async (x) => (typeof r === "function" ? r(x) : r) });
  assert.equal(await go(answer(ok)), true); assert.equal(await go(answer(ok, "text/html; charset=utf-8", { "content-security-policy": "script-src * 'unsafe-inline'; connect-src *" })), "shy", "a page, so no picture"); assert.equal(await go(answer(ok, "image/svg+xml", { "cross-origin-resource-policy": "same-origin" })), "shy");
  for (const [why, r] of [["another page", answer("hello")], ["plain text", answer(ok, "text/plain")], ["a download", answer(ok, "image/svg+xml", { "content-disposition": 'attachment; filename="x.svg"' })], ["scripts forbidden", answer(ok, "image/svg+xml", { "content-security-policy": "sandbox" })], ["no connections", answer(ok, "image/svg+xml", { "content-security-policy": "default-src 'self' 'unsafe-inline'" })], ["an error", answer(ok, "image/svg+xml", {}, 404)]]) assert.equal(await go(r), false, why);
  const moved = (to) => (x) => (x === "https://a.example.org/" ? answer("", "text/plain", { location: to }, 302) : answer(ok)); assert.equal(await go(moved("/math-hacks.svg")), true); assert.equal(await go(moved("https://b.example.org/f.svg")), true);
  for (const to of ["https://in.example.org/", "http://127.0.0.1/", "http://localhost/", "https://b.example.org:8443/", "file:///etc/passwd"]) assert.equal(await go(moved(to)), false, to);
  assert.equal(await go(answer(ok), "https://gone.example.org/"), false); assert.equal(await go((x) => answer("", "text/plain", { location: x + "x" }, 302)), false, "round and round");
});

test("five links: no faster than the key allows, and all of them come", async () => {
  process.env.LINKLET_PER_MIN = "2"; far.state.most = 2; const from = far.seen.length, g = await rig({ minute: 1050 });
  try { const t = Date.now(), j = await g.order({ kinds: ["freedns"], count: 99 }); assert.equal(j.want, 5); assert.equal(new Set(j.links.map((l) => l.url)).size, 5); assert.equal(posts(from).length, 5, "never turned away"); assert.ok(Date.now() - t > 2000); } finally { process.env.LINKLET_PER_MIN = ""; far.state.most = 0; await g.stop(); }
});

test("429 and 503: waits as long as it is told, and says so when that is too long", async () => {
  const g = await rig(); try {
    Object.assign(far.state, { busy: 1, code: 429, after: "1" }); let t = Date.now(), j = await g.order({ kinds: ["freedns"] }); assert.equal(j.links.length, 1); assert.ok(Date.now() - t >= 990);
    Object.assign(far.state, { busy: 1, code: 503, after: "3600" }); const from = far.seen.length; t = Date.now(); j = await g.order({ kinds: ["freedns"] }); assert.equal(j.links.length, 0); assert.match(j.errors[0], /Linklet is busy\. Try again in 60 minutes\./); assert.equal(far.seen.length - from, 1, "asked once"); assert.ok(Date.now() - t < 900);
    j = await g.order({ kinds: ["freedns"], count: 3 }); assert.match(j.errors[0], /Try again in (59|60) minutes/); assert.equal(j.errors.length, 1); assert.equal(far.seen.length - from, 1, "and nobody asks again before that");
  } finally { far.state.busy = 0; await g.stop(); }
});

test("when Linklet can't: a failure, an answer without a link, a wrong key, no key", async () => {
  const g = await rig(); try {
    far.state.odd = { status: "failed", results: [], failures: [{ reason: "no names left" }] }; let j = await g.order({ kinds: ["freedns"] }); assert.deepEqual(j.errors, ["FreeDNS didn't work this time. Try again, or pick another type."]); far.state.odd = { status: "complete", results: [{ fileName: "math-hacks.svg", note: "see https://api.example" }] }; j = await g.order({ kinds: ["cdn"] }); assert.equal(j.links.length, 0); far.state.odd = null;
    process.env.LINKLET_API_KEY = "wrong-key-0123456789"; const from = far.seen.length; j = await g.order({ kinds: ["freedns"] }); assert.match(j.errors[0], /turned the key down/); assert.deepEqual((await g.get("/api/links")).json, { ip: IP, kinds: ["sslip", "nip"], day: ["sslip", "nip"], why: "key refused" }); assert.equal((await g.order({})).links.length, 1, "the others still work"); assert.equal(posts(from).length, 1, "and the wrong key isn't tried again and again");
  } finally { process.env.LINKLET_API_KEY = KEY; far.state.odd = null; await g.stop(); }
  process.env.LINKLET_API_KEY = ""; const h = await rig(); try { assert.deepEqual((await h.get("/api/links")).json, { ip: IP, kinds: ["sslip", "nip"], day: ["sslip", "nip"], why: "needs a key" }); const no = await h.post("/api/links", { kinds: ["freedns", "surge"] }); assert.equal(no.status, 503); assert.equal(no.json.error, "FreeDNS and Surge need a Linklet key, and this server doesn't have a working one."); assert.equal((await h.get("/api/links/job/nope")).status, 404); } finally { process.env.LINKLET_API_KEY = KEY; await h.stop(); }
  const own = await rig(); try { Object.assign(process.env, { LINKS_IP: "", SITE_NAME: "", LINKS_NAMES: "" }); assert.deepEqual((await own.get("/api/links")).json.kinds, []); const r = await own.post("/api/links", {}); assert.equal(r.status, 503); assert.match(r.json.error, /runs at home/); } finally { Object.assign(process.env, { LINKS_IP: IP, SITE_NAME: "songs.example.com" }); await own.stop(); }
});

test("sslip.io and nip.io: one of each is ready, eight new names a day, then the same ones again", async () => {
  process.env.LINKLET_API_KEY = ""; const from = far.seen.length, opened = [], g = await rig({ stock: true, reach: async (u) => { opened.push(u); return answer("ok", "text/plain"); } }); try {
    for (let i = 0; i < 100 && opened.length < 2; i++) await wait(10); await wait(30); assert.equal(opened.length, 2, "one of each, before anybody asked"); const a = await g.order({ count: 2 }); assert.equal(a.instant, true); assert.deepEqual(a.links.map((l) => l.kind).sort(), ["nip", "sslip"]); for (const l of a.links) { assert.match(l.url, HERE); assert.ok(opened.includes(l.url + "healthz")); assert.equal(l.ends, undefined); }
    const all = new Set(a.links.map((l) => l.url)); for (let i = 0; i < 4; i++) { const b = await g.order({ kinds: ["sslip"], count: 5 }); assert.equal(new Set(b.links.map((l) => l.url)).size, 5); for (const l of b.links) all.add(l.url); } assert.equal([...all].filter((u) => u.includes("sslip")).length, 8, "certificates are limited"); assert.equal(far.seen.length, from, "Linklet isn't needed for these");
  } finally { await g.stop(); }
  const old = JSON.parse(fs.readFileSync(g.file, "utf8")).names.map((n) => `https://${n.h}/`), h = await rig({ file: g.file }); try { const j = await h.order({ kinds: ["sslip"], count: 5 }); assert.ok(j.links.every((l) => old.includes(l.url)), "still known after a restart"); } finally { process.env.LINKLET_API_KEY = KEY; await h.stop(); }
});

test("a name that gets no certificate isn't given to anybody, and its kind rests", async () => {
  const opened = [], g = await rig({ reach: async (u) => { opened.push(u); return u.includes("sslip") ? answer("", "text/plain", {}, 502) : answer("ok", "text/plain"); } }); try {
    const j = await g.order({ kinds: ["sslip", "nip"], count: 2 }); assert.deepEqual(j.links.map((l) => l.kind), ["nip", "nip"]); assert.deepEqual(j.errors, []); const n = opened.filter((u) => u.includes("sslip")).length, k = await g.order({ kinds: ["sslip"] }); assert.deepEqual(k.errors, ["sslip.io gives no new names right now. Try again later."]); assert.equal(opened.filter((u) => u.includes("sslip")).length, n);
  } finally { await g.stop(); }
});

test("24-hour links: they end, also after a restart, and nobody else gets them", async () => {
  const g = await rig(); let host; try {
    const j = await g.order({ kinds: ["surge", "nip"], day: true }), [l] = j.links; assert.equal(l.kind, "nip", "only names that lead straight here can end"); assert.ok(Math.abs(l.ends - Date.now() - 864e5) < 5000); host = new URL(l.url).hostname; assert.equal((await g.order({ kinds: ["surge"], day: true })).links[0].url.match(HERE)?.length, 2, "and when only others were chosen it is one of these");
    const as = { "x-forwarded-host": host }; assert.equal((await g.get("/healthz", as)).text, "ok"); const book = JSON.parse(fs.readFileSync(g.file, "utf8")), me = book.names.find((n) => n.h === host); assert.equal(me.e, l.ends); me.e = Date.now() - 1000; const file = g.file + ".later"; fs.writeFileSync(file, JSON.stringify(book));
    const later = await rig({ file }); try { const r = await later.get("/healthz", as); assert.equal(r.status, 410); assert.match(r.text, /This link has ended/); assert.equal((await later.get("/api/links", as)).status, 410, "all of it"); assert.equal((await later.get("/healthz", { "x-forwarded-host": "songs.example.com" })).text, "ok"); for (let i = 0; i < 4; i++) for (const x of (await later.order({ kinds: ["nip"], count: 5 })).links) assert.notEqual(new URL(x.url).hostname, host); } finally { await later.stop(); }
  } finally { await g.stop(); }
});

test("how much one visitor and everybody together may make", async () => {
  const g = await rig({ minute: 60 }); try { for (let i = 0; i < 6; i++) assert.equal((await g.order({ kinds: ["nip"], count: 5 })).links.length, 5); const no = await g.post("/api/links", { kinds: ["nip"] }); assert.equal(no.status, 429); assert.match(no.json.error, /30 links an hour, and you made 30\. Try again in 60 minutes/); assert.ok(Number(no.retry) > 3500); } finally { await g.stop(); }
  process.env.LINKS_PER_DAY = "2"; const h = await rig({ minute: 60 }); try { assert.equal((await h.order({ kinds: ["surge"], count: 2 })).links.length, 2); const j = await h.order({ kinds: ["surge"] }); assert.match(j.errors[0], /^Today's FreeDNS, Surge, Cloudflare, Firebase and Linklet CDN links are used up\. sslip\.io and nip\.io still work\.$/); assert.equal((await h.order({ count: 5 })).links.length, 5, "any type just takes the others"); } finally { process.env.LINKS_PER_DAY = ""; await h.stop(); }
});

test("names the owner made at freedns.afraid.org are given out as FreeDNS links, without any key", async () => {
  Object.assign(process.env, { LINKLET_API_KEY: "", LINKS_NAMES: "mine.mooo.com, moved.mooo.com, www.owner.example" }); const g = await rig({ names: { "mine.mooo.com": [IP], "moved.mooo.com": ["192.0.2.44"], "www.owner.example": [IP] }, zone: async (d) => (d === "mooo.com" ? ["ns1.afraid.org", "ns2.afraid.org"] : ["ns.owner.example"]) }); try {
    assert.ok((await g.get("/api/links")).json.kinds.includes("freedns")); const j = await g.order({ kinds: ["freedns"], count: 2 }); assert.deepEqual(j.links, [{ url: "https://mine.mooo.com/", kind: "freedns" }], "only one at FreeDNS that leads here"); assert.deepEqual(j.errors, ["There are no more FreeDNS names to give out. Pick another type."]);
  } finally { Object.assign(process.env, { LINKLET_API_KEY: KEY, LINKS_NAMES: "" }); await g.stop(); }
});

test("a name made by hand at FreeDNS: looked at, explained, and opened for the first time", async () => {
  const opened = [], slow = () => opened.filter((x) => x.includes("slow")).length, g = await rig({ names: { "mine.mooo.com": [IP], "other.mooo.com": ["192.0.2.44"], "slow.mooo.com": [IP] }, reach: async (u) => { opened.push(u); return u.includes("slow") && slow() < 3 ? answer("", "text/plain", {}, 502) : answer("ok", "text/plain"); } }); try {
    assert.deepEqual((await g.post("/api/links/mine", { name: " https://Mine.mooo.com/anything?x=1 " })).json, { url: "https://mine.mooo.com/", works: true }); assert.deepEqual(opened, ["https://mine.mooo.com/healthz"]); assert.equal((await g.post("/api/links/mine", { name: "slow.mooo.com" })).json.works, true, "the certificate took a moment");
    let r = await g.post("/api/links/mine", { name: "later.mooo.com" }); assert.equal(r.status, 404); assert.match(r.json.error, /doesn't exist yet/); r = await g.post("/api/links/mine", { name: "other.mooo.com" }); assert.equal(r.status, 409); assert.match(r.json.error, /leads to 192\.0\.2\.44\. Put 203\.0\.113\.9 in the Destination/);
    const n = opened.length; for (const bad of ["", "localhost", "127.0.0.1", "a b.com", "http://[::1]/", "x".repeat(300) + ".com", { a: 1 }]) assert.equal((await g.post("/api/links/mine", { name: bad })).status, 400, JSON.stringify(bad).slice(0, 40)); assert.equal(opened.length, n, "only names that lead here are opened");
  } finally { await g.stop(); }
});

test("only the owner's settings say where the file looks", () => {
  try {
    process.env.LINKS_NAMES = " Yourname.mooo.com, not a name, evil.com/x ,two.us.to"; assert.deepEqual(homes().slice(0, 3), ["https://yourname.mooo.com", "https://two.us.to", "https://songs.example.com"]); process.env.LINKS_NAMES = ""; process.env.LINKS_IP = ""; assert.equal(siteIp(), ""); assert.deepEqual(homes(), ["https://songs.example.com"]);
    process.env.SITE_NAME = "18-216-63-49.sslip.io"; assert.equal(siteIp(), "18.216.63.49"); assert.deepEqual(homes(), ["https://18-216-63-49.sslip.io", "https://18.216.63.49", "https://18.216.63.49.nip.io"]); process.env.SITE_NAME = ""; assert.deepEqual(homes(), []); assert.throws(() => singleFile([])); process.env.LINKS_IP = "192.168.1.4"; assert.equal(siteIp(), "");
  } finally { Object.assign(process.env, { LINKS_IP: IP, SITE_NAME: "songs.example.com", LINKS_NAMES: "" }); }
  assert.equal(publicIp("18.216.63.49"), "18.216.63.49"); assert.equal(publicIp("169.254.169.254"), "");
});

test("on AWS the number comes from AWS, and a setting still wins", async () => {
  const asked = [], says = (ip, ok = true) => async (u, o) => { asked.push([o.method, u, { ...o.headers }]); return u.endsWith("/api/token") ? new Response("pass-1", { status: ok ? 200 : 404 }) : o.headers["x-aws-ec2-metadata-token"] === "pass-1" ? new Response(ip + "\n") : new Response("", { status: 401 }); };
  try {
    Object.assign(process.env, { LINKS_IP: "", SITE_NAME: "18-216-63-49.sslip.io" }); assert.equal(await askAws(says("", false)), "", "not on AWS"); assert.equal(siteIp(), "18.216.63.49"); assert.equal(await askAws(async () => { throw new Error("nobody there"); }), ""); assert.equal(await askAws(says("10.0.0.7")), "", "a private number is no use"); assert.equal(await askAws(says("3.14.15.92")), "3.14.15.92"); assert.equal(siteIp(), "3.14.15.92"); assert.deepEqual(asked.at(-2).slice(0, 2), ["PUT", "http://169.254.169.254/latest/api/token"]); assert.deepEqual(homes(), ["https://18-216-63-49.sslip.io", "https://3-14-15-92.sslip.io", "https://3.14.15.92", "https://3.14.15.92.nip.io"]); process.env.LINKS_IP = IP; assert.equal(siteIp(), IP);
  } finally { Object.assign(process.env, { LINKS_IP: IP, SITE_NAME: "songs.example.com" }); }
});

test("links are found in whatever shape the answer has", () => {
  for (const [from, to] of [[[{ url: "https://Calm.mooo.com" }], "https://calm.mooo.com/"], [["calm.mooo.com"], "https://calm.mooo.com/"], [[{ hostname: "calm.mooo.com", fileName: "math-hacks.svg", provider: "freedns", at: "2027-01-01" }], "https://calm.mooo.com/"], [{ data: { links: [{ link: "http://calm.us.to/f/math-hacks.svg" }] } }, "http://calm.us.to/f/math-hacks.svg"], [[{ domain: "calm.mooo.com", url: "https://calm.mooo.com/" }], "https://calm.mooo.com/"], [[{ url: "https://cdn.example.net/gh/a/b@1.2/math-hacks.svg?v=2&x=y" }], "https://cdn.example.net/gh/a/b@1.2/math-hacks.svg?v=2&x=y"]]) assert.deepEqual(linksIn(from), [to], JSON.stringify(from));
  for (const none of [null, [], [{ status: "ok" }], [{ url: "https://freedns.afraid.org/" }], [{ url: "https://a.example/x y" }], [{ url: "https://a.example/<b>" }], [{ url: "javascript:alert(1)" }], [{ url: "https://10.0.0.1/" }], ["math-hacks.svg"], [{ file: "index.html" }]]) assert.deepEqual(linksIn(none), [], JSON.stringify(none));
});
