# Math Hacks Browser 1.8.0 — fixes + speed pack

## Fixes
- **Games ("Internal Service Worker Error: attempted to fetch from same origin")** — 1,999 of 2,297 catalog games
  (everything on jsDelivr / gn-math.dev) opened a Scramjet frame on this site's own `/api/gameframe`, which Scramjet 2.1.0
  refuses by design. The frame now opens the game's real URL and a small transport wrapper (`public/js/engine.js`,
  `withOverrides`) answers that one document request with the server-cleaned page. All other requests are rewritten by
  Scramjet and tunnelled through Wisp exactly as before.
- **Cloud gaming ("Deathbound could not start" / "Body cannot be empty when content-type is set to 'application/json'")** —
  account creation is a POST with no body; the relay forwarded it with a defaulted `application/json` header and an empty
  body, which the CGAPI rejects. The relay now sends a body/content-type only when the client sent one.
- **Cinema "redirected you too many times"** — could not be reproduced on the server (see notes). Hardened anyway: the
  `/cinema` -> `/cinema/` redirect is now an uncacheable 302, and the shell opens `/cinema/?v=1.8.0`, so a redirect cached by
  an older build can't be replayed.

## Speed (same benchmark before/after, 32 connections, Brotli, 1 shared CPU core)
| route | before | after |
|---|---|---|
| `/api/games` | 35 req/s, p99 2,585 ms | 614 req/s, p99 91 ms (repeat visits: 304) |
| `/cinema/js/app.js` | 77 req/s, p99 589 ms | 564 req/s, p99 106 ms, 12% smaller |
| `/mathhacks-ai/` | 114 req/s | 711 req/s |
| server CPU for the whole suite | 23.0 s | 11.0 s |
| peak memory (RSS) | 365 MB | 187 MB |
| log lines written | 854 | 1 |
The Wisp tunnel itself was already fast (~140 MB/s per stream on loopback) and is unchanged.

What changed:
- App assets (shell JS/CSS/HTML, Cinema, AI page, game pages) are compressed once (Brotli q9 / gzip 9) and served from
  memory with ETags, instead of being re-compressed on every request. `/api/games` is built once, refreshed in the
  background and served the same way.
- `lib/dns.js`: one shared resolver. 50 simultaneous connects to a new host used to cause 50 lookups, now 1. One
  transient DNS error used to block that host for everyone for 10 minutes, now it is retried and remembered for 5 s.
  If DNS is down, the last known IP keeps working. wisp-js still filters private/loopback/metadata IPs on every connect.
- `lib/tune.js`: libuv thread pool 4 -> 32 (DNS, file reads and compression no longer queue behind each other).
- Wisp logging lowered to WARN (it printed every stream and destination site; also a privacy improvement). `WISP_LOG=INFO` restores it.
- `index.html` preloads the rewriter wasm and the transport you actually use (libcurl or epoxy).
- `deploy/ec2-setup.sh`: BBR congestion control + larger TCP buffers. `docker-compose.yml`: log size cap.

## Not verified here
- No browser was available in the build sandbox, so the Scramjet game frame and the cloud WebRTC stream were verified by
  unit tests of the new code (transport wrapper, relay request) rather than a live session. Test one game and one cloud game after deploy.
- BBR/TCP tuning and the real-internet effect of the DNS changes need a real host to measure.
- After deploying, hard-refresh once (Ctrl+Shift+R) so the browser picks up the new shell JS.
