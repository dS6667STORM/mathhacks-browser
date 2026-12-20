# 2.1.1 — Games and Cloud fixes

- **Games:** 3,409 HALO-catalog games hosted on `cdn.jsdelivr.net` (plus any on `raw.githubusercontent.com` / `gn-math.dev`) were opened directly even though those hosts serve HTML as `text/plain`, so they showed page source instead of the game. `lib/halo-catalog.js` now flags them `fetchGame`, so they use the existing `/api/gameframe` re-serve path (same as the Yahiazakiz import). 3,416 of the 22,000 library entries are now flagged (was 0).
- **Cloud:** the launch overlay listened for the iframe's `load` event from the moment it was attached. Browsers fire that for the empty frame immediately, so the "Starting proxy engine…" card disappeared after ~1.5 s and showed a black frame while the proxy was still starting. Loads are now ignored until navigation begins, and the 20 s fallback timer starts at navigation, not at attach.
- **Test:** `test/smoke.mjs` checks that text/plain-host games are flagged.

Not changed / still true (see KNOWN_LIMITATIONS.md): cloud games are served by the third-party host `astra-education.top`; the offline snapshot ids may not match live embed ids (set `ASTRA_API`).

## Cloudflare / AWS deployment
- `docker-compose.yml`: the app container no longer receives `.env` wholesale (it was getting `TUNNEL_TOKEN`, the key to your Cloudflare tunnel, inside a public proxy). Only the settings the app reads are passed through; added `no-new-privileges` and dropped all Linux capabilities.
- `DEPLOY_AWS_CLOUDFLARE.md`: removed the claim that the server pings WebSockets every 30 s (it only enables TCP keep-alive); added the verify step.
- New `scripts/check-cloudflare.mjs <https://your-host>`: checks Cloudflare is in front, /api isn't cached, engine files, service worker, catalogs and the /wisp/ WebSocket upgrade.
