'use strict';
// The browser safety features (Settings > Privacy and security > Connection and software security):
//
//  - Deceptive content and dangerous software protection: public lists of phishing
//    sites (Phishing Army) and of hosts spreading malware (URLhaus by abuse.ch,
//    via the malware-filter project).
//  - Breach messages: the list of known data breaches from Have I Been Pwned.
//
// Like the ad blocker's filter lists, they're downloaded on first run, cached in
// data/safety/, and refreshed every few hours.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data', 'safety');
const MAX_AGE = 12 * 60 * 60 * 1000;
const UA = 'Browser-safety-updater/1.0';

const SOURCES = [
  { id: 'phishing', url: 'https://phishing.army/download/phishing_army_blocklist.txt', kind: 'hosts' },
  // URLhaus (abuse.ch) data, as a hosts file kept up to date by the malware-filter project.
  { id: 'malware', url: 'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts.txt', kind: 'hosts' },
  { id: 'breaches', url: 'https://haveibeenpwned.com/api/v3/breaches', kind: 'json' },
];

let phishing = new Set();
let malware = new Set();
let breaches = new Map(); // domain -> newest breach

function parseHosts(text) {
  const out = new Set();
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line[0] === '#' || line[0] === '!') continue;
    const parts = line.split(/\s+/);
    const host = (/^(0\.0\.0\.0|127\.0\.0\.1)$/.test(parts[0]) ? parts[1] : parts[0] || '').toLowerCase();
    if (host && host.includes('.') && host !== 'localhost') out.add(host);
  }
  return out;
}

function parseBreaches(text) {
  const out = new Map();
  let list;
  try { list = JSON.parse(text); } catch { return out; }
  if (!Array.isArray(list)) return out;
  for (const b of list) {
    if (!b || !b.Domain || !b.IsVerified || b.IsSpamList || b.IsRetired || b.IsFabricated) continue;
    const domain = String(b.Domain).toLowerCase().replace(/^www\./, '');
    const prev = out.get(domain);
    if (prev && prev.date >= b.BreachDate) continue;
    out.set(domain, {
      name: b.Title || b.Name,
      date: b.BreachDate,
      added: b.AddedDate,
      count: b.PwnCount || 0,
      data: Array.isArray(b.DataClasses) ? b.DataClasses.slice(0, 6) : [],
      id: b.Name,
    });
  }
  return out;
}

function apply(id, text) {
  if (id === 'phishing') phishing = parseHosts(text);
  else if (id === 'malware') malware = parseHosts(text);
  else if (id === 'breaches') breaches = parseBreaches(text);
}

async function update() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  await Promise.all(SOURCES.map(async (s) => {
    const file = path.join(DATA_DIR, s.id + (s.kind === 'json' ? '.json' : '.txt'));
    let age = Infinity;
    try {
      age = Date.now() - fs.statSync(file).mtimeMs;
      if (!sizeOf(s.id)) apply(s.id, fs.readFileSync(file, 'utf8'));
    } catch {}
    if (age < MAX_AGE) return;
    try {
      const res = await fetch(s.url, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': UA } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      if (text.length < 200) throw new Error('list looks empty');
      fs.writeFileSync(file, text);
      apply(s.id, text);
    } catch (err) {
      console.warn(`[safety] couldn't update ${s.id}: ${err.message}`);
    }
  }));
  console.log(`[safety] ${phishing.size.toLocaleString()} phishing + ${malware.size.toLocaleString()} malware hosts, ${breaches.size.toLocaleString()} breached sites`);
}

function sizeOf(id) {
  return id === 'phishing' ? phishing.size : id === 'malware' ? malware.size : breaches.size;
}

function start() {
  update();
  setInterval(update, 3 * 60 * 60 * 1000).unref();
}

// The host or any of its parent domains is on the list.
function listed(set, host) {
  for (let h = host.toLowerCase(); h.includes('.'); h = h.slice(h.indexOf('.') + 1)) {
    if (set.has(h)) return true;
  }
  return false;
}

const isPhishing = (host) => listed(phishing, host);
const isMalware = (host) => listed(malware, host);
function threatOf(host) {
  if (isMalware(host)) return 'malware';
  if (isPhishing(host)) return 'phishing';
  return null;
}

function breachFor(host) {
  for (let h = host.toLowerCase().replace(/^www\./, ''); h.includes('.'); h = h.slice(h.indexOf('.') + 1)) {
    const b = breaches.get(h);
    if (b) return { domain: h, ...b };
  }
  return null;
}

// Files that can run code on your device.
const RISKY_EXT = /\.(exe|msi|msix|appx|scr|bat|cmd|com|pif|ps1|vbs|vbe|wsf|hta|jar|apk|xapk|dmg|pkg|app|deb|rpm|appimage|run|sh|lnk|reg|dll|cpl|iso|img)$/i;

function downloadName(headers, target) {
  const cd = String(headers['content-disposition'] || '');
  let m = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(cd);
  if (m) { try { return decodeURIComponent(m[1].trim().replace(/^"|"$/g, '')); } catch {} }
  m = /filename\s*=\s*"?([^";]+)"?/i.exec(cd);
  if (m) return m[1].trim();
  try { return decodeURIComponent(target.pathname.split('/').pop() || ''); } catch { return ''; }
}

// Is this response a file download (rather than a page to show)?
function isDownload(headers) {
  if (/^\s*attachment/i.test(String(headers['content-disposition'] || ''))) return true;
  const type = String(headers['content-type'] || '').toLowerCase();
  return /application\/(octet-stream|x-msdownload|x-msdos-program|x-msi|vnd\.android\.package-archive|x-apple-diskimage|java-archive|x-sh|x-executable)/.test(type);
}

// ---------- warning pages ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A full-page warning shown inside the tab. buttons: [{ label, href?, back?, primary? }]
function warningPage({ title, text, detail, buttons, tone }) {
  const color = tone === 'danger' ? '#d93a3a' : '#c47a00';
  const btns = buttons.map((b) => b.back
    ? `<button type="button" class="${b.primary ? 'p' : 's'}" onclick="try{parent.__pdGoBack(window)}catch(e){history.back()}">${esc(b.label)}</button>`
    : `<a class="${b.primary ? 'p' : 's'}" href="${esc(b.href)}">${esc(b.label)}</a>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:${tone === 'danger' ? '#2a1214' : '#1c1c1c'};color:#f2f2f2;font:15px/1.55 system-ui,sans-serif;padding:16px;box-sizing:border-box}
main{max-width:560px}.i{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;background:${color};font-size:30px;font-weight:800;color:#fff}
h1{font-size:24px;margin:18px 0 8px}p{color:#c9c9c9;margin:0 0 10px}.d{font-size:13px;color:#9a9a9a}
.b{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}a,button{font:inherit;font-weight:600;font-size:14px;border-radius:999px;padding:9px 18px;cursor:pointer;text-decoration:none;border:0}
.p{background:#f2f2f2;color:#111}.s{background:transparent;color:#f2f2f2;box-shadow:inset 0 0 0 1.5px #666}
</style></head><body><main><div class="i">!</div><h1>${esc(title)}</h1><p>${esc(text)}</p>${detail ? `<p class="d">${esc(detail)}</p>` : ''}<div class="b">${btns}</div></main></body></html>`;
}

module.exports = { counts: () => ({ phishing: phishing.size, malware: malware.size }), start, threatOf, isMalware, breachFor, isDownload, downloadName, RISKY_EXT, warningPage };
