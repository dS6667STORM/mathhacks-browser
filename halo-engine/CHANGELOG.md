# Changelog

## 2.2.0: ready to host
- Added `ACCESS_PASSWORD`: a sign-in page and 30-day signed cookie in front of the whole engine, with wrong-guess throttling. The cookie is never passed on to browsed sites. `/healthz` and `/readyz` stay open for host health checks.
- On a detected hosting platform (Render, Railway, Fly.io, Heroku, Cloud Run, Koyeb, Azure, Vercel, Netlify) the engine refuses to start without a password, unless `ALLOW_OPEN_ACCESS=1`.
- Added `render.yaml`, `fly.toml`, `railway.json`, `Procfile` and `DEPLOY.md`.
- Dockerfile: follows the host's `PORT` (including in the health check), exposes one port, turns off the extra fast-mode and password-manager ports.
- Added 5 tests (34 total), including a real server started with a password.

## 2.1.0
- **License: the engine's own code is now public domain (Unlicense).** Third-party files in `data/` keep their own licenses; see `THIRD_PARTY_NOTICES.md`.
- Security: the rate limiter can no longer be dodged by typing a fake `X-Forwarded-For`. `TRUST_PROXY` is now the number of proxies in front (the visitor's address is read from the right-hand end of the header).
- Security: IPv6 visitors are rate-limited per /64, not per single address.
- Security: `/metrics` token is compared in constant time, and `/metrics` stays closed to the world when `TRUST_PROXY` is on and no token is set.
- Security: documentation and relay IPv4 ranges (TEST-NET-2/3, 192.88.99.0/24) are blocked as private.
- Security: every file the engine serves itself now carries `X-Content-Type-Options: nosniff`.
- Settings can now be put in a `.env` file next to `server.js` (real environment variables still win).
- Added `npm run check` and 8 new tests (29 total); CI runs the check too.

## 2.0.0: Halo Engine
- Renamed from "Engine" / ProxyKit Engine to Halo Engine (package `halo-engine`, headers `x-halo-cache` and `x-halo-history`).
- Added `/healthz`, `/readyz`, `/metrics` (Prometheus) and richer `/__pd/stats`.
- Added per-visitor rate limiting, `TRUST_PROXY`, checked configuration, JSON logs and an access log.
- Added clean shutdown on SIGINT/SIGTERM.
- Cache now counts hits, stale hits, misses and evictions.
- Link rewriting takes a fast path for ordinary links (identical output, verified by a 300,000-case differential test); repeated CDN hosts are no longer re-parsed.
- Added `ALLOW_PRIVATE_HOSTS` (off by default) for local development and tests.
- Added tests, a benchmark, a Dockerfile, an example env file and CI.
