// What Task Manager and Settings > About show about the real computer: processor, memory, and what this site's own
// programs use. server.js only answers someone sitting at this computer (atHome), never a visitor from elsewhere.
import os from "node:os";

const CORES = os.cpus().length || 1, spent = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const count = () => { let idle = 0, all = 0; for (const c of os.cpus()) { for (const k in c.times) all += c.times[k]; idle += c.times.idle; } return { idle, all, own: spent(), at: Date.now() }; };
let was = count(), cpu = 0, own = 0;

export async function system(halo) {
  halo.look(); if (Date.now() - was.at > 5000) { was = count(); await new Promise((r) => setTimeout(r, 350)); } // nobody asked for a while: measure afresh
  const now = count(); if (now.at - was.at >= 300) { cpu = now.all > was.all ? 100 * (1 - (now.idle - was.idle) / (now.all - was.all)) : cpu; own = Math.max(0, (now.own - was.own) / (now.at - was.at) * 100 / CORES); was = now; }
  const s = halo.stats(), c = os.cpus()[0] || {}, mb = (n) => Math.round((n || 0) / 1048576), one = (n) => Math.round((n || 0) * 10) / 10;
  return {
    cpu: one(cpu), cores: CORES, model: String(c.model || "").replace(/\((R|TM)\)/gi, "").replace(/\s+(CPU)?\s*@.*$/, "").replace(/\s{2,}/g, " ").trim(), mhz: c.speed || 0,
    memory: { used: mb(os.totalmem() - os.freemem()), total: mb(os.totalmem()) }, uptime: Math.round(os.uptime()), platform: { win32: "Windows", darwin: "macOS", linux: "Linux" }[process.platform] || process.platform, net: s.net,
    programs: [{ name: "Math Hacks server", pid: process.pid, cpu: one(own), mb: mb(process.memoryUsage().rss) }, ...s.load.map((e, i) => ({ name: "Halo engine" + (s.load.length > 1 ? " " + (i + 1) : ""), pid: e.pid, cpu: one(e.cpu), mb: mb(e.rss) }))],
  };
}

// Is this request from someone at this very computer? Anything that came through a tunnel or another server says so in its headers.
export const atHome = (req) => /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(req.socket.remoteAddress || "") && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || "") && !["x-forwarded-for", "x-forwarded-host", "x-real-ip", "forwarded", "via", "cf-connecting-ip", "cf-ray"].some((h) => req.headers[h]);
