# 6.2.0: new browser start page, live search suggestions, Bing by default, pages start loading when pointed at, restored tabs wait, drag tabs; Games home with type buttons, tested games first

# 6.1.0: Writer, Sheets, Camera, Screenshot, several desktops, Alt+` window switcher, Windows key in fullscreen

# 6.0.0

- Games (/play/): new app, dead games removed (about 6,200 left), loader fixes in lib/game-page.js. "npm run games" rechecks the library.
- AI (/ai/): typeset math, tables, code colors, saved chats. Needs an API key on the server (see README).
- Virtual machines: 25 free systems in public/desktop/machines.js, images from i.copy.sh. Online through /wisp/ (off when ACCESS_PASSWORD is set).
  Save and close keeps a machine in the browser. They need the Node server; the Cloudflare Worker has no /p/ route for their images.
- Desktop: App Store, startup apps, windows that return after a restart, screen savers, Paint, Clock, new browser.
