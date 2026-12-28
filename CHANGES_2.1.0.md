# 2.1.0 — svg project's cloud swapped in, 22,000-file library, speed pass

## Cloud
- Removed the Pluto CGAPI cloud (regions, accounts, WebRTC player, `/api/cg*`, `/cgws/*`, TURN credentials, `/api/cg-img`).
- Added the svg project's Achroma/Astra cloud:
  - catalog `GET /api/astra/games` -> `{games:[{id,name,image,tags}], source}`;
  - a game opens `https://astra-education.top/embed/achroma/<id>` in an iframe bound to the proxy engine (direct load if the engine cannot start);
  - same behaviour as the svg client: loading card with cover + name, reveal 1.5 s after the frame loads (20 s hard limit), Esc closes the loading card only, search matches name or tag prefix, Roblox (`as0913`) pinned at position 10.
- `ASTRA_API` (https URL returning the catalog) enables the live catalog; otherwise the bundled 225-title snapshot is shown and labelled. See KNOWN_LIMITATIONS.md.

## Library: 22,000 files
- `npm run library` now targets 22,000 project files (was 19,000): 21,9xx game folders + one shared `public/library/_.css`.
- `HALO_LIBRARY_LIMIT` default 22,000, so every folder's `#play=` id exists in `/api/games`.
- Stub pages no longer inline ~1.2 KB of identical CSS each (about 25 MB less on disk and over the wire).
- Hosting note: Cloudflare static assets allow 20,000 files on the free plan and 100,000 on paid plans.

## Speed
- Catalog: the 10 MB HALO JSON is parsed once per file version and sort keys are precomputed. A games-list rebuild went from ~560 ms (blocking, every 60 s) to ~50 ms warm; ordering is unchanged.
- Static: `/library` (22k stub pages) is excluded from the in-memory precompressed store (no 22k-entry walk at boot, no unbounded RAM growth) and served from disk with a 1 h cache.
- `Intl.Collator` instead of `localeCompare` for the 22k-entry sorts (server and client).
- Games page: search is debounced (90 ms) and the category list is computed once per catalog load instead of per keystroke.
- Cloud grid: 72-card batches with infinite scroll, append-only paint, `content-visibility:auto` cards.
