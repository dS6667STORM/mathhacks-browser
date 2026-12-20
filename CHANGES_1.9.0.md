# Math Hacks Browser 1.9.0 — Diagnostics + hardening

Builds on the 1.8.0 Priority-1 fixes (same-origin SW error, empty JSON body for CGAPI, Cinema redirect loop).

## What this release adds

### HALO Diagnostics Center
- New **Settings → HALO Diagnostics** card.
- Client collects: engine status, transport, service-worker registrations, online state, healthz latency.
- Server endpoint `GET /api/diagnostics` returns version, uptime, memory, feature flags, Node version.
- **Copy report** for support. No cookies, tokens, passwords, or private session data are included.

### Hardening & consistency
- Version bumped to 1.9.0 across package, health, and Cinema shell query (`?v=1.9.0`) so stale cached redirects cannot be replayed.
- `/api/health` now reports `version`.
- Existing 1.8.0 fixes remain the authoritative solution for:
  - Scramjet same-origin refusal on `/api/gameframe` (document override transport wrapper).
  - CGAPI “Body cannot be empty when content-type is application/json”.
  - Cinema `/cinema` → `/cinema/` redirect (uncacheable 302 + versioned open).

### Documentation
- `KNOWN_LIMITATIONS.md` — honest list of what cannot be guaranteed in a browser proxy / WebRTC cloud environment.
- `SECURITY_AUDIT.md` — summary of controls already present and residual risks.
- Updated `README.md` deployment notes.

## Still true from 1.8.0
- Pre-compressed static assets + ETag/304.
- Shared DNS resolver + short negative cache.
- libuv thread pool 32.
- Wisp private-network filtering retained.
- Game catalog + proxy launch path unchanged in design.

## Verification notes
- Syntax checks (`npm run check`) pass.
- Live Scramjet game frames, WebRTC cloud sessions, and full browser automation were not exercised in the build environment (no headed browser). After deploy: hard-refresh once, open one static game and one cloud title, and run Diagnostics.
