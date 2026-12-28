importScripts("/eng/uv/dist/uv.bundle.js", "/eng/uv/config.js", "/eng/uv/dist/uv.sw.js");
const uv = new UVServiceWorker();
addEventListener("fetch", (e) => { if (uv.route(e)) e.respondWith(uv.fetch(e)); });
