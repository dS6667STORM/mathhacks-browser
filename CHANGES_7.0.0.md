# 7.0.0

**Games**: rebuilt with the look of a console: start screen, lit room with drifting dust, big tiles with a moving light ring, a hub for every game, ripples between games, sounds, optional music, controller hints and vibration, settings. Effects in public/play/fx (MIT, (c) 2026 Aris; see LICENSE.txt there); the sounds are made in the browser.
Games and their pictures now load through Halo. One source reported as a phishing site (frogiesarcade.net) was removed.

**Desktop**: Manga app, weather on the taskbar and a widgets board (Alt+B), emoji (Alt+.) and clipboard history (Alt+V), window previews, taskbar icons can be dragged, power-on screen with firmware setup (F2).

**Halo**: runs pages and games kept on jsDelivr and GitHub, and falls back to GitHub for files jsDelivr refuses. Large cookie jars no longer break every page. Reloading inside a page returns to the right site. Background pictures set by scripts no longer skip the proxy. A site can no longer wipe the browser's own saved data. Cached files survive a restart (DISK_CACHE_MB, default 192). The server trusts the certificates the computer trusts, so antivirus web scanning no longer blocks every page.
