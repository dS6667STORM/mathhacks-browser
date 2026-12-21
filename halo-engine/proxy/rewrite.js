'use strict';
// URL mapping + streaming HTML/CSS rewriting.
//
// Proxied URLs look like:  /p/https/example.com/path?query
// Because the real path is kept as-is, relative URLs ("img.png", "../a.css")
// already resolve correctly in the browser. We only need to rewrite absolute
// and root-relative URLs, which keeps rewriting cheap.

const SKIP = /^(?:javascript|data|blob|about|mailto|tel|sms|intent|chrome|file):/i;

function toProxyPath(u) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return '/p/' + u.protocol.slice(0, -1) + '/' + u.host + u.pathname + u.search + u.hash;
}

function fromProxyPath(path) {
  const m = /^\/p\/(https?)\/([^\/?#]+)(.*)$/.exec(path);
  if (!m) return null;
  let rest = m[3];
  if (!rest || rest[0] !== '/') rest = '/' + rest;
  try { return new URL(m[1] + '://' + m[2] + rest); } catch { return null; }
}

// The general way: let the URL parser do everything. Always right, but a page with
// hundreds of links pays for two URL parses per link.
function proxifyUrlSlow(value, base) {
  const v = value.trim();
  if (!v || v[0] === '#' || SKIP.test(v)) return null;
  let u;
  try { u = new URL(v, base); } catch { return null; }
  return toProxyPath(u);
}

// Fast paths for the two shapes that make up almost every link on a page: "/path?x=1"
// and "https://host.tld/path". They apply only to plain, already-normal text (no
// percent-escapes, dot segments, uppercase, ports, odd characters or number-like hosts), where
// the URL parser would return the same thing unchanged; anything else takes the slow
// path above. test/rewrite-fast.test.js checks both against each other on random input.
const FAST_PATH = /^\/(?!\/)[A-Za-z0-9\-._~\/?=&+,;:@!$*()#]*$/;
const FAST_ABS = /^(https?):\/\/((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[A-Za-z0-9\-._~\/?=&+,;:@!$*()#]*)?$/;
const DOT_SEGMENT = /(?:^|\/)\.\.?(?=[\/?#]|$)/;
// An empty "?" or "#" is dropped by the URL parser; leave those few to the slow path.
const EMPTY_PART = /[?#]$|\?#/;
let memoBase = null, memoValid = false, memoPrefix = null;
function baseInfo(base) {
  if (base !== memoBase) {
    memoBase = base;
    memoValid = false;
    memoPrefix = null;
    try {
      const u = new URL(base);
      memoValid = true; // the parser refuses a bad base even for a full address, so must the fast path
      if (u.protocol === 'http:' || u.protocol === 'https:') memoPrefix = '/p/' + u.protocol.slice(0, -1) + '/' + u.host;
    } catch {}
  }
  return memoValid;
}

function proxifyUrl(value, base) {
  const v = value.trim();
  if (!v || v[0] === '#' || SKIP.test(v)) return null;
  if (typeof base === 'string') {
    if (v.charCodeAt(0) === 47) { // "/"
      if (FAST_PATH.test(v) && !DOT_SEGMENT.test(v) && !EMPTY_PART.test(v) && baseInfo(base) && memoPrefix) return memoPrefix + v;
    } else if (v.charCodeAt(0) === 104) { // "h"
      const m = FAST_ABS.exec(v);
      if (m && !m[2].includes('xn--') && baseInfo(base)) {
        const rest = m[3] || '/';
        if (!DOT_SEGMENT.test(rest) && !EMPTY_PART.test(rest)) return '/p/' + m[1] + '/' + m[2] + rest;
      }
    }
  }
  let u;
  try { u = new URL(v, base); } catch { return null; }
  return toProxyPath(u);
}

const ENTITIES = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&#39;': "'", '&#x27;': "'", '&#47;': '/', '&#x2f;': '/', '&lt;': '<', '&gt;': '>' };
// The common named entities, and every numeric one (&#34; &#x2F; ...).
function decodeEntities(s) {
  if (s.indexOf('&') === -1) return s;
  return s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|amp|quot|apos|lt|gt);/gi, (m, dec, hex) => {
    if (dec === undefined && hex === undefined) return ENTITIES[m.toLowerCase()];
    const cp = dec !== undefined ? Number(dec) : parseInt(hex, 16);
    return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
  });
}
function escapeAttr(s) {
  if (s.indexOf('&') === -1 && s.indexOf('"') === -1) return s;
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

// ---------- CSS ----------
const CSS_URL = /url\(\s*(["']?)([^"')]*?)\1\s*\)/gi;
const CSS_IMPORT = /@import\s+(["'])([^"']+)\1/gi;

// `shard` (optional) turns a proxy path into a full URL on one of the extra local
// ports, so the browser can download more files at the same time.
// Fonts are fetched without cookies when they come from another port, which the
// extra ports can't serve when access codes are on. So a font stays on the page's own
// port, written out in full (shard.main) because the stylesheet itself may be on an
// extra port, where a root-relative "/p/..." would resolve to that port.
function fontFaceRanges(css) {
  const out = [];
  const re = /@font-face\b/gi;
  let m;
  while ((m = re.exec(css))) {
    const end = css.indexOf('}', m.index);
    out.push([m.index, end === -1 ? css.length : end]);
    if (end === -1) break;
  }
  return out;
}
// image-set("a.png" 1x, "b.png" 2x) may give its images as plain strings instead of
// url(). Rewrites the string that starts each choice; leaves url(...) (handled by
// CSS_URL) and type("image/avif") alone.
const IMAGE_SET = /(?:-webkit-)?image-set\(/gi;
function rewriteImageSet(css, base, shard) {
  let out = '';
  let last = 0;
  let m;
  IMAGE_SET.lastIndex = 0;
  while ((m = IMAGE_SET.exec(css))) {
    let i = m.index + m[0].length;
    out += css.slice(last, i);
    let seg = i;
    let depth = 1;
    let choiceStart = true; // only spaces since "(" or ","
    while (i < css.length && depth > 0) {
      const c = css.charCodeAt(i);
      if (c === 34 || c === 39) { // a quoted string
        const close = css.indexOf(css[i], i + 1);
        if (close === -1) { i = css.length; break; }
        if (depth === 1 && choiceStart) {
          const p = proxifyUrl(css.slice(i + 1, close), base);
          if (p) { out += css.slice(seg, i) + `"${shard ? shard(p) : p}"`; seg = close + 1; }
        }
        choiceStart = false;
        i = close + 1;
        continue;
      }
      if (c === 40) depth++; // (
      else if (c === 41) depth--; // )
      else if (c === 44 && depth === 1) { choiceStart = true; i++; continue; } // ,
      if (!isWs(c)) choiceStart = false;
      i++;
    }
    out += css.slice(seg, i);
    last = i;
    IMAGE_SET.lastIndex = i;
  }
  return out + css.slice(last);
}

function rewriteCss(css, base, shard) {
  const imageSet = css.indexOf('image-set(') !== -1;
  if (css.indexOf('url(') === -1 && css.indexOf('@import') === -1 && !imageSet) return css;
  if (imageSet) css = rewriteImageSet(css, base, shard);
  const fonts = shard && !shard.open && /@font-face/i.test(css) ? fontFaceRanges(css) : null;
  return css
    .replace(CSS_URL, (m, q, u, offset) => {
      const p = proxifyUrl(u, base);
      if (!p) return m;
      if (!shard) return `url("${p}")`;
      if (fonts && fonts.some(([a, b]) => offset > a && offset < b)) return `url("${shard.main ? shard.main + p : p}")`;
      return `url("${shard(p)}")`;
    })
    .replace(CSS_IMPORT, (m, q, u) => {
      const p = proxifyUrl(u, base);
      return p ? `@import "${shard ? shard(p) : p}"` : m;
    });
}

// ---------- srcset ----------
// Exactly the characters JavaScript's \s matches, without running a regex per character.
function isWs(c) {
  if (c < 128) return c === 32 || (c >= 9 && c <= 13);
  return c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 ||
    c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
}
function rewriteSrcset(v, base, shard) {
  const out = [];
  const n = v.length;
  let i = 0;
  while (i < n) {
    while (i < n && (v.charCodeAt(i) === 44 || isWs(v.charCodeAt(i)))) i++;
    if (i >= n) break;
    const start = i;
    while (i < n && !isWs(v.charCodeAt(i))) i++;
    let url = v.slice(start, i);
    let desc = '';
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      const d = i;
      while (i < n && v[i] !== ',') i++;
      desc = v.slice(d, i).trim();
      i++;
    }
    let p = proxifyUrl(url, base);
    p = p ? (shard ? shard(p) : p) : url;
    out.push(desc ? p + ' ' + desc : p);
  }
  return out.join(', ');
}

// <script type="importmap">: the addresses a page maps module names to. The browser
// loads those itself, so they have to point into the proxy like any other address.
// Keys that are addresses (imports are matched against them) are also added in their
// proxied form, because modules loaded through the browser import from proxied addresses.
// "integrity" is keyed by the original addresses, and nothing else is checked either.
const IS_ADDRESS = /^(?:[a-z][a-z0-9+.-]*:|\/|\.\.?\/)/i;
function rewriteImportMap(text, base) {
  let map;
  try { map = JSON.parse(text); } catch { return text; }
  if (!map || typeof map !== 'object' || Array.isArray(map)) return text;
  const fix = (specs) => {
    if (!specs || typeof specs !== 'object') return specs;
    const out = {};
    for (const [k, v] of Object.entries(specs)) {
      const val = typeof v === 'string' ? (proxifyUrl(v, base) || v) : v;
      out[k] = val;
      const pk = IS_ADDRESS.test(k) && proxifyUrl(k, base);
      if (pk && !(pk in specs)) out[pk] = val;
    }
    return out;
  };
  if (map.imports) map.imports = fix(map.imports);
  if (map.scopes && typeof map.scopes === 'object') {
    const scopes = {};
    for (const [k, v] of Object.entries(map.scopes)) {
      scopes[k] = fix(v);
      const pk = proxifyUrl(k, base);
      if (pk && !(pk in map.scopes)) scopes[pk] = scopes[k];
    }
    map.scopes = scopes;
  }
  delete map.integrity;
  return JSON.stringify(map).replace(/</g, '\\u003c');
}

function rewriteRefresh(content, base) {
  const m = /^(\s*[\d.]*\s*[;,]\s*(?:url\s*=\s*)?)(['"]?)(.*?)\2\s*$/i.exec(content);
  if (!m) return undefined;
  const p = proxifyUrl(m[3], base);
  return p ? m[1] + p : undefined;
}

// ---------- HTML (streaming) ----------
const ATTR_RE = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g;
const SCRIPT_END = /<\/script/gi;
const STYLE_END = /<\/style/gi;
const URL_ATTRS = new Set(['src', 'action', 'formaction', 'poster', 'background', 'manifest', 'xlink:href', 'longdesc']);
// Could this tag's attributes need rewriting? A superset of what rewriteTag/rewriteAttr
// change: any attribute they handle (with a value), or integrity/ping (removed even
// without one). False positives just take the full path.
const MAYBE_REWRITE = /(?:href|src|action|poster|background|manifest|longdesc|data|srcset|srcdoc|style|target|content)\s*=|integrity|ping/i;
const MAX_PENDING = 512 * 1024;

// Where the tag starting at s[i] ends ('>'), or -1 if it isn't complete yet.
// A quote starts a quoted value only right after "=" (spaces allowed between), and
// '>' inside a quoted value doesn't end the tag. Skips ahead with native searches
// instead of looking at every character (this runs for every tag of every page).
const TAG_SKIP = /[^"'>]*/y;
function isSpace(c) { return c === 32 || c === 10 || c === 9 || c === 13; }
// [a-zA-Z/?]: what can follow '<' in a tag
function isTagStart(c) { return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 47 || c === 63; }
function findTagEnd(s, i) {
  let j = i + 1;
  for (;;) {
    TAG_SKIP.lastIndex = j;
    TAG_SKIP.test(s);
    j = TAG_SKIP.lastIndex;
    if (j >= s.length) return -1;
    const c = s.charCodeAt(j);
    if (c === 62) return j; // '>'
    // A quote: is the last non-space character before it (within the tag) an "="?
    let k = j - 1;
    while (k > i && isSpace(s.charCodeAt(k))) k--;
    if (k > i && s.charCodeAt(k) === 61) {
      const close = s.indexOf(s[j], j + 1);
      if (close === -1) return -1;
      j = close + 1;
    } else {
      j++; // a stray quote character: just part of the tag
    }
  }
}

class HtmlRewriter {
  // hooks.host(hostname): another site this page loads files from (for pre-connecting)
  // hooks.resource(url): a script/stylesheet the browser will need soon (for pre-fetching)
  // hooks.frame(URL): a frame this page loads
  constructor(pageUrl, inject, hooks) {
    this.base = pageUrl;
    this.inject = inject;
    this.hooks = hooks || {};
    this.seenHosts = new Set();
    this.resources = 0;
    this.injected = false;
    this.buf = '';
    this.raw = null; // 'script' | 'style' | 'importmap' (a <script type="importmap">) while inside those elements
    this.rawFrom = 0; // where (in this.buf) to resume looking for the end of a <style>
  }

  push(chunk) {
    this.buf += chunk;
    return this.process(false);
  }

  end() {
    return this.process(true);
  }

  process(final) {
    const s = this.buf;
    let out = '';
    let i = 0;

    while (i < s.length) {
      if (this.raw) {
        const re = this.raw === 'style' ? STYLE_END : SCRIPT_END;
        // A <style> still waiting for its end: carry on searching where the last chunk stopped.
        re.lastIndex = Math.max(i, this.rawFrom);
        this.rawFrom = 0;
        const mm = re.exec(s);
        if (!mm) {
          if (this.raw === 'script') {
            // Stream script text through, holding back a few chars in case "</script" is split.
            const keep = Math.max(i, s.length - 9);
            out += s.slice(i, keep);
            i = keep;
          } else {
            // <style> and import maps wait for their full contents. Next time, only the last
            // few characters (a "</style" or "</script" split across chunks) need searching again.
            this.rawFrom = Math.max(0, s.length - i - 8);
          }
          break;
        }
        out += this.rawText(s.slice(i, mm.index));
        i = mm.index;
        this.raw = null;
        continue;
      }

      const lt = s.indexOf('<', i);
      if (lt === -1) { out += s.slice(i); i = s.length; break; }
      out += s.slice(i, lt);
      i = lt;
      if (i + 1 >= s.length) break;

      const n1 = s[i + 1];
      if (n1 === '!') {
        if (s.length - i < 4) break;
        if (s.startsWith('<!--', i)) {
          const e = s.indexOf('-->', i + 4);
          if (e === -1) break;
          out += s.slice(i, e + 3);
          i = e + 3;
          continue;
        }
      } else if (!isTagStart(n1.charCodeAt(0))) {
        out += '<';
        i++;
        continue;
      }

      const end = findTagEnd(s, i);
      if (end === -1) break;
      out += this.rewriteTag(s.slice(i, end + 1));
      i = end + 1;
    }

    let rest = s.slice(i);
    if (final || rest.length > MAX_PENDING) {
      out += this.rawText(rest);
      rest = '';
      this.rawFrom = 0;
    }
    if (final && !this.injected) { out = this.inject + out; this.injected = true; }
    this.buf = rest;
    return out;
  }

  // The text of a <style> or import map (or, outside them, what's left at the end).
  rawText(text) {
    if (this.raw === 'style') return rewriteCss(text, this.base, this.hooks.shard);
    if (this.raw === 'importmap') return rewriteImportMap(text, this.base);
    return text;
  }

  rewriteTag(tag) {
    const c = tag[1];
    if (c === '/' || c === '!' || c === '?') return tag;
    const m = /^<([a-zA-Z][^\s\/>]*)/.exec(tag);
    if (!m) return tag;

    const name = m[1].toLowerCase();
    const selfClose = tag.endsWith('/>');
    const attrs = tag.slice(m[0].length, selfClose ? -2 : -1);
    if ((name === 'script' || name === 'style') && !selfClose) {
      this.raw = name === 'script' && /\btype\s*=\s*["']?\s*importmap\b/i.test(attrs) ? 'importmap' : name;
    }

    // The page's own <base href>: our injected <base> comes first (and wins),
    // so hand the page's value to the client script instead.
    if (name === 'base') {
      const hm = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      if (hm) {
        let script = '';
        try {
          const u = new URL(decodeEntities(hm[1] ?? hm[2] ?? hm[3]), this.base);
          this.base = u.href;
          this.noteHost(u.href);
          const p = toProxyPath(u);
          if (p) script = `<script>window.__pdSetBase&&__pdSetBase(${JSON.stringify(p).replace(/</g, '\\u003c')})</script>`;
        } catch {}
        const rest = attrs.replace(hm[0], '');
        return this.withInject(name, script + (/\btarget\s*=/i.test(rest) ? `<base${rest}>` : ''));
      }
    }

    if (name === 'meta') {
      const lower = attrs.toLowerCase();
      if (/http-equiv\s*=\s*["']?content-security-policy/.test(lower) || /name\s*=\s*["']?referrer/.test(lower)) {
        return '';
      }
    }

    // Most tags (<div class=...>, <span>, <p>) have nothing to rewrite: skip the
    // attribute-by-attribute pass for them.
    if (!MAYBE_REWRITE.test(attrs)) return this.withInject(name, tag);

    let changed = false;
    const newAttrs = attrs.replace(ATTR_RE, (full, an, dq, sq, uq) => {
      const val = dq !== undefined ? dq : sq !== undefined ? sq : uq;
      const a = an.toLowerCase();
      if (a === 'integrity' || a === 'ping') { changed = true; return ''; }
      if (val === undefined) return full;
      const res = this.rewriteAttr(name, a, decodeEntities(val), attrs);
      if (res === undefined) return full;
      changed = true;
      return `${an}="${escapeAttr(res)}"`;
    });

    return this.withInject(name, changed ? `<${m[1]}${newAttrs}${selfClose ? '/>' : '>'}` : tag);
  }

  // Our <base> + hook script go right after <head> (or before the first real tag).
  withInject(name, result) {
    if (this.injected || name === 'html') return result;
    this.injected = true;
    return name === 'head' ? result + this.inject : this.inject + result;
  }

  // Tell the server about other sites this page loads files from (for DNS pre-lookup).
  noteHost(val) {
    if (!this.hooks.host || this.seenHosts.size > 40) return;
    // Ordinary relative URLs resolve against this page's current host, which is
    // already connected. Avoid constructing a URL for each local path on pages
    // with hundreds of links. A <base> is noted when it updates this.base below.
    const first = val.charCodeAt(0);
    if (first === 35 || (first !== 47 && first !== 104 && first !== 72)) return;
    if (first === 47 && val.charCodeAt(1) !== 47) return;
    // A plain address on a site already noted (hundreds of images from one CDN): nothing to do,
    // and no need to parse it.
    const quick = FAST_ABS.exec(val);
    if (quick) {
      const host = quick[2];
      if (this.seenHosts.has(host)) return;
      try {
        const u = new URL(val, this.base);
        if ((u.protocol === 'https:' || u.protocol === 'http:') && !this.seenHosts.has(u.hostname)) {
          this.seenHosts.add(u.hostname);
          this.hooks.host(u.hostname);
        }
      } catch {}
      return;
    }
    try {
      const u = new URL(val, this.base);
      if ((u.protocol === 'https:' || u.protocol === 'http:') && !this.seenHosts.has(u.hostname)) {
        this.seenHosts.add(u.hostname);
        this.hooks.host(u.hostname);
      }
    } catch {}
  }

  noteResource(val) {
    if (!this.hooks.resource || this.resources >= 40) return;
    try {
      const u = new URL(val, this.base);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        this.resources++;
        this.hooks.resource(u.href);
      }
    } catch {}
  }

  // Static files (images, scripts, stylesheets, icons) can be spread across extra ports.
  asset(p) {
    return p && this.hooks.shard ? this.hooks.shard(p) : p;
  }

  // Would the browser fetch this without cookies if it came from another port? (CORS
  // "anonymous" mode: module scripts, crossorigin elements, module preloads, font and
  // fetch preloads.) Those stay on the page's own port: with access codes on, the
  // extra ports refuse requests without the access cookie.
  // ...unless the extra ports serve those too (no access codes: shard.open).
  keepHome(tagName, rawAttrs, rel) {
    // Modules never move: a module is identified by its full address, and the page's
    // own import("/...") calls always use this port. A copy from an extra port would be
    // a second, separate module (downloaded twice, and with its own state if it runs).
    if (HtmlRewriter.isModule(tagName, rawAttrs, rel)) return true;
    return !(this.hooks.shard && this.hooks.shard.open) && HtmlRewriter.noCookiesCrossPort(tagName, rawAttrs, rel);
  }
  static isModule(tagName, rawAttrs, rel) {
    if (tagName === 'script') return /\btype\s*=\s*["']?\s*module\b/i.test(rawAttrs);
    return tagName === 'link' && /\bmodulepreload\b/.test(rel);
  }
  static noCookiesCrossPort(tagName, rawAttrs, rel) {
    if (/\bcrossorigin\b/i.test(rawAttrs)) return true;
    if (tagName === 'script') return /\btype\s*=\s*["']?\s*module\b/i.test(rawAttrs);
    if (tagName === 'link') return /\bmodulepreload\b/.test(rel) || /\bas\s*=\s*["']?\s*(?:font|fetch)\b/i.test(rawAttrs);
    return false;
  }

  rewriteAttr(tagName, attr, val, rawAttrs) {
    if (attr === 'href') {
      if (tagName === 'link') {
        this.noteHost(val);
        const rel = /\brel\s*=\s*["']?\s*([^"'>]*)/i.exec(rawAttrs);
        const r = rel ? rel[1].toLowerCase() : '';
        if (/\b(?:stylesheet|preload|modulepreload)\b/.test(r)) this.noteResource(val);
        // Never preload as=fetch: the page fetches those from the main address itself.
        if (/\b(?:stylesheet|preload|modulepreload|icon)\b/.test(r) && !/\bas\s*=\s*["']?\s*fetch/i.test(rawAttrs) &&
            !this.keepHome('link', rawAttrs, r)) {
          return this.asset(proxifyUrl(val, this.base)) || undefined;
        }
      }
      return proxifyUrl(val, this.base) || undefined;
    }
    if (URL_ATTRS.has(attr) || (attr === 'data' && tagName === 'object')) {
      if (attr === 'src') {
        this.noteHost(val);
        if ((tagName === 'iframe' || tagName === 'frame') && this.hooks.frame) {
          try { this.hooks.frame(new URL(val, this.base)); } catch {}
        }
        if (tagName === 'script' && !/\bnomodule\b/i.test(rawAttrs)) this.noteResource(val);
        if ((tagName === 'img' || tagName === 'script') && !this.keepHome(tagName, rawAttrs, '')) {
          return this.asset(proxifyUrl(val, this.base)) || undefined;
        }
      }
      return proxifyUrl(val, this.base) || undefined;
    }
    if (attr === 'srcset' || attr === 'imagesrcset') {
      return rewriteSrcset(val, this.base, this.keepHome(tagName, rawAttrs, '') ? null : this.hooks.shard);
    }
    if (attr === 'style') return val.indexOf('url(') === -1 && val.indexOf('image-set(') === -1 ? undefined : rewriteCss(val, this.base, this.hooks.shard);
    // <iframe srcdoc="...">: a whole page in an attribute. Its relative addresses already
    // resolve through the proxy (it shares this page's base); absolute ones need rewriting.
    if (attr === 'srcdoc' && tagName === 'iframe') {
      const rw = new HtmlRewriter(this.base, '', {});
      const out = rw.push(val) + rw.end();
      return out === val ? undefined : out;
    }
    if (attr === 'target') return /^\s*_(top|parent)\s*$/i.test(val) ? '_self' : undefined;
    if (attr === 'content' && tagName === 'meta' && /http-equiv\s*=\s*["']?refresh/i.test(rawAttrs)) {
      return rewriteRefresh(val, this.base);
    }
    return undefined;
  }
}

module.exports = { toProxyPath, fromProxyPath, proxifyUrl, _proxifyUrlSlow: proxifyUrlSlow, rewriteCss, rewriteRefresh, escapeAttr, HtmlRewriter };
