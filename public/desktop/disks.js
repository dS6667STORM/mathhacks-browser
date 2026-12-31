/* Folders of the real computer, next to the desktop's own files (Files, "This PC"). The browser asks before it shares one, and
   asks again after it was closed. Files are opened, copied and saved; nothing is ever deleted or renamed from here.
   A path looks like disk:<id>/folder/file.txt. Chrome, Edge and Opera on a computer can do this; others don't offer it. */
(() => {
  "use strict";
  const can = typeof window.showDirectoryPicker === "function" && !!window.indexedDB, TEXT = /\.(txt|md|js|css|html?|json|csv|log|xml|py|sh|ini)$/i;
  let db = null; const store = (mode) => (db ||= new Promise((ok, no) => { const r = indexedDB.open("mhos-disks", 1); r.onupgradeneeded = () => r.result.createObjectStore("disks", { keyPath: "id" }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })).then((d) => d.transaction("disks", mode).objectStore("disks"));
  const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  // Connected folders get letters from D on, like drives.
  const all = async () => (can ? (await ask((await store("readonly")).getAll())).sort((a, b) => a.at - b.at).map((d, i) => ({ ...d, letter: String.fromCharCode(68 + (i % 22)) + ":", path: "disk:" + d.id })) : []);
  async function add() {
    const handle = await window.showDirectoryPicker({ id: "mhos" }); for (const d of await all()) if (await d.handle.isSameEntry(handle)) return d.path;
    const id = Math.random().toString(36).slice(2, 10); await ask((await store("readwrite")).put({ id, name: handle.name || "Drive", handle, at: Date.now() })); return "disk:" + id;
  }
  const forget = async (id) => ask((await store("readwrite")).delete(id));
  const split = (p) => { const m = /^disk:([^/]+)(.*)$/.exec(p); return { id: m[1], rest: m[2].split("/").filter(Boolean) }; }, up = (p) => { const { id, rest } = split(p); return ["disk:" + id, ...rest.slice(0, -1)].join("/"); }, base = (p) => split(p).rest.pop() || "";
  async function dir(path, write) {
    const { id, rest } = split(path), d = (await all()).find((x) => x.id === id), o = { mode: write ? "readwrite" : "read" }; if (!d) throw new Error("gone");
    let h = d.handle; if ((await h.queryPermission(o)) !== "granted" && (await h.requestPermission(o)) !== "granted") throw new Error("refused");
    for (const n of rest) h = await h.getDirectoryHandle(n); return h;
  }
  const kind = (name) => { const k = FS.kind(name, ""); return k === "text" && !TEXT.test(name) ? "file" : k; };
  async function list(path) {
    const out = []; for await (const [name, handle] of (await dir(path)).entries()) { if (/^\.|^(desktop\.ini|thumbs\.db)$|^~\$/i.test(name)) continue; const folder = handle.kind === "directory", k = folder ? "folder" : kind(name); out.push({ path: path + "/" + name, name, kind: k, dir: folder, icon: k, size: 0, time: 0, handle }); if (out.length >= 3000) break; }
    return out;
  }
  const file = async (path) => (await (await dir(up(path))).getFileHandle(base(path))).getFile();
  const there = async (h, name) => h.getFileHandle(name).then(() => true, (e) => e.name === "TypeMismatchError");
  // Saves next to what is there; replaces a file only when told to.
  async function put(folder, name, data, replace) {
    const h = await dir(folder, true); let n = name; if (!replace) { const m = /^(.*?)(\.[^.]+)?$/.exec(name); for (let i = 2; await there(h, n); i++) n = `${m[1]} (${i})${m[2] || ""}`; }
    const w = await (await h.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); return folder + "/" + n;
  }
  async function folder(path, name) { const h = await dir(path, true); let n = name; for (let i = 2; await h.getDirectoryHandle(n).then(() => true, (e) => e.name === "TypeMismatchError"); i++) n = `${name} (${i})`; await h.getDirectoryHandle(n, { create: true }); return path + "/" + n; }
  const why = (e) => (e?.name === "AbortError" ? "" : e?.message === "refused" || e?.name === "NotAllowedError" ? "Your browser didn't get permission." : e?.message === "gone" || e?.name === "NotFoundError" ? "It was moved, renamed or unplugged." : e?.name === "SecurityError" ? "Your browser doesn't share that folder." : "Your browser couldn't read it.");
  window.DISKS = { can, all, add, forget, list, file, put, folder, up, base, split, why, is: (p) => typeof p === "string" && p.startsWith("disk:"), wipe: () => indexedDB.deleteDatabase("mhos-disks") };
})();
