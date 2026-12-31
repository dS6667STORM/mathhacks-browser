'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { isPrivate, isBlockedHost } = require('../proxy/net');
const { toProxyPath, fromProxyPath, proxifyUrl } = require('../proxy/rewrite');
const cache = require('../proxy/cache');
const { createLimiter } = require('../proxy/ratelimit');
const metrics = require('../proxy/metrics');

test('private address blocking: IPv4', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1']) {
    assert.equal(isPrivate(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '192.0.77.5', '93.184.216.34']) {
    assert.equal(isPrivate(ip), false, ip);
  }
});

test('private address blocking: IPv6 and tricks', () => {
  for (const ip of ['::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::1', '2001:0:1::1', 'ff02::1', 'not-an-ip']) {
    assert.equal(isPrivate(ip), true, ip);
  }
  for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8']) {
    assert.equal(isPrivate(ip), false, ip);
  }
});

test('blocked hostnames', () => {
  for (const h of ['localhost', 'app.localhost', 'printer.local', 'db.internal', '127.0.0.1', '[::1]'.slice(1, -1)]) {
    assert.equal(isBlockedHost(h), true, h);
  }
  assert.equal(isBlockedHost('example.com'), false);
});

test('proxy paths round-trip', () => {
  for (const u of ['https://example.com/', 'http://example.com:8080/a/b?x=1&y=2', 'https://sub.example.co.uk/p%20q?z=%E2%9C%93']) {
    const url = new URL(u);
    const back = fromProxyPath(toProxyPath(url));
    assert.equal(back.href, url.href, u);
  }
  assert.equal(toProxyPath(new URL('mailto:a@b.c')), null);
  assert.equal(fromProxyPath('/not-proxied'), null);
});

test('proxifyUrl leaves non-web links alone', () => {
  for (const v of ['javascript:void(0)', 'data:text/plain,hi', 'mailto:a@b.c', '#top', '', 'tel:123']) {
    assert.equal(proxifyUrl(v, 'https://example.com/'), null, v);
  }
  assert.equal(proxifyUrl('/x/y', 'https://example.com/a'), '/p/https/example.com/x/y');
  assert.equal(proxifyUrl('z.png', 'https://example.com/a/b'), '/p/https/example.com/a/z.png');
});

test('cache freshness rules', () => {
  const t = cache._ttlFrom;
  assert.equal(t({ 'cache-control': 'no-store' }).ttl, 0);
  assert.equal(t({ 'cache-control': 'private, max-age=600' }).ttl, 0);
  assert.equal(t({ 'cache-control': 'public, max-age=600' }).ttl, 600);
  assert.equal(t({ 'cache-control': 'max-age=600, s-maxage=60' }).ttl, 60);
  assert.equal(t({ 'cache-control': 'max-age=999999999' }).ttl, 24 * 60 * 60, 'capped at one day');
  assert.equal(t({ 'cache-control': 'public, max-age=31536000, immutable' }).ttl, 7 * 24 * 60 * 60, 'a file that never changes is kept a week');
  assert.equal(t({ 'cache-control': 'max-age=60, must-revalidate' }).stale, 0, 'no stale copies when the site says revalidate');
  assert.ok(t({ 'cache-control': 'max-age=60, stale-while-revalidate=3600' }).stale >= 600);
  const old = new Date(Date.now() - 10 * 24 * 3600 * 1000).toUTCString();
  const h = t({ 'last-modified': old });
  assert.ok(h.ttl > 0 && h.ttl <= 6 * 3600, 'heuristic freshness is bounded');
  assert.equal(t({}).ttl, 0);
});

test('cache stats start clean and clear() works', () => {
  cache.clear();
  const s = cache.stats();
  assert.equal(s.items, 0);
  assert.equal(s.mb, 0);
});

test('rate limiter: burst, refill, and per-address isolation', () => {
  let now = 1_000_000;
  const l = createLimiter({ perSecond: 2, burst: 3, now: () => now });
  assert.equal(l.take('a').ok, true);
  assert.equal(l.take('a').ok, true);
  assert.equal(l.take('a').ok, true);
  const blocked = l.take('a');
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  assert.equal(l.take('b').ok, true, 'another address is unaffected');
  now += 1000; // earns 2 tokens
  assert.equal(l.take('a').ok, true);
  assert.equal(l.take('a').ok, true);
  assert.equal(l.take('a').ok, false);
});

test('rate limiter: memory stays bounded', () => {
  let now = 0;
  const l = createLimiter({ perSecond: 1, burst: 1, maxKeys: 100, now: () => now });
  for (let i = 0; i < 5000; i++) { now += 1; l.take('ip' + i); }
  assert.ok(l.size() <= 101, `size ${l.size()}`);
});

test('metrics: counts, histogram, prometheus text', () => {
  metrics.begin();
  metrics.end('/p/https/example.com/', 200, 12, false);
  metrics.begin();
  metrics.end('/__pd/stats', 503, 700, true);
  const s = metrics.snapshot();
  assert.equal(s.requests.total, 2);
  assert.equal(s.requests.active, 0);
  assert.equal(s.requests.byStatus['2xx'], 1);
  assert.equal(s.requests.byStatus['5xx'], 1);
  assert.equal(s.requests.aborted, 1);
  const text = metrics.prometheus({ cache: cache.stats() });
  assert.match(text, /halo_requests_total\{status="2xx"\} 1/);
  assert.match(text, /halo_request_duration_ms_bucket\{le="\+Inf"\} 2/);
  assert.match(text, /halo_cache_requests_total\{result="miss"\}/);
});
