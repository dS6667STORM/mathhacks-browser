# Security Audit Summary — Math Hacks Browser 2.0.0

Scope: review of the shipped Node/Express + Scramjet/Wisp + client code for common proxy and web risks. This is not a formal penetration test.

## Controls present

| Area | Status | Notes |
|------|--------|-------|
| SSRF / private network | Mitigated | Wisp filters private/loopback/metadata IPs on connect. Gameframe host allowlist derived from catalog HTTPS hosts. TMDB/CG image paths validated. |
| DNS rebinding | Mitigated | Shared resolver + Wisp IP checks on every connection. |
| Request size limits | Present | Cloud catalog route is GET-only and rate limited (CLOUD_RATE_PER_MIN); it relays only the one URL set in ASTRA_API, so it cannot be pointed at arbitrary hosts. Express JSON limits on chat/AI routes. |
| Rate limiting | Present | Per-IP sliding windows for Wisp upgrades, CG, TMDB, chat. |
| Credentials in client | Avoided | Anthropic key server-only. No cloud credentials in the client (the old CGAPI/TURN credentials were removed with the relay). |
| Headers | Present | `X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy` (camera/mic/geo off at shell), HSTS when secure. |
| Compression | Safe | SSE / live streams excluded from compression buffering. |
| Logging | Reduced | Wisp default WARN; avoids logging every destination. Diagnostics endpoint excludes secrets. |
| Cinema isolation | Present | Cinema served under `/cinema/` prefix to avoid asset and SW collisions with the shell. |
| Redirect handling | Hardened | `/cinema` → `/cinema/` is 302 + `Cache-Control: no-store`. |

## Residual risks

1. **Open proxy abuse** — Anyone who can reach `/wisp/` can tunnel traffic. Prefer auth, Cloudflare Access, or IP allowlists before public exposure.
2. **Upstream content** — Proxied pages can still run XSS against the *proxied origin*. The shell uses iframes; do not grant unnecessary `allow` attributes beyond what games need (fullscreen, gamepad, autoplay, clipboard).
3. **Service worker scope** — A compromised or outdated SW could intercept more than intended. Scope is limited to the app origin; keep Scramjet packages updated.
4. **TURN credentials** — If using provider-published long-lived TURN secrets, treat them as semi-public. Prefer short-lived credentials when available.
5. **Cloudflare IP trust** — `BEHIND_CLOUDFLARE=1` must only be set when the origin is unreachable except via Cloudflare; otherwise clients can spoof `CF-Connecting-IP`.
6. **Dependency surface** — Mercury Workshop packages (Scramjet, Wisp, transports) are trusted for the proxy path. Pin versions and review releases.

## Explicit non-goals

- This project is not a VPN, Tor client, or anonymity system.
- Private browsing mode does not claim to hide activity from the network operator or upstream sites.
- Security was not weakened to make individual games or sites “just work.”

## Recommendations for operators

1. Run behind Cloudflare Tunnel or a reverse proxy with TLS termination.
2. Set sensible `WISP_MAX_CONNECTIONS` / `WISP_MAX_PER_IP`.
3. Monitor memory; enable the diagnostics endpoint for health checks.
4. Rotate any AI API keys; never commit `.env`.
5. Keep Node ≥ 20 and dependencies updated.

## 7.3.0

Fixed: relay open to any website, port and UDP; keys in the code and in an unused page; no Content-Security-Policy; `/api/gameframe` opened by a link ran a game's code on this site's address; session keys in stream addresses; Node version shown to visitors; ad blocking never switched on.

Left: without a second address (`VIEW_PORT`, `VIEW_PUBLIC_PORT` or `VIEW_ORIGIN`) opened websites share this site's address and can read what it saved. A site with `ALLOW_OPEN_ACCESS=1` can be used by anyone, for anything, at your cost. TV and Music load libraries from jsDelivr, cdnjs and Google Fonts. Movies plays from other people's servers.
