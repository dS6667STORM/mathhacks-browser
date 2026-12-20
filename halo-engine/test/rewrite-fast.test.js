'use strict';
// The fast link-rewriting paths must give exactly what the URL parser gives.
const test = require('node:test');
const assert = require('node:assert/strict');
const { proxifyUrl, _proxifyUrlSlow } = require('../proxy/rewrite');

// Small deterministic random generator, so a failure can be reproduced.
let seed = 12345;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];

const PIECES = ['/', '/', 'a', 'b', 'img', 'x.js', '..', '.', '%2e', '%2E%2e', '%41', '%zz', '%', '?', '=', '&', '#', ':', '@', ' ', '\t', '\\', "'", '"', '<', '|', '^', '{', 'é', 'A', 'B', '~', '+', ',', ';', '!', '$', '*', '(', ')', '-', '_', '.', '1', '22', '0x7f', '//', 'xn--abc'];
const HOSTS = ['example.com', 'EXAMPLE.com', 'a.b.co.uk', 'cdn-1.example.org', '1.2.3.4', '0x7f.1', '127.1', 'a.b.123', 'xn--p1ai.com', 'xn--bad.com', 'example.com:443', 'example.com:8080', 'user@example.com', 'ex_ample.com', 'a..b.com', '-a.com', 'a-.com', 'localhost', 'x.y.z.aa', 'EXAMPLE.COM'];
const BASES = ['https://example.com/', 'https://example.com/a/b/c.html', 'http://sub.example.org:8080/x?y=1', 'https://user:pw@example.net/p', 'about:blank', 'data:text/html,hi', 'not a url', 'https://xn--p1ai.com/', 'https://EXAMPLE.com/Z', 'http://[::1]:3000/'];

function randomPath() {
  let s = '';
  const n = Math.floor(rnd() * 7);
  for (let i = 0; i < n; i++) s += pick(PIECES);
  return s;
}

test('fast and slow link rewriting agree on 300,000 random links', () => {
  for (let i = 0; i < 300000; i++) {
    const kind = rnd();
    let v;
    if (kind < 0.45) v = '/' + randomPath();
    else if (kind < 0.9) v = pick(['http', 'https', 'https', 'HTTPS', 'ftp']) + '://' + pick(HOSTS) + (rnd() < 0.85 ? '/' : '') + randomPath();
    else v = randomPath();
    const base = pick(BASES);
    assert.equal(proxifyUrl(v, base), _proxifyUrlSlow(v, base), `link ${JSON.stringify(v)} on page ${base}`);
  }
});

test('fast path handles the common cases', () => {
  const b = 'https://example.com/a/b.html';
  assert.equal(proxifyUrl('/static/app.js?v=3', b), '/p/https/example.com/static/app.js?v=3');
  assert.equal(proxifyUrl('https://cdn.example.org/i/1.png', b), '/p/https/cdn.example.org/i/1.png');
  assert.equal(proxifyUrl('https://cdn.example.org', b), '/p/https/cdn.example.org/');
  assert.equal(proxifyUrl('../up.html', b), '/p/https/example.com/up.html');
  assert.equal(proxifyUrl('//other.com/x', b), '/p/https/other.com/x');
});
