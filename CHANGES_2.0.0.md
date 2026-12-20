# Math Hacks Browser 2.0.0 — True-10 attempt

This release pushes the product as far as practical toward the original production mission while remaining honest about external limits.

## Major upgrades

### Professional game launch engine
- Staged loading overlay (engine → transport → document → launch)
- Clear success / failure states
- One-click **Retry** on failure
- No fake percentage progress
- Local bundled games still launch instantly without the tunnel

### HALO Diagnostics Center (full view)
- New **Diagnostics** item in the sidebar
- Live cards: Proxy Engine, Service Worker, Server Health, Features, Client
- Refresh + copy JSON report
- Server `/api/diagnostics` expanded; no secrets included

### Browser session awareness
- Open proxy tabs are remembered (URL + title) in localStorage
- Saves on activate / close / URL change
- Avoids auto-reopening many tunnels on every load (expensive / surprising)

### Regression protection
- `npm test` → `test/smoke.mjs`
- Checks healthz, /api/health, /api/diagnostics, Cinema redirect (302 + no-store), shell, CG relay route shape
- Run with the server up

### Carried forward (still the correct fixes)
- Same-origin Scramjet refusal → document override transport (1.8.0)
- Empty JSON body for CGAPI account POST (1.8.0)
- Cinema redirect loop → uncacheable 302 + versioned open (1.8.0 / 2.0.0)

## Version
- package / health / diagnostics / Cinema query: **2.0.0**
