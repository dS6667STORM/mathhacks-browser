importScripts("/eng/pkg/sjc3/controller.sw.js");
addEventListener("fetch", (e) => { if ($scramjetController.shouldRoute(e)) e.respondWith($scramjetController.route(e)); });
