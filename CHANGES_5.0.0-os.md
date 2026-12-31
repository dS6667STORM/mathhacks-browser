# 5.0.0: Math Hacks OS 2

The desktop (`/desktop/`) is new: `shell.*` (windows, taskbar, menus), `apps.*` (built-in apps), `fs.js` (files),
`icons.js`, `account.*` and `setup.js`. The old one is still at `/desktop/classic.html`.

- Setup: look, background, pointer, time zone, then an account with a picture and a password, PIN or pattern.
- Lock screen with your picture, hints, Caps Lock warning, and a growing wait after five wrong tries.
- Passwords are stored only as salted PBKDF2-SHA-256 hashes (310,000 rounds) in the browser, and are never sent.
  This locks the screen. It does not encrypt files.
- Files on the desktop, Trash, drag and drop from your computer, snap layouts, task view, widgets, reminders, a tour.
- Apps: Files, Settings, Terminal, Notepad, Photos, Media Player, Calculator, Task Manager.
- Added MathHacks TV (`/tv/`) and Wallpaper Engine (`/wallpapers/`).
- The camera is allowed on `/desktop/` only, for taking a profile picture.
- Passwords need https or localhost, because browsers only offer the needed crypto there.
