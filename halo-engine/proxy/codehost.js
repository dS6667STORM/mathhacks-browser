'use strict';
// Games and small sites that are kept on code hosts: jsDelivr's copy of GitHub, GitHub's raw files, githack.
//
// Those hosts are made for files, not for pages. They label every page "text/plain" (so it shows as
// source code), refuse some GitHub accounts, and refuse files over 20 MB. Here a page you open from
// them is shown as a page, and a file they refuse is fetched from GitHub itself. To the page nothing
// changes: its address stays the one it was opened with.

const JSDELIVR = /^(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net$/i;
const HOST = /^(?:(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net|raw\.githubusercontent\.com|raw(?:cdn)?\.githack\.com|gn-math\.dev)$/i;
const GH = /^\/gh\/([\w.-]+)\/([\w.-]+?)(?:@([^/]+))?\/(.+)$/;
const MIRRORS = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'gcore.jsdelivr.net'];
const KEEP_MS = 6 * 60 * 60 * 1000;
const OWNER_AFTER = 4; // this many different files refused: the whole account probably is

const TYPES = {
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
  jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', mp3: 'audio/mpeg',
  ogg: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', mp4: 'video/mp4',
  webm: 'video/webm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', xml: 'text/xml',
  swf: 'application/x-shockwave-flash',
};

const refusedFiles = new Map();  // path -> until when to go straight to GitHub
const refusedOwners = new Map(); // account -> { files, until }
setInterval(() => {
  const now = Date.now();
  for (const [k, until] of refusedFiles) if (until < now) refusedFiles.delete(k);
  for (const [k, o] of refusedOwners) if (o.until < now) refusedOwners.delete(k);
}, 30 * 60 * 1000).unref();

const isCodeHost = (host) => HOST.test(host);

function github(target) {
  const m = GH.exec(target.pathname);
  if (!m) return null;
  try { return new URL(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3] || 'HEAD'}/${m[4]}`); } catch { return null; }
}

// Where to get a file from right now: usually its own address.
function source(target) {
  if (!JSDELIVR.test(target.hostname)) return target;
  const now = Date.now();
  const m = GH.exec(target.pathname);
  if (!m) return target;
  const owner = refusedOwners.get(m[1].toLowerCase());
  if (refusedFiles.get(target.pathname) > now || (owner && owner.files.size >= OWNER_AFTER && owner.until > now)) return github(target) || target;
  return target;
}

// An answer that isn't the file: where to try next, or null to accept it. `tried` counts the tries so far.
function next(target, from, status, tried) {
  if (tried > 2 || !JSDELIVR.test(target.hostname) || !JSDELIVR.test(from.hostname)) return null;
  if (status === 403) {
    const m = GH.exec(target.pathname);
    const to = m && github(target);
    if (!to) return null;
    const until = Date.now() + KEEP_MS;
    if (refusedFiles.size > 20000) refusedFiles.clear();
    refusedFiles.set(target.pathname, until);
    const key = m[1].toLowerCase();
    const owner = refusedOwners.get(key) || { files: new Set(), until };
    if (owner.files.size < OWNER_AFTER) owner.files.add(target.pathname);
    owner.until = until;
    refusedOwners.set(key, owner);
    return to;
  }
  if (status === 429 || status >= 500) {
    const i = MIRRORS.indexOf(from.hostname.toLowerCase());
    if (i + 1 >= MIRRORS.length) return null;
    const to = new URL(from.href);
    to.hostname = MIRRORS[i + 1];
    return to;
  }
  return null;
}

// The right type for a file these hosts label as plain text or as unknown data ('' = leave it).
function typeFor(target, type, isPage) {
  if (!HOST.test(target.hostname)) return '';
  const bare = String(type || '').split(';')[0].trim().toLowerCase();
  if (bare && bare !== 'text/plain' && bare !== 'application/octet-stream') return '';
  const m = /\.([a-z0-9]{2,5})$/i.exec(target.pathname);
  if (!m) return '';
  const ext = m[1].toLowerCase();
  if (ext === 'html' || ext === 'htm') return isPage ? 'text/html; charset=utf-8' : '';
  return TYPES[ext] || '';
}

// Old loaders many game copies carry. A dead copy of the Flash player (Ruffle) is swapped for the
// maintained one, and a scrambled advert loader is switched off.
const DEAD_RUFFLE = /(\ssrc\s*=\s*["'])https?:\/\/gn-math\.dev\/s\/(?:core\.ruffle\.[^"']+|EE0_[^"']*\.js)(?=["'])/i;
const RUFFLE = 'https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@0.1.0-nightly.2025.6.10/ruffle.js';
const AD_LOADER = /\sdata-r\s*=\s*["'][\da-f]{4,}["']/i;
function fixScriptTag(attrs) {
  if (AD_LOADER.test(attrs) && !/\ssrc\s*=/i.test(attrs)) return ' type="text/plain"' + attrs.replace(/\stype\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '');
  return attrs.replace(DEAD_RUFFLE, (_, a) => a + RUFFLE);
}

module.exports = { isCodeHost, source, next, typeFor, fixScriptTag, _reset() { refusedFiles.clear(); refusedOwners.clear(); } };
