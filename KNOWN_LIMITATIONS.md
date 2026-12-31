# Known Limitations — Math Hacks Browser / HALO OS 2.0.0

This document is intentional honesty, not a bug list. A self-hosted browser proxy + cloud gaming shell has hard limits imposed by browsers and third-party hosts.

## Proxy / Scramjet / Wisp

- Scramjet 2 deliberately refuses to proxy same-origin URLs. The 1.8.0 document-override path is the supported workaround for cleaned game HTML; other same-origin navigation remains blocked by design.
- WebSocket and streaming compatibility depend on the upstream site and the chosen transport (libcurl vs epoxy). Some sites break under rewriting.
- Private / loopback / link-local / metadata IPs are blocked by Wisp. This is a security feature, not a bug.
- Very large or highly dynamic SPAs may still fail or partially load; the proxy cannot rewrite every possible browser API surface.
- Service worker updates require a hard refresh or controlled unregistration; clients can keep an old SW until then.

## Games

- The imported catalog (Yahiazakiz / Studify / GN-Math sources) points at third-party hosts. Availability, CORS, and HTML content-type are outside this project’s control.
- “Compatible” means “the page loads through the proxy frame”. It does not guarantee full controller support, save systems, or anti-cheat compatibility.
- Fullscreen, gamepad, and keyboard capture depend on the game and browser permissions.

## Cloud (Achroma / Astra cloud)

- The cloud is a catalog plus an embed page: each game opens `https://astra-education.top/embed/achroma/<id>` in an iframe through the proxy engine. This project runs no streaming servers, so availability, queues and quality are decided entirely by that third-party host.
- The live catalog comes from `ASTRA_API` (set on the server). Without it the bundled snapshot (`data/astra-games.json`, the svg project's 225 titles) is shown, labelled "offline snapshot". The snapshot's ids come from the svg project's older catalog and are not guaranteed to match the live embed ids; the pinned Roblox entry (`as0913`) is the one id taken directly from the svg client.
- Cover art is not bundled: the snapshot shows lettered tiles; live catalog entries use whatever `image` URL the catalog supplies.
- If the proxy engine cannot start, the embed loads directly in the iframe (no proxy). Streaming media still depends on the visitor's network allowing it.

## Cinema (MATHHACKS CINEMA)

- Playback depends on the sources configured inside the Cinema app (TMDB metadata + whatever stream providers the Cinema build uses). This repository does not ship illegal stream sources.
- Redirect loops were mitigated for the shell route; upstream CDN or Cloudflare rules on a custom domain can still create loops if misconfigured (always use one canonical hostname).
- Subtitles, multiple audio tracks, and resume depend on the player implementation inside `public/cinema/`.

## Browser core

- Multi-tab is implemented as multiple proxied iframes. Memory grows with open tabs; there is no true process isolation like Chromium.
- Private / “incognito” mode in this app only clears local UI state and avoids writing certain preferences; it does not hide traffic from the network, the proxy operator, or upstream sites.
- Session restore is best-effort via localStorage; a full crash can still lose in-flight proxy state.

## Security & abuse

- A public open proxy will be abused. Keep connection limits, enable authentication before public sharing, and retain Wisp private-network blocks.
- Rate limits are per observed client IP (with optional Cloudflare `CF-Connecting-IP` when the origin is only reachable via Cloudflare).

## Testing

- This release was syntax-checked and reviewed against the 1.8.0 root-cause fixes. Full headed-browser automation (Chrome/Firefox/Safari), live WebRTC sessions, and multi-region latency tests require a real deployment environment.

## 7.3.0

- Roblox and Fortnite need an account and open on their own addresses. Roblox's browser version is a beta for Chrome on computers and Android.
- Google search, YouTube videos and Reddit often turn away servers in data centres such as AWS. For YouTube the site offers YouTube's own player.
- Tested in Chrome and Edge only, with phone and tablet sizes imitated. Not on a real iPhone, iPad or Safari.

## Discord and Manga (8.1)

- The bot joins one channel of a server you manage. Private Discord messages can't be linked: Discord doesn't allow it.
- New messages from Discord show within about 3 seconds while someone has the room open, and within 15 seconds otherwise. Reactions stay where they were made.
- Everyone who can open the site can write into that Discord channel (at most 12 messages a minute per address). Use a channel made for it, and set `CHAT_MOD_PASSWORD` so you can delete messages.
- Most manga can only be read on the official sites the app links to; some of them don't open inside other sites.
