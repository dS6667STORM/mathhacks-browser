'use strict';
// Chrome Web Store extensions for the browser.
//
// Installing: the extension package (.crx) is downloaded from Google's update server
// (the same place every Chromium browser gets it from), unpacked into
// data/extensions/<id>/, and its manifest read.
//
// Running: The browser isn't Chrome, so extensions run on a compatibility layer
// (public/ext-runtime.js) that provides the common chrome.* APIs:
//  - content scripts + CSS are added to matching pages by the server as they stream through
//  - background scripts / service workers run in a hidden frame in the browser UI
//  - pop-ups and options pages are served from /__pd/ext/<id>/files/...
// Which extensions are on is per browser (the __pd_exts cookie, set by the UI).
//
// Firefox add-ons (Gecko's store) come from addons.mozilla.org instead: they're the same
// kind of WebExtension (a zip with a manifest.json), use `browser.*`, which the runtime
// also provides, and get a Chrome-style ID made from their Firefox ID, so everything
// else (turning them on, content scripts, pop-ups) works the same.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const { makeDoc, sendDoc, IMMUTABLE } = require('./docs');

const DIR = path.join(__dirname, '..', 'data', 'extensions');
const ID_RE = /^[a-p]{32}$/;
const MAX_CRX = 60 * 1024 * 1024;
const MAX_FILES = 8000;
const LOCAL_MARK = '.pd-local'; // marks an extension added from a file rather than the Web Store
const AMO_MARK = '.pd-amo'; // a Firefox add-on: { guid, slug, amo } (JSON)
const RUNTIME_FILE = path.join(__dirname, '..', 'public', 'ext-runtime.js');
// Checked at most every 2 s (it's in every page's address for the runtime script).
let runtimeVerCache = null;
let runtimeVerAt = 0;
const runtimeVer = () => {
  if (runtimeVerCache && Date.now() - runtimeVerAt < 2000) return runtimeVerCache;
  try { runtimeVerCache = Math.floor(fs.statSync(RUNTIME_FILE).mtimeMs).toString(36); } catch { runtimeVerCache = '0'; }
  runtimeVerAt = Date.now();
  return runtimeVerCache;
};

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};

// ---------- package format ----------
function zipStart(buf) {
  if (buf.length < 16) throw new Error('Package is empty');
  if (buf.toString('latin1', 0, 4) !== 'Cr24') {
    if (buf.readUInt32LE(0) === 0x04034b50) return 0; // plain zip
    throw new Error("That isn't an extension package");
  }
  const version = buf.readUInt32LE(4);
  if (version === 3) return 12 + buf.readUInt32LE(8);
  if (version === 2) return 16 + buf.readUInt32LE(8) + buf.readUInt32LE(12);
  throw new Error('Unsupported package version');
}

// Unpacking runs off the main thread (zlib's thread pool), so installing a big extension
// doesn't pause every page that's loading through the browser at the same moment.
const inflateRaw = require('util').promisify(zlib.inflateRaw);
async function unzip(zip) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Package is damaged');
  const count = zip.readUInt16LE(eocd + 10);
  if (count > MAX_FILES) throw new Error('Package has too many files');
  let p = zip.readUInt32LE(eocd + 16);
  const files = new Map();
  const jobs = [];
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('Package is damaged');
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const raw = zip.subarray(start, start + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) { files.set(name, null); jobs.push(inflateRaw(raw).then((out) => files.set(name, out))); }
  }
  await Promise.all(jobs);
  return files;
}

// Only plain relative paths inside the extension folder.
function safeRel(name) {
  const clean = path.posix.normalize(String(name).replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!clean || clean.startsWith('..') || clean.includes('\0')) return null;
  return clean;
}

function parseJson(text) {
  text = String(text).replace(/^\uFEFF/, '');
  try { return JSON.parse(text); } catch {}
  // Some manifests contain comments.
  return JSON.parse(text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || ''));
}

// ---------- reading an installed extension ----------
const loaded = new Map(); // id -> { manifest, messages, meta }

function extDir(id) { return path.join(DIR, id); }

function readFile(id, rel) {
  const r = safeRel(rel);
  if (!r) return null;
  try { return fs.readFileSync(path.join(extDir(id), r)); } catch { return null; }
}

function loadMessages(id, manifest) {
  const tryLocales = [manifest.default_locale, 'en', 'en_US', 'en_GB'].filter(Boolean);
  for (const loc of tryLocales) {
    const buf = readFile(id, `_locales/${loc}/messages.json`);
    if (!buf) continue;
    try {
      const raw = parseJson(buf.toString('utf8'));
      const out = {};
      for (const [k, v] of Object.entries(raw)) out[k.toLowerCase()] = v;
      return out;
    } catch {}
  }
  return {};
}

function msg(messages, text) {
  if (typeof text !== 'string') return text;
  return text.replace(/__MSG_([\w@]+)__/g, (m, key) => (messages[key.toLowerCase()] || {}).message || '');
}

function bestIcon(icons) {
  if (!icons) return null;
  if (typeof icons === 'string') return icons;
  const sizes = Object.keys(icons).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  const pick = sizes.find((s) => s >= 32) || sizes[sizes.length - 1];
  return pick ? icons[pick] : null;
}

function load(id) {
  if (loaded.has(id)) return loaded.get(id);
  const buf = readFile(id, 'manifest.json');
  if (!buf) return null;
  let manifest;
  try { manifest = parseJson(buf.toString('utf8')); } catch { return null; }
  const messages = loadMessages(id, manifest);
  const action = manifest.action || manifest.browser_action || manifest.page_action || null;
  const bg = manifest.background || {};
  let background = null;
  if (bg.service_worker) background = { kind: 'sw', file: bg.service_worker, module: bg.type === 'module' };
  else if (Array.isArray(bg.scripts) && bg.scripts.length) background = { kind: 'scripts', files: bg.scripts };
  else if (bg.page) background = { kind: 'page', file: bg.page };

  const meta = {
    id,
    name: msg(messages, manifest.name) || id,
    description: msg(messages, manifest.description) || '',
    version: String(manifest.version || ''),
    manifestVersion: manifest.manifest_version || 2,
    icon: bestIcon(manifest.icons) || (action && bestIcon(action.default_icon)) || null,
    action: action ? {
      popup: action.default_popup || null,
      icon: bestIcon(action.default_icon) || bestIcon(manifest.icons),
      title: msg(messages, action.default_title) || msg(messages, manifest.name),
    } : null,
    options: (manifest.options_ui && manifest.options_ui.page) || manifest.options_page || null,
    background,
    contentScripts: (manifest.content_scripts || []).map((cs) => ({
      matches: cs.matches || [],
      exclude: cs.exclude_matches || [],
      js: cs.js || [],
      css: cs.css || [],
      runAt: cs.run_at || 'document_idle',
      allFrames: !!cs.all_frames,
      world: cs.world === 'MAIN' ? 'MAIN' : 'ISOLATED',
    })),
    permissions: [...(manifest.permissions || []), ...(manifest.host_permissions || [])].filter((p) => typeof p === 'string'),
    theme: themeOf(id, manifest.theme, !!(geckoId(manifest) || fs.existsSync(path.join(extDir(id), AMO_MARK)))),
    local: fs.existsSync(path.join(extDir(id), LOCAL_MARK)),
    firefox: firefoxOf(id, manifest),
  };
  // Pre-compile match patterns once.
  const compiled = meta.contentScripts.map((cs) => ({
    inc: cs.matches.map(patternToRegex).filter(Boolean),
    exc: cs.exclude.map(patternToRegex).filter(Boolean),
  }));
  // `tag` goes in the address of the extension's scripts and stylesheets: its version
  // plus when it was installed, so the browser can keep them for good and still
  // picks up a reinstall (even of the same version).
  let stamp = '0';
  try { stamp = Math.floor(fs.statSync(path.join(extDir(id), 'manifest.json')).mtimeMs).toString(36); } catch {}
  const tag = encodeURIComponent(meta.version || '0') + '-' + stamp;
  const entry = { manifest, messages, meta, compiled, tag, docs: new Map() };
  loaded.set(id, entry);
  return entry;
}

// ---------- themes (https://developer.chrome.com/docs/extensions/reference/manifest/theme) ----------
// Colours are [r, g, b] or [r, g, b, alpha 0-1]; images are paths inside the extension.
// Firefox themes (https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/manifest.json/theme)
// use CSS colours (or Chrome-style [r, g, b] lists) and names of their own. Colours become
// [r, g, b, a] here; their names are kept (the UI knows both sets, see themeCss in
// public/script.js), apart from the old names Firefox itself still reads as newer ones.
const FIREFOX_OLD_KEYS = { accentcolor: 'frame', textcolor: 'tab_background_text' };
const NAMED_COLORS = {
  white: [255, 255, 255], black: [0, 0, 0], transparent: [0, 0, 0, 0], red: [255, 0, 0], blue: [0, 0, 255],
  green: [0, 128, 0], gray: [128, 128, 128], grey: [128, 128, 128],
};
function cssColor(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (NAMED_COLORS[s]) return NAMED_COLORS[s];
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    const n = h.match(/../g).map((x) => parseInt(x, 16));
    return n.length === 4 ? [n[0], n[1], n[2], n[3] / 255] : n;
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [+m[1], +m[2], +m[3], a];
  }
  return null;
}
function themeOf(id, theme, firefox) {
  if (!theme || typeof theme !== 'object') return null;
  const colors = {};
  const given = theme.colors || {};
  for (let [k, v] of Object.entries(given)) {
    if (!Array.isArray(v)) v = cssColor(v);
    if (!v) continue;
    if (firefox && FIREFOX_OLD_KEYS[k]) {
      if (given[FIREFOX_OLD_KEYS[k]] != null) continue; // the newer name wins
      k = FIREFOX_OLD_KEYS[k];
    }
    if (v.length < 3 || v.slice(0, 3).some((n) => typeof n !== 'number')) continue;
    const [r, g, b] = v.map((n) => Math.max(0, Math.min(255, Math.round(n))));
    const a = v.length > 3 && typeof v[3] === 'number' ? Math.max(0, Math.min(1, v[3])) : 1;
    colors[k] = [r, g, b, a];
  }
  const usable = (v) => {
    const rel = typeof v === 'string' && safeRel(v);
    return rel && fs.existsSync(path.join(extDir(id), rel)) ? rel : null;
  };
  const images = {};
  // Firefox: images.theme_frame (or the old headerURL) is the header picture, and
  // additional_backgrounds a list of more pictures layered over it.
  const imgs = Object.assign({}, theme.images || {});
  if (firefox && !imgs.theme_frame && typeof imgs.headerURL === 'string') imgs.theme_frame = imgs.headerURL;
  for (const [k, v] of Object.entries(imgs)) {
    if (Array.isArray(v)) {
      const list = v.map(usable);
      if (list.some(Boolean)) images[k] = list;
    } else if (usable(v)) images[k] = usable(v);
  }
  const props = {};
  for (const [k, v] of Object.entries(theme.properties || {})) {
    if (typeof v === 'string' || typeof v === 'number') props[k] = String(v);
    else if (Array.isArray(v) && v.every((x) => typeof x === 'string')) props[k] = v.slice(0, 15);
  }
  const tints = {};
  for (const [k, v] of Object.entries(theme.tints || {})) {
    if (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number')) tints[k] = v;
  }
  return { colors, images, properties: props, tints, firefox: !!firefox };
}

// ---------- match patterns (https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns) ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
function patternToRegex(p) {
  if (p === '<all_urls>') return /^(?:https?|wss?|ftp|file):\/\//;
  const m = /^(\*|https?|wss?|ftp|file|urn):\/\/([^/]*)(\/.*)?$/.exec(p);
  if (!m) return null;
  const scheme = m[1] === '*' ? 'https?' : m[1];
  const host = m[2];
  let hostRe;
  if (host === '*' || host === '') hostRe = '[^/]*';
  else if (host.startsWith('*.')) hostRe = '(?:[^/]*\\.)?' + esc(host.slice(2));
  else hostRe = esc(host);
  const pathRe = esc(m[3] || '/').replace(/\\\*/g, '.*');
  return new RegExp('^' + scheme + ':\\/\\/' + hostRe + '(?::\\d+)?' + pathRe + '$');
}

// ---------- extensions installed by default ----------
// uBlock Origin and Privacy Badger come with the browser. Extensions here can't block
// network requests themselves (no webRequest), so the server does it for them:
//  - uBlock Origin on: requests are checked against uBlock Origin's filter lists (proxy/adblock.js)
//  - Privacy Badger on: sites are sent "Do Not Track" and Global Privacy Control signals
const UBLOCK_ID = 'cjpalhdlnbpafiamejdnhcphjbkeiagm';
const PRIVACY_BADGER_ID = 'pkehgijcmpdhfbdbbnkijodmdjhbjlgp';
const DEFAULT_IDS = [UBLOCK_ID, PRIVACY_BADGER_ID];

async function fetchPackage(url, notFound, headers) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(60000), headers });
  if (res.status === 204 || res.status === 404) throw new Error(notFound);
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
  if (Number(res.headers.get('content-length')) > MAX_CRX) throw new Error('Extension is too big');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_CRX) throw new Error('Extension is too big');
  return buf;
}

// uBlock Origin is no longer on the Chrome Web Store, so it comes from its official
// GitHub releases (github.com/gorhill/uBlock), the Chromium build.
async function downloadUblock() {
  const gh = { 'user-agent': 'Browser', accept: 'application/vnd.github+json' };
  const res = await fetch('https://api.github.com/repos/gorhill/uBlock/releases/latest', { headers: gh, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Couldn't look up the latest uBlock Origin (HTTP ${res.status})`);
  const release = await res.json();
  const assets = release.assets || [];
  const asset = assets.find((a) => /\.chromium\.crx$/.test(a.name)) || assets.find((a) => /\.chromium\.zip$/.test(a.name));
  if (!asset) throw new Error("Couldn't find uBlock Origin's Chromium package");
  return fetchPackage(asset.browser_download_url, "Couldn't download uBlock Origin", { 'user-agent': 'Browser' });
}

// ---------- install ----------
const installing = new Map();
const REFRESH_MS = 24 * 60 * 60 * 1000;

// Already on this server (every new browser adds the default extensions, and people add
// ones another browser already has): hand it out straight away. Downloading and unpacking
// uBlock Origin again took ~2 s each time, and the page you'd opened meanwhile was reloaded
// once it finished. A copy older than a day is updated in the background, so updates still come.
function install(id) {
  if (!ID_RE.test(id)) return Promise.reject(new Error("That isn't a Chrome Web Store extension ID"));
  const have = !installing.has(id) && load(id);
  if (have && !have.meta.local) {
    let age = 0;
    try { age = Date.now() - fs.statSync(path.join(extDir(id), 'manifest.json')).mtimeMs; } catch {}
    if (age > REFRESH_MS) download(id).catch((err) => console.warn(`[extensions] couldn't update ${id}: ${err.message}`));
    return Promise.resolve(have.meta);
  }
  return download(id);
}

function download(id) {
  if (installing.has(id)) return installing.get(id);
  const job = (async () => {
    const buf = id === UBLOCK_ID ? await downloadUblock() : await fetchPackage(
      `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=140.0.0.0&acceptformat=crx2,crx3&x=id%3D${id}%26uc`,
      "Couldn't find that extension in the Chrome Web Store");
    const files = await unzip(buf.subarray(zipStart(buf)));
    if (!files.has('manifest.json')) throw new Error('Package has no manifest');
    return unpack(id, files, false);
  })().finally(() => installing.delete(id));
  installing.set(id, job);
  return job;
}

// On start: download the default extensions if this server doesn't have them yet,
// so they're ready the first time a browser opens the browser.
function ensureDefaults() {
  for (const id of DEFAULT_IDS) {
    if (load(id)) continue;
    download(id).then(
      (meta) => console.log(`[extensions] installed ${meta.name} ${meta.version}`),
      (err) => console.error(`[extensions] couldn't install ${id}: ${err.message}`),
    );
  }
}

// Unpack files into a temporary folder, then swap it in. Written without blocking (an
// extension can be thousands of files), and the old folder is only moved aside at the
// last moment, so pages using the extension meanwhile keep getting its files.
async function unpack(id, files, local, marks) {
  const fsp = fs.promises;
  const tmp = path.join(DIR, `.${id}-${crypto.randomBytes(4).toString('hex')}`);
  await fsp.mkdir(tmp, { recursive: true });
  try {
    const writes = [];
    const dirs = new Set();
    for (const [name, data] of files) {
      const rel = safeRel(name);
      if (!rel || rel.startsWith('_metadata/') || rel === LOCAL_MARK || rel === AMO_MARK) continue;
      const dest = path.join(tmp, rel);
      writes.push([dest, data]);
      dirs.add(path.dirname(dest));
    }
    for (const d of dirs) await fsp.mkdir(d, { recursive: true });
    for (let i = 0; i < writes.length; i += 32) {
      await Promise.all(writes.slice(i, i + 32).map(([dest, data]) => fsp.writeFile(dest, data)));
    }
    if (local) await fsp.writeFile(path.join(tmp, LOCAL_MARK), 'Added from a file in the browser\n');
    for (const [name, text] of Object.entries(marks || {})) await fsp.writeFile(path.join(tmp, name), text);
  } catch (err) {
    await fsp.rm(tmp, { recursive: true, force: true });
    throw err;
  }
  const old = path.join(DIR, `.${id}-old-${crypto.randomBytes(4).toString('hex')}`);
  let moved = false;
  try { await fsp.rename(extDir(id), old); moved = true; } catch {}
  await fsp.rename(tmp, extDir(id));
  if (moved) fsp.rm(old, { recursive: true, force: true }).catch(() => {});
  loaded.delete(id);
  const entry = load(id);
  if (!entry) throw new Error("Couldn't read the extension's manifest");
  return entry.meta;
}

// ---------- adding your own extension (a .crx, a .zip, or a zipped-up folder from the UI) ----------
// Chrome's IDs are the first 16 bytes of a SHA-256, written with the letters a-p.
const idFromBytes = (b) => [...b.subarray(0, 16)].map((x) => String.fromCharCode(97 + (x >> 4), 97 + (x & 15))).join('');
const idFromHash = (data) => idFromBytes(crypto.createHash('sha256').update(data).digest());

// A CRX3 header is a protobuf; its signed data (field 10000) holds the crx_id (field 1).
function crx3Id(buf) {
  if (buf.length < 12 || buf.toString('latin1', 0, 4) !== 'Cr24' || buf.readUInt32LE(4) !== 3) return null;
  const varint = (b, p) => {
    let n = 0, shift = 0, byte;
    do { if (p.i >= b.length) throw new Error('bad'); byte = b[p.i++]; n += (byte & 0x7f) * 2 ** shift; shift += 7; } while (byte & 0x80);
    return n;
  };
  const fields = (b) => {
    const out = new Map();
    const p = { i: 0 };
    while (p.i < b.length) {
      const tag = varint(b, p);
      const wire = tag % 8, field = Math.floor(tag / 8);
      if (wire === 0) varint(b, p);
      else if (wire === 2) { const len = varint(b, p); out.set(field, b.subarray(p.i, p.i + len)); p.i += len; }
      else if (wire === 5) p.i += 4;
      else if (wire === 1) p.i += 8;
      else throw new Error('bad');
    }
    return out;
  };
  try {
    const header = buf.subarray(12, 12 + buf.readUInt32LE(8));
    const signed = fields(header).get(10000);
    const crxId = signed && fields(signed).get(1);
    return crxId && crxId.length === 16 ? idFromBytes(crxId) : null;
  } catch { return null; }
}

async function installUpload(buf) {
  if (buf.length > MAX_CRX) throw new Error('Extension is too big');
  let files = await unzip(buf.subarray(zipStart(buf)));
  // A zip of a folder: use the folder that holds manifest.json.
  if (!files.has('manifest.json')) {
    const inner = [...files.keys()].filter((n) => /(^|\/)manifest\.json$/.test(n)).sort((a, b) => a.length - b.length)[0];
    if (!inner) throw new Error("There's no manifest.json in that file, so it isn't an extension");
    const prefix = inner.slice(0, -'manifest.json'.length);
    files = new Map([...files].filter(([n]) => n.startsWith(prefix)).map(([n, d]) => [n.slice(prefix.length), d]));
  }
  let manifest;
  try { manifest = parseJson(files.get('manifest.json').toString('utf8')); } catch { throw new Error("The extension's manifest.json isn't valid JSON"); }
  if (!manifest || typeof manifest !== 'object' || !manifest.name || !manifest.version) {
    throw new Error('manifest.json needs at least a "name" and a "version"');
  }
  // A Firefox add-on (.xpi) keeps its Firefox ID, like one from addons.mozilla.org.
  const guid = geckoId(manifest);
  if (guid && !crx3Id(buf)) return unpack(amoId(guid), files, true, { [AMO_MARK]: JSON.stringify({ guid }) });
  // Keep the extension's real ID when we can (so re-adding a newer version replaces it).
  let id = crx3Id(buf);
  if (!id && typeof manifest.key === 'string') {
    try { id = idFromHash(Buffer.from(manifest.key.replace(/\s+/g, ''), 'base64')); } catch {}
  }
  if (!id) id = idFromHash('pd-local:' + String(manifest.name));
  return unpack(id, files, true);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('Extension is too big')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// ---------- Firefox Add-ons (addons.mozilla.org) ----------
// Search and install use AMO's public API (https://mozilla.github.io/addons-server/topics/api/addons.html).
const AMO_API = 'https://addons.mozilla.org/api/v5/addons/';
const amoId = (guid) => idFromHash('amo:' + guid);
const geckoId = (m) => {
  const g = m && ((m.browser_specific_settings && m.browser_specific_settings.gecko) || (m.applications && m.applications.gecko));
  return g && typeof g.id === 'string' && g.id.length <= 200 ? g.id : null;
};
function firefoxOf(id, manifest) {
  const buf = readFile(id, AMO_MARK);
  if (!buf) return null;
  try {
    const m = JSON.parse(buf.toString('utf8'));
    return { guid: String(m.guid || geckoId(manifest) || ''), slug: m.slug || null };
  } catch { return null; }
}
const localized = (v, def) => (!v ? '' : typeof v === 'string' ? v : v['en-US'] || (def && v[def]) || Object.values(v)[0] || '');
function amoCard(a) {
  const promoted = Array.isArray(a.promoted) ? a.promoted : a.promoted ? [a.promoted] : [];
  return {
    id: amoId(a.guid), guid: a.guid, slug: a.slug, type: a.type,
    name: localized(a.name, a.default_locale), summary: localized(a.summary, a.default_locale),
    icon: a.icon_url || null, users: a.average_daily_users || 0,
    rating: a.ratings ? Math.round(a.ratings.average * 10) / 10 : null, ratings: a.ratings ? a.ratings.count : 0,
    authors: (a.authors || []).map((x) => x.name).slice(0, 2),
    recommended: promoted.some((p) => p && (p.category === 'recommended' || p.category === 'line')),
    url: a.url || null,
    preview: (a.previews && a.previews[0] && (a.previews[0].thumbnail_url || a.previews[0].image_url)) || null,
  };
}
const amoCache = new Map(); // API address -> { at, data }
async function amoJson(url) {
  const hit = amoCache.get(url);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data;
  const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Browser' }, signal: AbortSignal.timeout(20000) });
  if (res.status === 404) throw new Error("Couldn't find that add-on on Firefox Add-ons");
  if (!res.ok) throw new Error(`Firefox Add-ons didn't answer (HTTP ${res.status})`);
  const data = await res.json();
  if (amoCache.size > 200) amoCache.delete(amoCache.keys().next().value);
  amoCache.set(url, { at: Date.now(), data });
  return data;
}
async function amoSearch(q, kind, page) {
  const p = new URLSearchParams({ app: 'firefox', lang: 'en-US', page_size: '24', page: String(Math.max(1, Math.min(20, parseInt(page, 10) || 1))) });
  p.set('type', kind === 'theme' ? 'statictheme' : 'extension');
  if (q) p.set('q', q.slice(0, 100));
  else {
    p.set('sort', 'users');
    if (kind !== 'theme') p.set('promoted', 'recommended');
  }
  const data = await amoJson(AMO_API + 'search/?' + p);
  return { count: data.count || 0, next: !!data.next, results: (data.results || []).filter((a) => a.guid && !a.is_disabled).map(amoCard) };
}
// A slug ("darkreader"), a Firefox ID ("addon@darkreader.org", "{uuid}") or AMO's number.
const AMO_REF = /^[\w.@{}%+~-]{1,200}$/;
async function installAmo(ref) {
  if (!AMO_REF.test(ref || '')) throw new Error("That isn't a Firefox add-on");
  const a = await amoJson(AMO_API + 'addon/' + encodeURIComponent(ref) + '/?app=firefox&lang=en-US');
  if (a.type !== 'extension' && a.type !== 'statictheme') throw new Error('Only extensions and themes can be added');
  if (a.is_disabled) throw new Error('This add-on has been disabled on Firefox Add-ons');
  const file = a.current_version && a.current_version.file;
  if (!file || !/^https:\/\/addons\.mozilla\.org\//.test(file.url || '')) throw new Error('This add-on has no download');
  const id = amoId(a.guid);
  if (installing.has(id)) return installing.get(id);
  const job = (async () => {
    const buf = await fetchPackage(file.url, "Couldn't download that add-on", { 'user-agent': 'Browser' });
    const files = await unzip(buf.subarray(zipStart(buf)));
    if (!files.has('manifest.json')) throw new Error('Package has no manifest');
    return unpack(id, files, false, { [AMO_MARK]: JSON.stringify({ guid: a.guid, slug: a.slug, amo: a.id }) });
  })().finally(() => installing.delete(id));
  installing.set(id, job);
  return job;
}

// ---------- what to add to a page ----------
function enabledIds(cookieValue) {
  if (!cookieValue) return [];
  let raw = '';
  try { raw = decodeURIComponent(cookieValue); } catch { return []; }
  return raw.split(',').filter((id) => ID_RE.test(id)).slice(0, 50);
}

// HTML to inject at the top of a page: content-script CSS and scripts that match it.
function injectionFor(ids, pageUrl) {
  // Like Chrome, extensions don't run on the Web Store. Nor on Duck.ai, which refuses to
  // answer when its page has been changed by an extension.
  if (!ids.length || /^https?:\/\/(chromewebstore\.google\.com|(www\.)?duck\.ai)\//.test(pageUrl)) return '';
  const url = pageUrl.split('#')[0];
  let css = '';
  let start = '';
  let end = '';
  const idle = [];
  for (const id of ids) {
    const entry = load(id);
    if (!entry) continue;
    entry.meta.contentScripts.forEach((cs, i) => {
      const c = entry.compiled[i];
      if (!c.inc.some((re) => re.test(url)) || c.exc.some((re) => re.test(url))) return;
      const v = entry.tag;
      for (const f of cs.css) css += `<link rel="stylesheet" href="/__pd/ext/${id}/files/${encodeURI(f)}?v=${v}">`;
      if (!cs.js.length) return;
      // (&w=main marks scripts that run as the page itself: see "isolated world" in ext-runtime.js.)
      const src = `/__pd/ext/${id}/cs/${i}.js?v=${v}${cs.world === 'MAIN' ? '&w=main' : ''}`;
      const attr = src.replace(/&/g, '&amp;');
      // Like Chrome: document_start runs before the page's own scripts, document_end
      // once the page is parsed, and document_idle (the default) after the page is
      // ready, so it never holds the page up.
      if (cs.runAt === 'document_start') start += `<script src="${attr}"></script>`;
      else if (cs.runAt === 'document_end') end += `<script src="${attr}" defer></script>`;
      else idle.push(src);
    });
  }
  if (!start && !end && !idle.length) return css;
  // Idle scripts: added (in order) once the page has loaded its HTML. The browser
  // already has them cached, so this costs nothing but keeps them off the critical path.
  const later = idle.length
    ? '<script>(function(l){function g(){l.forEach(function(u){var s=document.createElement("script");s.src=u;s.async=false;' +
      '(document.head||document.documentElement).appendChild(s)})}if(document.readyState==="loading")' +
      'document.addEventListener("DOMContentLoaded",function(){setTimeout(g,0)},{once:true});else setTimeout(g,0)})(' +
      JSON.stringify(idle).replace(/</g, '\\u003c') + ')</script>'
    : '';
  return css + `<script src="/__pd/ext-runtime.js?v=${runtimeVer()}"></script>` + start + end + later;
}

// One content-script entry's files, wrapped so they get their own `chrome` object.
function contentBundle(id, index) {
  const entry = load(id);
  const cs = entry && entry.meta.contentScripts[index];
  if (!cs) return null;
  const code = cs.js.map((f) => {
    const b = readFile(id, f);
    return b ? `// ${f}\n${b.toString('utf8')}\n;` : '';
  }).join('\n');
  const frameGuard = cs.allFrames ? '' :
    'try { if (window.parent !== window && !window.parent.__pdExtHost) return; } catch (e) { return; }\n';
  if (cs.world === 'MAIN') return `(function () {\n${frameGuard}${code}\n}).call(window);`;
  return `(function () {\n${frameGuard}var chrome = window.__pdExtRuntime ? window.__pdExtRuntime.make(${JSON.stringify(id)}, 'content') : undefined;\nvar browser = chrome;\n${code}\n}).call(window);`;
}

function runtimeTags(id, ctx) {
  return `<script src="/__pd/ext-runtime.js?v=${runtimeVer()}"></script>` +
    `<script>window.__pdExtRuntime.install(${JSON.stringify(id)}, ${JSON.stringify(ctx)});</script>`;
}

// Extension pages use root-relative paths ("/popup.js") to mean the extension's own root.
function fixRootPaths(text, id, kind) {
  const root = `/__pd/ext/${id}/files/`;
  if (kind === 'html') return text.replace(/(\s(?:src|href)\s*=\s*["'])\/(?!\/|__pd\/)/gi, `$1${root}`);
  return text.replace(/url\(\s*(["']?)\/(?!\/|__pd\/)/gi, `url($1${root}`);
}

function backgroundPage(id) {
  const entry = load(id);
  if (!entry || !entry.meta.background) return null;
  const b = entry.meta.background;
  const base = `/__pd/ext/${id}/files/`;
  if (b.kind === 'page') {
    const buf = readFile(id, b.file);
    if (!buf) return null;
    return injectHead(fixRootPaths(buf.toString('utf8'), id, 'html'), runtimeTags(id, 'background'), base + path.posix.dirname(b.file) + '/');
  }
  const scripts = b.kind === 'sw'
    ? `<script src="${base}${encodeURI(b.file)}"${b.module ? ' type="module"' : ''}></script>`
    : b.files.map((f) => `<script src="${base}${encodeURI(f)}"></script>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8">${runtimeTags(id, 'background')}</head><body>${scripts}</body></html>`;
}

function injectHead(html, tags, baseHref) {
  const head = /<head[^>]*>/i.exec(html);
  const add = (baseHref ? `<base href="${baseHref}">` : '') + tags;
  if (head) return html.slice(0, head.index + head[0].length) + add + html.slice(head.index + head[0].length);
  return add + html;
}

// ---------- HTTP ----------
function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}

// Handles everything under /__pd/ext/
function handle(req, res, url) {
  const u = new URL(url, 'http://x');
  const parts = u.pathname.split('/').filter(Boolean); // ['__pd', 'ext', ...]

  if (parts[2] === 'install' && req.method === 'POST') {
    const id = u.searchParams.get('id') || '';
    install(id).then((meta) => sendJson(res, 200, meta), (err) => sendJson(res, 400, { error: err.message }));
    return;
  }
  if (parts[2] === 'amo-search') {
    amoSearch(u.searchParams.get('q') || '', u.searchParams.get('kind') || '', u.searchParams.get('page'))
      .then((r) => sendJson(res, 200, r), (err) => sendJson(res, 502, { error: err.message }));
    return;
  }
  if (parts[2] === 'install-amo' && req.method === 'POST') {
    installAmo(u.searchParams.get('addon') || '').then((meta) => sendJson(res, 200, meta), (err) => sendJson(res, 400, { error: err.message }));
    return;
  }
  if (parts[2] === 'upload' && req.method === 'POST') {
    readBody(req, MAX_CRX)
      .then(installUpload)
      .then((meta) => sendJson(res, 200, meta))
      .catch((err) => sendJson(res, 400, { error: /inflate|incorrect header|invalid (block|distance|code)/i.test(err.message) ? 'Package is damaged' : err.message }));
    return;
  }
  if (parts[2] === 'meta') {
    const entry = load(u.searchParams.get('id') || '');
    return entry ? sendJson(res, 200, entry.meta) : sendJson(res, 404, { error: 'Not installed' });
  }

  const id = parts[2];
  if (!ID_RE.test(id || '')) return sendJson(res, 404, { error: 'Not found' });
  const entry = load(id);
  if (!entry) return sendJson(res, 404, { error: 'Not installed' });

  if (parts[3] === 'messages.json') return sendJson(res, 200, entry.messages);
  if (parts[3] === 'background.html') {
    const html = backgroundPage(id);
    if (!html) return sendJson(res, 404, { error: 'No background' });
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    return res.end(html);
  }
  // Content scripts and files: built once per install and kept in memory; an address
  // with this install's ?v= never changes, so the browser keeps it for good.
  const cacheControl = u.searchParams.get('v') === entry.tag ? IMMUTABLE : 'no-cache';
  if (parts[3] === 'cs') {
    const index = parseInt(parts[4], 10);
    const key = 'cs/' + index;
    let doc = entry.docs.get(key);
    if (!doc) {
      const js = contentBundle(id, index);
      if (js == null) return sendJson(res, 404, { error: 'Not found' });
      entry.docs.set(key, (doc = makeDoc(js)));
    }
    return sendDoc(req, res, doc, 'text/javascript; charset=utf-8', cacheControl);
  }
  if (parts[3] === 'files') {
    let rel;
    try { rel = safeRel(decodeURIComponent(parts.slice(4).join('/'))); } catch { rel = null; }
    if (!rel) return sendJson(res, 404, { error: 'Not found' });
    const ext = path.extname(rel).toLowerCase();
    const isHtml = ext === '.html' || ext === '.htm';
    // Extension pages depend on ?ctx=, and are small: build them each time.
    const key = isHtml ? null : 'files/' + rel;
    let doc = key && entry.docs.get(key);
    if (!doc) {
      const buf = readFile(id, rel);
      if (!buf) return sendJson(res, 404, { error: 'Not found' });
      let body = buf;
      if (isHtml) {
        const ctx = u.searchParams.get('ctx') || 'page';
        body = injectHead(fixRootPaths(buf.toString('utf8'), id, 'html'), runtimeTags(id, ctx));
      } else if (ext === '.css') {
        body = fixRootPaths(buf.toString('utf8'), id, 'css');
      }
      doc = makeDoc(body);
      if (key && doc.data.length <= 8 * 1024 * 1024) entry.docs.set(key, doc);
    }
    return sendDoc(req, res, doc, MIME[ext] || 'application/octet-stream', isHtml ? 'no-cache' : cacheControl);
  }
  sendJson(res, 404, { error: 'Not found' });
}

module.exports = { handle, injectionFor, enabledIds, ensureDefaults, RUNTIME_FILE, UBLOCK_ID, PRIVACY_BADGER_ID, DEFAULT_IDS };
