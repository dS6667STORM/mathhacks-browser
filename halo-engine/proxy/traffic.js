'use strict';
// How much has gone to and come from websites, in bytes. Task Manager shows it; nothing about which sites is kept.
const live = new Set();
let read = 0, written = 0;
function watch(socket) {
  if (!socket || live.has(socket)) return socket;
  live.add(socket);
  socket.once('close', () => { live.delete(socket); read += socket.bytesRead || 0; written += socket.bytesWritten || 0; });
  return socket;
}
function total() {
  let a = read, b = written;
  for (const s of live) { a += s.bytesRead || 0; b += s.bytesWritten || 0; }
  return [a, b];
}
module.exports = { watch, total };
