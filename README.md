# Math Hacks Browser + MATHHACKS CINEMA (v2.0.0)

See `CHANGES_2.0.0.md`, `KNOWN_LIMITATIONS.md`, and `SECURITY_AUDIT.md`.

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
Render's free instances can sleep when idle and may have cold starts. For consistently low latency and always-on proxy tunnels, use an always-on paid instance and keep the service in the same region as most users. Wisp connections are capped (120 total / 8 per client IP by default) to protect the service from overload; tune these only after load testing.


## MathHacks AI integration
The browser's AI section now embeds the supplied `MathHacks_AI.html` app at `/mathhacks-ai/`. The AI app is included unchanged. Configure a supported provider and API key in MathHacks AI Settings; no provider API key is bundled in this repository. Provider availability, model access, usage limits, and charges depend on the provider account.


## Reliability and security checks
- Run `npm run check` before deployment to syntax-check the server and browser scripts.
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
