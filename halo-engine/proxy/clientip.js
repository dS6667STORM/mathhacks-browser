'use strict';
// Working out who a visitor is, for rate limiting.

const net = require('net');

// Which "address" to count a visitor as. An IPv6 visitor usually controls a whole /64, so
// counting each full address would let one person dodge the limit by changing the last
// 64 bits. IPv6 addresses are therefore grouped by their first 64 bits.
function limitKey(ip) {
  const s = String(ip || 'unknown');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(s);
  if (mapped) return mapped[1];
  if (!net.isIPv6(s.replace(/%.*$/, ''))) return s;
  // Expand "::" and keep the first four groups.
  const [head, tail = ''] = s.replace(/%.*$/, '').toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = s.includes('::') ? h.concat(new Array(Math.max(0, 8 - h.length - t.length)).fill('0'), t) : h;
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

// The visitor's address. With `hops` = 0 it is the connection's own. With hops = N, the
// Nth address from the right in X-Forwarded-For (each proxy you control adds one on the
// right); if the header is shorter than that, the connection's own address is used.
function clientIp(req, hops) {
  if (hops > 0) {
    const parts = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (parts.length >= hops) return parts[parts.length - hops];
  }
  return req.socket.remoteAddress || 'unknown';
}

// Compares two secrets without leaking, through timing, how many leading characters matched.
function sameSecret(a, b) {
  const crypto = require('crypto');
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = { limitKey, clientIp, sameSecret };
