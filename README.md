# Math Hacks Browser + Math Hacks OS (8.0)

`npm install`, then `npm start`, then open http://localhost:3000 (the desktop is at /desktop/). What's new: `CHANGES_8.0.0.md`. See also `KNOWN_LIMITATIONS.md` and `SECURITY_AUDIT.md`.

## Halo: speed and safety settings
All of these are optional and go in `.env`.

| Setting | What it does |
| --- | --- |
| `VIEW_PORT` | The port websites open on, apart from the site itself (default: `PORT` + 1). This is the wall that keeps a website away from your desktop's files and settings. `0` turns it off. |
| `VIEW_ORIGIN`, `APP_ORIGIN` | The same wall on a server with one port: point two addresses at it, for example `VIEW_ORIGIN=https://view.example.com` and `APP_ORIGIN=https://example.com`. Settings, Protection in the desktop shows whether the wall is up. |
| `VIEW_PUBLIC_PORT` | The same wall on a server behind Caddy or nginx, without a domain: a second public port (such as `8443`) that leads to this same server. `deploy/aws-update.sh` sets it up. |
| `RATE_LIMIT`, `RATE_BURST` | Requests a second from one address through Halo (300), and at once (4000). `0` is no limit. |
| `WISP_MAX_CONNECTIONS`, `WISP_MAX_PER_IP`, `WISP_PORTS`, `WISP_OFF` | Limits of the relay for Scramjet and Ultraviolet (400 in all, 60 per address, web ports only). More in `lib/wisp.js`. |
| `TMDB_TOKEN` | The key for Movies, free at themoviedb.org. |
| `HALO_ENGINES` | The most engines to run at once (default: by processor and memory). |
| `PEOPLE_PER_ENGINE` | How many visitors before another engine starts (default 25). |
| `DISK_CACHE_MB` | How much of the web's fixed files to keep on disk between restarts (default 192, `0` is off). |
| `ACCESS_PASSWORD` | Asks visitors for a password. A public server doesn't start the engine without this, or `ALLOW_OPEN_ACCESS=1`. |

## Running it while your computer is off
The site has to live on a server for that. `render.yaml` and `Dockerfile` are ready: make an account with a host such as Render, connect the project, set `ACCESS_PASSWORD` and start it. Give it at least 1 GB of memory. Think about what you publish: the games list links to copies kept by other people, and hosts take sites down when owners complain.

**Hosting on Cloudflare Workers:** see `CLOUDFLARE.md`.

**Hosting on AWS behind Cloudflare:** see `DEPLOY_AWS_CLOUDFLARE.md` (Docker + Cloudflare Tunnel, ready to run). The Render notes below still work too.

## Render deployment
- Create a **Web Service** from this repository.
- Runtime: Node.
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/healthz`
- Node version: 22 (also set by `render.yaml`).

The cinema is hosted by the same service at `/cinema/` and is opened from the browser's left navigation. Its original interface and application assets are kept in `public/cinema/`; only the displayed product name and asset paths were adjusted for the `/cinema/` mount.

## Wisp
The proxy's Wisp endpoint is `/wisp/` on the same Render service. The service must support WebSocket upgrades. The browser defaults to `wss://<your-render-host>/wisp/` when served over HTTPS.

## AI, chat and GIFs
Copy `ai.env.example` to `ai.env` and add the keys you have. Keys stay on the server. Restart after editing. Never commit `ai.env`.

## Ad blocker
The browser includes a best-effort blocker for common third-party ad and tracking hosts, fetch/XHR/beacon calls, ad pop-up windows, and dynamically inserted ad scripts/frames in proxied tabs. It cannot guarantee removal of first-party ads, server-inserted ads, or ads rendered inside third-party video players. The blocker is configurable in Settings and is not a replacement for a full browser-level filtering engine.

## Important hosting note
Render's free instances can sleep when idle and may have cold starts. For consistently low latency and always-on proxy tunnels, use an always-on paid instance and keep the service in the same region as most users. Wisp connections are capped (400 total / 60 per client IP by default) to protect the service from overload; tune these only after load testing.


## MathHacks AI integration
The browser's AI section now embeds the supplied `MathHacks_AI.html` app at `/mathhacks-ai/`. The AI app is included unchanged. Configure a supported provider and API key in MathHacks AI Settings; no provider API key is bundled in this repository. Provider availability, model access, usage limits, and charges depend on the provider account.


## Reliability and security checks
- `npm test` checks every script and then uses the site in a real browser (needs Chrome, Edge or Chromium for that part). `npm run check` only checks the scripts.
- `/api/health` reports version, Cinema availability, optional AI-key configuration, uptime, and memory use. `/api/diagnostics` adds a richer operator report. `/healthz` remains a lightweight platform health probe.
- Settings → HALO Diagnostics collects client engine/SW status plus the server report (no secrets).
- Live chat streams are now removed when the response actually closes (rather than when the initial GET request finishes), preventing active members from disappearing immediately.
- The online counter uses the server-observed client IP rather than a caller-supplied ID, preventing clients from inflating the count with arbitrary identifiers. WebSocket rate limits resolve client IPs through the same one-hop trusted-proxy policy as Express instead of trusting a spoofable forwarded-header value.
- AI upstream requests have a 90-second timeout; client disconnects still cancel the upstream request.
- HTTPS responses receive HSTS, and the app sends additional defensive response headers.

## Operational limits
This project is a self-hosted web proxy/browser. Do not use it to evade school, workplace, or other network access controls. Keep Wisp private-network protections enabled, retain per-client connection limits, and only raise limits after measuring memory, CPU, and bandwidth under legitimate load. A public proxy can be abused; consider adding authenticated access before sharing the service publicly.


## Yahiazakiz OS integration (v1.2.0)

- Imported 2,294 recoverable static entries: Studify (841), GN-Math/UGS (839 recovered from the embedded catalog), Yahiazakiz cloud games (203), and Added Games sources (411 recovered). Three additional game hubs are included. The eight built-in Mathhacks games remain alongside these entries.
- The existing eight bundled Mathhacks games remain available alongside the imported catalog.
- External game pages launch through the same Scramjet controller and Wisp transport used by browser tabs; they are not opened as direct top-level player navigations.
- The library renders 60 cards at a time to keep large catalogs responsive, with search, categories, favorites and recents.
- Cinema-facing brand text, defaults and install labels are standardized to `MATHHACKS CINEMA`.
- The AI system prompt now applies a stronger verification, uncertainty, engineering and task-completion protocol. Actual model quality still depends on the configured provider/model and network access.

The imported entries preserve their upstream URLs and may depend on the availability, compatibility, and terms of those third-party hosts. The app does not bundle copyrighted upstream game source files. The original upload also contained a live UBG Forever catalog and several compressed embedded packs; the live catalog requires its external service, and some embedded payloads in the supplied HTML are damaged/truncated, so those unavailable records are not represented as playable entries.
