'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { isPrivate } = require('../proxy/net');
const { limitKey, clientIp, sameSecret } = require('../proxy/clientip');
const dotenv = require('../proxy/dotenv');

const req = (xff, remote = '10.0.0.5') => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: remote } });

test('reserved documentation and relay ranges are blocked', () => {
  for (const ip of ['198.51.100.7', '203.0.113.9', '192.88.99.1']) assert.equal(isPrivate(ip), true, ip);
  for (const ip of ['198.51.101.7', '203.0.114.9', '192.88.98.1']) assert.equal(isPrivate(ip), false, ip);
});

test('client address: a visitor cannot pick it by writing X-Forwarded-For', () => {
  // The visitor sends "1.2.3.4"; the one proxy we control appends the real address.
  assert.equal(clientIp(req('1.2.3.4, 203.0.113.50'), 1), '203.0.113.50');
  assert.equal(clientIp(req('9.9.9.9, 1.2.3.4, 198.51.100.2, 192.0.2.1'), 2), '198.51.100.2');
});

test('client address: no trust, or too few entries, uses the connection', () => {
  assert.equal(clientIp(req('1.2.3.4'), 0), '10.0.0.5');
  assert.equal(clientIp(req(undefined), 1), '10.0.0.5');
  assert.equal(clientIp(req('1.2.3.4'), 2), '10.0.0.5');
});

test('rate-limit key: IPv6 grouped by /64, IPv4 untouched', () => {
  assert.equal(limitKey('203.0.113.5'), '203.0.113.5');
  assert.equal(limitKey('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(limitKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), limitKey('2001:db8:1:2::1'));
  assert.notEqual(limitKey('2001:db8:1:2::1'), limitKey('2001:db8:1:3::1'));
  assert.equal(limitKey(undefined), 'unknown');
});

test('secret comparison', () => {
  assert.equal(sameSecret('Bearer abc', 'Bearer abc'), true);
  assert.equal(sameSecret('Bearer abc', 'Bearer abd'), false);
  assert.equal(sameSecret('', 'Bearer abc'), false);
});

test('.env parsing', () => {
  const v = dotenv.parse('# comment\nPORT=9000\nexport NAME = "a b"\nQ=\'x\'\nEMPTY=\nTRAIL=5 # note\nbad line\n');
  assert.deepEqual(v, { PORT: '9000', NAME: 'a b', Q: 'x', EMPTY: '', TRAIL: '5' });
});

test('.env never overrides the real environment', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'halo-')), '.env');
  fs.writeFileSync(f, 'HALO_T_ONE=from-file\nHALO_T_TWO=from-file\n');
  process.env.HALO_T_ONE = 'from-env';
  delete process.env.HALO_T_TWO;
  dotenv.load(f);
  assert.equal(process.env.HALO_T_ONE, 'from-env');
  assert.equal(process.env.HALO_T_TWO, 'from-file');
  assert.deepEqual(dotenv.load('/nonexistent/.env'), {});
});

test('config: TRUST_PROXY counts proxies', () => {
  const run = (v) => {
    process.env.TRUST_PROXY = v;
    delete require.cache[require.resolve('../proxy/config')];
    return require('../proxy/config');
  };
  assert.equal(run('').config.trustProxy, 0);
  assert.equal(run('1').config.trustProxy, 1);
  assert.equal(run('true').config.trustProxy, 1);
  assert.equal(run('2').config.trustProxy, 2);
  const bad = run('banana');
  assert.equal(bad.config.trustProxy, 0);
  assert.equal(bad.warnings.length, 1);
  delete process.env.TRUST_PROXY;
});
