# 4.2.0: Faster proxy

- Pointing at a home or Links tile starts downloading the page, so clicking it joins that download.
- Typing an address opens the connection to the site early; focusing the search box warms up DuckDuckGo.
- The page now sets the `__pd_sid` cookie the Halo engine needs for preloading, parallel file fetching and instant Back/Forward. Those were always off before.
- YouTube, Roblox, Twitch and TikTok tiles use the final `www.` address, which skips a redirect.
- The Halo engine listens on 127.0.0.1 only. Its own port (8089) used to be reachable from the network, bypassing the main server.
- Removed a preload of `/libcurl/index.js`, which does not exist.
- `npm run bench` measures the proxy's own cost.
