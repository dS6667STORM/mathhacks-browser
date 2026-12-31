// A wall between websites and this site.
//
// Pages opened in the proxy used to be on this site's own address, where any of them could have read the desktop's files
// and settings or clicked around in it. Now they get an address of their own, and the browser keeps the two apart:
//   * on your own computer or network: the same address on the next port (localhost:3000 -> localhost:3001)
//   * on a server behind Caddy or nginx: VIEW_PUBLIC_PORT=8443, a second public port that leads to this same server
//   * hosted under a domain: VIEW_ORIGIN (https://view.example.com), a second name that leads to this same server
// Without a second address (one port, one name) pages stay on this site's address, as before. So they do for a visitor
// whose network doesn't let the second port through: their browser finds out and says so (js/engine.js, /api/near).
//   VIEW_PORT=0 turns the extra local port off; VIEW_PORT=8443 picks another one.
import crypto from "node:crypto";
const hostName = (h) => String(h || "").replace(/:\d+$/, "").toLowerCase(), portOf = (h) => /:(\d+)$/.exec(String(h || ""))?.[1] || "";
const DOCUMENT = /^(document|iframe|frame|embed|object)$/;
// Is this a request for a page to show (not a picture, script or a fetch() of its text)?
export const isPage = (req) => { const d = req.headers["sec-fetch-dest"]; return d ? DOCUMENT.test(d) : /text\/html/.test(req.headers.accept || ""); };
export const protoOf = (req) => (String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" || req.socket.encrypted ? "https" : "http");
export const originOf = (req) => { const h = String(req.headers.host || ""); return /^[\w.:[\]-]{1,255}$/.test(h) ? `${protoOf(req)}://${h.toLowerCase()}` : ""; };

export function viewWall({ port, viewPort, viewOrigin = process.env.VIEW_ORIGIN || "", publicPort = process.env.VIEW_PUBLIC_PORT || "" }) {
  let fixed = null; try { const u = new URL(viewOrigin); if (/^https?:$/.test(u.protocol)) fixed = u; } catch {}
  const door = /^\d{1,5}$/.test(publicPort.trim()) && +publicPort > 0 ? String(+publicPort) : "", KEY = crypto.randomBytes(24);
  const wall = { open: false, port: viewPort }, local = (req) => wall.open && portOf(req.headers.host) === String(port);
  // Did this request come to the pages' address?
  wall.isView = (req) => (fixed ? String(req.headers.host || "").toLowerCase() === fixed.host : (door && portOf(req.headers.host) === door && !(wall.open && req.socket.localPort === viewPort)) || (wall.open && req.socket.localPort === viewPort));
  // The pages' address for whoever sent this request, or "" when there is none. (Behind a tunnel or a host with one
  // public port the port in the address isn't ours, and the extra port can't be reached.)
  wall.viewFor = (req) => { if (wall.near(req)) return ""; if (fixed) return fixed.origin; const h = req.headers.host; return local(req) ? `${protoOf(req)}://${hostName(h)}:${viewPort}` : door ? `${protoOf(req)}://${hostName(h)}:${door}` : ""; };
  // This site's own address, seen from the pages' address.
  wall.appFor = (req) => {
    const h = hostName(req.headers.host), proto = protoOf(req); if (!fixed) return door && portOf(req.headers.host) === door ? `${proto}://${h}` : `${proto}://${h}:${port}`;
    try { return new URL(process.env.APP_ORIGIN || "").origin; } catch { return ""; }
  };
  /* ---------- networks that block the second address ---------- */
  // The mark that a visitor has no second address can't be made up by a page: only this server can sign it, and only this
  // site's own pages can ask for it.
  const mark = (req) => crypto.createHmac("sha256", KEY).update("near " + hostName(req.headers.host)).digest("base64url").slice(0, 32);
  wall.near = (req) => { const m = /(?:^|;\s*)__pd_near=([\w-]{32})(?:;|$)/.exec(req.headers.cookie || ""); return !!m && crypto.timingSafeEqual(Buffer.from(m[1]), Buffer.from(mark(req))); };
  wall.setNear = (req, res, on) => {
    const from = req.headers["sec-fetch-site"]; if (from ? from !== "same-origin" : req.headers.origin !== originOf(req)) return false;
    res.appendHeader("Set-Cookie", `__pd_near=${on ? mark(req) : ""}; Path=/; Max-Age=${on ? 6 * 3600 : 0}; HttpOnly; SameSite=Lax${protoOf(req) === "https" ? "; Secure" : ""}`); return true;
  };
  // Tells this site's pages about it, in a cookie their scripts read (js/engine.js).
  wall.announce = (req, res) => {
    if (!isPage(req)) return; const want = wall.viewFor(req), value = want && encodeURIComponent(fixed ? want : portOf(want)), has = /(?:^|;\s*)__pd_view=([^;]*)/.exec(req.headers.cookie || "")?.[1] || "";
    if (value !== has) res.appendHeader("Set-Cookie", value ? `__pd_view=${value}; Path=/; SameSite=Lax` : "__pd_view=; Path=/; Max-Age=0; SameSite=Lax");
  };
  return wall;
}

// A small page on the pages' address. It takes over what sites and games had saved on this site's address before there was
// a wall (js/engine.js sends it once), and it lets Settings test the wall from the other side.
export const keepPage = (app) => `<!doctype html><meta charset="utf-8"><title>Saved data</title><script>
const APP=${JSON.stringify(app)};
async function put(db){const have=(await indexedDB.databases?.()||[]).some(d=>d.name===db.name);if(have)return;const o=await new Promise((ok,no)=>{const r=indexedDB.open(db.name,db.version);r.onupgradeneeded=()=>{for(const s of db.stores){const t=r.result.createObjectStore(s.name,{keyPath:s.keyPath===null?undefined:s.keyPath,autoIncrement:s.auto});for(const i of s.indexes)t.createIndex(i.name,i.keyPath,{unique:i.unique,multiEntry:i.multi})}};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
for(const s of db.stores){if(!s.rows.length)continue;const t=o.transaction(s.name,'readwrite').objectStore(s.name);for(const [k,v] of s.rows)s.keyPath===null?t.put(v,k):t.put(v)}o.close()}
addEventListener('message',async e=>{if(e.origin!==APP||!e.data)return;const d=e.data;
if(d.keep==='take'){let n=0;for(const [k,v] of d.items)if(localStorage.getItem(k)===null)try{localStorage.setItem(k,v);n++}catch{}for(const db of d.dbs)try{await put(db);n++}catch{}parent.postMessage({kept:n},APP)}
if(d.keep==='test'){const tries={page:()=>parent.document.title,files:()=>parent.localStorage.length,desktop:()=>Object.keys(parent.OS||{}).length,cookies:()=>top.document.cookie};const got=[];for(const k in tries)try{tries[k]();got.push(k)}catch{}parent.postMessage({wall:got},APP)}});
parent.postMessage({keeper:1},APP)</script>`;
