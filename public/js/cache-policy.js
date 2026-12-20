/* Cache rules for the service worker's asset cache (sw.js imports this; tests load it too).
   Principle: when in doubt, don't store. Private, personalised or revalidate-only responses are
   never kept, and the origin's own max-age is respected when it is shorter than our default. */
(function (root) {
  "use strict";

  // Requests that must never touch the cache at all.
  function neverCache(req) {
    return req.headers.has("range") || req.headers.has("authorization");
  }

  // The page asked for fresh data (hard reload, fetch cache:"no-cache"): skip the read, still allowed to store.
  function wantsFresh(req) {
    return req.cache === "no-store" || req.cache === "reload" || req.cache === "no-cache";
  }

  function isStorable(req, res, maxBytes) {
    if (!res || res.status !== 200 || res.type === "opaque") return false;
    if (neverCache(req)) return false;
    const cc = res.headers.get("cache-control") || "";
    if (/\b(?:no-store|no-cache|private)\b/i.test(cc) || /\bmax-age=0\b/i.test(cc)) return false;
    const vary = (res.headers.get("vary") || "").toLowerCase();
    if (vary.includes("*") || vary.includes("cookie") || vary.includes("authorization")) return false;
    const len = parseInt(res.headers.get("content-length") || "0", 10);
    return !(len > maxBytes);
  }

  // How long a stored copy may be served without asking the network.
  function freshMs(res, defaultMs) {
    const m = /\bmax-age=(\d+)/i.exec(res.headers.get("cache-control") || "");
    return m ? Math.min(defaultMs, Number(m[1]) * 1000) : defaultMs;
  }

  root.HaloCachePolicy = { neverCache, wantsFresh, isStorable, freshMs };
})(typeof globalThis !== "undefined" ? globalThis : self);
