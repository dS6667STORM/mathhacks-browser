# Yahiazakiz OS → Mathhacks Browser integration

## Included

- 2,294 recoverable static game records from the supplied Yahiazakiz OS HTML: 841 Studify, 839 GN-Math/UGS, 203 Yahiazakiz cloud games, and 411 Added Games records.
- Three additional game-hub entries (Bull33, Snoopy Pack, Deserted Games 1).
- The eight existing bundled Mathhacks games remain in the library.
- The game library supports search, source/category filters, favorites, recents, sorting, lazy cover loading, and 60-card pagination.
- All game launches use the Scramjet controller and Wisp transport. Games whose upstream HTML is served as plain text use `public/game-shell.html`, which fetches the document inside the proxied frame and mounts it with a correct asset base.
- All Cinema-facing brand labels, metadata, defaults, settings, install copy, alerts and footer strings now use `MATHHACKS CINEMA`.
- The MathHacks AI prompt now enforces a stronger accuracy, verification, uncertainty, coding and task-completion protocol. The existing Brain double-check and provider/local-model options are retained.
- Fixed proxy startup so a failed preferred transport script no longer prevents the alternate transport from being attempted.

## Catalog limitations inherited from the source upload

The supplied Yahiazakiz OS HTML contains damaged/truncated compressed payloads for some embedded packs. The static catalog records that could be decoded and recovered are included. The live UBG Forever list requires its external Supabase service at runtime and is not represented as a static list here. The damaged Dominum Games and Game Ports pack payloads were not converted into playable records. No third-party game source code is redistributed; imported entries retain their upstream URLs.

## Validation

- `npm run check` passes (server and primary browser JavaScript syntax checks).
- Cinema JavaScript and the game-shell / MathHacks AI inline scripts pass Node syntax checks.
- The project was not runtime-launched in this build environment because dependencies were not installed. Run `npm ci` and then `npm start` in a Node 20+ environment to launch it.
