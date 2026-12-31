// Wisp v1 server on Cloudflare Workers, using outbound TCP sockets (cloudflare:sockets).
// The browser's libcurl/epoxy transport does TLS itself, so this only relays raw bytes: WebSocket <-> TCP.
// Limits that come from Cloudflare, not from this code:
//   * outbound TCP to Cloudflare-proxied sites is blocked by the runtime (those streams get CLOSE 0x42)
//   * private/loopback addresses and port 25 are blocked by the runtime
//   * UDP is not supported
import { connect } from "cloudflare:sockets";

const T_CONNECT = 1, T_DATA = 2, T_CONTINUE = 3, T_CLOSE = 4;
const BUFFER = 128; // packets the client may send before it must wait for a CONTINUE
const enc = new TextEncoder(), dec = new TextDecoder();

const AD_HOSTS = ["doubleclick.net", "googlesyndication.com", "googleadservices.com", "googletagservices.com", "adnxs.com", "adsrvr.org", "taboola.com", "outbrain.com", "criteo.com", "exoclick.com", "popads.net", "popcash.net", "adsterra.com", "propellerads.com", "zedo.com", "rubiconproject.com", "pubmatic.com", "casalemedia.com", "scorecardresearch.com", "hotjar.com", "quantserve.com", "trafficjunky.net", "monetag.com", "clickadu.com", "hilltopads.net"];
const AD_RE = new RegExp("(^|\\.)(" + AD_HOSTS.map((h) => h.replace(/\./g, "\\.")).join("|") + ")$", "i");

const DEFAULT_BLOCKED_PORTS = "1-79,110,111,119,135-139,143,161,389,445,465,514,587,636,873,993,995,1433,1521,2049,2375,2376,3306,3389,5432,5900,5985,6379,6667,9200,11211,27017";
function parsePorts(spec) {
  const set = new Set();
  for (const part of String(spec).split(",")) {
    const [a, b] = part.trim().split("-").map(Number);
    if (!Number.isFinite(a)) continue;
    for (let p = a; p <= (Number.isFinite(b) ? b : a); p++) set.add(p);
  }
  return set;
}
function privateLiteral(h) {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = h.replace(/^\[|\]$/g, "").toLowerCase();
  return v.includes(":") && (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:"));
}

export function handleWisp(request, env) {
  if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket")
    return new Response("This is the Wisp endpoint. It only accepts WebSocket connections.", { status: 426 });

  // Only pages of this site: an open relay gets found and used for spam.
  let from = ""; try { from = new URL(request.headers.get("Origin")).host; } catch {}
  if (from !== new URL(request.url).host && !String(env.WISP_ORIGINS || "").split(",").map((o) => o.trim().replace(/^https?:\/\//, "")).includes(from)) return new Response("The relay only answers this site's own pages.", { status: 403 });

  // Hybrid mode: relay the WebSocket to a Wisp server you run elsewhere (VPS, EC2, Fly...). Full site support, no Cloudflare TCP limits.
  if (env.WISP_UPSTREAM) {
    const target = String(env.WISP_UPSTREAM).replace(/^ws/i, "http");
    return fetch(new Request(target, request));
  }

  const maxStreams = Number(env.WISP_STREAMS_PER_CONN) || 256;
  const blockedPorts = parsePorts(env.WISP_PORT_BLACKLIST ?? DEFAULT_BLOCKED_PORTS);
  const blockAds = env.WISP_BLOCK_ADS !== "0";

  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  server.binaryType = "arraybuffer"; // newer compatibility dates default to "blob"

  const streams = new Map(); // id -> { socket, writer, queue, sinceCont }
  const send = (bytes) => { try { server.send(bytes); } catch {} };
  const packet = (type, id, body) => {
    const p = new Uint8Array(5 + body.length);
    p[0] = type; new DataView(p.buffer).setUint32(1, id, true); p.set(body, 5);
    return p;
  };
  const cont = (id) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, BUFFER, true); send(packet(T_CONTINUE, id, b)); };
  const closeCode = (id, reason) => send(packet(T_CLOSE, id, Uint8Array.of(reason)));
  const dropStream = (id, reason) => {
    const s = streams.get(id);
    if (!s) return;
    streams.delete(id);
    try { s.socket.close(); } catch {}
    if (reason) closeCode(id, reason);
  };

  send(packet(T_CONTINUE, 0, (() => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, BUFFER, true); return b; })()));

  server.addEventListener("message", (ev) => {
    if (!(ev.data instanceof ArrayBuffer)) return;
    const buf = new Uint8Array(ev.data);
    if (buf.length < 5) return;
    const type = buf[0];
    const id = new DataView(buf.buffer, buf.byteOffset).getUint32(1, true);
    const payload = buf.subarray(5);

    if (type === T_CONNECT) {
      if (payload.length < 4 || streams.has(id)) return closeCode(id, 0x41);
      const kind = payload[0];
      const port = new DataView(payload.buffer, payload.byteOffset).getUint16(1, true);
      const host = dec.decode(payload.subarray(3)).trim().toLowerCase();
      if (kind !== 1) return closeCode(id, 0x41);                     // TCP only
      if (!host || port === 0 || blockedPorts.has(port) || host === "localhost" || privateLiteral(host) || (blockAds && AD_RE.test(host))) return closeCode(id, 0x48);
      if (streams.size >= maxStreams) return closeCode(id, 0x49);     // too many streams on this connection

      let socket;
      try { socket = connect({ hostname: host, port }, { secureTransport: "off", allowHalfOpen: false }); }
      catch { return closeCode(id, 0x42); }
      const s = { socket, writer: socket.writable.getWriter(), queue: Promise.resolve(), sinceCont: 0 };
      streams.set(id, s);
      cont(id);
      socket.opened.catch(() => dropStream(id, 0x42));
      (async () => {
        const reader = socket.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            for (let o = 0; o < value.length; o += 65536) send(packet(T_DATA, id, value.subarray(o, o + 65536)));
          }
          dropStream(id, 0x02);
        } catch { dropStream(id, 0x03); }
      })();
    } else if (type === T_DATA) {
      const s = streams.get(id);
      if (!s) return;
      const chunk = payload.slice(); // own copy: the message buffer is not ours to keep
      s.queue = s.queue.then(() => s.writer.write(chunk)).then(() => {
        if (++s.sinceCont >= BUFFER / 2) { s.sinceCont = 0; cont(id); }
      }).catch(() => dropStream(id, 0x03));
    } else if (type === T_CLOSE) {
      dropStream(id, 0);
    }
    // INFO (5) and anything else: ignored, we speak Wisp v1
  });

  const shutdown = () => { for (const id of [...streams.keys()]) dropStream(id, 0); };
  server.addEventListener("close", shutdown);
  server.addEventListener("error", shutdown);

  return new Response(null, { status: 101, webSocket: client });
}
