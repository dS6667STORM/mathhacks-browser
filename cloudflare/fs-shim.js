// Stands in for node:fs on Workers: files live in memory and are saved to Durable Object storage.
const files = new Map(), CHUNK = 1 << 20;
let storage;
export async function attach(s) {
  storage = s;
  const all = await s.list({ prefix: "f:" });
  const parts = new Map();
  for (const [k, v] of all) { const [, p, i] = k.split(":"); (parts.get(p) || parts.set(p, []).get(p))[+i] = v; }
  for (const [p, list] of parts) files.set(p, Buffer.concat(list));
}
const persist = (p) => {
  const b = files.get(p);
  for (let i = 0; i * CHUNK < b.length; i++) storage.put(`f:${p}:${i}`, new Uint8Array(b.subarray(i * CHUNK, (i + 1) * CHUNK)));
  storage.list({ prefix: `f:${p}:` }).then((m) => { for (const k of m.keys()) if (+k.split(":")[2] * CHUNK >= b.length) storage.delete(k); });
};
export const get = (p) => files.get(p);
export function readFileSync(p, enc) {
  const b = files.get(p);
  if (!b) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
  return enc ? b.toString(enc) : b;
}
export function writeFileSync(p, data) { files.set(p, Buffer.from(data)); if (!p.endsWith(".tmp")) persist(p); }
export function renameSync(a, b) { files.set(b, files.get(a)); files.delete(a); persist(b); }
export function mkdirSync() {}
export default { readFileSync, writeFileSync, renameSync, mkdirSync };
