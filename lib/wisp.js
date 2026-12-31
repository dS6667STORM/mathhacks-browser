// The relay behind Scramjet and Ultraviolet (/wisp/), with limits.
//
// A relay passes raw connections on, so an open one is an invitation: people find it, send spam through it, and the
// server gets shut down for it. This one only
//   * answers pages of this site (the Origin header has to be this site's own address),
//   * goes to web ports, never to mail, remote desktop, databases and the like, and never over UDP,
//   * keeps private addresses out (wisp-js checks the address after looking the name up, so a name can't hide one),
//   * takes so many connections in all, per visitor and per page, and gives up on ones that don't answer.
//
//   WISP_OFF=1              no relay at all (Halo doesn't need it)
//   WISP_MAX_CONNECTIONS    at once, everyone together (default 400)
//   WISP_MAX_PER_IP         at once from one address (default 60: a school is one address)
//   WISP_STREAMS_PER_CONN   connections one browser tab may have open through it (default 256)
//   WISP_STREAMS_PER_HOST   ... to one website (default 64)
//   WISP_PORTS              ports it may go to, e.g. 80,443,8000-8999
//   WISP_PORT_BLACKLIST     instead of WISP_PORTS: every port except these
//   WISP_ORIGINS            other sites whose pages may use it, separated by commas
//   WISP_DNS_SERVERS, WISP_DNS_TTL, WISP_SEND_BUFFER, WISP_BLOCK_ADS=0, WISP_LOG=debug|info|warn|error
import net from "node:net";
import { server as wisp, logging } from "@mercuryworkshop/wisp-js/server";
import { makeResolver } from "./dns.js";

const env = (k) => (process.env[k] || "").trim(), num = (k, d) => (env(k) !== "" && Number.isFinite(Number(env(k))) ? Number(env(k)) : d), on = (k) => /^(1|true|yes|on)$/i.test(env(k));
const list = (k) => env(k).split(",").map((x) => x.trim()).filter(Boolean);
// "80,443,8000-8999" -> [80, 443, [8000, 8999]]
export const ports = (text) => String(text).split(",").map((x) => x.trim()).filter(Boolean).map((x) => { const [a, b] = x.split("-").map(Number); return Number.isInteger(a) && a > 0 && a < 65536 ? (Number.isInteger(b) ? [a, Math.min(b, 65535)] : a) : null; }).filter((x) => x !== null);
const WEB = "80,81,443,591,2052,2053,2082,2083,2086,2087,2095,2096,3000,4430,5000,5001,7443,8000-8100,8181,8443,8800,8880,8888,9000,9443";
const ADS = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|googletagservices\.com|adnxs\.com|adsrvr\.org|taboola\.com|outbrain\.com|criteo\.com|exoclick\.com|popads\.net|popcash\.net|adsterra\.com|propellerads\.com|rubiconproject\.com|openx\.net|pubmatic\.com|casalemedia\.com|scorecardresearch\.com|quantserve\.com)$/i;

const CONNECT_MS = 12000, IDLE_MS = 10 * 60 * 1000, FULL = 64;
// One connection out. The library's own has no time limit: a website that never answers kept its place for minutes.
class Out {
  constructor(hostname, port) { this.hostname = hostname; this.port = port; this.got = []; this.over = false; this.wake = () => {}; }
  connect(ip) {
    return new Promise((ok, no) => {
      const s = (this.socket = net.connect({ host: ip, port: this.port, noDelay: true })), slow = setTimeout(() => s.destroy(new Error("no answer")), CONNECT_MS);
      s.once("connect", () => { clearTimeout(slow); s.setTimeout(IDLE_MS, () => s.destroy()); ok(); });
      s.on("data", (d) => { this.got.push(d); if (this.got.length >= FULL) s.pause(); this.wake(); });
      s.on("error", no); s.on("close", () => { clearTimeout(slow); this.over = true; this.wake(); no(new Error("closed")); });
    });
  }
  async recv() { while (!this.got.length) { if (this.over) return null; await new Promise((ok) => (this.wake = ok)); } return this.got.shift(); }
  send(data) { return new Promise((ok) => (this.socket && !this.socket.destroyed && this.socket.writable ? this.socket.write(data, () => ok()) : ok())); }
  close() { const s = this.socket; if (!s || s.destroyed) return; s.end(); setTimeout(() => s.destroy(), 5000).unref(); }
  pause() { if (this.got.length >= FULL) this.socket?.pause(); }
  resume() { if (this.got.length < FULL) this.socket?.resume(); }
}

export function mountWisp(app, server, { clientIp }) {
  const off = env("ACCESS_PASSWORD") ? "password" : on("WISP_OFF") ? "off" : "", home = on("ALLOW_PRIVATE_HOSTS"); // the last one is for tests on your own computer
  const MAX = num("WISP_MAX_CONNECTIONS", 400), PER_IP = num("WISP_MAX_PER_IP", 60), others = list("WISP_ORIGINS").concat(env("APP_ORIGIN"), env("VIEW_ORIGIN")).filter(Boolean).map((o) => { try { return new URL(o).host.toLowerCase(); } catch { return ""; } });
  const servers = list("WISP_DNS_SERVERS").filter((x) => net.isIP(x));
  Object.assign(wisp.options, {
    allow_udp_streams: false, allow_private_ips: home, allow_loopback_ips: home, parse_real_ip: false,
    port_whitelist: env("WISP_PORT_BLACKLIST") || home ? null : ports(env("WISP_PORTS") || WEB), port_blacklist: env("WISP_PORT_BLACKLIST") ? ports(env("WISP_PORT_BLACKLIST")) : null,
    hostname_blacklist: env("WISP_BLOCK_ADS") === "0" ? null : [ADS], stream_limit_total: num("WISP_STREAMS_PER_CONN", 256), stream_limit_per_host: num("WISP_STREAMS_PER_HOST", 64), send_buffer_size: num("WISP_SEND_BUFFER", 128),
    dns_ttl: 5, dns_method: makeResolver({ ttlMs: num("WISP_DNS_TTL", 300) * 1000, servers: servers.length ? servers : null }), // the resolver keeps its own, better memory of names
  });
  logging.set_level({ debug: logging.DEBUG, info: logging.INFO, warn: logging.WARN, error: logging.ERROR }[env("WISP_LOG").toLowerCase()] ?? logging.ERROR);

  const open = new Map(); let total = 0, refused = 0; // address -> how many
  const sameSite = (req) => { let from; try { from = new URL(req.headers.origin).host.toLowerCase(); } catch { return false; } return from === String(req.headers.host || "").toLowerCase() || others.includes(from); };
  const why = (req, ip) => (off ? [403, off === "password" ? "The relay is off because this site has a password." : "The relay is turned off on this server."] : !sameSite(req) ? [403, "The relay only answers this site's own pages."] : total >= MAX ? [503, "The relay is full. Try again in a moment."] : (open.get(ip) || 0) >= PER_IP ? [429, "Too many connections from your network."] : null);

  // What a page can ask before (or after) it tries: a browser never tells a page why a WebSocket was turned down.
  app.get("/api/wisp", (req, res) => { const no = off || total >= MAX || (open.get(req.ip) || 0) >= PER_IP ? why({ headers: { origin: "http://x", host: "x" } }, req.ip) : null; res.json({ on: !no, reason: no?.[1] || "", people: total, most: MAX }); });
  app.get(["/wisp", "/wisp/"], (req, res) => res.status(426).set("Upgrade", "websocket").type("text").send("This is the relay for Scramjet and Ultraviolet. It only speaks WebSocket."));

  server.on("upgrade", (req, sock, head) => {
    if (req.url.split("?")[0] !== "/wisp/") return;
    const ip = clientIp(req), no = why(req, ip); sock.on("error", () => sock.destroy());
    if (no) { refused++; return void sock.end(`HTTP/1.1 ${no[0]} Refused\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(no[1])}\r\nConnection: close\r\n\r\n${no[1]}`); }
    total++; open.set(ip, (open.get(ip) || 0) + 1);
    // The library pings every 30 s. Nothing back three times in a row: the visitor is gone.
    let heard = -1, still = 0; const pulse = setInterval(() => { if (sock.bytesRead !== heard) { heard = sock.bytesRead; still = 0; } else if (++still >= 3) sock.destroy(); }, 31000); pulse.unref();
    sock.once("close", () => { clearInterval(pulse); total--; const n = open.get(ip) - 1; n > 0 ? open.set(ip, n) : open.delete(ip); });
    wisp.routeRequest(req, sock, head, { TCPSocket: Out });
  });
  return { stats: () => ({ on: !off, people: total, refused }) };
}
