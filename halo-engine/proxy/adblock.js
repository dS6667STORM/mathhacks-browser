'use strict';
// The browser ad blocker.
//
// Uses the same filter lists as uBlock Origin. They're downloaded on first run,
// cached in data/filters/, and refreshed once a day.
//
// Supported (the parts that matter most, kept fast):
//  - Network rules anchored to a domain:   ||ads.example.com^   ||example.com/ads/
//    with options $third-party, resource types, and $domain=   (+ @@ exceptions)
//  - Hosts-file lists (Peter Lowe's)
//  - Site-specific element hiding:   example.com##.ad-box   (+ #@# exceptions)
// Matching walks the request's domain labels, so a check is a handful of Map lookups.

const fs = require('fs');
const path = require('path');

const LISTS = [
  { id: 'easylist', name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt', ads: true },
  { id: 'easyprivacy', name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' },
  { id: 'ublock', name: 'uBlock filters', url: 'https://ublockorigin.github.io/uAssets/filters/filters.txt', ads: true },
  { id: 'ublock-privacy', name: 'uBlock filters: Privacy', url: 'https://ublockorigin.github.io/uAssets/filters/privacy.txt' },
  { id: 'peterlowe', name: "Peter Lowe's list", url: 'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext' },
  // Strict tracking protection adds these: social media trackers, cryptominers, and
  // more trackers (including fingerprinting scripts). They break a few more sites.
  { id: 'fanboy-social', name: "Fanboy's Social Blocking List", url: 'https://easylist.to/easylist/fanboy-social.txt', strict: true },
  { id: 'nocoin', name: 'NoCoin (cryptominers)', url: 'https://raw.githubusercontent.com/hoshsadiq/adblock-nocoin-list/master/nocoin.txt', strict: true },
  { id: 'adguard-tracking', name: 'AdGuard Tracking Protection', url: 'https://filters.adtidy.org/extension/ublock/filters/3.txt', strict: true },
];

// Extra lists a browser can switch on (optional). Each is
// downloaded the first time any browser asks for it, then refreshed daily like the rest.
const OPTIONAL = [
  { id: 'cookie', group: 'annoyances', name: 'EasyList Cookie List', desc: 'Hides cookie notices and consent pop-ups', url: 'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt' },
  { id: 'annoyance', group: 'annoyances', name: "Fanboy's Annoyances", desc: 'Blocks pop-ups, newsletter prompts, chat boxes and other annoyances', url: 'https://secure.fanboy.co.nz/fanboy-annoyance.txt' },
  { id: 'de', group: 'regional', name: 'EasyList Germany', desc: 'German and Austrian sites', url: 'https://easylist.to/easylistgermany/easylistgermany.txt' },
  { id: 'fr', group: 'regional', name: 'Liste FR', desc: 'French sites', url: 'https://easylist-downloads.adblockplus.org/liste_fr.txt' },
  { id: 'es', group: 'regional', name: 'EasyList Spanish', desc: 'Spanish sites', url: 'https://easylist-downloads.adblockplus.org/easylistspanish.txt' },
  { id: 'it', group: 'regional', name: 'EasyList Italy', desc: 'Italian sites', url: 'https://easylist-downloads.adblockplus.org/easylistitaly.txt' },
  { id: 'nl', group: 'regional', name: 'EasyList Dutch', desc: 'Dutch sites', url: 'https://easylist-downloads.adblockplus.org/easylistdutch.txt' },
  { id: 'pl', group: 'regional', name: 'EasyList Polish', desc: 'Polish sites', url: 'https://easylist-downloads.adblockplus.org/easylistpolish.txt' },
  { id: 'cn', group: 'regional', name: 'EasyList China', desc: 'Chinese sites', url: 'https://easylist-downloads.adblockplus.org/easylistchina.txt' },
  { id: 'jp', group: 'regional', name: 'AdGuard Japanese', desc: 'Japanese sites', url: 'https://filters.adtidy.org/extension/ublock/filters/7.txt' },
  { id: 'ru', group: 'regional', name: 'AdGuard Russian', desc: 'Russian and Ukrainian sites', url: 'https://filters.adtidy.org/extension/ublock/filters/1.txt' },
];
const OPTIONAL_BY_ID = new Map(OPTIONAL.map((l) => [l.id, l]));

const DATA_DIR = path.join(__dirname, '..', 'data', 'filters');
const CUSTOM_DIR = path.join(__dirname, '..', 'data', 'custom-filters');
const MAX_AGE = 24 * 60 * 60 * 1000;

// Used until the real lists are downloaded (or if downloading fails).
const BUILTIN_HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adservice.google.com', 'google-analytics.com',
  'amazon-adsystem.com', 'adnxs.com', 'taboola.com', 'outbrain.com', 'criteo.com', 'criteo.net', 'scorecardresearch.com',
  'quantserve.com', 'moatads.com', 'pubmatic.com', 'rubiconproject.com', 'openx.net', 'casalemedia.com', 'adsrvr.org',
  'hotjar.com', 'doubleverify.com', '2mdn.net', 'adform.net', 'smartadserver.com', 'media.net', 'zedo.com', 'adcolony.com',
];

// Common ad containers, hidden on every site.
const GENERIC_HIDE = [
  'ins.adsbygoogle', '.adsbygoogle', '[id^="div-gpt-ad"]', '[id^="google_ads_iframe"]', 'iframe[id^="google_ads_"]',
  'iframe[src*="doubleclick.net"]', 'iframe[src*="googlesyndication.com"]', 'amp-ad', 'amp-embed[type="taboola"]',
  '.trc_related_container', '.OUTBRAIN', '[data-ad-slot]', '[data-google-query-id]',
];

const TYPES = {
  script: ['script'], image: ['image'], stylesheet: ['style'], css: ['style'], subdocument: ['iframe', 'frame'],
  frame: ['iframe', 'frame'], xmlhttprequest: ['empty'], xhr: ['empty'], fetch: ['empty'], media: ['video', 'audio', 'track'],
  font: ['font'], object: ['object', 'embed'], ping: ['empty', 'report'], beacon: ['empty'], other: ['empty'],
};
const PROCEDURAL = /:(?:-abp-|has-text|upward|xpath|matches-|style\(|remove|watch-attr|min-text-length|others|if\(|if-not|nth-ancestor|contains)/;
const PLAIN = Object.freeze({ p: '', o: null });

function baseDomain(host) {
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const last = parts[parts.length - 1];
  const second = parts[parts.length - 2];
  // co.uk, com.au, ...
  const n = last.length === 2 && second.length <= 3 ? 3 : 2;
  return parts.slice(-n).join('.');
}

function domMatch(host, d) {
  if (d.endsWith('.*')) return ('.' + host).includes('.' + d.slice(0, -2) + '.');
  return host === d || host.endsWith('.' + d);
}

function parseOptions(s) {
  const o = { tp: undefined, types: null, inc: null, exc: null };
  for (let opt of s.split(',')) {
    opt = opt.trim().toLowerCase();
    if (!opt) continue;
    let neg = false;
    if (opt[0] === '~') { neg = true; opt = opt.slice(1); }
    if (opt === 'third-party' || opt === '3p') { o.tp = !neg; continue; }
    if (opt === 'first-party' || opt === '1p') { o.tp = neg; continue; }
    if (opt === 'important' || opt === 'all' || opt === 'match-case' || opt.startsWith('redirect-rule')) continue;
    if (opt.startsWith('domain=') || opt.startsWith('from=')) {
      for (let d of opt.slice(opt.indexOf('=') + 1).split('|')) {
        d = d.trim();
        if (!d) continue;
        if (d[0] === '~') (o.exc || (o.exc = [])).push(d.slice(1));
        else (o.inc || (o.inc = [])).push(d);
      }
      continue;
    }
    if (TYPES[opt]) {
      if (neg) return undefined;
      if (!o.types) o.types = new Set();
      TYPES[opt].forEach((t) => o.types.add(t));
      continue;
    }
    return undefined; // an option we don't support: skip the rule rather than guess
  }
  if (o.tp === undefined && !o.types && !o.inc && !o.exc) return null; // nothing special
  return o;
}

function optsOk(o, ctx) {
  if (!o) return true;
  if (o.tp !== undefined && o.tp !== ctx.tp) return false;
  if (o.types && ctx.dest && !o.types.has(ctx.dest)) return false;
  if (o.inc && !(ctx.page && o.inc.some((d) => domMatch(ctx.page, d)))) return false;
  if (o.exc && ctx.page && o.exc.some((d) => domMatch(ctx.page, d))) return false;
  return true;
}

function rulesHit(arr, pathq, ctx) {
  for (const r of arr) {
    if (r.p && !pathq.startsWith(r.p)) continue;
    if (optsOk(r.o, ctx)) return true;
  }
  return false;
}

class Engine {
  // generic: also keep "##.selector" rules that apply on every site. The big lists have
  // thousands of those, so only someone's own custom filters use it.
  constructor(generic) {
    this.generic = !!generic;
    this.block = new Map();
    this.allow = new Map();
    this.hide = new Map();
    this.unhide = new Map();
    this.cssCache = new Map();
    this.networkRules = 0;
    this.cosmeticRules = 0;
  }

  addText(text) {
    const lines = text.split(/\r?\n/);
    for (let line of lines) {
      line = line.trim();
      if (!line || line[0] === '!' || line[0] === '[' || line[0] === '#') continue;
      const host = /^(?:0\.0\.0\.0|127\.0\.0\.1)\s+([^\s#]+)/.exec(line);
      if (host) { this.addRule(this.block, host[1].toLowerCase(), PLAIN); continue; }

      let i;
      if ((i = line.indexOf('#@#')) !== -1) { this.addCosmetic(this.unhide, line, i, 3); continue; }
      if ((i = line.indexOf('##')) !== -1) { this.addCosmetic(this.hide, line, i, 2); continue; }
      if (/#[?$%]#/.test(line)) continue;
      this.addNetwork(line);
    }
  }

  addRule(map, host, rule) {
    if (!host.includes('.') || host === 'localhost') return;
    let arr = map.get(host);
    if (!arr) map.set(host, (arr = []));
    arr.push(rule);
    this.networkRules++;
  }

  addNetwork(line) {
    let allow = false;
    if (line.startsWith('@@')) { allow = true; line = line.slice(2); }
    if (!line.startsWith('||')) return;
    let opts = null;
    let pat = line;
    const di = line.lastIndexOf('$');
    if (di !== -1) {
      opts = parseOptions(line.slice(di + 1));
      if (opts === undefined) return;
      pat = line.slice(0, di);
    }
    const m = /^([a-z0-9.-]+)(.*)$/i.exec(pat.slice(2));
    if (!m) return;
    const host = m[1].toLowerCase().replace(/\.$/, '');
    const rest = m[2];
    let p = '';
    if (rest === '' || rest === '^' || rest === '^|' || rest === '|') p = '';
    else if (rest[0] === '/') {
      p = rest.replace(/\^\|?$/, '').toLowerCase();
      if (/[*^|]/.test(p)) return;
    } else return;
    this.addRule(allow ? this.allow : this.block, host, !p && !opts ? PLAIN : { p, o: opts });
  }

  addCosmetic(map, line, idx, sepLen) {
    const doms = line.slice(0, idx) || (this.generic ? '*' : '');
    const sel = line.slice(idx + sepLen).trim();
    if (!doms || !sel || sel.startsWith('+js') || sel[0] === '^' || sel.includes('<') || PROCEDURAL.test(sel)) return;
    for (let d of doms.split(',')) {
      d = d.trim().toLowerCase();
      if (!d || d[0] === '~' || (d !== '*' && d.includes('*')) || d.includes('/')) continue;
      let arr = map.get(d);
      if (!arr) map.set(d, (arr = []));
      arr.push(sel);
      this.cosmeticRules++;
    }
  }

  // Should a request to reqHost/pathq, made by a page on pageHost, be blocked?
  isBlocked(reqHost, pathq, pageHost, dest) {
    const ctx = { tp: !pageHost || baseDomain(reqHost) !== baseDomain(pageHost), dest, page: pageHost };
    let hit = false;
    let h = reqHost;
    while (h.includes('.')) {
      const a = this.allow.get(h);
      if (a && rulesHit(a, pathq, ctx)) return false;
      if (!hit) {
        const b = this.block.get(h);
        if (b && rulesHit(b, pathq, ctx)) hit = true;
      }
      h = h.slice(h.indexOf('.') + 1);
    }
    return hit;
  }

  // Does an @@ exception rule allow this request?
  isAllowed(reqHost, pathq, pageHost, dest) {
    const ctx = { tp: !pageHost || baseDomain(reqHost) !== baseDomain(pageHost), dest, page: pageHost };
    for (let h = reqHost; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) {
      const a = this.allow.get(h);
      if (a && rulesHit(a, pathq, ctx)) return true;
    }
    return false;
  }

  // Just this engine's own hiding rules for a site (for the extra lists and custom filters).
  ownCss(pageHost) {
    let css = this.cssCache.get(pageHost);
    if (css !== undefined) return css;
    const sels = new Set(this.hide.get('*') || []);
    const skip = new Set(this.unhide.get('*') || []);
    for (let h = pageHost; h.includes('.'); h = h.slice(h.indexOf('.') + 1)) {
      (this.hide.get(h) || []).forEach((x) => sels.add(x));
      (this.unhide.get(h) || []).forEach((x) => skip.add(x));
    }
    css = [...sels].filter((x) => !skip.has(x)).map((x) => x + '{display:none!important}').join('');
    if (this.cssCache.size > 500) this.cssCache.clear();
    this.cssCache.set(pageHost, css);
    return css;
  }

  // CSS that hides ad elements on a given site.
  css(pageHost) {
    let css = this.cssCache.get(pageHost);
    if (css !== undefined) return css;
    const sels = new Set(GENERIC_HIDE);
    const skip = new Set();
    let h = pageHost;
    while (h.includes('.')) {
      (this.hide.get(h) || []).forEach((s) => sels.add(s));
      (this.unhide.get(h) || []).forEach((s) => skip.add(s));
      h = h.slice(h.indexOf('.') + 1);
    }
    // One rule per selector, so a selector this browser doesn't understand can't break the rest.
    css = [...sels].filter((s) => !skip.has(s)).map((s) => s + '{display:none!important}').join('');
    if (this.cssCache.size > 500) this.cssCache.clear();
    this.cssCache.set(pageHost, css);
    return css;
  }
}

// ---------- list loading ----------
let engine = buildEngine([]);
let strictEngine = new Engine(); // the extra rules for Strict tracking protection
let listInfo = LISTS.filter((l) => !l.strict).map((l) => ({ name: l.name, updated: null }));
let lastEntries = null;
// Adblock-Only mode: just the ad lists (EasyList and uBlock filters), no tracker lists.
// Built the first time a browser uses it.
let adsEngine = null;
function adsOnly() {
  if (!adsEngine) {
    adsEngine = buildEngine((lastEntries || []).filter((e) => e.text && e.list.ads).map((e) => e.text));
    console.log(`[adblock] ads-only: ${adsEngine.networkRules.toLocaleString()} network rules`);
  }
  return adsEngine;
}

// Optional lists: id -> Engine once loaded.
const optEngines = new Map();
const optLoading = new Set();
function optionalEngine(id) {
  const e = optEngines.get(id);
  if (e) return e;
  if (OPTIONAL_BY_ID.has(id) && !optLoading.has(id)) loadOptional(OPTIONAL_BY_ID.get(id));
  return null;
}
async function loadOptional(list, force) {
  optLoading.add(list.id);
  const file = path.join(DATA_DIR, 'opt-' + list.id + '.txt');
  try {
    let text = null;
    try {
      const st = fs.statSync(file);
      if (!force && Date.now() - st.mtimeMs < MAX_AGE) text = fs.readFileSync(file, 'utf8');
    } catch {}
    if (!text) {
      try {
        text = await download(list);
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(file, text);
      } catch (err) {
        console.warn(`[adblock] couldn't download ${list.name}: ${err.message}`);
        try { text = fs.readFileSync(file, 'utf8'); } catch {} // an older copy is better than nothing
      }
    }
    if (text) {
      const e = buildEngine([text], true);
      optEngines.set(list.id, e);
      console.log(`[adblock] ${list.name}: ${e.networkRules.toLocaleString()} network + ${e.cosmeticRules.toLocaleString()} cosmetic rules`);
    }
  } finally {
    optLoading.delete(list.id);
  }
}

// Custom filters (optional). Stored by the hash of their
// text, which is all the browser keeps (the __pd_cf cookie), so nothing ties them to a person.
const customEngines = new Map(); // hash -> Engine (most recently used last)
const CUSTOM_ID = /^[a-f0-9]{16}$/;
const CUSTOM_MAX = 256 * 1024;
// Anyone can save filters, so at most CUSTOM_FILES are kept: past that, the ones
// nobody has used for longest are removed. Use is noted on the file (its modified
// time), at most once an hour per file.
const CUSTOM_FILES = 2000;
const customTouched = new Map(); // id -> when its file was last marked as used
function touchCustom(id) {
  const now = Date.now();
  if (now - (customTouched.get(id) || 0) < 60 * 60 * 1000) return;
  if (customTouched.size > 5000) customTouched.clear();
  customTouched.set(id, now);
  const t = new Date();
  fs.utimes(path.join(CUSTOM_DIR, id + '.txt'), t, t, () => {});
}
function pruneCustom() {
  let names;
  try { names = fs.readdirSync(CUSTOM_DIR).filter((n) => n.endsWith('.txt')); } catch { return; }
  if (names.length < CUSTOM_FILES) return;
  const files = names.map((n) => {
    try { return { n, t: fs.statSync(path.join(CUSTOM_DIR, n)).mtimeMs }; } catch { return { n, t: 0 }; }
  }).sort((a, b) => a.t - b.t);
  for (const f of files.slice(0, files.length - CUSTOM_FILES + Math.ceil(CUSTOM_FILES / 10))) {
    try { fs.unlinkSync(path.join(CUSTOM_DIR, f.n)); } catch {}
    customEngines.delete(f.n.slice(0, -4));
  }
}
function customEngine(id) {
  if (!id || !CUSTOM_ID.test(id)) return null;
  let e = customEngines.get(id);
  if (e) { customEngines.delete(id); customEngines.set(id, e); touchCustom(id); return e; }
  let text;
  try { text = fs.readFileSync(path.join(CUSTOM_DIR, id + '.txt'), 'utf8'); } catch { return null; }
  touchCustom(id);
  e = new Engine(true);
  e.addText(text);
  customEngines.set(id, e);
  if (customEngines.size > 200) customEngines.delete(customEngines.keys().next().value);
  return e;
}
function saveCustom(text) {
  text = String(text || '').slice(0, CUSTOM_MAX);
  if (!text.trim()) return '';
  const id = require('crypto').createHash('sha256').update(text).digest('hex').slice(0, 16);
  fs.mkdirSync(CUSTOM_DIR, { recursive: true });
  const file = path.join(CUSTOM_DIR, id + '.txt');
  if (!fs.existsSync(file)) {
    pruneCustom();
    fs.writeFileSync(file, text);
  } else {
    customTouched.delete(id);
    touchCustom(id);
  }
  customEngines.delete(id);
  return id;
}
function readCustom(id) {
  if (!id || !CUSTOM_ID.test(id)) return '';
  try { return fs.readFileSync(path.join(CUSTOM_DIR, id + '.txt'), 'utf8'); } catch { return ''; }
}

// The extra engines a browser asked for: o = { lists: [ids], cf: custom id }.
function extraEngines(o) {
  const out = [];
  if (!o) return out;
  for (const id of o.lists || []) { const e = optionalEngine(id); if (e) out.push(e); }
  return out;
}

function buildEngine(texts, noBuiltins) {
  const e = new Engine();
  if (!noBuiltins) BUILTIN_HOSTS.forEach((h) => e.addRule(e.block, h, PLAIN));
  texts.forEach((t) => e.addText(t));
  return e;
}

async function download(list) {
  const res = await fetch(list.url, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'Browser-filter-updater/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length < 1000) throw new Error('list looks empty');
  return text;
}

function readCached() {
  const out = [];
  for (const [i, list] of LISTS.entries()) {
    const file = path.join(DATA_DIR, list.id + '.txt');
    try {
      const stat = fs.statSync(file);
      out.push({ list, i, text: fs.readFileSync(file, 'utf8'), age: Date.now() - stat.mtimeMs, mtime: stat.mtime });
    } catch {
      out.push({ list, i, text: null, age: Infinity, mtime: null });
    }
  }
  return out;
}

function rebuild(entries) {
  const t0 = Date.now();
  lastEntries = entries;
  adsEngine = null; // rebuilt from the new lists when next used
  engine = buildEngine(entries.filter((e) => e.text && !e.list.strict).map((e) => e.text));
  strictEngine = buildEngine(entries.filter((e) => e.text && e.list.strict).map((e) => e.text), true);
  listInfo = entries.filter((e) => !e.list.strict).map((e) => ({ name: e.list.name, updated: e.mtime ? e.mtime.toISOString() : null }));
  console.log(`[adblock] ${engine.networkRules.toLocaleString()} network + ${engine.cosmeticRules.toLocaleString()} cosmetic rules, ` +
    `+${strictEngine.networkRules.toLocaleString()} strict (${Date.now() - t0} ms)`);
}

let updating = false;
async function update() {
  if (updating) return;
  updating = true;
  try {
    const entries = readCached();
    let changed = false;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    await Promise.all(entries.map(async (e) => {
      if (e.age < MAX_AGE) return;
      try {
        e.text = await download(e.list);
        fs.writeFileSync(path.join(DATA_DIR, e.list.id + '.txt'), e.text);
        e.mtime = new Date();
        changed = true;
      } catch (err) {
        console.warn(`[adblock] couldn't update ${e.list.name}: ${err.message}`);
      }
    }));
    if (changed) rebuild(entries);
    // Optional lists in use: refresh them too.
    for (const id of optEngines.keys()) {
      const file = path.join(DATA_DIR, 'opt-' + id + '.txt');
      let age = Infinity;
      try { age = Date.now() - fs.statSync(file).mtimeMs; } catch {}
      if (age >= MAX_AGE) await loadOptional(OPTIONAL_BY_ID.get(id), true);
    }
  } finally {
    updating = false;
  }
}

function start() {
  rebuild(readCached()); // use cached lists right away
  update();              // then fetch any that are missing or stale
  setInterval(update, 6 * 60 * 60 * 1000).unref();
}

module.exports = {
  start,
  // strict: also use the Strict tracking protection lists. (Exceptions in the main
  // lists still win, so sites they deliberately fix keep working.)
  // o (optional): { adsOnly, lists: [optional list ids], cf: custom filters id }.
  isBlocked: (reqHost, pathq, pageHost, dest, strict, o) => {
    const custom = o && customEngine(o.cf);
    if (custom && custom.isAllowed(reqHost, pathq, pageHost, dest)) return false; // your own exceptions win
    const main = o && o.adsOnly ? adsOnly() : engine;
    if (main.isBlocked(reqHost, pathq, pageHost, dest)) return true;
    if (custom && custom.isBlocked(reqHost, pathq, pageHost, dest)) return true;
    if (o && o.adsOnly) return false; // Adblock-Only: no tracker lists
    const fixed = () => engine.isAllowed(reqHost, pathq, pageHost, dest);
    if (strict && strictEngine.isBlocked(reqHost, pathq, pageHost, dest) && !fixed()) return true;
    for (const e of extraEngines(o)) if (e.isBlocked(reqHost, pathq, pageHost, dest) && !fixed()) return true;
    return false;
  },
  css: (host, o) => {
    let css = engine.css(host);
    for (const e of extraEngines(o)) css += e.ownCss(host);
    const custom = o && customEngine(o.cf);
    if (custom) css += custom.ownCss(host);
    return css;
  },
  optionalLists: () => OPTIONAL.map((l) => ({ id: l.id, group: l.group, name: l.name, desc: l.desc, loaded: optEngines.has(l.id) })),
  loadLists: (ids) => { for (const id of ids || []) optionalEngine(id); },
  saveCustom,
  readCustom,
  baseDomain,
  info: () => ({ lists: listInfo, networkRules: engine.networkRules, cosmeticRules: engine.cosmeticRules }),
};
