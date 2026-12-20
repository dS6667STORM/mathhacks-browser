# 1.7.0 changes
- Cinema: TMDB now goes through the server (/api/tmdb, /api/tmdb-img): cached, retried, works on filtered networks. Key moved out of the browser; set TMDB_TOKEN to use your own.
- Cloud gaming: replaced the 4 external links with Plutonium's CGAPI cloud gaming (catalog, regions + ping, queue, WebRTC player), relayed via /api/cg and /cgws. Override hosts with CGAPI_REGIONS="id=host,...".
- Games: 1,999 "fetchGame" titles now load via /api/gameframe (HTML fixed server-side, assets stay proxied); bundled games load directly; fresh frame per launch so audio stops on close.
- Proxy: engine files pre-compressed (Brotli/gzip) and cached in memory, transport script downloads in parallel, TCP no-delay, less polling/ping, ad hosts refused at the Wisp tunnel (best effort).
- Run `npm install` (ws added), then `npm start`.
