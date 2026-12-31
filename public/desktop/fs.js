/* The file system of Math Hacks OS, kept in this browser and shared by the desktop and every app.
   A folder is an object, a text file is a string. Pictures, music and other real files are kept in IndexedDB,
   and the tree holds a short reference to them. */
(() => {
  "use strict";
  const HOME = "/home/student", REF = "\u0001";
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), isDir = (n) => n !== null && typeof n === "object";
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem("mhos." + k)) ?? d; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem("mhos." + k, JSON.stringify(v)); return true; } catch { return false; } };
  const link = (url, type, size) => `${REF}link|${url}|${type}|${size}`;
  const PICS = { "Meadow.jpg": "meadow", "Tide.jpg": "tide", "Ember.jpg": "ember", "Fern.jpg": "fern", "Dusk.jpg": "dusk" };
  const fresh = () => ({ home: { student: { Desktop: {}, Documents: { "Welcome.txt": "Welcome to Math Hacks OS.\n\nFiles you make or drop onto the desktop are saved in this browser.\nRight-click almost anything to see what you can do with it.\n" }, Downloads: {}, Music: {}, Pictures: Object.fromEntries(Object.entries(PICS).map(([n, f]) => [n, link(`/desktop/wallpapers/${f}.jpg`, "image/jpeg", 0)])), Videos: {} } }, etc: { "os-release": 'NAME="Math Hacks OS"\nVERSION="7.1"\n', hostname: "mathhacks\n" }, tmp: {} });
  let root = get("fs", null) || fresh(), times = get("times", {}), bin = get("trash", []);
  { // folders added since an earlier version
    const h = root.home?.student; if (!isDir(h)) root = fresh(); else for (const [k, v] of Object.entries(fresh().home.student)) if (!own(h, k)) h[k] = v; else if (k === "Pictures" && isDir(h[k]) && !Object.keys(h[k]).length) h[k] = v;
  }

  if (window === window.top && isDir(root.tmp)) for (const k of Object.keys(root.tmp)) if (typeof root.tmp[k] === "string" && root.tmp[k].startsWith(REF + "link|blob:")) delete root.tmp[k]; // addresses from last time

  const listeners = new Set(), tell = () => listeners.forEach((f) => f());
  addEventListener("storage", (e) => { if (!/^mhos\.(fs|times|trash)$/.test(e.key || "")) return; root = get("fs", null) || fresh(); times = get("times", {}); bin = get("trash", []); tell(); });
  function save() { const ok = put("fs", root); put("times", times); put("trash", bin); tell(); return ok; }

  const parts = (p) => p.split("/").filter(Boolean);
  function resolve(path, cwd = HOME) {
    const p = path === "~" || path.startsWith("~/") ? HOME + path.slice(1) : path.startsWith("/") ? path : cwd + "/" + path, out = [];
    for (const x of p.split("/")) { if (!x || x === ".") continue; if (x === "..") out.pop(); else out.push(x); }
    return "/" + out.join("/");
  }
  const node = (path) => parts(path).reduce((n, p) => (isDir(n) && own(n, p) ? n[p] : undefined), root);
  const base = (path) => parts(path).pop() || "/", up = (path) => "/" + parts(path).slice(0, -1).join("/");
  const badName = (n) => !n || n === "." || n === ".." || n === "__proto__" || /[\/\u0001]/.test(n) || n.length > 120;
  const ref = (n) => { if (typeof n !== "string" || n[0] !== REF) return null; const [how, id, type, size] = n.slice(1).split("|"); return { how, id, type, size: +size || 0 }; };
  const join = (d, n) => (d === "/" ? "/" + n : d + "/" + n);
  const system = (path) => (HOME + "/").startsWith(path + "/") || path === "/" || Object.keys(fresh().home.student).some((k) => path === HOME + "/" + k);

  function write(path, value) {
    const d = node(up(path)), n = base(path);
    if (!isDir(d) || badName(n) || (!isDir(value) && isDir(d[n]))) return false;
    const old = d[n]; d[n] = value; times[path] = Date.now();
    if (save()) return true;
    if (old === undefined) delete d[n]; else d[n] = old; save(); return false; // storage is full: undo
  }
  function drop(path) { const d = node(up(path)), n = base(path); if (!isDir(d) || !own(d, n)) return false; delete d[n]; for (const k in times) if (k === path || k.startsWith(path + "/")) delete times[k]; return true; }
  const remove = (path) => drop(path) && (save(), true);
  // "Notes.txt" -> "Notes (2).txt" when the name is taken
  function unique(dir, name) { const d = node(dir); if (!isDir(d) || !own(d, name)) return name; const m = /^(.*?)(\.[^.]+)?$/.exec(name); let i = 2; while (own(d, `${m[1]} (${i})${m[2] || ""}`)) i++; return `${m[1]} (${i})${m[2] || ""}`; }
  const inside = (path, dir) => dir === path || (dir + "/").startsWith(path + "/");
  function copy(from, dir) { const n = node(from); if (n === undefined || !isDir(node(dir)) || (isDir(n) && inside(from, dir))) return null; const to = join(dir, unique(dir, base(from))); return write(to, isDir(n) ? structuredClone(n) : n) ? to : null; }
  function move(from, dir) { if (up(from) === dir) return from; const n = node(from); if (n === undefined || system(from) || !isDir(node(dir)) || inside(from, dir)) return null; const to = join(dir, unique(dir, base(from))); if (!write(to, n)) return null; remove(from); return to; }
  function rename(path, name) { const d = node(up(path)); if (badName(name) || system(path) || !isDir(d) || own(d, name)) return null; const old = base(path), next = {}; for (const k of Object.keys(d)) next[k === old ? name : k] = d[k]; for (const k of Object.keys(d)) delete d[k]; Object.assign(d, next); times[join(up(path), name)] = Date.now(); delete times[path]; save(); return join(up(path), name); }

  const TYPES = { pdf: /\.pdf$/i, comic: /\.cbz$/i, doc: /\.page$/i, table: /\.(sheet|csv)$/i, image: /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i, audio: /\.(mp3|wav|ogg|m4a|flac|aac)$/i, video: /\.(mp4|webm|mov|m4v|mkv)$/i, text: /\.(txt|md|js|css|html?|json|csv|log|xml|py|sh|ini)$|^[^.]+$/i };
  function kind(name, n) { if (isDir(n)) return "folder"; const r = ref(n); if (r) { const t = r.type.split("/")[0]; if (/^(image|audio|video)$/.test(t)) return t; } for (const k in TYPES) if (TYPES[k].test(name)) return r && /^(text|doc|table)$/.test(k) ? "file" : k; return r ? "file" : "text"; }
  const FOLDERS = { Desktop: "desktop", Documents: "documents", Downloads: "downloads", Pictures: "pictures", Music: "musicdir", Videos: "videos" };
  function info(path) { const n = node(path), name = base(path), k = kind(name, n), r = ref(n); return { path, name, kind: k, dir: k === "folder", size: isDir(n) ? Object.keys(n).length : r ? r.size : new Blob([n || ""]).size, time: times[path] || 0, icon: k === "folder" ? (up(path) === HOME && FOLDERS[name]) || (path === HOME ? "home" : path === "/" ? "pc" : "folder") : k }; }
  const list = (path) => { const n = node(path); return isDir(n) ? Object.keys(n).map((k) => info(join(path, k))) : []; };

  /* real files */
  let db = null;
  const store = (mode) => (db ||= new Promise((ok, no) => { const r = indexedDB.open("mhos", 1); r.onupgradeneeded = () => r.result.createObjectStore("files"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })).then((d) => d.transaction("files", mode).objectStore("files"));
  const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function add(dir, file) {
    const name = unique(dir, file.name.replace(/[\/\u0001]/g, "_").slice(0, 120) || "File");
    if (TYPES.text.test(name) && file.size < 200000 && !/^(image|audio|video)/.test(file.type)) return write(join(dir, name), (await file.text()).replace(/^\u0001/, "")) ? join(dir, name) : null;
    const id = crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now();
    await ask((await store("readwrite")).put(file, id));
    return write(join(dir, name), `${REF}blob|${id}|${(file.type || "application/octet-stream").replace(/\|/g, "")}|${file.size}`) ? join(dir, name) : null;
  }
  const urls = new Map();
  async function url(path) {
    const n = node(path), r = ref(n);
    if (!r) return typeof n === "string" ? URL.createObjectURL(new Blob([n], { type: /\.svg$/i.test(path) ? "image/svg+xml" : "text/plain" })) : null;
    if (r.how === "link") return r.id;
    if (!urls.has(r.id)) { const b = await ask((await store("readonly")).get(r.id)); if (!b) return null; urls.set(r.id, URL.createObjectURL(b)); }
    return urls.get(r.id);
  }
  async function sweep() { // forget stored files nothing points to any more
    const used = new Set(), walk = (n) => { if (isDir(n)) Object.values(n).forEach(walk); else { const r = ref(n); if (r?.how === "blob") used.add(r.id); } }; walk(root); bin.forEach((b) => walk(b.node));
    try { const s = await store("readwrite"); for (const k of await ask(s.getAllKeys())) if (!used.has(k)) s.delete(k); } catch {}
  }

  window.FS = {
    HOME, resolve, node, isDir, base, up, join, badName, system, info, list, write, remove, unique, copy, move, rename, add, url, kind, ref,
    // the file itself, whatever it is stored as
    async file(path) { const n = node(path), r = ref(n), name = base(path); if (n === undefined || isDir(n)) return null; if (!r) return new File([n], name, { type: "text/plain" }); const b = r.how === "link" ? await (await fetch(r.id)).blob() : await ask((await store("readonly")).get(r.id)); return b ? new File([b], name, { type: b.type }) : null; },
    // a file that stays where it is (a real folder): kept in /tmp by its address until the desktop is closed
    alias(url, name, type, size) { if (!isDir(root.tmp)) root.tmp = {}; const p = join("/tmp", unique("/tmp", name)); return write(p, link(url, type || "application/octet-stream", size)) ? p : null; },
    mkdir: (p) => node(p) === undefined && write(p, {}),
    text: (p) => { const n = node(p); return typeof n === "string" && !ref(n) ? n : null; },
    trash(path) { const n = node(path); if (n === undefined || system(path)) return false; bin.push({ id: Math.random().toString(36).slice(2), name: base(path), from: up(path), at: Date.now(), node: n }); drop(path); save(); return true; },
    bin: () => bin.map((b) => ({ ...b, kind: kind(b.name, b.node) })),
    restore(id) { const b = bin.find((x) => x.id === id); if (!b) return null; const dir = isDir(node(b.from)) ? b.from : HOME; const to = join(dir, unique(dir, b.name)); if (!write(to, b.node)) return null; bin = bin.filter((x) => x !== b); save(); return to; },
    purge(id) { bin = id ? bin.filter((b) => b.id !== id) : []; save(); sweep(); },
    clip: (v) => (v === undefined ? get("clip", null) : put("clip", v)),
    paste(dir) { const c = get("clip", null), done = []; if (!c) return done; for (const p of c.paths) { const to = c.cut ? move(p, dir) : copy(p, dir); if (to) done.push(to); } if (c.cut) put("clip", null); return done; },
    find(q, from = HOME, max = 40) { const out = []; q = q.toLowerCase(); (function go(p) { for (const f of list(p)) { if (out.length >= max) return; if (f.name.toLowerCase().includes(q)) out.push(f); if (f.dir) go(f.path); } })(from); return out; },
    size: (n) => (n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : n < 1073741824 ? (n / 1048576).toFixed(1) + " MB" : (n / 1073741824).toFixed(n < 107374182400 ? 1 : 0) + " GB"),
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    // every stored file, for a backup, and back again
    async dump() { const s = await store("readonly"), [keys, vals] = await Promise.all([ask(s.getAllKeys()), ask(s.getAll())]), out = {}; for (let i = 0; i < keys.length; i++) if (vals[i] instanceof Blob) out[keys[i]] = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(vals[i]); }); return out; },
    async load(files) { const list = await Promise.all(Object.entries(files).map(async ([k, u]) => { if (!/^data:/.test(u)) throw new Error("That backup is damaged."); const m = /^data:([^;,]*)[^,]*,(.*)$/s.exec(u), raw = atob(m[2]), b = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); return [k, new Blob([b], { type: m[1] })]; })), s = await store("readwrite"); await ask(s.clear()); const t = await store("readwrite"); await Promise.all(list.map(([k, b]) => ask(t.put(b, k)))); },
    reset() { root = fresh(); times = {}; bin = []; save(); sweep(); },
  };
})();
