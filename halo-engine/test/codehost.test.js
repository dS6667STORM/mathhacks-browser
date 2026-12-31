'use strict';
// Pages and files kept on code hosts (proxy/codehost.js).
const test = require('node:test');
const assert = require('node:assert');
const ch = require('../proxy/codehost');
const { HtmlRewriter } = require('../proxy/rewrite');
const u = (s) => new URL(s);

test('code hosts: a page labelled as plain text is shown as a page, only when it is opened', () => {
  const page = u('https://cdn.jsdelivr.net/gh/a/b@main/game.html');
  assert.match(ch.typeFor(page, 'text/plain; charset=utf-8', true), /^text\/html/);
  assert.equal(ch.typeFor(page, 'text/plain', false), '');
  assert.equal(ch.typeFor(page, 'text/html', true), '');
  assert.equal(ch.typeFor(u('https://example.com/notes.html'), 'text/plain', true), '');
  assert.equal(ch.typeFor(u('https://cdn.jsdelivr.net/gh/a/b/LICENSE'), 'text/plain', true), '');
});

test('code hosts: scripts and other files get their real type', () => {
  assert.match(ch.typeFor(u('https://raw.githubusercontent.com/a/b/main/x.js'), 'text/plain', false), /javascript/);
  assert.equal(ch.typeFor(u('https://raw.githubusercontent.com/a/b/main/x.wasm'), 'application/octet-stream', false), 'application/wasm');
  assert.equal(ch.typeFor(u('https://raw.githubusercontent.com/a/b/main/x.data'), 'application/octet-stream', false), '');
});

test('code hosts: a refused file comes from GitHub, and is remembered', () => {
  ch._reset();
  const t = u('https://cdn.jsdelivr.net/gh/owner/repo@v1/dir/big%20file.data?x=1');
  assert.equal(ch.source(t), t);
  const to = ch.next(t, t, 403, 0);
  assert.equal(to.href, 'https://raw.githubusercontent.com/owner/repo/v1/dir/big%20file.data');
  assert.equal(ch.source(t).href, to.href);
  assert.equal(ch.next(t, to, 404, 1), null); // GitHub's own answer is final
  assert.equal(ch.next(u('https://cdn.jsdelivr.net/gh/o/r/f.js'), u('https://cdn.jsdelivr.net/gh/o/r/f.js'), 403, 0).pathname, '/o/r/HEAD/f.js');
});

test('code hosts: after several refusals the whole account goes straight to GitHub', () => {
  ch._reset();
  for (const n of [1, 2, 3, 4]) { const t = u(`https://cdn.jsdelivr.net/gh/blocked/repo@main/${n}.js`); ch.next(t, t, 403, 0); }
  assert.equal(ch.source(u('https://cdn.jsdelivr.net/gh/blocked/other@main/new.js')).hostname, 'raw.githubusercontent.com');
  assert.equal(ch.source(u('https://cdn.jsdelivr.net/gh/fine/other@main/new.js')).hostname, 'cdn.jsdelivr.net');
});

test('code hosts: a busy mirror is swapped for the next one, then given up on', () => {
  const t = u('https://cdn.jsdelivr.net/npm/x/y.js');
  const a = ch.next(t, t, 429, 0);
  assert.equal(a.hostname, 'fastly.jsdelivr.net');
  const b = ch.next(t, a, 503, 1);
  assert.equal(b.hostname, 'gcore.jsdelivr.net');
  assert.equal(ch.next(t, b, 503, 2), null);
  assert.equal(ch.next(u('https://example.com/a'), u('https://example.com/a'), 503, 0), null);
});

test('code hosts: dead Flash loaders are replaced and scrambled advert loaders switched off', () => {
  const run = (page, html) => { const rw = new HtmlRewriter(page, '', {}); return rw.push(html) + rw.end(); };
  const page = 'https://cdn.jsdelivr.net/gh/a/b@main/g.html';
  assert.match(run(page, '<head><script src="https://gn-math.dev/s/core.ruffle.abc.js"></script></head>'), /\/p\/https\/cdn\.jsdelivr\.net\/npm\/@ruffle-rs\/ruffle@/);
  assert.match(run(page, '<head><script data-r="c7a94e">evil()</script></head>'), /<script type="text\/plain" data-r="c7a94e">/);
  assert.match(run('https://example.com/', '<head><script data-r="0123456789abcdef">fine()</script></head>'), /<script data-r=/);
});
