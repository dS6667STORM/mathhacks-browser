'use strict';
// A per-address token bucket. Each address gets `burst` requests up front and earns
// `perSecond` more every second. Memory stays bounded: idle addresses are swept, and
// the table is capped so a flood of different addresses can't grow it forever.

function createLimiter({ perSecond, burst, maxKeys = 50000, now = Date.now }) {
  const buckets = new Map(); // key -> { tokens, at }
  let lastSweep = now();

  function sweep(t) {
    lastSweep = t;
    const idleMs = Math.max(60000, (burst / perSecond) * 1000 * 2);
    for (const [k, b] of buckets) if (t - b.at > idleMs) buckets.delete(k);
  }

  // Returns { ok: true } or { ok: false, retryAfter: seconds }.
  function take(key) {
    const t = now();
    if (t - lastSweep > 30000 || buckets.size > maxKeys) {
      sweep(t);
      if (buckets.size > maxKeys) buckets.clear(); // still too many: start over rather than grow
    }
    let b = buckets.get(key);
    if (!b) { b = { tokens: burst, at: t }; buckets.set(key, b); }
    else {
      b.tokens = Math.min(burst, b.tokens + ((t - b.at) / 1000) * perSecond);
      b.at = t;
    }
    if (b.tokens >= 1) { b.tokens -= 1; return { ok: true }; }
    return { ok: false, retryAfter: Math.max(1, Math.ceil((1 - b.tokens) / perSecond)) };
  }

  return { take, size: () => buckets.size };
}

module.exports = { createLimiter };
