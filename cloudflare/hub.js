// One Durable Object runs the same chat, account and voice code as the Node server.
import { attach, get } from "./fs-shim.js";
import { mountChat } from "../lib/chat.js";
import { mountSocial } from "../lib/social.js";
import { mountGifs } from "../lib/gifs.js";
import { mountCherry } from "../lib/cherry.js";
import { mountTunes } from "../lib/tunes.js";

const TYPES = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

// Just enough of Express for those three files.
function miniExpress() {
  const stack = [];
  const add = (method) => (path, ...fns) => stack.push({ method, path, fns });
  const app = { get: add("GET"), post: add("POST"), use: add(null) };
  const express = {
    json: ({ limit }) => async (req, res, next) => {
      const max = parseInt(limit) * (limit.endsWith("mb") ? 1 << 20 : 1024);
      const text = await req.raw.text();
      if (text.length > max) return res.status(413).json({ error: "That's too big." });
      try { req.body = JSON.parse(text || "{}"); } catch { return res.status(400).json({ error: "Bad request." }); }
      next();
    },
    static: (dir) => (req, res, next) => {
      const name = req.path.split("/").pop(), file = get(`${dir}/${name}`);
      if (!file) return next();
      res.set("content-type", TYPES[name.split(".").pop()]).set("x-content-type-options", "nosniff").send(file);
    },
  };
  const match = (r, method, path) => {
    if (r.method === null) return path === r.path || path.startsWith(r.path + "/");
    if (r.method !== method) return false;
    const m = /^(.*)\/:(\w+)\((.+)\)$/.exec(r.path);
    if (!m) return path === r.path;
    const found = new RegExp(`^${m[1]}/(${m[3]})$`).exec(path);
    return found && { [m[2]]: found[1] };
  };

  const handle = (request) => new Promise((done) => {
    const url = new URL(request.url), headers = new Headers(), listeners = [];
    let status = 200, writer, closed = false;
    const req = { raw: request, path: url.pathname, query: Object.fromEntries(url.searchParams), ip: request.headers.get("x-client-ip") || "unknown", body: {}, headers: Object.fromEntries(request.headers), params: {}, get: (h) => request.headers.get(h) };
    const close = () => { if (!closed) { closed = true; listeners.forEach((f) => f()); } };
    const res = {
      status(s) { status = s; return this; },
      set(k, v) { if (typeof k === "object") Object.entries(k).forEach(([a, b]) => headers.set(a, b)); else headers.set(k, v); return this; },
      setHeader(k, v) { return this.set(k, v); },
      type(t) { return this.set("content-type", t); },
      send(b) { done(new Response(b, { status, headers })); },
      json(o) { this.set("content-type", "application/json").set("cache-control", "no-store").send(JSON.stringify(o)); },
      writeHead(s, h) {
        const stream = new TransformStream();
        writer = stream.writable.getWriter();
        writer.closed.catch(close);
        status = s; this.set(h); done(new Response(stream.readable, { status, headers }));
      },
      write(t) { writer.write(new TextEncoder().encode(t)).catch(close); },
      end(b) { if (writer) writer.close().then(close, close); else this.send(b); },
      on(event, fn) { if (event === "close") listeners.push(fn); },
    };
    let i = 0, j = 0;
    const next = () => {
      for (; i < stack.length; i++, j = 0) {
        const hit = match(stack[i], request.method, url.pathname);
        if (!hit) continue;
        if (typeof hit === "object") req.params = hit;
        const fn = stack[i].fns[j++];
        if (!fn) continue;
        i--; // stay on this route until its handlers run out
        i++;
        return Promise.resolve(fn(req, res, next)).catch((e) => { console.error("[hub]", e); res.status(500).json({ error: "Server error." }); });
      }
      res.status(404).json({ error: "Not found." });
    };
    next();
  });
  return { app, express, handle };
}

export class Hub {
  constructor(state, env) {
    this.seen = new Map();
    state.blockConcurrencyWhile(async () => {
      for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
      process.env.CHAT_DATA_DIR = "/data";
      await attach(state.storage);
      const { app, express, handle } = miniExpress();
      mountGifs(app);
      mountChat(app, express);
      mountSocial(app, express);
      mountCherry(app, express);
      mountTunes(app);
      this.handle = handle;
    });
  }
  fetch(request) {
    if (new URL(request.url).pathname !== "/api/online") return this.handle(request);
    const now = Date.now();
    this.seen.set(request.headers.get("x-client-ip"), now);
    for (const [k, t] of this.seen) if (now - t > 45000) this.seen.delete(k);
    return Response.json({ count: this.seen.size });
  }
}
