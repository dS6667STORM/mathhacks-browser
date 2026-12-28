/* Halo Engine uses server-side URL proxying; no client proxy worker is required. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
