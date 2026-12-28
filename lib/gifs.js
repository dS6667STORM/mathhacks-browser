// GIF search through the server (Klipy or GIPHY). Tenor's API was shut down in 2026.
const env = (k) => (process.env[k] || "").trim();

// Only these hosts can be embedded in chat, so nobody can post a tracking pixel or random image.
const GIF_HOSTS = /(^|\.)(klipy\.com|giphy\.com)$/i;
export function safeGif(u) {
  try {
    const x = new URL(String(u));
    return x.protocol === "https:" && !x.username && !x.password && !x.port && GIF_HOSTS.test(x.hostname) && /\.(gif|webp)$/i.test(x.pathname) && x.href.length < 600 ? x.href : "";
  } catch { return ""; }
}

// Klipy nests renditions (size -> format -> {url}); pick the first one present.
function klipyUrl(file, sizes) {
  for (const s of sizes) for (const f of ["webp", "gif"]) {
    const u = file?.[s]?.[f]?.url;
    if (u && safeGif(u)) return u;
  }
  return "";
}

const cache = new Map();
async function search(q) {
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.v;
  let gifs = [];
  if (env("KLIPY_API_KEY")) {
    const url = new URL(`https://api.klipy.com/api/v1/${encodeURIComponent(env("KLIPY_API_KEY"))}/gifs/${q ? "search" : "trending"}`);
    if (q) url.searchParams.set("q", q);
    url.search += (url.search ? "&" : "?") + "per_page=24&rating=g&content_filter=high&customer_id=mathhacks";
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("Klipy HTTP " + r.status);
    const j = await r.json();
    gifs = (j.data?.data || []).map((g) => ({
      preview: klipyUrl(g.file || g.files, ["sm", "xs", "md", "hd"]),
      url: klipyUrl(g.file || g.files, ["md", "sm", "hd"]),
      alt: String(g.title || "GIF").slice(0, 100),
    }));
  } else {
    const url = new URL("https://api.giphy.com/v1/gifs/" + (q ? "search" : "trending"));
    url.searchParams.set("api_key", env("GIPHY_API_KEY"));
    url.searchParams.set("limit", "24");
    url.searchParams.set("rating", "g");
    if (q) url.searchParams.set("q", q);
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("GIPHY HTTP " + r.status);
    const j = await r.json();
    gifs = (j.data || []).map((g) => ({
      preview: safeGif(g.images?.fixed_width_small?.url || g.images?.fixed_width?.url),
      url: safeGif(g.images?.fixed_width?.url || g.images?.original?.url),
      alt: String(g.title || "GIF").slice(0, 100),
    }));
  }
  gifs = gifs.filter((g) => g.url && g.preview);
  if (cache.size > 300) cache.clear();
  cache.set(key, { v: gifs, exp: Date.now() + 5 * 60 * 1000 });
  return gifs;
}

// GIFs are fetched by the server and served from your own address, so browsers never contact Klipy or GIPHY.
const MAX_GIF = 8 * 1024 * 1024, MAX_CACHE = 64 * 1024 * 1024;
const files = new Map(); let cached = 0;
async function download(url) {
  const hit = files.get(url);
  if (hit) { files.delete(url); files.set(url, hit); return hit; }
  let next = url, r;
  for (let hop = 0; hop < 4; hop++) { // redirects must stay on the allowed hosts
    r = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(12000) });
    if (r.status < 300 || r.status >= 400) break;
    next = safeGif(new URL(r.headers.get("location") || "", next));
    if (!next) throw new Error("redirect off allowed hosts");
  }
  const type = String(r.headers.get("content-type") || "").split(";")[0];
  if (!r.ok || !/^image\/(gif|webp)$/.test(type)) throw new Error(`bad GIF response ${r.status} ${type}`);
  const parts = []; let size = 0;
  for await (const chunk of r.body) { size += chunk.length; if (size > MAX_GIF) throw new Error("GIF too large"); parts.push(chunk); }
  const file = { type, buf: Buffer.concat(parts) };
  if (!files.has(url)) { files.set(url, file); cached += file.buf.length; }
  while (cached > MAX_CACHE) { const k = files.keys().next().value; cached -= files.get(k).buf.length; files.delete(k); }
  return file;
}

const hits = new Map(), loads = new Map();
export function mountGifs(app) {
  app.get("/api/gif", async (req, res) => {
    const url = safeGif(req.query.u);
    if (!url) return res.status(400).end();
    if (!files.has(url)) { // only downloads count against the limit
      const now = Date.now(), b = (loads.get(req.ip) || []).filter((t) => now - t < 60000);
      if (b.length >= 400) return res.status(429).end();
      b.push(now); loads.set(req.ip, b);
      if (loads.size > 5000) loads.clear();
    }
    try {
      const f = await download(url);
      res.set({ "Content-Type": f.type, "Cache-Control": "public, max-age=604800, immutable", "Content-Length": f.buf.length }).end(f.buf);
    } catch (e) { console.error("[gifs]", e.message); res.status(502).end(); }
  });

  app.get("/api/gifs", async (req, res) => {
    const provider = env("KLIPY_API_KEY") ? "KLIPY" : env("GIPHY_API_KEY") ? "GIPHY" : "";
    if (!provider) return res.json({ ready: false, gifs: [] });
    const now = Date.now(), b = (hits.get(req.ip) || []).filter((t) => now - t < 60000);
    if (b.length >= 40) return res.status(429).json({ error: "Too many GIF searches. Wait a moment." });
    b.push(now); hits.set(req.ip, b);
    if (hits.size > 5000) hits.clear();
    try { res.json({ ready: true, provider, gifs: await search(String(req.query.q || "").trim().slice(0, 60)) }); }
    catch (e) { console.error("[gifs]", e.message); res.status(502).json({ error: "GIF search isn't working right now." }); }
  });
}
