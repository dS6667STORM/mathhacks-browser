// Shared DNS resolver for the Wisp tunnel.
// wisp-js's built-in resolver has three problems for a busy proxy:
//   1. No in-flight de-duplication: a page that opens 30 connections to a new host fires 30 getaddrinfo calls at once.
//   2. A failed lookup (one SERVFAIL or timeout) is cached for the full TTL (10 min here) for EVERY user.
//   3. No retry and no serve-stale: a resolver hiccup makes already-known sites unreachable.
// This resolver fixes all three. wisp-js still applies its private/loopback/metadata IP filter to every
// address we return, including cached ones, so this cache cannot bypass the SSRF protections.
import dns from "node:dns/promises";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeResolver({
  order = "ipv4first",
  ttlMs = 300_000,       // fresh for 5 min
  staleMs = 3_600_000,   // if the resolver is failing, keep answering with the last good IP for up to 1 h
  negMs = 5_000,         // remember a hard failure for only 5 s (wisp-js default would be the whole TTL)
  max = 8192,
  servers = null,        // optional custom DNS servers -> uses c-ares (no thread pool at all)
  lookup,                // injectable for tests
} = {}) {
  let resolver = null;
  const once = lookup || (async (host) => {
    if (servers && servers.length) {
      if (!resolver) { resolver = new dns.Resolver(); resolver.setServers(servers); }
      const first = order === "ipv6first" ? [resolver.resolve6, resolver.resolve4] : [resolver.resolve4, resolver.resolve6];
      for (const fn of first) { try { const a = await fn.call(resolver, host); if (a && a[0]) return a[0]; } catch {} }
      throw Object.assign(new Error("address not resolved"), { code: "ENOTFOUND" });
    }
    return (await dns.lookup(host, { order })).address;
  });
  const cache = new Map();
  const inflight = new Map();
  const stats = { lookups: 0, hits: 0, deduped: 0, retries: 0, staleServed: 0 };

  async function fresh(host) {
    stats.lookups++;
    try { return await once(host); }
    catch (e) {
      if (e && (e.code === "ENOTFOUND" || e.code === "ENODATA") && !servers) {
        // NXDOMAIN is final for system resolver; one quick retry only for transient errors
        throw e;
      }
      stats.retries++; await sleep(40); return once(host);
    }
  }

  async function resolve(host) {
    const now = Date.now();
    const e = cache.get(host);
    if (e && e.exp > now) { stats.hits++; if (e.err) throw e.err; return e.addr; }
    let p = inflight.get(host);
    if (p) { stats.deduped++; return p; }
    p = fresh(host).then(
      (addr) => { put(host, { addr, exp: Date.now() + ttlMs, stale: Date.now() + staleMs }); return addr; },
      (err) => {
        if (e && e.addr && e.stale > Date.now()) {            // resolver is failing: keep serving the last good IP
          stats.staleServed++; put(host, { ...e, exp: Date.now() + negMs }); return e.addr;
        }
        put(host, { err, exp: Date.now() + negMs }); throw err;
      },
    ).finally(() => inflight.delete(host));
    inflight.set(host, p);
    return p;
  }
  function put(host, v) {
    if (cache.size >= max && !cache.has(host)) cache.delete(cache.keys().next().value);
    cache.set(host, v);
  }
  resolve.stats = stats; resolve.cache = cache;
  return resolve;
}
