/* Sounds of the games library, all made here as you use it: no recordings. */
let ctx = null, out = null, wet = null, on = true, level = 1, music = null;
const quiet = () => { try { const p = parent !== window && parent.OS?.prefs; return p ? (p.mute ? 0 : p.vol / 100) : 1; } catch { return 1; } };
function wake() {
  if (!ctx) { try { ctx = new AudioContext(); } catch { return null; } out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
    const n = ctx.sampleRate * 2.6 | 0, room = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); let last = 0; for (let i = 0; i < n; i++) { last += ((Math.random() * 2 - 1) - last) * .38; d[i] = last * Math.pow(1 - i / n, 3.2); } }
    wet = ctx.createConvolver(); wet.buffer = room; const w = ctx.createGain(); w.gain.value = .9; wet.connect(w).connect(out); }
  if (ctx.state === "suspended") ctx.resume(); return ctx.state === "closed" ? null : ctx;
}
// one soft note: frequency (or [from, to]), how loud, how long, start delay
function note(f, vol, len, { at = 0, type = "sine", pan = 0, attack = .004, echo = .35, low = 9000 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(), l = ctx.createBiquadFilter(), e = ctx.createGain(); o.type = type; const [a, b] = Array.isArray(f) ? f : [f, f]; o.frequency.setValueAtTime(a, t); if (b !== a) o.frequency.exponentialRampToValueAtTime(b, t + len * .8);
  l.type = "lowpass"; l.frequency.value = low; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * level * quiet(), t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); p.pan.value = Math.max(-1, Math.min(1, pan)); e.gain.value = echo; o.connect(l).connect(g).connect(p); p.connect(out); p.connect(e).connect(wet); o.start(t); o.stop(t + len + .05);
}
function air(vol, len, from, to, at = 0) { // a breath of filtered noise
  const t = ctx.currentTime + at, n = ctx.sampleRate * len | 0, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = "bandpass"; f.Q.value = .8; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, vol * level * quiet()), t + len * .35); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f).connect(g); g.connect(out); g.connect(wet); s.start(t);
}
const S = {
  move: (pan) => { note([1480, 1180], .035, .07, { pan, echo: .25 }); note(2950, .009, .035, { pan, echo: .1 }); }, bump: () => note([210, 150], .06, .11, { echo: .1, low: 900 }),
  select: () => { note(784, .05, .2, { echo: .5 }); note(1175, .045, .32, { at: .055, echo: .6 }); }, back: () => { note(880, .04, .16, { echo: .45 }); note(587, .045, .28, { at: .055, echo: .5 }); },
  tab: () => { air(.03, .22, 700, 2600); note(988, .035, .2, { echo: .5 }); }, on: () => { note(659, .04, .12); note(988, .045, .24, { at: .07 }); }, off: () => { note(988, .035, .12); note(659, .04, .24, { at: .07 }); },
  star: () => [1047, 1319, 1568, 2093].forEach((f, i) => note(f, .028, .42, { at: i * .055, echo: .7, pan: (i - 1.5) * .3 })), open: () => { air(.035, .4, 500, 2200); note(523, .035, .45, { echo: .7 }); note(784, .035, .5, { at: .07, echo: .7 }); },
  trophy: () => { air(.03, .9, 900, 5200); [784, 988, 1175, 1568].forEach((f, i) => note(f, .05, 1.1, { at: i * .09, echo: .9, pan: (i - 1.5) * .3 })); note(2349, .03, 1.6, { at: .42, echo: 1 }); },
  launch: () => { air(.09, 1.25, 220, 3600); [131, 196, 262, 392].forEach((f, i) => note([f * .985, f], .055, 2.1, { at: i * .05, type: "triangle", attack: .5, echo: .9, low: 2400, pan: (i - 1.5) * .4 })); note(1568, .03, 1.2, { at: .75, attack: .05, echo: 1 }); },
  start: () => { air(.06, 1.6, 300, 2400); [174.6, 261.6, 349.2, 523.3, 659.3].forEach((f, i) => note(f, .05, 3.2, { at: i * .09, type: i < 2 ? "triangle" : "sine", attack: .35, echo: 1, low: 2600, pan: (i - 2) * .3 })); },
};
export const play = (name, ...a) => { if (!on || !wake()) return; try { S[name]?.(...a); } catch {} };
export const setSounds = (v) => { on = v; };

/* Music: slow chords and a few far-off bells, never the same twice. */
const CHORDS = [[130.8, 196, 246.9, 329.6], [110, 164.8, 220, 293.7], [87.3, 174.6, 220, 329.6], [98, 146.8, 246.9, 293.7], [116.5, 174.6, 233.1, 293.7], [103.8, 155.6, 207.7, 311.1]], BELLS = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7];
export function setMusic(v) {
  if (!v) { if (music) { clearTimeout(music.t); music.g.gain.setTargetAtTime(0, ctx.currentTime, .6); const g = music.g; setTimeout(() => g.disconnect(), 4000); music = null; } return; }
  if (music || !wake()) return; const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(.9, ctx.currentTime, 2.5); g.connect(out); g.connect(wet); music = { g, t: 0, n: Math.random() * CHORDS.length | 0 }; const mine = music;
  const bar = () => { if (music !== mine) return; const t = ctx.currentTime, chord = CHORDS[mine.n++ % CHORDS.length], v = quiet();
    chord.forEach((f, i) => { for (const d of [-3, 3]) { const o = ctx.createOscillator(), l = ctx.createBiquadFilter(), a = ctx.createGain(), p = ctx.createStereoPanner(); o.type = i ? "triangle" : "sine"; o.frequency.value = f; o.detune.value = d; l.type = "lowpass"; l.frequency.setValueAtTime(320, t); l.frequency.linearRampToValueAtTime(900, t + 5); l.frequency.linearRampToValueAtTime(320, t + 11); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.016 * v, t + 3.5); a.gain.linearRampToValueAtTime(0, t + 11.5); p.pan.value = d / 6; o.connect(l).connect(a).connect(p).connect(g); o.start(t); o.stop(t + 11.6); } });
    for (let i = 0; i < 3; i++) if (Math.random() < .6) { const at = t + 1 + Math.random() * 7, o = ctx.createOscillator(), a = ctx.createGain(), p = ctx.createStereoPanner(); o.frequency.value = BELLS[Math.random() * BELLS.length | 0]; a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(.011 * v, at + .02); a.gain.exponentialRampToValueAtTime(.0001, at + 3); p.pan.value = Math.random() * 1.4 - .7; o.connect(a).connect(p).connect(g); o.start(at); o.stop(at + 3.1); }
    mine.t = setTimeout(bar, 8600); }; bar();
}
export const ready = () => ctx?.state === "running";
