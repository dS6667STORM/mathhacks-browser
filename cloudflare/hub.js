// One Durable Object holds the in-memory live state that a single Node process used to hold:
// the "users online" counter and the Discord-style chat rooms (SSE stream + POST).
const CHANNELS = ["general", "math-help", "games", "music", "off-topic"];
const swear = /\b(f+u+c+k+\w*|s+h+i+t+\w*|b+i+t+c+h+\w*|c+u+n+t+\w*|n+i+g+g+\w*|f+a+g+\w*)\b/gi;
const cleanName = (n) => String(n || "").replace(/[^\w ]/g, "").trim().slice(0, 20) || "Guest";
const JSON_HDR = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: JSON_HDR });
const enc = new TextEncoder();

export class Hub {
  constructor(state, env) {
    this.env = env;
    this.seen = new Map();                                       // ip -> last seen (online counter)
    this.history = Object.fromEntries(CHANNELS.map((c) => [c, []]));
    this.rooms = new Set();                                      // live SSE clients
    this.msgId = 0;
    this.hits = new Map();                                       // ip -> recent send times
  }

  limited(ip) {
    const now = Date.now(), b = (this.hits.get(ip) || []).filter((t) => now - t < 10000);
    b.push(now); this.hits.set(ip, b);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.length || now - v[v.length - 1] > 10000) this.hits.delete(k);
    return b.length > 6;
  }
  evt(c, name, data) { try { c.writer.write(enc.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => {}); } catch {} }
  pushMembers() {
    const m = [...new Map([...this.rooms].map((c) => [c.uid || c.name, { name: c.name }])).values()];
    for (const c of this.rooms) this.evt(c, "members", m);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const ip = (request.headers.get("x-client-ip") || "unknown").slice(0, 64);

    if (url.pathname === "/api/online") {
      const now = Date.now();
      this.seen.set(ip, now);
      for (const [k, t] of this.seen) if (now - t > 45000) this.seen.delete(k);
      return json({ count: this.seen.size });
    }

    if (url.pathname === "/api/room/stream") {
      if (this.rooms.size >= 400) return json({ error: "Chat is full right now." }, 503);
      const ch = CHANNELS.includes(url.searchParams.get("ch")) ? url.searchParams.get("ch") : "general";
      const { readable, writable } = new TransformStream();
      const me = { ch, writer: writable.getWriter(), name: cleanName(url.searchParams.get("name")), uid: String(url.searchParams.get("uid") || "").slice(0, 32) };
      this.rooms.add(me);
      me.writer.write(enc.encode("retry: 3000\n\n")).catch(() => {});
      this.evt(me, "history", this.history[ch].slice(-60));
      this.pushMembers();
      const hb = setInterval(() => me.writer.write(enc.encode(": hb\n\n")).catch(() => {}), 20000);
      me.writer.closed.catch(() => {}).finally(() => { clearInterval(hb); this.rooms.delete(me); this.pushMembers(); });
      return new Response(readable, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
    }

    if (url.pathname === "/api/room/send" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const { ch, name, uid, text } = body || {};
      if (!CHANNELS.includes(ch) || typeof text !== "string") return json({ error: "Bad message." }, 400);
      if (this.limited(ip)) return json({ error: "Slow down a little." }, 429);
      const t = text.replace(/\s+/g, " ").trim().slice(0, 500).replace(swear, (w) => "*".repeat(w.length));
      if (!t) return json({ error: "Empty message." }, 400);
      const m = { id: ++this.msgId, name: cleanName(name), uid: String(uid || "").slice(0, 32), text: t, ts: Date.now() };
      this.history[ch].push(m); if (this.history[ch].length > 100) this.history[ch].shift();
      for (const c of this.rooms) if (c.ch === ch) this.evt(c, "msg", m);
      return json({ ok: true });
    }
    return json({ error: "Not found." }, 404);
  }
}
