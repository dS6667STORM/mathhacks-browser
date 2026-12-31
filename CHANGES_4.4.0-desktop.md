# 4.4.0: Console games screen, realistic desktop, virtual machines

- Games: full-screen console-style home with a tile row, big artwork, arrow keys and gamepad support. The full library is below it.
- Desktop (`/desktop/`): movable, resizable windows that snap and remember their place; a permanent taskbar with previews,
  task view (Alt+W), quick settings, a calendar panel; searchable start menu; new lock screen; matching app icons.
  All of it is in `real.js` and `real.css`. Remove their two lines from `desktop/index.html` to go back.
- New desktop apps: Terminal, Files, Text Editor, Calculator (`tools.*`). Files are kept in the browser.
- Virtual Machines (`vm.*`): Linux, TinyCore, Damn Small Linux, KolibriOS and FreeDOS on the v86 emulator, plus your own disc images.
  System images download from i.copy.sh through this site's proxy when a machine starts. Machines have no internet access.
- New dependency: `v86` (BSD-2-Clause). Run `npm install` after updating.
- The virtual machines need the Node server. The Cloudflare build was not updated.
