// JsonAI, against a stand-in that follows its written rules. (Link Gen has test/links.test.mjs.)   node --test test/keys.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { root, site } from "./lib/app.mjs";
import { services } from "./lib/keys.mjs";
import { retryAfter, pieces, wavInfo, tidyQuiz, checkVoice, checkText } from "../lib/jsonai.js";

let s, far; const KEY = "test-key-0123456789", post = async (p, b) => { const r = await fetch(s.base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, retry: r.headers.get("retry-after"), json: await r.json() }; };
test.before(async () => { far = await services(); Object.assign(process.env, { JSONAI_API_KEY: KEY, JSONAI_BASE_URL: far.at }); s = await site({ JSONAI_API_KEY: KEY, JSONAI_BASE_URL: far.at }); });
test.after(async () => { await s.stop(); await far.stop(); });
const uid = "visitor-" + Math.random().toString(36).slice(2), say = (text) => post("/api/room/send", { ch: "general", uid, name: "Tess", text }), asked = (m) => far.seen.filter((x) => x.body?.model === m);

test("a harmful chat message isn't posted, an ordinary one is", async () => {
  assert.equal((await say("hello everyone")).status, 200); const no = await say("you are a badword"); assert.equal(no.status, 400); assert.match(no.json.error, /wasn't posted/); const q = asked("ivy-text").at(-1); assert.equal(q.auth, "Bearer " + KEY); assert.equal(q.path, "/v1/moderations"); assert.deepEqual(q.body.input[0], { type: "text", text: "you are a badword" });
});
test("long text is cut into allowed pieces, never more than four at once", async () => {
  assert.deepEqual(pieces("x".repeat(4000)).map((x) => x.length), [1900, 1900, 200]); const n = far.seen.length; assert.equal((await checkText("y".repeat(11000) + " badword")).flagged, true); const sent = far.seen.slice(n); assert.equal(sent.length, 2); assert.ok(sent.every((x) => x.body.input.length <= 4 && x.body.input.every((i) => i.text.length <= 2000)));
});
test("profile pictures and words are checked before anyone sees them", async () => {
  const a = await post("/api/acct/signup", { name: "tess_" + Date.now().toString(36), password: "correct horse 9" }); assert.equal(a.status, 200); const token = a.json.token, pic = (t) => "data:image/png;base64," + Buffer.from(t).toString("base64");
  const ok = await post("/api/acct/profile", { token, avatar: pic("fine picture") }); assert.equal(ok.status, 200); assert.match(ok.json.user.avatar, /media/); assert.equal(asked("ivy-image").at(-1).body.input[0].type, "image_url"); const no = await post("/api/acct/profile", { token, banner: pic("BAD picture") }); assert.equal(no.status, 400); assert.match(no.json.error, /isn't allowed/); assert.equal((await post("/api/acct/profile", { token, bio: "badword" })).status, 400);
});
test("voice: only the promised format goes out", async () => {
  const wav = (secs, rate = 16000) => { const n = Math.round(rate * secs) * 2, b = Buffer.alloc(44 + n); b.write("RIFF"); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n, 40); return b; };
  assert.equal(wavInfo(wav(2)).secs, 2); for (const b of [wav(.05), wav(31), wav(1, 44100), Buffer.from("nope")]) assert.ok(wavInfo(b).error); await assert.rejects(checkVoice(wav(31)), /30 seconds/); assert.equal((await checkVoice(wav(1))).flagged, false); const q = asked("ivy-voice"); assert.equal(q.length, 1); assert.equal(q[0].body.input[0].type, "input_audio");
});
test("a quiz comes back in its fixed shape", async () => {
  const q = await post("/api/ai/quiz", { topic: "otters", count: 3 }); assert.equal(q.status, 200); assert.equal(q.json.questions.length, 3); const b = asked("json-general").at(-1).body; assert.equal(b.stream, false); assert.equal(b.response_format.type, "json_schema"); assert.ok(b.response_format.json_schema.schema.properties.questions);
  assert.equal(tidyQuiz({ questions: [{ question: "?", choices: ["a", "b"], answer: 0 }, { question: "?", choices: ["a", "b", "c", "d"], answer: 9 }] }).questions.length, 0); assert.equal((await post("/api/ai/quiz", { topic: "badword" })).status, 400); assert.equal((await (await fetch(s.base + "/api/ai/status")).json()).quiz, true);
});
test("429 and 503: waits as long as it is told, and chat keeps working", async () => {
  assert.equal(retryAfter("2"), 2000); assert.equal(retryAfter(new Date(50000).toUTCString(), 40000), 10000); assert.equal(retryAfter(null), 1000);
  far.state.busy = 1; far.state.code = 429; far.state.after = "1"; let n = far.seen.length, t = Date.now(); assert.equal((await say("first try is turned away")).status, 200); assert.equal(far.seen.length - n, 2, "asked once more"); assert.ok(Date.now() - t >= 950, "after the wait");
  await new Promise((r) => setTimeout(r, 9000)); far.state.busy = 1; far.state.code = 503; far.state.after = "60"; n = far.seen.length; t = Date.now(); assert.equal((await say("busy for a minute")).status, 200); assert.equal((await say("still resting")).status, 200); assert.equal(far.seen.length - n, 1, "nobody asks again inside that minute"); assert.ok(Date.now() - t < 1500);
});
test("no key ever reaches a browser or the code", () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (/^(library|games|img|fonts|eng|node_modules)$/.test(f.name) ? [] : walk(path.join(d, f.name))) : /\.(js|html|css|mjs|sh|json|example|md)$/.test(f.name) ? [path.join(d, f.name)] : [])); for (const f of [...walk(path.join(root, "public")), ...walk(path.join(root, "lib")), ...walk(path.join(root, "scripts")), ...walk(path.join(root, "deploy")), path.join(root, "ai.env.example")]) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /sk-pv-[A-Za-z0-9]{20}|lkt_live_[A-Za-z0-9_-]{20}/, f); assert.doesNotMatch(s.log, new RegExp(KEY));
});
