# 8.4.0

**Chat like Discord**: places on the left, channels and voice channels, messages in lines with "Today at", replies, reactions, people on the right, and a card when you press someone.

**Shop**: Legends (crowns of fire, ice, storm and void, wings, fangs; and scenes that play over a profile: two dragons, a thing from the deep, a phoenix), 16 more animated decorations, 8 nameplates and 8 simpler effects, all painted for this site, except the dragons: they are short cuts from Sintel, © Blender Foundation (durian.blender.org), CC BY 3.0. They cost Sparks: 1,500 to start, 300 a day, 5 for each message. Sparks can't be bought. What you own is kept in your browser. Pressing a person opens their whole profile.

**A desktop like a MacBook**: colored buttons on the left of each window, titles in the middle, a notch that shows what plays, File and Edit menus, icons on the right, widgets on the left, Finder.

**Music** shows no video any more. More than a hundred famous artists play nonstop, each from a live station of their own: whole songs, with the cover, the name and the words of the song that is on. All of it comes through this site, so it also plays where YouTube and music sites are blocked. A new look: everything you can open and your playlists on the left, small covers, and a player with the words next to it. You can make playlists (press + next to a song), rename them and delete them. Picking a single famous song needs YouTube's player, whose video has to stay visible, so that is off; it can be turned on under Your music.

**Games** has a living world behind every game: a night road for driving, a stadium for sports, a dark wood for horror and ten more, painted by the graphics card in the colours of the game's own picture. Pick a world, the ten most played, and what you played last are on the first page; each kind has its own page. Every game has a loading screen with its world, its name, what is really going on and how much has arrived. A little runner goes along the bottom: press Space to jump while you wait.

**Turning on the OS**: a point of light writes the logo, the screen fills with colour, and you go through the logo into the desktop, with a start-up sound (Settings at start, F2). A key or a click goes straight on.

**Fixed**: Movies froze on networks that block unsplash.com, because one picture asked for itself forever. On slow connections, calls and messages from Cherry didn't show on the home page. The note that nobody can hear you also shows while the browser still waits for your answer about the microphone.

# 8.4.1

**YouTube videos**, short or hours long, open in YouTube's own player by themselves when YouTube turns the server away, in the site's browser and in the desktop's. Back returns to the page you came from. On the plain number address the player comes from the site's name, so labels' videos play too.

# 8.4.2

**YouTube videos come through this site**: YouTube's own player is loaded through the proxy, so videos also play where a network blocks YouTube. If YouTube stops it there, the player opens straight from YouTube.

# 8.5.0

**The desktop is Windows and a MacBook in one**: the menu bar, the lights and the growing icons of one; the taskbar with search, weather and clock, the Start panel and snap layouts of the other. Window buttons can be either kind (Settings, Dock). Five new wallpapers, Fusion first.

**No lag**: panels are painted from a small copy of the wallpaper and no longer blur the live screen, and the wallpaper stands still unless you pick a moving one. Without a graphics card the idle desktop went from 26% of a processor core to 1%.

**Pointers**: 18 of them, from MacBook and Windows to neon, gold, sword and paw, on the desktop (Settings, Pointer) and on the site (Settings).

**Browser**: tabs and bookmarks in a column on the side, the page as a card of its own, and a touch of each site's colour around it. One button puts the tabs on top instead. The start page has search, shortcuts, a game with its picture, the weather and where you left off. A page that is still coming shows the site's icon instead of a white screen. The site's own browser lost the shadow over the page.

**Starting is quicker**: about a second less to the lock screen, and half a second less from there to the desktop.

**Games**: a spotlight with great pictures across the first page, a new start screen, and panels that don't blur the moving background.

# 8.5.1

**Two pages side by side** in the desktop's browser: the button next to the menu, or right-click a tab. The address bar follows the page you click in. Right-clicking a tab can also copy it, bookmark it or close the others.

**The lock screen** has one big white clock. Starting the desktop takes another half second less.

# 8.6.0

**Black and silver**: the desktop follows Figure OS. The day stands written on the desktop, small islands along the bottom hold the dock and the weather, and a column of cards shows what plays, the last game, the weather and the month. The menu bar, lights and growing icons are a MacBook's; the Start panel, search, snap layouts and the other window buttons are Windows'. New lock screen, Settings with a rail of pictures and a first page of cards, three new wallpapers.

**Browser**: one row with the address in the middle. Tabs get a row once there are two, or a column on the side. The start page has the clock in an eclipse.

**Games**: the picture fills the screen and the covers stand along its foot. The front page follows the same colours.

**Everything through Halo**: whatever the site's own pages fetch from other addresses now goes by way of this server (public/js/through.js): films, TV, fonts, pictures, weather. Exceptions: a film site that turns this server away, and YouTube's fallback player, open straight; calls and cloud gaming connect directly, because video calls can't go through a web proxy.

**JsonAI** (lib/jsonai.js): public chat messages, profile texts and profile pictures are checked before anyone sees them, and the AI page makes quizzes. Set the key with `bash deploy/keys.sh`, try it with `npm run jsonai`.

**Link Gen** (/links.html, lib/links.js), after Achroma's, in the side bar of the home page and on the desktop: pick types or leave it on any, 1 to 5 links, and each shows up once it has been seen to open. All of them lead to this server's own public number, which it asks AWS for. sslip.io and nip.io names are made right here without a key, one of each is always ready, and they can be made to stop after 24 hours. With a key for Linklet (`bash deploy/keys.sh`) there are links on Surge and Cloudflare too, which hold the site in one file. Names the owner made at FreeDNS by hand (the same script asks for them) are given out as FreeDNS links.

**One file**: `npm run single -- https://my-site.example` writes the site as one SVG that opens it without a frame around it.

# 8.6.1

Games open inside the single file, which is an HTML file too now (`npm run single`) and has no frame on its front page. Quizzes are written by the site's main AI, because JsonAI's own model fits few questions into an answer and gets facts wrong; JsonAI still checks the topic. Link Gen lost Linklet's types that don't work or pose as school pages.

# 8.6.2

The single file is only a small loader now, without any code for frames in it; how the pages are built comes from the server (public/js/single.js).
