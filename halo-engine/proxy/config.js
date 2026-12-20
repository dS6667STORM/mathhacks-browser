'use strict';
// Halo Engine settings, read once from environment variables and checked.
// A bad value never crashes the engine: it falls back to the default and says so.

const warnings = [];

function int(name, def, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    warnings.push(`${name}=${JSON.stringify(raw)} is not a whole number from ${min} to ${max}; using ${def}`);
    return def;
  }
  return n;
}
function bool(name, def = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  return /^(1|true|yes|on)$/i.test(raw);
}
function trustHops(name) {
  const raw = (process.env[name] || '').trim();
  if (!raw || /^(0|false|no|off)$/i.test(raw)) return 0;
  if (/^(true|yes|on)$/i.test(raw)) return 1;
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 1 && n <= 10) return n;
  warnings.push(`${name}=${JSON.stringify(raw)} must be a number of proxies from 0 to 10; using 0`);
  return 0;
}
function oneOf(name, def, allowed) {
  const raw = (process.env[name] || '').toLowerCase();
  if (!raw) return def;
  if (!allowed.includes(raw)) {
    warnings.push(`${name}=${JSON.stringify(raw)} must be one of ${allowed.join(', ')}; using ${def}`);
    return def;
  }
  return raw;
}

const config = {
  // Requests per second one address may make through /p/ (0 = no limit), and how many
  // it may make at once in a burst. Turn this on when the engine is hosted publicly.
  rateLimit: int('RATE_LIMIT', 0, { max: 100000 }),
  rateBurst: int('RATE_BURST', 0, { max: 1000000 }),
  // Trust X-Forwarded-For for the visitor's address (only behind a proxy you control).
  // 0 = off. N = this many proxies you control sit in front, so the visitor's address is the
  // Nth from the right in X-Forwarded-For. (The left-most entry is typed by the visitor and
  // can be anything, so it is never trusted.) `1`/`true` mean one proxy.
  trustProxy: trustHops('TRUST_PROXY'),
  // How long a shutdown waits for open requests before closing them (ms).
  shutdownGraceMs: int('SHUTDOWN_GRACE_MS', 10000, { max: 600000 }),
  // "text" (default) or "json" (one object per line, for log collectors).
  logFormat: oneOf('LOG_FORMAT', 'text', ['text', 'json']),
  // 1 logs one line per request.
  accessLog: bool('ACCESS_LOG'),
  // Password for the whole engine. Set this on any copy that is reachable from the internet.
  accessPassword: process.env.ACCESS_PASSWORD || '',
  // 1 = start without a password even on a hosting platform (an open proxy: not advised).
  allowOpenAccess: bool('ALLOW_OPEN_ACCESS'),
  // Protects /metrics. Without it, /metrics answers only requests from this machine.
  metricsToken: process.env.METRICS_TOKEN || '',
};
if (config.accessPassword && config.accessPassword.length < 8) warnings.push('ACCESS_PASSWORD is shorter than 8 characters; use a longer one');
if (config.rateLimit && !config.rateBurst) config.rateBurst = Math.max(20, config.rateLimit * 4);

module.exports = { config, warnings };
