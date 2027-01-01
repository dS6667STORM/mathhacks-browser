// Accounts, profiles and voice-channel signalling.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { refuse } from "./jsonai.js";

let users = {}, dir, file, media;
const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(users)); fs.renameSync(file + ".tmp", file); };
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
// A stream is opened with a plain address, and addresses end up in logs. So a page trades who it is (sent in a request's
// body) for a ticket that opens one stream within half a minute.
const tickets = new Map();
export const useTicket = (t) => { const k = tickets.get(String(t || "")); tickets.delete(String(t || "")); return k && k.until > Date.now() ? k : null; };
const byToken = (t) => t && Object.values(users).find((u) => u.sessions.includes(sha(t)));
export const identity = (uid, name) => {
  const u = byToken(uid);
  if (u) return { key: "acct:" + u.name.toLowerCase(), name: u.name };
  const taken = Object.hasOwn(users, String(name).replace(/[^\w ]/g, "").trim().toLowerCase());
  return { key: uid, name: taken ? "Guest" : name };
};
const pub = (u) => ({ name: u.name, bio: u.bio, status: u.status, c1: u.c1, c2: u.c2, avatar: u.avatar, banner: u.banner });

export function mountSocial(app, express) {
  dir = process.env.CHAT_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "chat-data");
  file = path.join(dir, "accounts.json"); media = path.join(dir, "media");
  try { users = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; }
  const hits = new Map();
  setInterval(() => { hits.clear(); const now = Date.now(); for (const [k, v] of tickets) if (v.until < now) tickets.delete(k); }, 60000).unref();
  const limit = (max) => (req, res, next) => {
    const k = req.path + req.ip, n = (hits.get(k) || 0) + 1; hits.set(k, n);
    n > max ? res.status(429).json({ error: "Too many tries. Wait a minute." }) : next();
  };
  const json = express.json({ limit: "6mb" });
  const fail = (res, error, code = 400) => res.status(code).json({ error });
  const scrypt = promisify(crypto.scrypt), hash = async (pw, salt) => (await scrypt(pw, salt, 32)).toString("hex"); // off the main thread: a sign-in never holds up anyone else
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const session = (res, u) => {
    const token = crypto.randomBytes(24).toString("hex");
    u.sessions = [...u.sessions, sha(token)].slice(-8); save();
    res.json({ token, user: pub(u) });
  };
  app.post("/api/acct/:what(signup|login)", limit(10), express.json({ limit: "2kb" }), async (req, res) => {
    const name = String(req.body.name || "").trim(), pw = String(req.body.password || ""), k = name.toLowerCase();
    if (!/^\w{3,20}$/.test(name) || pw.length < 8 || pw.length > 100) return fail(res, "Use a 3–20 character name (letters, numbers, _) and a password of 8+ characters.");
    let u = Object.hasOwn(users, k) ? users[k] : null;
    if (req.params.what === "signup") {
      if (u || /^(ai|bot|admin|mod|moderator|system|guest.*|constructor|__proto__)$/.test(k)) return fail(res, "That name is taken.");
      const salt = crypto.randomBytes(16).toString("hex");
      const pwHash = await hash(pw, salt); if (Object.hasOwn(users, k)) return fail(res, "That name is taken."); // someone else was a moment faster
      u = users[k] = { name, salt, pw: pwHash, sessions: [], bio: "", status: "", c1: "#5865f2", c2: "#eb459e" };
    } else if (!same(await hash(pw, u?.salt || "nobody"), u?.pw || "")) return fail(res, "Wrong name or password.", 401);
    session(res, u);
  });
  app.post("/api/acct/profile", limit(20), json, async (req, res) => {
    const b = req.body, u = byToken(b.token);
    if (!u) return fail(res, "Sign in again.", 401);
    // Everybody sees profiles, so words and pictures are looked at first (lib/jsonai.js). GIFs can't be checked there.
    const shown = ["avatar", "banner"].map((k) => String(b[k] || "")).filter((x) => /^data:image\/(png|jpeg|webp);base64,/.test(x)), no = (await Promise.all([refuse({ text: [b.bio, b.status].filter((x) => typeof x === "string").map((x) => x.slice(0, 300)) }), ...shown.map((image) => refuse({ image }))])).find(Boolean); if (no) return fail(res, no);
    for (const [k, max] of [["bio", 300], ["status", 60]]) if (typeof b[k] === "string") u[k] = b[k].slice(0, max);
    for (const k of ["c1", "c2"]) if (/^#[0-9a-f]{6}$/i.test(b[k])) u[k] = b[k];
    for (const k of ["avatar", "banner"]) {
      if (!b[k]) continue;
      const m = /^data:image\/(png|jpeg|gif|webp);base64,(.+)$/.exec(b[k]), buf = m && Buffer.from(m[2], "base64");
      if (!buf || buf.length > 2e6) return fail(res, "Pictures must be PNG, JPG, GIF or WebP under 2 MB.");
      const id = `${sha(u.name.toLowerCase()).slice(0, 16)}-${k}.${m[1]}`;
      fs.mkdirSync(media, { recursive: true }); fs.writeFileSync(path.join(media, id), buf);
      u[k] = `/api/acct/media/${id}?v=${Date.now()}`;
    }
    save(); res.json({ user: pub(u) });
  });
  app.post("/api/acct/logout", limit(30), express.json({ limit: "2kb" }), (req, res) => {
    const u = byToken(req.body.token);
    if (u) { u.sessions = u.sessions.filter((s) => s !== sha(req.body.token)); save(); }
    res.json({ ok: true });
  });
  app.post("/api/acct/ticket", limit(60), express.json({ limit: "2kb" }), (req, res) => {
    if (tickets.size > 5000) return fail(res, "Busy. Try again in a moment.", 503);
    const ticket = crypto.randomBytes(18).toString("base64url"); tickets.set(ticket, { uid: String(req.body?.uid || "").slice(0, 64), until: Date.now() + 30000 }); res.json({ ticket });
  });
  app.get("/api/acct/profiles", (req, res) => res.json(Object.values(users).map(pub)));
  app.use("/api/acct/media", express.static(media, { setHeaders: (r) => r.setHeader("X-Content-Type-Options", "nosniff") }));

  const peers = new Map(), ROOMS = ["Lounge", "Study Hall", "Gaming"];
  const send = (p, data) => p.res.write(`data: ${JSON.stringify(data)}\n\n`);
  app.use("/api/voice", (req, res, next) => (process.env.CHAT_DISABLED ? fail(res, "Chat is turned off.", 503) : next()));
  app.get("/api/voice/rooms", (req, res) => res.json(ROOMS.map((r) => ({ name: r, users: [...peers.values()].filter((p) => p.room === r).map((p) => p.name) }))));
  app.get("/api/voice/stream", (req, res) => {
    const room = String(req.query.room), others = [...peers].filter(([, p]) => p.room === room), pass = useTicket(req.query.ticket);
    if (!pass) return fail(res, "Join again.", 403);
    if (!ROOMS.includes(room) || others.length >= 8 || peers.size >= 200) return fail(res, "That voice channel is full.", 503);
    const id = crypto.randomUUID(), key = crypto.randomUUID();
    const name = String(identity(pass.uid, String(req.query.name || "Guest")).name).replace(/[^\w ]/g, "").slice(0, 20) || "Guest";
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
    const me = { res, room, name, key };
    peers.set(id, me);
    let ice = [{ urls: "stun:stun.l.google.com:19302" }];
    try { if (process.env.ICE_SERVERS) ice = JSON.parse(process.env.ICE_SERVERS); } catch {}
    send(me, { type: "hello", id, key, ice, peers: others.map(([pid, p]) => ({ id: pid, name: p.name })) });
    const hb = setInterval(() => res.write(": hb\n\n"), 20000);
    res.on("close", () => { clearInterval(hb); peers.delete(id); for (const p of peers.values()) if (p.room === room) send(p, { type: "left", id }); });
  });
  app.post("/api/voice/signal", express.json({ limit: "64kb" }), (req, res) => {
    const { id, key, to, data } = req.body, me = peers.get(id), them = peers.get(to);
    if (!me || me.key !== key || them?.room !== me.room) return fail(res, "Not connected.", 403);
    send(them, { type: "signal", from: id, name: me.name, data });
    res.json({ ok: true });
  });
}
