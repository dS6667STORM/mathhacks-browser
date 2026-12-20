// Must be the FIRST import of server.js (ESM evaluates imports in order).
// Node's libuv thread pool defaults to 4 threads and is shared by DNS lookups (getaddrinfo), file reads and
// zlib. With only 4, a few slow DNS answers or a burst of compression stalls every new proxied connection.
// Verified: setting this from a first static import takes effect (see CHANGES_1.8.0.md).
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = process.env.THREADPOOL_SIZE || "64";
