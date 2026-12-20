'use strict';
// Live numbers about the engine: requests, errors, latency, cache, connections.
// Read them as JSON (/__pd/stats) or as Prometheus text (/metrics).

const BUCKETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000]; // ms
const started = Date.now();

const m = {
  active: 0,
  total: 0,
  byClass: { '1xx': 0, '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 },
  byKind: { proxy: 0, ui: 0, other: 0 },
  rateLimited: 0,
  aborted: 0,
  latencySum: 0,
  latency: new Array(BUCKETS.length + 1).fill(0),
};

function kindOf(url) {
  if (url.startsWith('/p/')) return 'proxy';
  if (url.startsWith('/__pd/')) return 'ui';
  return 'other';
}

function begin() { m.active++; }

function end(url, status, ms, aborted) {
  m.active--;
  m.total++;
  const cls = `${Math.floor((status || 0) / 100)}xx`;
  if (cls in m.byClass) m.byClass[cls]++;
  m.byKind[kindOf(url)]++;
  if (aborted) m.aborted++;
  m.latencySum += ms;
  let i = 0;
  while (i < BUCKETS.length && ms > BUCKETS[i]) i++;
  m.latency[i]++;
}

function limited() { m.rateLimited++; }

// Estimate a latency percentile (0-1) from the histogram, in ms.
function percentile(p) {
  if (!m.total) return 0;
  const target = Math.ceil(m.total * p);
  let seen = 0;
  for (let i = 0; i < m.latency.length; i++) {
    seen += m.latency[i];
    if (seen >= target) return i < BUCKETS.length ? BUCKETS[i] : BUCKETS[BUCKETS.length - 1] * 2;
  }
  return 0;
}

function snapshot(extra = {}) {
  const mem = process.memoryUsage();
  return {
    uptimeSec: Math.round((Date.now() - started) / 1000),
    requests: { total: m.total, active: m.active, byStatus: { ...m.byClass }, byKind: { ...m.byKind }, rateLimited: m.rateLimited, aborted: m.aborted },
    latencyMs: { avg: m.total ? +(m.latencySum / m.total).toFixed(1) : 0, p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99) },
    memoryMb: { rss: +(mem.rss / 1048576).toFixed(1), heapUsed: +(mem.heapUsed / 1048576).toFixed(1) },
    ...extra,
  };
}

function prometheus(extra = {}) {
  const mem = process.memoryUsage();
  const L = [];
  const metric = (name, help, type, lines) => { L.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...lines); };
  metric('halo_uptime_seconds', 'Seconds since the engine started', 'gauge', [`halo_uptime_seconds ${Math.round((Date.now() - started) / 1000)}`]);
  metric('halo_requests_total', 'Requests finished, by status class', 'counter',
    Object.entries(m.byClass).map(([c, n]) => `halo_requests_total{status="${c}"} ${n}`));
  metric('halo_requests_by_kind_total', 'Requests finished, by kind', 'counter',
    Object.entries(m.byKind).map(([k, n]) => `halo_requests_by_kind_total{kind="${k}"} ${n}`));
  metric('halo_requests_active', 'Requests being handled right now', 'gauge', [`halo_requests_active ${m.active}`]);
  metric('halo_rate_limited_total', 'Requests refused by the rate limit', 'counter', [`halo_rate_limited_total ${m.rateLimited}`]);
  metric('halo_requests_aborted_total', 'Requests the browser dropped before they finished', 'counter', [`halo_requests_aborted_total ${m.aborted}`]);
  let cum = 0;
  const hist = BUCKETS.map((b, i) => `halo_request_duration_ms_bucket{le="${b}"} ${(cum += m.latency[i])}`);
  hist.push(`halo_request_duration_ms_bucket{le="+Inf"} ${m.total}`, `halo_request_duration_ms_sum ${m.latencySum}`, `halo_request_duration_ms_count ${m.total}`);
  metric('halo_request_duration_ms', 'Time to finish a request, in milliseconds', 'histogram', hist);
  metric('halo_memory_bytes', 'Process memory', 'gauge', [`halo_memory_bytes{kind="rss"} ${mem.rss}`, `halo_memory_bytes{kind="heap_used"} ${mem.heapUsed}`]);
  const c = extra.cache;
  if (c) {
    metric('halo_cache_requests_total', 'Cache lookups, by result', 'counter', [
      `halo_cache_requests_total{result="hit"} ${c.hits}`, `halo_cache_requests_total{result="stale_hit"} ${c.staleHits}`, `halo_cache_requests_total{result="miss"} ${c.misses}`]);
    metric('halo_cache_items', 'Files in the cache', 'gauge', [`halo_cache_items ${c.items}`]);
    metric('halo_cache_bytes', 'Bytes held by the cache', 'gauge', [`halo_cache_bytes ${Math.round(c.mb * 1048576)}`]);
    metric('halo_cache_evictions_total', 'Files pushed out to make room', 'counter', [`halo_cache_evictions_total ${c.evictions}`]);
  }
  return L.join('\n') + '\n';
}

module.exports = { begin, end, limited, snapshot, prometheus, BUCKETS };
