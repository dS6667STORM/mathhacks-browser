/* Keeps you reachable on the whole site: a friend's call rings and their messages pop up while Cherry itself isn't showing.
   Starts when this browser has used Cherry, also when that happens later on the same page. */
window.CherryRing = (open) => {
  if (window !== top) try { if (top.CherryRing) return; } catch {} // the page around this one rings already
  const read = (k) => { try { return JSON.parse(localStorage.getItem("halo." + k)); } catch { return null; } };
  let secret = "", es, tries = 0, t = 0, box = null, bell = 0, audio, chan = null, stack = null; const waits = new Set();
  const css = `#cherry-ring,#cherry-pops{position:fixed;z-index:8000;font:500 15px/1.35 Inter,"Segoe UI",system-ui,sans-serif;color:#fff}#cherry-ring{left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);width:min(360px,calc(100vw - 24px));padding:26px 22px 20px;border-radius:22px;background:rgba(36,37,38,.97);box-shadow:0 30px 90px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.08);text-align:center;animation:cr-in .4s cubic-bezier(.16,1,.3,1)}@keyframes cr-in{from{opacity:0;translate:0 -24px}}
#cherry-ring .cr-face,#cherry-pops .cr-face{display:grid;place-items:center;border-radius:50%;font-weight:700;background:linear-gradient(145deg,hsl(var(--h) 92% 66%),hsl(calc(var(--h) + 34) 84% 46%))}#cherry-ring .cr-face{width:84px;height:84px;margin:0 auto 14px;font-size:36px}#cherry-ring b{display:block;font-size:19px}#cherry-ring .cr-keys{display:flex;justify-content:center;gap:56px;margin-top:20px}#cherry-ring button{all:unset;cursor:pointer;display:grid;justify-items:center;gap:7px;font-size:13px;color:#b0b3b8}#cherry-ring button::before{content:"";width:58px;height:58px;border-radius:50%;background:var(--c) var(--i) center/28px no-repeat}#cherry-ring button:hover::before{filter:brightness(1.12)}#cherry-ring button:focus-visible::before,#cherry-pops button:focus-visible{outline:3px solid #fff;outline-offset:2px}
#cherry-pops{right:18px;bottom:max(18px,env(safe-area-inset-bottom));display:grid;gap:10px;width:min(340px,calc(100vw - 24px))}#cherry-pops button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:12px;width:100%;padding:12px 16px 12px 12px;border-radius:18px;background:rgba(36,37,38,.97);box-shadow:0 16px 50px rgba(0,0,0,.5),0 0 0 1px rgba(255,255,255,.08);animation:cr-in .35s cubic-bezier(.16,1,.3,1)}#cherry-pops button:hover{background:#3a3b3c}#cherry-pops .cr-face{flex:none;width:44px;height:44px;font-size:19px}#cherry-pops span:last-child{min-width:0}#cherry-pops :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#cherry-pops small{font-size:14px;color:#b0b3b8}@media(prefers-reduced-motion:reduce){#cherry-ring,#cherry-pops button{animation:none}}`;
  const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const face = (p) => { const f = make("span", { className: "cr-face", textContent: ([...(p.name || "?").trim()][0] || "?").toUpperCase() }); f.style.setProperty("--h", p.hue); return f; };
  const send = (what, body) => fetch("/api/cherry/" + what, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid: secret, ...body }) }).catch(() => {});
  const ding = (notes, vol = .1) => { try { audio ||= new AudioContext(); if (audio.state !== "running") audio.resume(); notes.forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * .15; o.frequency.value = f; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.001, at + .4); o.connect(g).connect(audio.destination); o.start(at); o.stop(at + .42); }); } catch {} };
  const stop = () => { box?.remove(); box = null; clearInterval(bell); };
  // Cherry answers here when the person can see it (or is in a call), so nothing rings twice.
  const isOpen = () => new Promise((ok) => { if (!chan) return ok(false); const end = (v) => { waits.delete(end); ok(v); }; waits.add(end); chan.postMessage("open?"); setTimeout(end, 250, false); });
  const icon = (d, turn) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#fff"><path ${turn ? 'transform="rotate(135 12 12)"' : ""} d="${d}"/></svg>`)}")`, PHONE = "M6.6 10.8a15 15 0 0 0 6.600 6.600l2.200-2.200c.3-.3.7-.4 1-.2 1.100.4 2.300.6 3.600.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.500c.6 0 1 .4 1 1 0 1.200.2 2.400.6 3.600.1.3 0 .7-.2 1z", CAM = "M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM17.500 10.500 22 7v10l-4.500-3.500z";
  async function ring(m) {
    if (box?.dataset.call === m.call || await isOpen()) return; stop();
    const b = (text, color, i, fn) => { const x = make("button", { type: "button", textContent: text, onclick: fn }); x.style.setProperty("--c", color); x.style.setProperty("--i", i); return x; };
    box = make("div", { id: "cherry-ring" }, face(m.from), make("b", { textContent: m.from.name + (m.video ? " wants to video call" : " is calling") }), make("div", { className: "cr-keys" }, b("Decline", "#f02849", icon(PHONE, true), () => { stop(); send("hang", { call: m.call }); }), b("Answer", "#31a24c", icon(m.video ? CAM : PHONE), () => { stop(); open("answer=" + m.call); })));
    box.setAttribute("role", "alertdialog"); box.setAttribute("aria-label", m.from.name + " is calling"); box.dataset.call = m.call; document.body.append(box); const play = () => ding([784, 988, 1175]); play(); bell = setInterval(play, 2200);
  }
  async function pop(m) {
    if (await isOpen()) return; if (!stack?.isConnected) { stack = make("div", { id: "cherry-pops" }); stack.setAttribute("role", "status"); document.body.append(stack); }
    [...stack.children].find((x) => x.dataset.from === m.from.id)?.remove(); while (stack.childElementCount > 2) stack.firstChild.remove();
    const x = make("button", { type: "button", onclick: () => { x.remove(); open("with=" + m.from.id); } }, face(m.from), make("span", {}, make("b", { textContent: m.from.name }), make("small", { textContent: m.text }))); x.dataset.from = m.from.id; stack.append(x); ding([880, 1175], .06); setTimeout(() => x.remove(), 7000);
  }
  const names = new Map();
  function hear(m) {
    if (m.type === "hello") tries = 0; else if (m.type === "lists") m.friends.forEach((f) => names.set(f.id, f)); else if (m.type === "friend") names.set(m.friend.id, m.friend);
    else if (m.type === "asked") pop({ from: m.from, text: "Wants to be your friend" }); else if (m.type === "said") { const from = names.get(m.with); if (from && m.m.by === m.with && !m.m.call) pop({ from, text: m.m.text || "Sent a GIF" }); }
    else if (m.type === "ring") ring(m); else if ((m.type === "over" || m.type === "elsewhere") && box?.dataset.call === m.call) stop();
  }
  async function connect() {
    clearTimeout(t); es?.close(); const lost = () => { es?.close(); tries++; t = setTimeout(connect, Math.min(15000, 1000 * 2 ** tries)); };
    try { const r = await fetch("/api/acct/ticket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid: secret }), signal: AbortSignal.timeout(10000) }), j = await r.json(); if (!j.ticket) throw 0; es = new EventSource("/api/cherry/stream?ticket=" + j.ticket); } catch { return lost(); }
    es.onerror = lost; es.onmessage = (e) => hear(JSON.parse(e.data));
  }
  function begin() {
    const k = read("chatKey"); if (secret || !read("cherry") || !/^\w{24,64}$/.test(k || "")) return; secret = k; document.head.append(make("style", { textContent: css }));
    try { chan = new BroadcastChannel("cherry"); chan.onmessage = (e) => { if (e.data === "open") for (const w of [...waits]) w(true); }; } catch {}
    const back = () => { if (es?.readyState !== 1) { tries = 0; connect(); } }; addEventListener("online", back); document.addEventListener("visibilitychange", () => document.hidden || back()); addEventListener("pagehide", () => { es?.close(); es = null; }); addEventListener("pageshow", (e) => e.persisted && back()); connect(); // the browser may keep a left page alive: then nobody is there
  }
  begin(); addEventListener("storage", begin); // Cherry opened for the first time in a window on this page
};
