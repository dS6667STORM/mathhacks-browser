// Must be the FIRST import of server.js (ESM evaluates imports in order).
// Node's libuv thread pool defaults to 4 threads and is shared by DNS lookups (getaddrinfo), file reads and
// zlib. With only 4, a few slow DNS answers or a burst of compression stalls every new proxied connection.
// Verified: setting this from a first static import takes effect (see CHANGES_1.8.0.md).
if (!process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = process.env.THREADPOOL_SIZE || "64";

// Trust the certificates this computer trusts, the way its browsers do. Antivirus programs such as AVG and some offices
// check secure traffic with a certificate of their own; without this every page and game would be refused.
import tls from "node:tls";
try { tls.setDefaultCACertificates?.([...new Set([...tls.getCACertificates("default"), ...tls.getCACertificates("system")])]); } catch (e) { console.warn("[tls] using the built-in certificates only:", e.message); }
