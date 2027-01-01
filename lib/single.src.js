// Math Hacks in one file, without a frame around it. It finds the server and builds the site right here, in this document;
// how that is done comes from the server too (public/js/single.js).
(async () => {
  "use strict";
  const HOSTS = __HOSTS__, make = (n) => document.createElementNS("http://www.w3.org/1999/xhtml", n);
  /* ---------- find the server ---------- */
  const root = make("html"), head = make("head"), body = make("body"), note = make("p"); root.lang = "en"; root.append(head, body); head.append(Object.assign(make("title"), { textContent: "Math Hacks" })); body.style.cssText = "margin:0;min-height:100vh;display:grid;place-items:center;background:#08080b;color:#f5f5f7;font:600 17px system-ui,sans-serif"; note.textContent = "Opening Math Hacks"; body.append(note); document.replaceChild(root, document.documentElement);
  const up = async (h, ms = 7000) => { const r = await fetch(h + "/healthz", { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(ms) }); if ((await r.text()) !== "ok") throw 0; return h; };
  let at; try { at = await Promise.any(HOSTS.map((h) => up(h))); } catch { note.textContent = "Math Hacks can't be reached from here right now. "; const again = make("button"); again.textContent = "Try again"; again.style.cssText = "margin-left:10px;height:40px;padding:0 18px;border:0;border-radius:20px;background:#fff;color:#0b0c10;font:inherit;cursor:pointer"; again.onclick = () => location.reload(); note.append(again); return; }
  window.MH_AT = at; const s = make("script"); try { const r = await fetch(at + "/js/single.js", { cache: "no-cache", credentials: "omit" }); if (!r.ok) throw 0; s.textContent = await r.text(); } catch { note.textContent = "Math Hacks didn't load. Reload to try again."; return; } body.append(s);
})();
