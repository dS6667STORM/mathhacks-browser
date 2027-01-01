// What this site's own pages may load (Content-Security-Policy), worked out for each page.
//
// The point is scripts: only files of this site run, plus the exact scripts written into a page (known by their
// fingerprint). Text that slips into a page can't turn into a program. Websites opened through Halo and games are not
// covered by this: they get what their own makers sent, on an address of their own (lib/view-wall.js).
import crypto from "node:crypto";

const NONE = {}, OPEN = { frames: ["https:"], connect: ["https:"] };
// Pages that use libraries or services from elsewhere, and which. Everything not listed is this site only.
const PAGES = [
  [/^\/cinema\//, { handlers: true, styles: ["https://fonts.googleapis.com"], fonts: ["https://fonts.gstatic.com"], ...OPEN }],
  [/^\/tv\//, { pictures: ["http:"], scripts: ["https://cdn.jsdelivr.net"], styles: ["https://fonts.googleapis.com", "https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net"], fonts: ["https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"], ...OPEN, blob: true }],
  [/^\/music\.html$/, { connect: ["https:"], named: true }], // named: may show this site under its name (SITE_NAME)
  [/^\/desktop\/vm\.html$/, { blob: true }], // the sound of virtual machines
  [/^\/(?:index|desktop\/browser)\.html$/, { named: true }], // the two browsers, for the same reason: videos
  [/^\/film\.html$/, { anywhere: true }], // only a YouTube player; Music and the browsers on the number address show it
  [/^\/manga\//, { connect: ["https:"], blob: true }],
  // Older pages with handlers written into their tags. (Movies has them too, but runs only its own files.)
  [/^\/(?:wallpapers|mathhacks-ai|mathtube|games|library)\/|^\/desktop\/classic\.html$|^\/game-shell\.html$/, { loose: true, ...OPEN }],
];
const INLINE = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
export const fingerprints = (html) => [...new Set([...html.matchAll(INLINE)].filter((m) => m[1].trim() && !/\btype\s*=\s*["']?(?:application\/(?:ld\+)?json|text\/template)/i.test(m[0].slice(0, m[0].indexOf(">")))).map((m) => `'sha256-${crypto.createHash("sha256").update(m[1].replace(/\r\n?/g, "\n")).digest("base64")}'`))];

// The policy for a page: rel is its path under public/, html its text. "{view}" is filled in for each visitor.
export function policy(rel, html) {
  const p = PAGES.find(([re]) => re.test(rel))?.[1] || NONE, own = (a, ...b) => `${a} 'self' ${b.flat().filter(Boolean).join(" ")}`.trim();
  return [
    own("default-src"),
    p.handlers ? "script-src 'self' 'unsafe-inline' blob:" : p.loose ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https:" : own("script-src", p.evals ? "'unsafe-eval'" : "'wasm-unsafe-eval'", p.blob && "blob:", p.scripts, fingerprints(html)),
    p.loose ? "style-src 'self' 'unsafe-inline' https:" : own("style-src", "'unsafe-inline'", p.styles),
    p.loose ? "font-src 'self' data: https:" : own("font-src", "data:", p.fonts),
    own("img-src", "data: blob: https:", p.pictures), own("media-src", "data: blob: https:"),
    own("connect-src", "data: blob: {view} {socket}", p.connect), own("worker-src", "blob:"),
    own("frame-src", "blob: data: https://www.youtube-nocookie.com {view}", p.frames, p.named && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(process.env.SITE_NAME || "") && "https://" + process.env.SITE_NAME), "object-src 'none'", own("base-uri", p.bases), own("form-action"), p.anywhere ? "frame-ancestors *" : "frame-ancestors 'self'",
  ].join("; ");
}
// evals: the first Scramjet builds a function from text when it starts; only a visitor who picked it gets that (js/engine.js).
export const fill = (text, view, host, evals) => (evals ? text.replace("'wasm-unsafe-eval'", "'unsafe-eval'") : text).replaceAll("{view}", view || "").replaceAll("{socket}", host ? `ws://${host} wss://${host} wss:` : "wss:").replace(/ {2,}/g, " ").replace(/ ;/g, ";");
