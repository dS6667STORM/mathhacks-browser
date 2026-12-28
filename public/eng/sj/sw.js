importScripts("/eng/sj/dist/scramjet.all.js");
const { ScramjetServiceWorker } = $scramjetLoadWorker();
const sj = new ScramjetServiceWorker();
addEventListener("fetch", (e) => e.respondWith((async () => { await sj.loadConfig(); return sj.route(e) ? sj.fetch(e) : fetch(e.request); })()));
