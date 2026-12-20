'use strict';
// End-to-end encryption of page addresses between the browser UI and this server.
//
// When it's switched on, the UI and the server agree on a secret key with an
// ECDH (P-256) key exchange: only public keys cross the network, so someone
// watching the traffic (a network filter, the café Wi-Fi) can't work the key out.
// The UI then encrypts the address of each page you open, and each search
// suggestion lookup, with AES-256-GCM:
//
//   /p/e/<key id>/<base64url(12-byte IV | ciphertext | 16-byte tag)>
//
// The server decrypts it and loads the page as usual. Keys live in memory only,
// and are forgotten after a day without use (or when the server restarts).

const crypto = require('crypto');

const INFO = Buffer.from('engine-e2e-v1');
const IDLE_MS = 24 * 60 * 60 * 1000;
const MAX_KEYS = 5000;
const keys = new Map(); // key id -> { key, at }

function handshake(clientPubB64) {
  const clientPub = Buffer.from(String(clientPubB64 || ''), 'base64');
  if (clientPub.length !== 65 || clientPub[0] !== 4) throw new Error('bad public key');
  const ecdh = crypto.createECDH('prime256v1');
  const serverPub = ecdh.generateKeys();
  const shared = ecdh.computeSecret(clientPub);
  const key = Buffer.from(crypto.hkdfSync('sha256', shared, Buffer.alloc(0), INFO, 32));
  const id = crypto.randomBytes(12).toString('base64url');
  if (keys.size >= MAX_KEYS) prune(true);
  keys.set(id, { key, at: Date.now() });
  return { id, pub: serverPub.toString('base64') };
}

function prune(force) {
  const cutoff = Date.now() - IDLE_MS;
  for (const [id, e] of keys) if (e.at < cutoff) keys.delete(id);
  if (force && keys.size >= MAX_KEYS) {
    // Still full: drop the least recently used tenth.
    [...keys].sort((a, b) => a[1].at - b[1].at).slice(0, MAX_KEYS / 10).forEach(([id]) => keys.delete(id));
  }
}
setInterval(prune, 60 * 60 * 1000).unref();

// "/p/e/<id>/<token>" -> the real URL string, null if it can't be decrypted,
// or false if the key is unknown (expired, or the server restarted).
function decryptPath(urlPath) {
  const m = /^\/p\/e\/([\w-]{1,32})\/([\w-]+)/.exec(urlPath);
  if (!m) return null;
  const entry = keys.get(m[1]);
  if (!entry) return false;
  try {
    const buf = Buffer.from(m[2], 'base64url');
    if (buf.length < 12 + 16 + 1) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', entry.key, buf.subarray(0, 12));
    d.setAAD(Buffer.from(m[1]));
    d.setAuthTag(buf.subarray(buf.length - 16));
    const plain = Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]).toString('utf8');
    const u = new URL(plain);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    entry.at = Date.now();
    return u.href;
  } catch { return null; }
}

function forget(id) { keys.delete(id); }

module.exports = { handshake, decryptPath, forget };
