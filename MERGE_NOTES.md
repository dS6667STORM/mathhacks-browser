# HaloOS + Mathhacks merge

Base: Mathhacks Browser 2.0 (Node/Express, Docker, Wisp on the same server). Added from HaloOS:

- **Game catalog**: ~74k extra titles from HALO OS (`data/halo-games.json`, decoded by `lib/halo-catalog.js`). Titles already in the Mathhacks/Yahiazakiz catalogs are skipped. http:// entries are dropped (mixed content). The five bundled hubs live in `public/games/halo-os-packs/`. Their hosts are added to the `/api/gameframe` allowlist.
- **Games UI speed**: lowercase search text is cached per game; A-Z uses the server's order.

Not carried over (Cloudflare-Worker specific, replaced by the Node server): `src/worker.js`, built-in Worker Wisp, Wisp picker, `wrangler.jsonc`, presence counter, HaloOS visual theme, HaloOS Cinema (Mathhacks Cinema is kept).

Untested at runtime: dependencies could not be installed where this was built. Run `npm ci && npm run check && npm test && npm start`, then open Games and HALO AI.

## Home page restyle
- Night-sky home (`public/css/opium.css`): italic serif wordmark, slim search bar, 6x2 shortcut grid with logos (inline SVG in `TILES`, `public/js/app.js`).
- Tiles: YouTube, TikTok, GeForce NOW, Roblox, Kick, Twitch, Snapchat, Instagram, Discord open through the proxy. Geometry Dash and GTA V Port open the game library with that search. Movies opens Cinema.
- Logos are simplified redraws, not the official artwork. To use official files, replace the SVG in the matching `TILES` entry with an `<img>`.
- The default wallpaper is now a plain night sky (the aurora is still available as "Aurora (live)" in Settings).


## Layout restyle (left rail)
- Left rail: app tiles (YouTube, Discord, Google, Spotify, Instagram, +), vertical tabs, nav list. Script wordmark, search bar and pill shortcuts on home, with an aurora and dot-grid backdrop. All in `public/css/opium.css` plus `QAPPS` in `public/js/app.js`. Written from scratch to match a reference screenshot.
- The wordmark uses the Google font "Pinyon Script" (needs internet; falls back to a serif).
- The earlier 12-tile home grid is hidden, not deleted (`TILES` in `app.js`).


## Library + HaloOS engine (library now 22,000 files, see CHANGES_2.1.0.md)
- **22,000 files (was 19,000):** `npm run library` writes one folder per game, `public/library/<game>/index.html` (21,9xx folders + `_.css`), each holding the game's logo and link. With the other 80 project files the tree is exactly 22,000 files (needs a paid Cloudflare plan if hosted as static assets; the Node server has no cap). The Play button opens `/#play=<id>`, which the app turns into a launch through the proxy engine.
- **22,000-game catalog:** `lib/halo-catalog.js` trims the HALO OS catalog (74k) to 22,000 games that all have an https link and a logo (hand-picked hubs first, then Unb Games, then GameMonetize). `HALO_LIBRARY_LIMIT=0` restores all.
- **HaloOS engine settings now default:** Wisp 1500 streams / 4096-packet window (was 128 / 256), libuv threadpool 64 (was 32), and HaloOS's service-worker asset cache (`public/sw.js` + `public/js/cache-policy.js`: 24 h fresh, 21 d stale, 12 MB and 3000 entries max).
- **Not ported:** HaloOS's client Wisp server picker (`wisp-picker.js`), the Cloudflare Worker (`src/`) and its online counter. Those depend on HaloOS's own client/Worker code.

## Cloud (2.1.0)
- The MATHHACKS CLOUD (Pluto CGAPI relay, WebRTC player, regions) was removed and replaced by the svg project's Achroma/Astra cloud: `public/js/cloud.js`, `public/css/cloud.css`, `GET /api/astra/games` in `lib/extras.js`, snapshot in `data/astra-games.json`. See `CHANGES_2.1.0.md`.
