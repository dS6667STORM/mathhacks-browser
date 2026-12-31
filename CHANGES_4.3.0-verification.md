# 4.3.0: Verification widgets and embedded frames

Fixes in the Halo engine so human checks, sign-in boxes and other embedded widgets can load and talk to their page.

- `postMessage` between frames works when a site names the other site. A message meant for a different site is still refused.
- `event.origin`, a frame's `src` and a frame's `document.referrer` show the real site instead of this server's address.
- Turnstile, hCaptcha and reCAPTCHA scripts can find their own script tag.
- Sites get the correct `Origin`, `Referer` and `Sec-Fetch-Site` for the page that made the request, also with several tabs or frames open.
- Tests: `halo-engine/test/page-origin.test.js`.

Not covered: checks that refuse this server's IP address or connection, passkeys, and sites that need a service worker.
