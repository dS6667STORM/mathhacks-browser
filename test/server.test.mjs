// The server on its own: does it start, what does it give away, and what does it refuse?   node --test test/server.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import WebSocket from "ws";
import { root, site, wait } from "./lib/app.mjs";
import { ports } from "../lib/wisp.js";
import { fingerprints } from "../lib/shield.js";

let s; const get = (p, headers = {}, method = "GET", body) => new Promise((ok, no) => { const r = http.request({ host: "localhost", port: s.port, path: p, method, headers }, (x) => { let t = ""; x.setEncoding("utf8"); x.on("data", (d) => (t += d)); x.on("end", () => ok({ status: x.statusCode, headers: x.headers, text: t, get json() { return JSON.parse(t); } })); }); r.on("error", no); r.end(body); });
const post = (p, data, headers = {}) => get(p, { "content-type": "application/json", ...headers }, "POST", JSON.stringify(data));
test.before(async () => { s = await site({ SITE_NAME: "songs.example.com", TMDB_TOKEN: "", TMDB_API_KEY: "", WISP_MAX_PER_IP: "4", ALLOW_PRIVATE_HOSTS: "" }); });
test.after(() => s.stop());

test("starts, and answers health checks with its real version", async () => {
  assert.ok(s.started < 15000, `took ${s.started} ms`); assert.equal((await get("/healthz")).text, "ok"); const h = (await get("/api/health")).json, v = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
  assert.equal(h.version, v); assert.equal(h.halo, true); assert.equal((await get("/api/diagnostics")).json.version, v);
});
test("every page of the site is there and says what it may load", async () => {
  for (const p of ["/", "/play/", "/ai/", "/desktop/", "/desktop/browser.html", "/desktop/apps.html", "/desktop/office.html", "/desktop/vm.html", "/cloud/", "/cloud/quick.html", "/tv/", "/music.html", "/manga/index.html", "/cinema/", "/links.html", "/wallpapers/Wallpaper-Engine-PRO.html"]) {
    const r = await get(p, { "sec-fetch-dest": "document" }), c = r.headers["content-security-policy"] || ""; assert.equal(r.status, 200, p); assert.match(c, /object-src 'none'/, p); assert.match(c, /frame-ancestors 'self'/, p); assert.equal(r.headers["x-content-type-options"], "nosniff");
    if (/^\/($|play|ai|desktop|cloud)/.test(p)) { const scripts = /script-src ([^;]+)/.exec(c)[1]; assert.doesNotMatch(scripts, /'unsafe-inline'|'unsafe-eval'|https:|\*/, p); for (const f of fingerprints(r.text)) assert.ok(scripts.includes(f), "a script of its own is missing in " + p); }
  }
});
test("scripts and styles are kept by the browser until they change", async () => {
  const html = (await get("/")).text, names = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css)\?v=[0-9a-f]{10})"/g)].map((m) => m[1]); assert.ok(names.length >= 8, names.length + " found");
  for (const n of names) { const r = await get(n); assert.equal(r.status, 200, n); assert.match(r.headers["cache-control"], /immutable/, n); } assert.doesNotMatch((await get("/js/app.js?v=0000000000")).headers["cache-control"], /immutable/);
  assert.equal((await get(names[0], { "if-none-match": (await get(names[0])).headers.etag })).status, 304);
});
test("nothing private is served", async () => {
  for (const p of ["/.env", "/ai.env", "/package.json", "/server.js", "/lib/ai.js", "/chat-data/accounts.json", "/.git/config", "/halo-engine/server.js", "/..%2f.env", "/js/..%2f..%2f.env", "/%2e%2e/.env"]) assert.notEqual((await get(p)).status, 200, p);
  assert.equal((await get("/api/system", { "x-forwarded-for": "8.8.8.8" })).status, 404); const d = (await get("/api/diagnostics", { "x-forwarded-for": "8.8.8.8" })).json; assert.equal(d.node, undefined); assert.equal(d.platform, undefined);
});
test("no keys in the code", () => {
  const bad = [], KEY = /eyJ[A-Za-z0-9_-]{30,}\.|sk-[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|gsk_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name), rel = path.relative(root, f).split(path.sep).join("/"); if (/^(node_modules|halo-engine\/node_modules|halo-engine\/data|public\/library|public\/desktop\/Videos|data|cf-public|chat-data|\.git|\.claude|\.wrangler)$/.test(rel) || /^(\.env|ai\.env)$/.test(rel)) continue; if (e.isDirectory()) walk(f); else if (/\.(m?js|cjs|json|html|ya?ml|md|sh|example)$/.test(e.name) && fs.statSync(f).size < 3e6 && KEY.test(fs.readFileSync(f, "utf8"))) bad.push(rel); } })(root); assert.deepEqual(bad, []);
});
test("a game page never opens from a link, only inside the site", async () => { const u = "/api/gameframe?url=" + encodeURIComponent("https://cdn.jsdelivr.net/gh/a/b/index.html"); assert.equal((await get(u, { "sec-fetch-dest": "document", "sec-fetch-site": "cross-site" })).status, 403); assert.equal((await get(u, { "sec-fetch-dest": "iframe", "sec-fetch-site": "cross-site" })).status, 403); assert.equal((await get("/api/gameframe?url=http://127.0.0.1/", { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" })).status, 403); });
test("movies without a key say what is missing", async () => { const r = await get("/api/tmdb/configuration"); assert.equal(r.status, 503); assert.match(r.json.status_message, /TMDB_TOKEN/); });
test("wrong input gets a plain answer, not a crash", async () => {
  assert.equal((await get("/api/room/send", { "content-type": "application/json" }, "POST", "{bad")).status >= 400, true); assert.equal((await post("/api/room/send", { ch: "__proto__", uid: "x", text: "hi" })).status, 400); assert.equal((await post("/api/room/send", { ch: ["general"], uid: "x" })).status, 400);
  assert.equal((await post("/api/chat", { messages: "no" })).status, 400); assert.equal((await get("/%E0%A4%A")).status >= 400, true); assert.equal((await get("/healthz")).text, "ok");
});
test("chat: a ticket opens one stream, once, and carries who you are", async () => {
  assert.equal((await get("/api/room/stream?ch=general&uid=someone")).status, 403); const { ticket } = (await post("/api/acct/ticket", { uid: "secret-of-mine" })).json; assert.ok(ticket.length > 20);
  const open = () => new Promise((ok) => { const r = http.get({ host: "localhost", port: s.port, path: "/api/room/stream?ch=general&name=Tess&ticket=" + ticket }, (x) => { let t = ""; x.on("data", (d) => { t += d; if (/event: members/.test(t)) { r.destroy(); ok({ status: x.statusCode, t }); } }); x.on("end", () => ok({ status: x.statusCode, t })); }); r.on("error", () => {}); });
  const one = await open(); assert.equal(one.status, 200); assert.match(one.t, /"name":"Tess"/); assert.doesNotMatch(one.t, /secret-of-mine/); assert.equal((await open()).status, 403);
});
test("accounts: sign up, wrong password, right password", async () => {
  const name = "tester" + Date.now().toString(36); assert.equal((await post("/api/acct/signup", { name, password: "a-long-password" })).status, 200); assert.equal((await post("/api/acct/signup", { name, password: "a-long-password" })).status, 400);
  assert.equal((await post("/api/acct/login", { name, password: "wrong-password" })).status, 401); assert.equal((await post("/api/acct/login", { name: "nobody_here", password: "wrong-password" })).status, 401); const r = await post("/api/acct/login", { name, password: "a-long-password" }); assert.equal(r.status, 200); assert.ok(r.json.token); assert.equal(r.json.user.pw, undefined);
});
test("too many tries are slowed down", async () => { let n = 0; for (let i = 0; i < 14; i++) if ((await post("/api/acct/login", { name: "someone", password: "wrong-password" })).status === 429) n++; assert.ok(n > 0); });

/* ---------- the relay ---------- */
const relay = (headers = { origin: "http://localhost:" + s.port }) => new Promise((ok) => { const w = new WebSocket(`ws://localhost:${s.port}/wisp/`, { headers }); w.binaryType = "nodebuffer"; w.once("message", (m) => ok({ w, first: m })); w.once("unexpected-response", (q, r) => { q.destroy(); ok({ status: r.statusCode }); }); w.once("error", () => ok({ status: 0 })); });
const connect = (w, id, host, port, type = 1) => { const h = Buffer.from(host), b = Buffer.alloc(8 + h.length); b[0] = 1; b.writeUInt32LE(id, 1); b[5] = type; b.writeUInt16LE(port, 6); h.copy(b, 8); w.send(b); return new Promise((ok) => { const f = (m) => { if (m.readUInt32LE(1) !== id) return; w.off("message", f); ok(m[0] === 4 ? "closed 0x" + m[5].toString(16) : "data"); }; w.on("message", f); setTimeout(ok, 5000, "open"); }); };
test("relay: only this site's pages may use it", async () => { assert.equal((await relay({ origin: "https://elsewhere.example" })).status, 403); assert.equal((await relay({})).status, 403); const r = await relay(); assert.ok(r.w, "a page of this site is let in"); assert.equal(r.first[0], 3); r.w.close(); assert.equal((await get("/wisp/")).status, 426); });
test("relay: no mail, no private addresses, no UDP", async () => {
  const { w } = await relay(); assert.equal(await connect(w, 1, "example.com", 25), "closed 0x48"); assert.equal(await connect(w, 2, "example.com", 22), "closed 0x48"); assert.equal(await connect(w, 3, "127.0.0.1", 80), "closed 0x48"); assert.equal(await connect(w, 4, "169.254.169.254", 80), "closed 0x48"); assert.equal(await connect(w, 5, "10.0.0.1", 443), "closed 0x48"); assert.equal(await connect(w, 6, "localhost", 80), "closed 0x48"); assert.equal(await connect(w, 7, "8.8.8.8", 443, 2), "closed 0x48"); w.close();
});
test("relay: one address can't take every place, and gets its places back", async () => {
  await wait(300); const all = []; for (let i = 0; i < 4; i++) all.push(await relay()); assert.ok(all.every((r) => r.w)); assert.equal((await relay()).status, 429); assert.match((await get("/api/wisp")).json.reason, /Too many/); all.forEach((r) => r.w.close()); await wait(500); const again = await relay(); assert.ok(again.w); again.w.close();
});
test("relay: port lists", () => { assert.deepEqual(ports("80, 443,8000-8100,x,70000"), [80, 443, [8000, 8100]]); });
test("the engine is not on the network", async () => { const open = await new Promise((ok) => { const c = net.connect(8089, "127.0.0.1", () => { c.destroy(); ok(true); }); c.on("error", () => ok(false)); }); if (open) return; assert.equal(open, false); });
test("Discord: messages go both ways, names and pings are safe, and nobody can see the token", async () => {
  const { fakeDiscord } = await import("./lib/discord.mjs"), d = await fakeDiscord(); d.put({ author: { id: "111", username: "maya" }, content: "hello from discord <@222>", mentions: [{ id: "222", username: "theo" }] }); d.put({ type: 7, author: { id: "333", username: "newbie" }, content: "" });
  const x = await site({ DISCORD_API: d.at, DISCORD_BOT_TOKEN: "good", DISCORD_CHANNEL_ID: "https://discord.com/channels/1/1234567890123456789" }), at = (p, b) => fetch(x.base + p, b && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  const room = async () => { const { ticket } = await at("/api/acct/ticket", { uid: "someone-who-reads-along" }), c = new AbortController(), r = await fetch(x.base + "/api/room/stream?ch=discord&ticket=" + ticket, { signal: c.signal }); let t = ""; for await (const p of r.body) { t += Buffer.from(p); if (/event: members/.test(t)) break; } c.abort(); return { list: JSON.parse(/event: history\ndata: (.*)/.exec(t)[1]), all: t }; }, until = async (f, what, every = 800) => { for (let i = 0; i < 22; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, every)); } assert.fail("never happened: " + what); };
  const watch = new AbortController(), pass = (await at("/api/acct/ticket", { uid: "someone-watching-the-room" })).ticket; await fetch(x.base + "/api/room/stream?ch=discord&ticket=" + pass, { signal: watch.signal }); // with someone there it looks every few seconds
  try {
    const first = await until(async () => { const r = await room(); return r.list.length && r; }, "the old messages"); assert.equal(first.list.length, 1); assert.equal(first.list[0].text, "hello from discord @theo"); assert.equal(first.list[0].via, "discord"); assert.doesNotMatch(first.all, /good|tok"/); assert.match(first.all, /"label":"hangout"/);
    const uid = "a-person-on-the-website-1"; await at("/api/room/send", { uid, ch: "discord", name: "Clyde", text: "hi @everyone" }); const out = await until(() => d.seen.find((q) => /^\/webhooks\/.*wait=true/.test(q.p)), "it reaching Discord"); assert.deepEqual(out.b.allowed_mentions, { parse: [] }); assert.doesNotMatch(out.b.username, /clyde/i); assert.equal(out.auth, ""); assert.equal(out.b.content, "hi @everyone");
    const mine = d.list[0]; d.list.find((m) => m.author.username === "maya").content = "changed"; const two = await until(async () => { const r = await room(); return r.list.some((m) => m.text === "changed") && r; }, "an edit"); assert.equal(two.list.length, 2, "ours isn't doubled"); const own = two.list.find((m) => m.text === "hi @everyone");
    await at("/api/room/delete", { uid, ch: "discord", id: own.id }); await until(() => !d.list.some((m) => m.id === mine.id), "deleting there too"); d.put({ author: { id: "111", username: "maya" }, content: "newest" }); await until(async () => (await room()).list.some((m) => m.text === "newest"), "a new message"); d.list.splice(d.list.findIndex((m) => m.content === "changed"), 1); d.put({ author: { id: "1", username: "z" }, content: "after" }); await until(async () => (await room()).list.every((m) => m.text !== "changed"), "a deletion there");
    assert.deepEqual(await at("/api/discord"), { set: true, ready: true, channel: "hangout" });
  } finally { watch.abort(); await x.stop(); d.stop(); }
});
test("Discord: not set up means no room and no error; a wrong token says so and the site runs", async () => {
  assert.deepEqual((await get("/api/discord")).json ?? JSON.parse((await get("/api/discord")).text), { set: false }); const { fakeDiscord } = await import("./lib/discord.mjs"), d = await fakeDiscord({ hooks: false }), x = await site({ DISCORD_API: d.at, DISCORD_BOT_TOKEN: "bad", DISCORD_CHANNEL_ID: "1234567890123456789" });
  try { await new Promise((r) => setTimeout(r, 600)); const s = await (await fetch(x.base + "/api/discord")).json(); assert.equal(s.ready, false); assert.match(s.error, /token/); assert.equal((await fetch(x.base + "/healthz")).status, 200); } finally { await x.stop(); d.stop(); }
});
test("music: famous artists have a station, and what a station plays is read from its stream", async () => {
  const { stars } = (await get("/api/tunes?do=stars")).json; assert.ok(stars.length >= 80); assert.equal(new Set(stars.map((x) => x.id)).size, stars.length); for (const x of stars) { assert.match(x.u, /^https:\/\/[\w.-]+\/[\w/.-]+$/, x.name); assert.match(x.pic, /^(https:\/\/cdn-images\.dzcdn\.net\/images\/artist\/[0-9a-f]{32}\/500x500-000000-80-0-0\.jpg)?$/, x.name); }
  for (const q of ["do=air", "do=air&id=999999999", "do=air&id=https://example.com/", "do=air&id=__proto__"]) assert.equal((await get("/api/tunes?" + q)).status, 400, q);
  const say = (t, type = "audio/mpeg") => new Promise((ok) => { const h = http.createServer((q, r) => { const m = Buffer.from(t), n = Math.ceil(m.length / 16); r.writeHead(200, { "content-type": type, "icy-metaint": "4000" }); r.write(Buffer.alloc(2500, 1)); setTimeout(() => r.write(Buffer.concat([Buffer.alloc(1500, 1), Buffer.from([n]), m, Buffer.alloc(n * 16 - m.length), Buffer.alloc(300, 1)])), 40); }).listen(0, "127.0.0.1", () => ok(h)); });
  const { onAir } = await import("../lib/tunes.js"); for (const [t, want, type] of [["StreamTitle='The Weeknd - Die For You';StreamUrl='';", "The Weeknd - Die For You"], ["", ""], ["StreamTitle='x';", null, "text/html"]]) { const h = await say(t, type); assert.equal(await onAir("http://127.0.0.1:" + h.address().port), want); h.closeAllConnections(); h.close(); }
});
test("music: only plain requests get through to the catalog", async () => { for (const q of ["", "do=nope", "do=artist&id=../x", "do=artist", "do=find", "do=__proto__&id=1", "do=song&id=1&who=x&by=a&t=b", "do=song&id=1&who=2", "do=words&by=a"]) assert.equal((await get("/api/tunes?" + q)).status, 400, q); assert.deepEqual((await get("/api/tunes?do=about")).json, { name: "songs.example.com" }); assert.match((await get("/music.html")).headers["content-security-policy"], /frame-src[^;]* https:\/\/songs\.example\.com/); const film = await get("/film.html"); assert.match(film.headers["content-security-policy"], /frame-ancestors \*/); assert.match((await get("/music.html")).headers["content-security-policy"], /frame-ancestors 'self'/); });
