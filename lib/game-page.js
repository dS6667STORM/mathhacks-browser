// Turns a game's web page into one this site can show. Shared by the Node server (lib/extras.js) and the Cloudflare
// Worker (cloudflare/worker.js), so it only uses things both have.
const AD_RE = "(googletagmanager\\.com|googlesyndication|doubleclick\\.net|googletagservices|adservice\\.google|adnxs\\.com|adsystem\\.com|popads|popcash|propellerads|monetag|clickadu|hilltopads|adsterra|exoclick|juicyads|taboola|outbrain|criteo|pubmatic|rubiconproject|openx|smartadserver|media\\.net|revcontent|mgid|adskeeper|bidvertiser|zedo|adroll|sharethrough|33across|undertone|sonobi|gumgum|teads|yieldmo|spotx|springserve|rev\\.iq|r9x\\.in|facebook\\.net|connect\\.facebook\\.com)";
export const GH = /https:\/\/(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/([\w.-]+)\/([\w.-]+)(@[\w.-]+)?\//gi;
export const FILE_TYPES = { js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", json: "application/json", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", xml: "text/xml", txt: "text/plain; charset=utf-8" };
// Runs first inside a game page: big data files asked for with fetch or XMLHttpRequest go through /gh/ too.
const GH_SHIM = '<script>(()=>{const R=/^https:\\/\\/(?:cdn|fastly|gcore|testingcf)\\.jsdelivr\\.net\\/gh\\/([^?#]+\\.(?:data|wasm|unityweb|pck|zip|bin|mem|win|swf|br|gz|part\\d*|\\d{1,3})(?:[.\\w-]*))(?:[?#].*)?$/i,m=(u)=>{try{const x=R.exec(new URL(u,document.baseURI).href);return x?location.origin+"/gh/"+x[1]:u}catch{return u}};const f=window.fetch;window.fetch=function(u,o){return f.call(this,typeof u==="string"||u instanceof URL?m(String(u)):u,o)};const p=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(a,u,...r){return p.call(this,a,m(String(u)),...r)};const d=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,"src"),H=/^https:\\/\\/(?:(?:cdn|fastly|gcore|testingcf)\\.jsdelivr\\.net\\/gh\\/|raw\\.githubusercontent\\.com\\/)[^?#]+\\.html?(?:[?#].*)?$/i;Object.defineProperty(HTMLIFrameElement.prototype,"src",{...d,set(v){try{const u=new URL(v,document.baseURI).href;if(H.test(u))v=location.origin+"/api/gameframe?url="+encodeURIComponent(u)}catch{}d.set.call(this,v)}})})()</script>';

const PLAIN_PAGE = /^https:\/\/(?:(?:cdn|fastly|gcore|testingcf)\.jsdelivr\.net\/gh\/|raw\.githubusercontent\.com\/)[^?#]+\.html?(?:[?#].*)?$/i;
// Pages have a <base> elsewhere, so links back to this server need its full address: HERE is replaced when the page is sent.
export const HERE = "https://here.invalid";
const innerPages = (html, base) => html.replace(/(<iframe\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi, (all, a, q, src) => { try { const u = new URL(src.replace(/&amp;/g, "&"), base).href; return PLAIN_PAGE.test(u) ? `${a}${q}${HERE}/api/gameframe?url=${encodeURIComponent(u)}${q}` : all; } catch { return all; } });
async function viaGitHub(html, { blocked: ask, seen }) {
  const owners = new Map(); for (const m of html.matchAll(GH)) { seen((m[1] + "/" + m[2]).toLowerCase()); if (!owners.has(m[1])) owners.set(m[1], m[0] + "README.md"); }
  if (!owners.size) return html; const blocked = new Set();
  await Promise.all([...owners].slice(0, 12).map(async ([o, sample]) => { if (await ask(o, sample)) blocked.add(o); }));
  return html.replace(GH, (all, o, r, ref = "") => (blocked.has(o) ? `${HERE}/gh/${o}/${r}${ref}/` : all));
}


// t: the page's source, href: where it came from. hooks.blocked(owner, sample): does jsDelivr refuse this account?
// hooks.seen(repo): called for each repository the page uses. Gives { html, at }, where at is the /gh/ address to show it at.
export async function preparePage(t, href, hooks) {
    t = t.replace(new RegExp("<script\\b[^>]*src=[^>]*" + AD_RE + "[^>]*>[\\s\\S]*?<\\/script>", "gi"), "")
         .replace(new RegExp("<script\\b[^>]*src=[^>]*" + AD_RE + "[^>]*>", "gi"), "")
         .replace(new RegExp("<iframe\\b[^>]*src=[^>]*" + AD_RE + "[^>]*>[\\s\\S]*?<\\/iframe>", "gi"), "");
    t = t.replace(/<script\s+data-r="[\da-f]+">[\s\S]*?<\/script>/gi, ""); // scrambled ad loader found in many copies
    // Many pages keep their files in another folder or repository and say so with their own <base>. Respect it.
    const OWN_BASE = /<base\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))[^>]*>/i, own = OWN_BASE.exec(t);
    let home = new URL(".", href);
    if (own) try { const to = new URL(own[1] ?? own[2] ?? own[3], href); if (to.protocol === "http:") to.protocol = "https:"; if (to.protocol === "https:") home = to; } catch {}
    const base = home.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    const baseTag = `<base href="${base}">${GH_SHIM}`;
    if (own) t = t.replace(OWN_BASE, () => baseTag);
    else if (/<head[^>]*>/i.test(t)) t = t.replace(/<head([^>]*)>/i, (_, a) => `<head${a}>${baseTag}`);
    else t = baseTag + t;
    // Dead mirrored Ruffle loader -> a maintained CDN build.
    t = t.replace(/(<script\b[^>]*src=["'])https?:\/\/gn-math\.dev\/s\/(?:core\.ruffle\.[^"']+|EE0_[^"']*\.js)(["'])/gi, "$1https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@0.1.0-nightly.2025.6.10/ruffle.js$2");
    t = innerPages(t, home.href); t = await viaGitHub(t, hooks); // the doctype is left as the author had it: adding one breaks pages sized by percentages
    const folder = new RegExp(GH.source, "i").exec(home.href);
    return { html: t, at: folder ? `/gh/${folder[1]}/${folder[2]}${folder[3] || ""}/${home.pathname.slice(new URL(folder[0]).pathname.length).replace(/[^/]*$/, "")}~play` : "" };
}
