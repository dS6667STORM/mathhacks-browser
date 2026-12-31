# 7.3.0

**Browser**: pages stay open between visits (asleep until you open them), undo for closed pages, reload turns into stop, bookmarks, history, zoom, a menu, shortcuts (Alt+T, Alt+Shift+T, Alt+W, Alt+R, Alt+L, Alt+1 to 9), clear messages when a page is slow, broken or offline, and a note when a file downloads. Pages you haven't used for a while go to sleep, sooner on tablets and phones.

**Connection**: Settings shows the engine's real state and how long it took to answer. Disconnect, connect, test. Halo, Scramjet (three versions) and Ultraviolet can be chosen again; an engine that can't work says why. Time limits everywhere, one start however many ask.

**Ad blocking works**: the switch never reached Halo before. Ads and trackers are now left out unless you allow them.

**Cloud gaming**: a new page leads with the makers' own services: Roblox (its browser version in Chrome, its app elsewhere), Fortnite on Xbox Cloud Gaming, GeForce NOW, Luna. On iPhone and iPad streamed games come first. The catalogue without an account is still there, under "No account".

**Phones and tablets**: can be put on the home screen as an app; fingers can reach everything; far less work for the graphics chip while scrolling. 950 heavy game covers (one was 11 MB) have small copies in `public/img/covers`.

**Safety**: rules for what each page may load (`lib/shield.js`); limits on the relay (`lib/wisp.js`: this site's pages only, web ports only, no UDP); game pages can't be opened from a link; chat and voice use one-time tickets; sign-in checks off the main thread. A key for Movies was in the code: it is now `TMDB_TOKEN` in `.env`. An unused page with a Google key in it was removed. **Both keys were public, so replace them.**

**A second address on AWS**: `VIEW_PUBLIC_PORT=8443` keeps websites away from your files without needing a domain. Visitors whose network blocks that port fall back to one address by themselves.

**Cloudflare**: the build now includes the engines (websites couldn't open there before).

**Tests**: `npm test` starts the site and uses it in a real browser: 38 browser, 16 server, 48 Halo and 10 engine tests. `npm test -- ui` runs one part.

Removed because nothing used them: 72 old style, script and picture files and the `cg-src` folder. Movies is back in the More menu and on the desktop.
