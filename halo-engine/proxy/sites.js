'use strict';
// What the last secure connection to each site looked like, for the padlock in the address bar, and
// a self-test that tries the protections for real instead of saying they're on.

const tls = require('tls');

const seen = new Map(); // host -> { protocol, cipher, issuer, name, from, to, at }
function note(host, socket) {
  try {
    const c = socket.getPeerCertificate();
    if (!c || !c.issuer) return;
    if (seen.size > 5000) seen.delete(seen.keys().next().value);
    seen.delete(host);
    seen.set(host, {
      protocol: socket.getProtocol(), cipher: (socket.getCipher() || {}).standardName || '',
      issuer: String(c.issuer.O || c.issuer.CN || '').slice(0, 120), name: String((c.subject && c.subject.CN) || '').slice(0, 200),
      from: c.valid_from, to: c.valid_to, at: Date.now(),
    });
  } catch { /* the connection closed meanwhile */ }
}
const about = (host) => seen.get(String(host || '').toLowerCase()) || null;

// Connects the way the engine does and says whether the certificate was accepted.
function tryTls(host, lookup) {
  return new Promise((ok) => {
    let s;
    const end = (r) => { ok(r); if (s) s.destroy(); };
    s = tls.connect({ host, port: 443, servername: host, lookup, timeout: 7000 }, () => { note(host, s); end({ ok: true }); });
    s.on('error', (e) => end({ ok: false, code: e.code || e.message }));
    s.on('timeout', () => end({ ok: false, code: 'TIMEOUT' }));
  });
}

const CERT = /CERT|SELF_SIGNED|UNABLE_TO|ERR_TLS|EPROTO|ALTNAME/;
async function selfTest({ safeLookup, isBlockedHost, dohStatus, threats, adRules }) {
  const inside = new Promise((ok) => safeLookup('localtest.me', {}, (err) => ok(err ? err.code : 'reached'))); // a public name that leads to 127.0.0.1
  const [good, expired, wrong, self, home] = await Promise.all([tryTls('example.com', safeLookup), tryTls('expired.badssl.com', safeLookup), tryTls('wrong.host.badssl.com', safeLookup), tryTls('self-signed.badssl.com', safeLookup), inside]);
  const fakes = [expired, wrong, self], refused = fakes.filter((r) => !r.ok && CERT.test(r.code)).length, asked = fakes.filter((r) => r.ok || CERT.test(r.code)).length;
  const dns = dohStatus(), cert = about('example.com'), hosts = ['127.0.0.1', '192.168.1.1', '10.0.0.1', '169.254.169.254', 'localhost', '[::1]'.slice(1, -1)];
  return [
    { id: 'net', ok: good.ok, detail: good.ok ? `${cert.protocol}, certificate checked by ${cert.issuer}` : `Couldn't reach a test site (${good.code})` },
    { id: 'certs', ok: asked ? refused === asked : null, detail: asked ? `Refused ${refused} of ${asked} fake certificates` : "The test sites didn't answer" },
    { id: 'home', ok: hosts.every(isBlockedHost) && home !== 'reached', detail: 'Tried to reach this computer and its network from a website: blocked' },
    { id: 'threats', ok: threats > 1000, detail: `${threats.toLocaleString('en-US')} known phishing and malware sites on the list` },
    { id: 'ads', ok: adRules > 1000, detail: `${adRules.toLocaleString('en-US')} rules against ads and trackers` },
    { id: 'dns', ok: dns.enabled ? dns.working : null, detail: dns.working ? `Site names are looked up privately (${dns.provider})` : 'Site names are looked up the normal way' },
  ];
}

module.exports = { note, about, selfTest };
