'use strict';
// Keeps the shared file cache (cache.js) on disk, so a restart doesn't start cold.
//
// Only what cache.js holds goes in: static files that are safe to share, never anything personal.
// One small file per entry, written once when it is captured. At start the newest ones are read back
// into memory. If the folder can't be written (a read-only host), the cache simply stays in memory.
//   DISK_CACHE_MB  how much to keep (default 192; 0 turns it off)
//   DISK_CACHE_DIR where (default: data/cache next to the engine)

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX = (process.env.DISK_CACHE_MB !== undefined && process.env.DISK_CACHE_MB !== '' ? Number(process.env.DISK_CACHE_MB) || 0 : 192) * 1024 * 1024;
const DIR = process.env.DISK_CACHE_DIR || path.join(__dirname, '..', 'data', 'cache');
const SMALL = 256; // files under this many bytes aren't worth a write

let on = MAX > 0;
const READER = Number(process.env.HALO_ENGINE || 0) > 0; // with several engines, only the first one writes
let total = 0;
const files = new Map(); // name -> size, oldest first
const queue = [];
let busy = 0;

const nameOf = (key) => crypto.createHash('sha1').update(key).digest('hex').slice(0, 28);

function pack(e) {
  const head = Buffer.from(JSON.stringify({ key: e.key, headers: e.headers, raw: e.raw, storedAt: e.storedAt, expires: e.expires, staleUntil: e.staleUntil, encoding: e.encoding }));
  const size = Buffer.alloc(8);
  size.write('PDC1', 0, 'latin1');
  size.writeUInt32BE(head.length, 4);
  return [size, head, e.body];
}
function unpack(buf) {
  if (buf.length < 8 || buf.toString('latin1', 0, 4) !== 'PDC1') return null;
  const n = buf.readUInt32BE(4);
  if (8 + n > buf.length) return null;
  try {
    const e = JSON.parse(buf.toString('utf8', 8, 8 + n));
    if (typeof e.key !== 'string' || !e.raw || !e.headers) return null;
    e.body = buf.subarray(8 + n);
    e.refreshing = false;
    return e;
  } catch { return null; }
}

function forget(name) {
  const size = files.get(name);
  if (size === undefined) return;
  files.delete(name);
  total -= size;
  if (!READER) fs.unlink(path.join(DIR, name), () => {});
}

async function work() {
  while (queue.length && on) {
    const e = queue.shift();
    const name = nameOf(e.key), parts = pack(e), size = parts.reduce((a, b) => a + b.length, 0), tmp = path.join(DIR, name + '.tmp');
    try {
      // Written under another name first: a crash halfway never leaves half a file behind.
      await fs.promises.writeFile(tmp, Buffer.concat(parts));
      await fs.promises.rename(tmp, path.join(DIR, name));
      if (files.has(name)) { total -= files.get(name); files.delete(name); }
      files.set(name, size);
      total += size;
      for (const old of files.keys()) { if (total <= MAX) break; if (old !== name) forget(old); }
    } catch (err) {
      fs.unlink(tmp, () => {});
      if (['EROFS', 'EACCES', 'ENOSPC', 'EDQUOT', 'ENOENT'].includes(err.code)) { on = false; queue.length = 0; }
    }
  }
}
function save(e) {
  if (!on || READER || e.body.length < SMALL || queue.length > 400) return;
  queue.push(e);
  if (busy < 2) { busy++; work().finally(() => { busy--; }); }
}

// Reads the newest entries back, newest last, up to `room` bytes. `add` puts one in the cache.
async function restore(add, room) {
  if (!on) return 0;
  try { await fs.promises.mkdir(DIR, { recursive: true }); } catch { on = false; return 0; }
  let list;
  try {
    list = await Promise.all((await fs.promises.readdir(DIR)).filter((n) => /^[\da-f]{28}$/.test(n)).map(async (n) => { const s = await fs.promises.stat(path.join(DIR, n)).catch(() => null); return s && { n, size: s.size, at: s.mtimeMs }; }));
  } catch { return 0; }
  list = list.filter(Boolean).sort((a, b) => b.at - a.at);
  const now = Date.now();
  let used = 0, got = 0;
  const keep = [], inMemory = [];
  for (const f of list) {
    if (used + f.size > MAX || now - f.at > 8 * 24 * 3600 * 1000) { if (!READER) fs.unlink(path.join(DIR, f.n), () => {}); continue; }
    used += f.size;
    keep.push(f);
    if (used <= room) inMemory.push(f);
  }
  for (const f of keep.reverse()) if (!files.has(f.n)) { files.set(f.n, f.size); total += f.size; }
  // A few at a time, so the first requests after a start aren't held up.
  for (let i = inMemory.length; i > 0; i -= 12) {
    await Promise.all(inMemory.slice(Math.max(0, i - 12), i).map(async (f) => {
      const buf = await fs.promises.readFile(path.join(DIR, f.n)).catch(() => null);
      const e = buf && unpack(buf);
      if (!e || e.staleUntil < Date.now()) return forget(f.n);
      if (add(e)) got++;
    }));
  }
  return got;
}

async function flush() { while (on && (queue.length || busy)) await new Promise((r) => setTimeout(r, 20)); }
function clear() { queue.length = 0; for (const n of [...files.keys()]) forget(n); }

module.exports = { save, restore, clear, flush, stats: () => ({ on, files: files.size, mb: +(total / 1048576).toFixed(1) }), _pack: pack, _unpack: unpack, dir: DIR };
