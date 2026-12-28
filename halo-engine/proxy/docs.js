'use strict';
// Serving files the browser makes itself (UI files, the page script, extension scripts):
// kept in memory, answered with 304 when the browser already has them, and
// compressed once (not on every request) for browsers on other computers.

const crypto = require('crypto');
const zlib = require('zlib');

const COMPRESSIBLE = /^(?:text\/|image\/svg|application\/(?:json|javascript))/;
const IMMUTABLE = 'public, max-age=31536000, immutable';

function makeDoc(data) {
  if (typeof data === 'string') data = Buffer.from(data);
  return { data, etag: '"' + crypto.createHash('sha1').update(data).digest('base64url').slice(0, 20) + '"', br: null, gz: null };
}

// On your own computer the network is free, and compressing only costs time.
function isLocalRequest(req) {
  const host = (req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function compressedDoc(doc, enc) {
  if (!doc[enc]) {
    doc[enc] = new Promise((resolve) => {
      const done = (err, out) => resolve(err || out.length >= doc.data.length ? null : out);
      if (enc === 'br') zlib.brotliCompress(doc.data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: doc.data.length } }, done);
      else zlib.gzip(doc.data, { level: 9 }, done);
    });
  }
  return doc[enc];
}

function sendDoc(req, res, doc, type, cacheControl) {
  const h = { 'content-type': type, 'cache-control': cacheControl, etag: doc.etag, 'x-content-type-options': 'nosniff' };
  if (req.headers['if-none-match'] === doc.etag) {
    res.writeHead(304, h);
    return res.end();
  }
  const accept = req.headers['accept-encoding'] || '';
  const enc = isLocalRequest(req) || doc.data.length < 1024 || !COMPRESSIBLE.test(type) ? null
    : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
  if (COMPRESSIBLE.test(type)) h.vary = 'Accept-Encoding';
  const finish = (body) => {
    if (body !== doc.data) h['content-encoding'] = enc;
    h['content-length'] = body.length;
    res.writeHead(200, h);
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (!enc) return finish(doc.data);
  compressedDoc(doc, enc === 'br' ? 'br' : 'gz').then((out) => { if (!res.destroyed) finish(out || doc.data); });
}

module.exports = { makeDoc, sendDoc, isLocalRequest, IMMUTABLE };
