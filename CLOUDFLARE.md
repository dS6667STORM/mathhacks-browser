# Deploy on Cloudflare Workers

Everything runs on Cloudflare: static files, the API, live chat, and the Wisp tunnel. No server to manage.

```bash
npm install
npx wrangler login
npm run cf:dev       # local test at http://localhost:8787
npm run cf:deploy    # builds ./cf-public, then deploys
```

Optional secrets (not stored in the repo):

```bash
npx wrangler secret put ANTHROPIC_API_KEY   # enables the AI
npx wrangler secret put TMDB_TOKEN          # enables Cinema (get a free key at themoviedb.org)
```

Then check the live site: `npm run cf:check -- https://math-hacks.<your-subdomain>.workers.dev`

## What changed from the Node version

| Node server | Cloudflare |
| --- | --- |
| `express.static(public/)` | Workers static assets (`cf-public/`, built by `npm run cf:build`) |
| proxy engine | Halo Engine runs as a separate Node service; Workers host the Mathhacks frontend |
| 21,920 stub files in `public/library/` | rendered by the Worker from one JSON file (file count ~22,000 -> ~150) |
| `/api/games`, cloud snapshot, game host allowlist | built once at build time into `cf-public/_data/` |
| `/api/chat`, `/api/tmdb*`, `/api/gameframe`, `/api/astra/games` | ported 1:1 in `cloudflare/worker.js` |
| chat rooms + online counter (in-memory) | one Durable Object (`cloudflare/hub.js`) |
| `wisp-js` server | `cloudflare/wisp.js` (Wisp v1 over `cloudflare:sockets`) |

The Node server continues to support local development, while the Worker deployment reads its public backend URL from its own environment.

## Halo backend URL

The browser UI and the Halo proxy run as separate services. Local development on `localhost`, `127.0.0.1`, or `0.0.0.0` automatically uses Halo on port 8080. A Cloudflare Worker cannot connect to a visitor's `localhost`, so set `HALO_BACKEND_URL` to the public HTTPS origin of the separately hosted Halo backend in the `vars` section of `wrangler.jsonc` (or the Worker environment settings). The Worker exposes this setting at `/api/proxy-config`; Mathhacks uses it for both proxy navigation and the live health indicator. If it is blank, the app reports `configure` instead of falsely treating the Worker itself as the proxy.

## Read this: Wisp on Workers has real limits

Cloudflare's outbound TCP API **cannot connect to Cloudflare-proxied sites** (and not to private IPs or port 25).
A large share of the web sits behind Cloudflare, so those sites will fail to load through the built-in Wisp server.
Everything else works. Cloudflare's docs: https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/

If you need those sites, keep the Wisp server on a VPS (the existing `DEPLOY_AWS_CLOUDFLARE.md` setup) and let the Worker relay to it:

```jsonc
// wrangler.jsonc -> vars
"WISP_UPSTREAM": "wss://proxy.yourdomain.com/wisp/"
```

The browser still connects to `wss://<your worker>/wisp/`; the Worker passes the WebSocket through.

## Plan notes

- **Workers Paid ($5/mo) is strongly recommended.** The free plan allows 10 ms CPU per request and 100,000 requests/day; a long-lived Wisp WebSocket moving real traffic will hit that. Static asset files: 20,000 free / 100,000 paid (this build uses ~150).
- Durable Objects are on the SQLite backend, which the free plan supports. Open chat streams keep the object awake, so a busy chat bills duration. Set `"CHAT_DISABLED": "1"` in `vars` to turn chat off.
- Per-IP rate limits in the Worker are per isolate (best effort). For hard limits add a Cloudflare **Rate limiting rule** on `/api/*` and `/wisp/*`.

## Security notes

- An open proxy gets found and abused fast. Put **Cloudflare Access** in front of the hostname, and read Cloudflare's current terms for the Developer Platform before exposing a public proxy: https://www.cloudflare.com/service-specific-terms-developer-platform/
- The Wisp handler blocks TCP-only violations, ports 25/465/587/135/137-139/445/1433/3306/3389/5432/6379/11211/27017 (override with `WISP_PORT_BLACKLIST`), `localhost`, private IP literals, and a list of ad hosts (`WISP_BLOCK_ADS=0` disables). Cloudflare's runtime blocks private ranges on its side as well.
- `lib/extras.js` (Node version) contains a hard-coded TMDB token as a fallback. The Worker does **not** use it; set your own `TMDB_TOKEN` secret and consider rotating the old one.

## Settings in the Cloudflare dashboard

- Turn **Rocket Loader** and **Email Address Obfuscation** off (they rewrite page scripts and break Scramjet).
- **Bot Fight Mode** off for the hostname, or add a skip rule for `/wisp/*`.
- WebSockets are on by default.

## Environment variables (`vars` in `wrangler.jsonc`)

`WISP_UPSTREAM`, `WISP_STREAMS_PER_CONN` (256), `WISP_PORT_BLACKLIST`, `WISP_BLOCK_ADS`, `CHAT_DISABLED`, `ASTRA_API`, `ASTRA_CACHE_SEC`, `AI_MODEL_SMART`, `AI_MODEL_FAST`, `AI_RATE_PER_MIN`, `TMDB_CACHE_SEC`, `TMDB_RATE_PER_10S`, `GAME_RATE_PER_10S`, `CLOUD_RATE_PER_MIN`.
