# Cloudflare Workers port

- New: `wrangler.jsonc`, `cloudflare/worker.js`, `cloudflare/wisp.js`, `cloudflare/hub.js`, `scripts/build-cloudflare.mjs`, `CLOUDFLARE.md`.
- New npm scripts: `cf:build`, `cf:dev`, `cf:deploy`, `cf:check`; `wrangler` added as a dev dependency; `npm run check` also syntax-checks the Worker.
- `.gitignore`: `cf-public`, `.wrangler`, `.dev.vars`.
- No existing source file was changed, so the Node/Docker deployment still works.
