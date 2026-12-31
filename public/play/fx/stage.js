/* The picture behind the games library: a lit room with drifting dust, and the chosen game's art in front of it.
   One picture gives way to the next, and a game opens, in a ripple that starts where you pressed. */
import { Ps5Particles } from "./particles.js";
import { setLightTheme } from "./light.js";
import { Ripple, DEGREE, drawCover, rippleSupported } from "./ripple.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const load = (url) => new Promise((ok) => { const i = new Image(); i.decoding = "async"; i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = () => ok(null); i.src = url; });

/* ---------- the room ---------- */
let room = null, roomOn = false, slow = false, watch = 0;
export function makeRoom(cv, theme = 0) {
  setLightTheme(theme); room = new Ps5Particles(cv, "bottom", { light: true }); if (!room.ok) { room = null; cv.hidden = true; return false; }
  document.addEventListener("visibilitychange", () => (document.hidden ? room?.stop() : roomOn && room?.start())); return true;
}
export function runRoom(on) { // drawn only while it can be seen
  roomOn = on && !slow; if (!room) return; if (!roomOn || document.hidden) return room.stop(); if (room.raf) return; room.start();
  if (calm.matches) return void setTimeout(() => room?.stop(), 2500); // one still picture
  if (watch) return; let n = 0, from = performance.now(); watch = 1; // too much for this computer? leave a still picture
  const look = (t) => { if (!room?.raf) { watch = 0; return; } if (++n === 40) { n = 0; const per = (t - from) / 40; from = t; if (++watch > 3) { if (per > 42) { slow = true; room.stop(); } return; } } requestAnimationFrame(look); }; requestAnimationFrame(look);
}
export const setTheme = (n) => { setLightTheme(n); if (room && !room.raf && !document.hidden && roomOn) { room.start(); } };

/* ---------- one game's picture, composed for the whole screen ---------- */
const made = new Map();
export async function scene(url, wide) {
  const W = Math.min(1680, Math.round(innerWidth * Math.min(devicePixelRatio || 1, 1.5))), H = Math.round(W * innerHeight / Math.max(1, innerWidth)), key = `${url}|${W}x${H}`; if (made.has(key)) return made.get(key);
  const img = await load(url); if (!img) return null; const c = canvas(W, H), x = c.getContext("2d"), dot = canvas(48, 27), d = dot.getContext("2d", { willReadFrequently: true }); drawCover(d, img, { x: 0, y: 0, w: 48, h: 27 });
  let tint = [40, 52, 80]; try { const p = d.getImageData(0, 0, 48, 27).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < p.length; i += 4) { const k = 1 + (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2])) / 24; r += p[i] * k; g += p[i + 1] * k; b += p[i + 2] * k; n += k; } tint = [r / n, g / n, b / n].map(Math.round); } catch {}
  x.imageSmoothingQuality = "high"; x.filter = `blur(${Math.round(W / 34)}px) saturate(1.45) brightness(.8)`; const o = W * .09; x.drawImage(dot, -o, -o, W + 2 * o, H + 2 * o); x.filter = "none";
  if (wide) { const l = canvas(W, H), y = l.getContext("2d"); y.imageSmoothingQuality = "high"; drawCover(y, img, { x: 0, y: 0, w: W, h: H }, .5, .35); x.drawImage(l, 0, 0); }
  else { // no wide picture: the game's colours as light, where its box stands (play.js, boxed)
    const spot = (cx, cy, r, a) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(${tint.map((v) => Math.min(255, v * 1.5 + 30)).join(",")},${a})`); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, W, H); }; x.fillStyle = "rgba(5,6,11,.42)"; x.fillRect(0, 0, W, H); spot(W * .78, H * .4, H * .7, .5); spot(W * .78, H * .98, H * .5, .3);
  }
  c.tint = tint; made.set(key, c); if (made.size > 14) made.delete(made.keys().next().value); return c;
}

/* ---------- art behind the home screen ---------- */
let art = null, rip = null, shown = null, turn = 0, plain = false;
export function makeArt(cv) { art = cv; if (rippleSupported() && !calm.matches) try { rip = new Ripple(cv); } catch { rip = null; } if (!rip?.ok) { rip = null; plain = true; } }
function fitArt() { const w = Math.round(innerWidth * Math.min(devicePixelRatio || 1, 1.5)), h = Math.round(innerHeight * Math.min(devicePixelRatio || 1, 1.5)); if (art.width !== w || art.height !== h) { art.width = w; art.height = h; } }
export async function show(url, wide, from = [.2, .25]) {
  const mine = ++turn, next = url ? await scene(url, wide) : null; if (mine !== turn || !art) return; art.classList.toggle("in", !!next); document.body.style.setProperty("--tint", (next?.tint || [38, 50, 78]).join(" ")); if (!next) { shown = null; return; }
  fitArt(); if (plain) { const x = art.getContext("2d"); x.drawImage(next, 0, 0, art.width, art.height); shown = next; return; }
  const old = shown; shown = next; rip.set(0, old || next); rip.set(1, next); if (!old || old === next) return rip.draw(1); await rip.play({ origin: from, degree: DEGREE.subtle, kind: "image" });
}
addEventListener("resize", () => { clearTimeout(fitArt.t); fitArt.t = setTimeout(() => { if (!shown || !art) return; const again = show.last; again?.(); }, 180); });

/* ---------- opening a game ---------- */
// Fills `cv` with the game's picture from `from` outwards, then keeps moving in slowly until end() is called.
export async function launch(cv, url, wide, from) {
  const pic = url ? await Promise.race([scene(url, wide), new Promise((r) => setTimeout(r, 500, null))]) : null; if (!cv.isConnected) return null;
  if (!rippleSupported() || calm.matches || !pic) { if (pic) { cv.width = pic.width; cv.height = pic.height; cv.getContext("2d").drawImage(pic, 0, 0); } return { over: Promise.resolve(), end() {} }; }
  let r; try { r = new Ripple(cv); } catch { return null; } if (!r.ok) return null; r.set(0, null); r.set(1, pic); const over = r.play({ origin: from, degree: DEGREE.strong, kind: "game", splash: true }); return { over, end() { r.destroy(); } };
}
