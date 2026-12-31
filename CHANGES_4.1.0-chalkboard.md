# 4.1.0: Chalkboard UI

- New look in one file, `public/css/board.css` (colours are at the top). Remove its `<link>` from `index.html` to drop the look.
- Home: new wordmark, graph-paper backdrop, visible Go button, games shelf, "Add an app" dialog.
- Navigation: labelled rail; Tabs opens a real tab strip across the top.
- Games, Links, Settings, Chat, AI, Music and the player restyled to match, on desktop and phone.

## Fixed
- The address bar showed this server's address instead of the site being viewed.
- The address bar covered the top of the page.
- The game title was missing in the player (duplicate `pName` id).
- Removed a link to a stylesheet that does not exist (`glow.css`).
