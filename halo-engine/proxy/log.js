'use strict';
// One place for log lines, so they can be plain text for people or JSON for machines.
const { config } = require('./config');

function write(stream, level, tag, msg, extra) {
  if (config.logFormat === 'json') {
    const o = { t: new Date().toISOString(), level, tag, msg };
    if (extra !== undefined) o.extra = extra instanceof Error ? { message: extra.message, code: extra.code, stack: extra.stack } : extra;
    stream.write(JSON.stringify(o) + '\n');
  } else {
    stream.write(`[${tag}] ${msg}${extra instanceof Error ? ' ' + (extra.stack || extra.message) : extra !== undefined ? ' ' + JSON.stringify(extra) : ''}\n`);
  }
}

module.exports = {
  info: (tag, msg, extra) => write(process.stdout, 'info', tag, msg, extra),
  warn: (tag, msg, extra) => write(process.stderr, 'warn', tag, msg, extra),
  error: (tag, msg, extra) => write(process.stderr, 'error', tag, msg, extra),
};
