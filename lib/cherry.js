// Cherry: friends, messages and calls. The server only introduces two people to each other; sound and picture go straight
// from one browser to the other (WebRTC, always encrypted) and never through here.
//
// Nobody can be reached by strangers: people swap a code, one asks, the other says yes. Until then nothing else gets
// through. Who you are is a secret in your browser; the code is made from it, one way.
//   ICE_SERVERS   a relay (TURN) for networks that don't let two people connect directly, as JSON
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { useTicket } from "./social.js";
import { safeGif } from "./gifs.js";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", MAX_FRIENDS = 200, KEEP = 120, RINGS = 60000, GRACE = 9000, FACES = ["❤️", "😆", "😮", "😢", "😡", "👍"];
export function mountCherry(app, express) {
  const dir = process.env.CHAT_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "chat-data"), file = path.join(dir, "cherry.json");
  let data = { salt: crypto.randomBytes(16).toString("hex"), people: {}, talks: {}, seen: {} }; try { data = { ...data, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch {}
  for (const [k, t] of Object.entries(data.talks)) if (!data.seen[k] && t.length) data.seen[k] = Object.fromEntries(k.split("-").map((id) => [id, t.at(-1).at])); // before 8.1 nobody kept this, so old messages count as read
  let late = null; const write = () => { clearTimeout(late); late = null; try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(data)); fs.renameSync(file + ".tmp", file); } catch (e) { console.error("[cherry] couldn't save:", e.message); } }, save = () => { late ||= setTimeout(write, 1500); };
  process.on("exit", () => late && write());
  const idOf = (secret) => { const h = crypto.createHash("sha256").update(data.salt + "|" + secret).digest(); return Array.from({ length: 10 }, (_, i) => LETTERS[h[i] & 31]).join(""); };
  const own = (id) => (Object.hasOwn(data.people, id) ? data.people[id] : null), clean = (n) => String(n || "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 24) || "Someone", hueOf = (n) => (Number.isInteger(n) && n >= 0 && n < 360 ? n : null);
  const person = (id) => (own(id) || (data.people[id] = { name: "Someone", hue: parseInt(id, 36) % 360 || 330, friends: [], asks: [], at: 0 })), talk = (a, b) => [a, b].sort().join("-");

  const lines = new Map(), calls = new Map(); // id -> open pages; call -> { from, to, taken }
  const seenBy = (a, b) => data.seen[talk(a, b)]?.[a] || 0, unread = (id, f) => (data.talks[talk(id, f)] || []).filter((m) => m.by === f && !m.call?.secs && m.at > seenBy(id, f)).length;
  const online = (id) => !!lines.get(id)?.size, send = (id, m, only) => { let n = 0; for (const l of lines.get(id) || []) { if (only && l.key !== only) continue; try { l.res.write(`data: ${JSON.stringify(m)}\n\n`); n++; } catch {} } return n; };
  const card = (id) => { const p = person(id); return { id, name: p.name, hue: p.hue, online: online(id), busy: [...calls.values()].some((c) => c.taken && (c.from === id || c.to === id)), at: p.at }; };
  const lists = (id) => { const p = person(id); return { type: "lists", friends: p.friends.filter(own).map((f) => ({ ...card(f), last: data.talks[talk(id, f)]?.at(-1) || null, unread: unread(id, f), seen: seenBy(f, id) })), asks: p.asks.filter(own).map(card) }; };
  const tell = (id) => { for (const f of person(id).friends) if (online(f)) send(f, { type: "friend", friend: card(f === id ? f : id) }); };
  // One more line between two people: words, a GIF or a call that was.
  const add = (id, to, more) => { const t = (data.talks[talk(id, to)] ||= []), m = { id: crypto.randomUUID().slice(0, 8), by: id, at: Math.max(Date.now(), (t.at(-1)?.at || 0) + 1), ...more }; t.push(m); if (t.length > KEEP) t.splice(0, t.length - KEEP); if (!m.call) (data.seen[talk(id, to)] ||= {})[id] = m.at; save(); for (const s of [id, to]) send(s, { type: "said", with: s === id ? to : id, m }); return m; };
  const hang = (cid, why, not) => { const c = calls.get(cid); if (!c) return; calls.delete(cid); if (person(c.from).friends.includes(c.to)) add(c.from, c.to, { call: { video: c.video, secs: c.taken ? Math.max(1, Math.round((Date.now() - c.taken) / 1000)) : 0 } }); for (const s of [c.from, c.to]) if (s !== not) send(s, { type: "over", call: cid, why }); tell(c.from); tell(c.to); };

  const hits = new Map(), limited = (k, max) => { const n = (hits.get(k) || 0) + 1; hits.set(k, n); return n > max; }; setInterval(() => hits.clear(), 60000).unref?.();
  setInterval(() => { const now = Date.now(); for (const [id, c] of calls) if (!c.taken && now - c.at > RINGS) hang(id, "no answer"); for (const [id, p] of Object.entries(data.people)) if (!p.friends.length && !p.asks.length && now - p.at > 30 * 864e5 && !online(id)) delete data.people[id]; }, 5000).unref?.();
  const ice = () => { try { if (process.env.ICE_SERVERS) return JSON.parse(process.env.ICE_SERVERS); } catch { console.error("[cherry] ICE_SERVERS isn't valid JSON"); } return [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }]; };

  app.use("/api/cherry", (req, res, next) => (process.env.CHAT_DISABLED ? res.status(503).json({ error: "Calls are turned off on this server." }) : next()));
  app.get("/api/cherry/stream", (req, res) => {
    const pass = useTicket(req.query.ticket); if (!pass?.uid || pass.uid.length < 24) return res.status(403).json({ error: "Open Cherry again." });
    const id = idOf(pass.uid), mine = lines.get(id) || new Set(); if (mine.size >= 8 || lines.size >= 2000) return res.status(503).json({ error: "Too many open pages." });
    const p = person(id), was = String(req.query.was || ""), me = { res, key: /^[\w-]{36}$/.test(was) && ![...mine].some((l) => l.key === was) ? was : crypto.randomUUID() }; if (req.query.name) p.name = clean(req.query.name); const hue = hueOf(Number(req.query.hue)); if (hue !== null && req.query.hue) p.hue = hue; p.at = Date.now(); save();
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" }); mine.add(me); lines.set(id, mine);
    res.write(`data: ${JSON.stringify({ type: "hello", me: { ...card(id) }, key: me.key, ice: ice() })}\n\n`); res.write(`data: ${JSON.stringify(lists(id))}\n\n`); if (mine.size === 1) tell(id);
    for (const [cid, c] of calls) if (c.to === id && !c.taken) res.write(`data: ${JSON.stringify({ type: "ring", call: cid, video: c.video, from: card(c.from) })}\n\n`);
    const beat = setInterval(() => { try { res.write(": hb\n\n"); } catch {} }, 20000);
    res.on("close", () => { clearInterval(beat); mine.delete(me); setTimeout(() => { if ([...(lines.get(id) || [])].some((l) => l.key === me.key)) return; for (const [cid, c] of calls) if (c.a === me.key || c.b === me.key) hang(cid, "left"); }, GRACE).unref?.(); if (!mine.size) { lines.delete(id); p.at = Date.now(); save(); tell(id); } });
  });

  // Every action proves who it is with the secret, in the body.
  const act = (name, max, fn) => app.post("/api/cherry/" + name, express.json({ limit: "64kb" }), (req, res) => {
    const b = req.body || {}, bad = (error, code = 400) => res.status(code).json({ error }); if (typeof b.uid !== "string" || b.uid.length < 24 || b.uid.length > 64) return bad("Open Cherry again.", 403);
    const id = idOf(b.uid); if (limited(name + id, max) || limited(name + "|" + req.ip, max * 12)) return bad("That's too fast. Wait a moment.", 429); const out = fn(id, b, bad, person(id)); if (!res.headersSent && !res.writableEnded) res.json(out || { ok: true });
  });
  const other = (id, b) => (typeof b.to === "string" && person(id).friends.includes(b.to) && own(b.to) ? b.to : "");
  act("me", 20, (id, b, bad, p) => { if (b.name !== undefined) p.name = clean(b.name); const h = hueOf(b.hue); if (h !== null) p.hue = h; save(); tell(id); send(id, { type: "me", me: card(id) }); });
  act("ask", 12, (id, b, bad, p) => {
    const to = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), q = to.length === 10 && own(to); if (to === id) return bad("That's your own code. Send it to a friend."); if (!q) return bad("Nobody has that code. Ask your friend to copy it again."); if (p.friends.includes(to)) return bad("You're friends already.");
    if (p.friends.length >= MAX_FRIENDS || q.friends.length >= MAX_FRIENDS) return bad("That list of friends is full."); if (p.asks.includes(to)) return join(id, to); if (!q.asks.includes(id)) { if (q.asks.length >= 40) return bad("They have too many requests waiting."); q.asks.push(id); save(); send(to, lists(to)); send(to, { type: "asked", from: card(id) }); } return { name: q.name };
  });
  const join = (a, b) => { const A = person(a), B = person(b); A.asks = A.asks.filter((x) => x !== b); B.asks = B.asks.filter((x) => x !== a); if (!A.friends.includes(b)) A.friends.push(b); if (!B.friends.includes(a)) B.friends.push(a); save(); send(a, lists(a)); send(b, lists(b)); return { name: B.name, friends: true }; };
  act("answer", 40, (id, b, bad, p) => { if (!p.asks.includes(b.from)) return bad("That request is gone."); if (b.yes) return void join(id, b.from); p.asks = p.asks.filter((x) => x !== b.from); save(); send(id, lists(id)); });
  act("remove", 20, (id, b, bad, p) => { const to = other(id, b); if (!to) return bad("They aren't in your list."); p.friends = p.friends.filter((x) => x !== to); const q = person(to); q.friends = q.friends.filter((x) => x !== id); delete data.talks[talk(id, to)]; delete data.seen[talk(id, to)]; save(); send(id, lists(id)); send(to, lists(to)); });
  act("talk", 90, (id, b, bad) => { const to = other(id, b); if (!to) return bad("You aren't friends.", 403); const t = data.talks[talk(id, to)] || []; for (const m of t) m.id ||= crypto.randomUUID().slice(0, 8); return { messages: t, seen: seenBy(to, id) }; });
  act("seen", 120, (id, b, bad) => { const to = other(id, b); if (!to) return bad("You aren't friends.", 403); const at = data.talks[talk(id, to)]?.at(-1)?.at || 0; if (!at || seenBy(id, to) >= at) return; (data.seen[talk(id, to)] ||= {})[id] = at; save(); send(to, { type: "seen", with: id, at }); send(id, { type: "read", with: to }); });
  act("typing", 60, (id, b, bad) => { const to = other(id, b); if (!to) return bad("You aren't friends.", 403); send(to, { type: "typing", with: id }); });
  const line = (id, to, b) => (data.talks[talk(id, to)] || []).find((m) => m.id && m.id === b.id), changed = (id, to, m) => { save(); for (const s of [id, to]) send(s, { type: "changed", with: s === id ? to : id, m }); };
  act("react", 60, (id, b, bad) => { const to = other(id, b), m = to && line(id, to, b); if (!m || (b.face && !FACES.includes(b.face))) return bad("That message is gone."); m.re ||= {}; if (!b.face || m.re[id] === b.face) delete m.re[id]; else m.re[id] = b.face; changed(id, to, m); });
  act("unsend", 30, (id, b, bad) => { const to = other(id, b), m = to && line(id, to, b); if (!m || m.by !== id || m.call) return bad("You can only take back your own messages."); for (const k of ["text", "gif", "re", "reply"]) delete m[k]; m.gone = true; changed(id, to, m); });
  act("say", 60, (id, b, bad) => {
    const to = other(id, b), text = String(b.text || "").replace(/\r/g, "").trim().slice(0, 2000), gif = b.gif ? safeGif(b.gif) : ""; if (!to) return bad("You aren't friends.", 403); if (!text && !gif) return bad("Write something first.");
    const q = b.reply && line(id, to, { id: b.reply }); add(id, to, { ...(text && { text }), ...(gif && { gif }), ...(q && !q.gone && { reply: { id: q.id, by: q.by, text: String(q.text || (q.gif ? "GIF" : "Call")).slice(0, 120) } }) });
  });
  act("call", 12, (id, b, bad) => {
    const to = other(id, b), key = String(b.key || ""); if (!to) return bad("You aren't friends.", 403); if (![...(lines.get(id) || [])].some((l) => l.key === key)) return bad("Open Cherry again.", 403);
    if ([...calls.values()].some((c) => [c.from, c.to].includes(to))) return bad("They're in another call.", 409); for (const [cid, c] of calls) if (c.from === id) hang(cid, "ended"); const cid = crypto.randomUUID(); calls.set(cid, { from: id, to, a: key, b: "", video: !!b.video, at: Date.now(), taken: 0 }); send(to, { type: "ring", call: cid, video: !!b.video, from: card(id) }); return { call: cid, here: online(to) }; // not here yet: it rings the moment they open any page of the site
  });
  const mineIn = (id, b) => { const c = calls.get(b.call); return c && (c.from === id || c.to === id) ? c : null; };
  act("take", 30, (id, b, bad) => { const c = mineIn(id, b), key = String(b.key || ""); if (!c || c.to !== id || c.taken || ![...(lines.get(id) || [])].some((l) => l.key === key)) return bad("That call is over.", 409); c.taken = Date.now(); c.b = key; send(c.from, { type: "taken", call: b.call }, c.a); for (const l of lines.get(id) || []) if (l.key !== key) send(id, { type: "elsewhere", call: b.call }, l.key); tell(c.from); tell(c.to); });
  act("hang", 60, (id, b) => { if (mineIn(id, b)) hang(b.call, calls.get(b.call).taken ? "ended" : calls.get(b.call).to === id ? "declined" : "ended"); });
  act("signal", 900, (id, b, bad) => { const c = mineIn(id, b); if (!c?.taken) return bad("That call is over.", 409); const mine = c.from === id; send(mine ? c.to : c.from, { type: "signal", call: b.call, data: b.data }, mine ? c.b : c.a); });
  return { online: () => lines.size };
}
