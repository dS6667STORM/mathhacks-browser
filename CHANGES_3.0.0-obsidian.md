# 3.0 (first pass): Black Obsidian

## Changed
- Black obsidian theme and original wallpapers across the shell, Cinema, AI and game loader. Nature theme and video removed.
- Settings > Proxy: "Test connection" button with real WebSocket timing.
- Fixed: a custom Halo backend URL is now used for the status ping.
- Fixed: your chosen wallpaper is no longer reset on every visit.

## Testing
- Tested: `npm run check` syntax checks; home page at desktop and phone width in Chromium with no page errors (static file server).
- Not tested: Node server, `npm test`, proxying, Wisp success path, AI, games, Cinema playback (dependencies couldn't be installed).
- Needs setup: `npm install`, then `npm start`; AI needs an API key.
- Not yet implemented: Network Center dashboard, AI, Game Center, Cinema, Extension Center, Cloud sync, Theme Studio additions, security and performance work, HALO Engine upgrades.
