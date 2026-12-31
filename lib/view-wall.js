// A wall between websites and this site.
//
// Pages opened in the proxy used to be on this site's own address, where any of them could have read the desktop's files
// and settings or clicked around in it. Now they get an address of their own, and the browser keeps the two apart:
//   * on your own computer or network: the same address on the next port (localhost:3000 -> localhost:3001)
//   * hosted under a domain: set VIEW_ORIGIN (https://view.example.com) to a second name that leads to this same server
// Without a second address (one port, one name) pages stay on this site's address, as before.
//   VIEW_PORT=0 turns the extra port off; VIEW_PORT=8443 picks another one.
const hostName = (h) => String(h || "").replace(/:\d+$/, "").toLowerCase(), portOf = (h) => /:(\d+)$/.exec(String(h || ""))?.[1] || "";
const DOCUMENT = /^(document|iframe|frame|embed|object)$/;
// Is this a request for a page to show (not a picture, script or a fetch() of its text)?
export const isPage = (req) => { const d = req.headers["sec-fetch-dest"]; return d ? DOCUMENT.test(d) : /text\/html/.test(req.headers.accept || ""); };

export function viewWall({ port, viewPort, viewOrigin = process.env.VIEW_ORIGIN || "" }) {
  let fixed = null; try { const u = new URL(viewOrigin); if (/^https?:$/.test(u.protocol)) fixed = u; } catch {}
  const wall = { open: false, port: viewPort };
  const proto = (req) => (String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https" || req.socket.encrypted ? "https" : "http");
  // Did this request come to the pages' address?
  wall.isView = (req) => (fixed ? String(req.headers.host || "").toLowerCase() === fixed.host : wall.open && req.socket.localPort === viewPort);
  // The pages' address for whoever sent this request, or "" when there is none. (Behind a tunnel or a host with one
  // public port the port in the address isn't ours, and the extra port can't be reached.)
  wall.viewFor = (req) => { if (fixed) return fixed.origin; const h = req.headers.host; return wall.open && portOf(h) === String(port) ? `${proto(req)}://${hostName(h)}:${viewPort}` : ""; };
  // This site's own address, seen from the pages' address.
  wall.appFor = (req) => { if (fixed) { const app = process.env.APP_ORIGIN || ""; try { return new URL(app).origin; } catch { return ""; } } return `${proto(req)}://${hostName(req.headers.host)}:${port}`; };
  // Tells this site's pages about it, in a cookie their scripts read (js/engine.js).
  wall.announce = (req, res) => {
    const want = wall.viewFor(req), value = want && encodeURIComponent(fixed ? want : String(viewPort)), has = /(?:^|;\s*)__pd_view=([^;]*)/.exec(req.headers.cookie || "")?.[1] || "";
    if (value !== has && isPage(req)) res.appendHeader("Set-Cookie", value ? `__pd_view=${value}; Path=/; SameSite=Lax` : "__pd_view=; Path=/; Max-Age=0; SameSite=Lax");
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
