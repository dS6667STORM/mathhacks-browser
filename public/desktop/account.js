/* The local account: password, PIN or pattern, and profile picture. Used by the desktop and by Settings.
   Secrets are never stored or sent. Only a salted PBKDF2 hash is kept, in this browser.
   This locks the screen; it does not encrypt files. Someone with full access to this browser could still read or clear them. */
(() => {
  "use strict";
  const KEY = "mh_account", ROUNDS = 310000, enc = new TextEncoder();
  const el = (tag, props = {}, ...kids) => { const { style, aria, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in aria) e.setAttribute("aria-" + k, aria[k]); if (style) e.style.cssText = style; e.append(...kids.filter((k) => k != null && k !== false)); return e; };
  const svg = (html, box = 24) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${html}</svg>`; return t.content.firstChild; };
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const put = (more) => localStorage.setItem(KEY, JSON.stringify({ ...get(), ...more }));

  /* ---------- secrets ---------- */
  const b64 = (u) => btoa(String.fromCharCode(...u)), un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const ready = !!globalThis.crypto?.subtle; // only on https and localhost
  async function derive(secret, salt, iterations) { const k = await crypto.subtle.importKey("raw", enc.encode(secret.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]); return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, k, 256)); }
  async function seal(secret) { const s = crypto.getRandomValues(new Uint8Array(16)); return { s: b64(s), r: ROUNDS, h: b64(await derive(secret, s, ROUNDS)) }; }
  async function same(secret, box) { const a = await derive(secret, un(box.s), box.r), b = un(box.h); let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }
  const waiting = () => Math.max(0, (get().until || 0) - Date.now());
  // Five wrong tries, then a pause that doubles each time (30 s up to 8 min).
  async function check(kind, secret) {
    if (waiting()) return false; const a = get(), box = kind === "password" ? a.pw : a.quick; if (!box) return false;
    if (await same(secret, box)) { put({ fails: 0, until: 0 }); return true; }
    const fails = (get().fails || 0) + 1; put({ fails, until: fails >= 5 && fails % 5 === 0 ? Date.now() + 30000 * 2 ** Math.min(4, fails / 5 - 1) : 0 }); return false;
  }
  const setPassword = async (pw) => put({ pw: await seal(pw), fails: 0, until: 0 });
  async function setOpen(kind, secret) { put(kind === "pin" || kind === "pattern" ? { open: kind, quick: { ...(await seal(secret)), n: secret.length } } : { open: kind, quick: null }); }
  const clear = () => put({ pw: null, quick: null, open: "none", hint: "", fails: 0, until: 0 });
  const COMMON = /^(password\d*|12345678\d*|87654321|qwerty\w*|iloveyou|letmein\w*|abc123\w*|(.)\2+)$/i;
  const problem = { password: (v, name = "") => (v.length < 8 ? "Use at least 8 characters." : COMMON.test(v) ? "That one is too easy to guess." : name && v.toLowerCase() === name.toLowerCase() ? "Don't use your name as the password." : ""), pin: (v) => (!/^\d{4,8}$/.test(v) ? "Use 4 to 8 numbers." : /^(\d)\1+$/.test(v) || "0123456789876543210".includes(v) ? "That PIN is too easy to guess." : ""), pattern: (v) => (v.length < 4 ? "Connect at least 4 dots." : "") };
  function strength(v) { const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/].filter((r) => r.test(v)).length, s = v.length < 8 || COMMON.test(v) ? 0 : Math.min(3, (v.length >= 10) + (v.length >= 14) + (kinds >= 3)); return [s, ["Too weak", "Okay", "Good", "Strong"][s]]; }

  /* ---------- picture ---------- */
  const COLORS = ["#2f7df6", "#1fa67f", "#e0406f", "#7a5cf0", "#ef6c2f", "#5b6779"];
  const PICS = { bolt: '<path d="M13.500 2L5 13.500h5.500L9.500 22 19 9.500h-6z"/>', star: '<path d="M12 2.500l2.900 6.200 6.800.8-5 4.700 1.300 6.700-6-3.300-6 3.300 1.300-6.700-5-4.700 6.800-.8z"/>', moon: '<path d="M20.500 14.500A9 9 0 1 1 9.500 3.500a7.200 7.200 0 0 0 11 11z"/>', leaf: '<path d="M20 3.500C9 3 4 8 4 14.500c0 1.500.3 2.800.8 4L3.500 21l1.400.8 1.500-2.300C13.500 22 21.500 17 20 3.500zM7.500 17.500C9 13 12 10 16 8c-3 3-5.500 6-7 10z" fill-rule="evenodd"/>', heart: '<path d="M12 20.500C5 15.500 2.500 12 2.500 8.500A4.800 4.800 0 0 1 12 6.500a4.800 4.800 0 0 1 9.500 2c0 3.500-2.500 7-9.500 12z"/>', rocket: '<path d="M14 3c3-1.200 5.500-1.200 7-1 .2 1.500.2 4-1 7-1.200 2.600-3.500 5-6 6.700L13 20l-3-2.500L6.500 14 4 11l4.300-1C10 7 11.500 4.200 14 3zm1.500 4a1.900 1.900 0 1 0 0 3.800 1.900 1.900 0 0 0 0-3.800zM6 16.500l1.500 1.500C6.500 20 4.500 21 2.500 21.500 3 19.500 4 17.500 6 16.500z" fill-rule="evenodd"/>', pad: '<path d="M7 6.500h10c3.500 0 5.500 5 5.500 9 0 3-2.800 3.500-4.300 1.500L16.500 15h-9l-1.700 2c-1.500 2-4.300 1.500-4.300-1.500 0-4 2-9 5.500-9zM8 8.500V10H6.500v1.500H8V13h1.500v-1.500H11V10H9.500V8.500zm8.800.3a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z" fill-rule="evenodd"/>' };
  function avatar(name, look = get()) { const c = COLORS.includes(look.color) ? look.color : COLORS[0], a = el("span", { className: "avatar", style: "--c:" + c }); if (/^data:image\/(jpeg|png|webp);/.test(look.photo || "")) a.append(el("img", { src: look.photo, alt: "", draggable: false })); else if (PICS[look.icon]) a.append(svg(PICS[look.icon])); else a.append(el("b", { textContent: ([...(name || "").trim()][0] || "?").toUpperCase() })); return a; }
  const square = (src, w, h) => { const c = document.createElement("canvas"), s = Math.min(w, h); c.width = c.height = 256; c.getContext("2d").drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 256, 256); return c.toDataURL("image/jpeg", .85); };
  const pickPhoto = () => new Promise((done) => { const i = el("input", { type: "file", accept: "image/*" }); i.oncancel = () => done(null); i.onchange = async () => { try { done(await adjust(await createImageBitmap(i.files[0], { imageOrientation: "from-image" }))); } catch { done(null); } }; i.click(); });
  // Move the picture under the circle and zoom in on it. Drag, use the slider or the wheel, or the arrow keys.
  function adjust(pic) {
    return new Promise((done) => {
      const S = 280, R = 118, c = el("canvas", { width: S * 2, height: S * 2, tabIndex: 0, aria: { label: "Your picture. Drag it, or use the arrow keys." } }), g = c.getContext("2d"), base = R * 2 / Math.min(pic.width, pic.height), zoom = el("input", { type: "range", min: 1, max: 4, step: .01, value: 1, aria: { label: "Zoom" } }), tell = el("small"); let x = 0, y = 0, from = null;
      const draw = () => { const k = base * zoom.value, mx = Math.max(0, pic.width * k / 2 - R), my = Math.max(0, pic.height * k / 2 - R); x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); const put = () => g.drawImage(pic, S / 2 + x - pic.width * k / 2, S / 2 + y - pic.height * k / 2, pic.width * k, pic.height * k); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, S, S); g.globalAlpha = .28; put(); g.globalAlpha = 1; g.save(); g.beginPath(); g.arc(S / 2, S / 2, R, 0, 7); g.clip(); put(); g.restore(); g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 1.5; g.beginPath(); g.arc(S / 2, S / 2, R, 0, 7); g.stroke(); zoom.style.setProperty("--v", (zoom.value - 1) / 3 * 100 + "%"); tell.textContent = (+zoom.value).toFixed(1) + "x"; };
      const end = (r) => { d.close(); d.remove(); pic.close?.(); done(r); }, save = () => { const o = document.createElement("canvas"), k = base * zoom.value, q = 256 / (R * 2); o.width = o.height = 256; o.getContext("2d").drawImage(pic, 128 + (x - pic.width * k / 2) * q, 128 + (y - pic.height * k / 2) * q, pic.width * k * q, pic.height * k * q); end(o.toDataURL("image/jpeg", .88)); };
      const d = el("dialog", { className: "adjust" }, el("form", { method: "dialog", onsubmit: (e) => { e.preventDefault(); save(); } }, el("h2", { textContent: "Adjust photo" }), c, el("div", { className: "zoom" }, zoom, tell), el("footer", {}, el("button", { type: "button", className: "soft", textContent: "Cancel", onclick: () => end(null) }), el("button", { type: "submit", className: "cream", textContent: "Apply" }))));
      zoom.oninput = draw; c.onpointerdown = (e) => { from = [e.clientX - x, e.clientY - y]; c.setPointerCapture(e.pointerId); }; c.onpointermove = (e) => { if (from) { x = e.clientX - from[0]; y = e.clientY - from[1]; draw(); } }; c.onpointerup = c.onpointercancel = () => { from = null; }; c.onwheel = (e) => { e.preventDefault(); zoom.value = +zoom.value - e.deltaY / 500; draw(); }; c.onkeydown = (e) => { const m = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key]; if (m) { e.preventDefault(); x += m[0]; y += m[1]; draw(); } }; d.oncancel = (e) => { e.preventDefault(); end(null); }; document.body.append(d); d.showModal(); draw();
    });
  }
  // Uses the camera only while its window is open. The picture stays in this browser.
  function takePhoto() {
    return new Promise((done) => {
      let stream = null; const v = el("video", { muted: true, playsInline: true, autoplay: true }), msg = el("p", { textContent: "Your browser will ask to use the camera." }), snap = el("button", { type: "button", className: "go", textContent: "Take photo", disabled: true }), d = el("dialog", { className: "dialog camera" }, el("form", { method: "dialog", onsubmit: (e) => e.preventDefault() }, el("h2", { textContent: "Take a photo" }), v, msg, el("footer", {}, snap, el("button", { type: "button", textContent: "Cancel", onclick: () => end(null) }))));
      let over = false; const end = (r) => { if (over) return; over = true; stream?.getTracks().forEach((t) => t.stop()); d.close(); d.remove(); done(r); };
      snap.onclick = () => end(square(v, v.videoWidth, v.videoHeight)); d.oncancel = (e) => { e.preventDefault(); end(null); }; document.body.append(d); d.showModal();
      (navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 640 } }) : Promise.reject()).then((s) => { stream = s; if (over) return s.getTracks().forEach((t) => t.stop()); v.srcObject = s; v.onloadeddata = () => { msg.textContent = ""; snap.disabled = false; }; }).catch(() => { msg.textContent = "The camera isn't available. Allow it in your browser, or upload a photo instead."; });
    });
  }
  // Colours, symbols and photo in one block. `look` is edited in place.
  function picker(look, name, changed = () => {}) {
    const box = el("div", { className: "picker" }), pick = (more) => { Object.assign(look, more); draw(); changed(); };
    const draw = () => box.replaceChildren(el("div", { className: "swatches" }, ...COLORS.map((c) => el("button", { type: "button", style: "--c:" + c, aria: { label: "Color " + c, pressed: (look.color || COLORS[0]) === c }, onclick: () => pick({ color: c }) }))),
      el("div", { className: "face" }, avatar(name(), look), el("button", { type: "button", className: "btn", textContent: "Upload photo", onclick: async () => { const p = await pickPhoto(); if (p) pick({ photo: p, icon: "" }); } }), el("button", { type: "button", className: "btn", textContent: "Take photo", onclick: async () => { const p = await takePhoto(); if (p) pick({ photo: p, icon: "" }); } })),
      el("div", { className: "symbols" }, el("button", { type: "button", style: "--c:" + (look.color || COLORS[0]), aria: { label: "First letter", pressed: !look.icon && !look.photo }, onclick: () => pick({ icon: "", photo: "" }) }, el("b", { textContent: ([...name().trim()][0] || "?").toUpperCase() })), ...Object.keys(PICS).map((k) => el("button", { type: "button", style: "--c:" + (look.color || COLORS[0]), aria: { label: k, pressed: look.icon === k && !look.photo }, onclick: () => pick({ icon: k, photo: "" }) }, svg(PICS[k])))));
    draw(); box.redraw = draw; return box;
  }

  /* ---------- inputs ---------- */
  function secret(props = {}) { // a password box with a "show" button
    const i = el("input", { type: "password", autocomplete: "off", spellcheck: false, maxLength: 128, ...props }), b = el("button", { type: "button", className: "eye", title: "Show", aria: { label: "Show what you typed", pressed: false }, onclick: () => { const on = i.type === "password"; i.type = on ? "text" : "password"; b.setAttribute("aria-pressed", on); i.focus(); } }, svg('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>'));
    const box = el("span", { className: "secret" }, i, b); box.input = i; return box;
  }
  // The 3 by 3 pattern. Drag across the dots, or press 1 to 9 and then Enter.
  function pattern(done) {
    const NS = "http://www.w3.org/2000/svg", make = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; }, s = make("svg", { viewBox: "0 0 240 240", class: "pattern", tabindex: 0, role: "application", "aria-label": "Pattern. Drag across the dots, or type 1 to 9 and press Enter." }), line = make("polyline", { points: "" }), at = (i) => [40 + (i % 3) * 80, 40 + Math.floor(i / 3) * 80]; let path = [], on = false;
    s.append(line); const dots = Array.from({ length: 9 }, (_, i) => { const [x, y] = at(i), g = make("g", {}); g.append(make("circle", { cx: x, cy: y, r: 27, class: "ring" }), make("circle", { cx: x, cy: y, r: 8 })); s.append(g); return g; });
    const draw = (p) => { dots.forEach((d, i) => d.classList.toggle("on", path.includes(i))); line.setAttribute("points", [...path.map((i) => at(i).join()), ...(p ? [p.join()] : [])].join(" ")); };
    const add = (i) => { if (path.includes(i)) return; const l = path.at(-1); if (l !== undefined) { const m = (l + i) / 2, [ax, ay] = [l % 3, Math.floor(l / 3)], [bx, by] = [i % 3, Math.floor(i / 3)]; if (Number.isInteger(m) && (ax + bx) % 2 === 0 && (ay + by) % 2 === 0 && !path.includes(m)) path.push(m); } path.push(i); };
    const spot = (e) => { const r = s.getBoundingClientRect(); return [(e.clientX - r.x) / r.width * 240, (e.clientY - r.y) / r.height * 240]; }, touch = (p) => { for (let i = 0; i < 9; i++) { const [x, y] = at(i); if (Math.hypot(p[0] - x, p[1] - y) < 27) add(i); } draw(p); };
    const reset = () => { path = []; on = false; s.classList.remove("bad", "good"); draw(); }, finish = () => { on = false; draw(); if (path.length) done(path.join("")); };
    s.addEventListener("pointerdown", (e) => { e.preventDefault(); reset(); on = true; s.setPointerCapture(e.pointerId); touch(spot(e)); s.focus({ preventScroll: true }); }); s.addEventListener("pointermove", (e) => { if (on) touch(spot(e)); }); s.addEventListener("pointerup", () => { if (on) finish(); }); s.addEventListener("pointercancel", reset);
    s.addEventListener("keydown", (e) => { if (/^[1-9]$/.test(e.key)) { if (!on) { reset(); on = true; } add(e.key - 1); draw(); } else if (e.key === "Enter" && on) { e.preventDefault(); e.stopPropagation(); finish(); } else if (e.key === "Backspace") reset(); });
    s.reset = reset; s.mark = (ok) => { s.classList.remove("bad", "good"); s.classList.add(ok ? "good" : "bad"); }; return s;
  }

  window.ACC = { ready, get, put, check, waiting, setPassword, setOpen, clear, problem, strength, avatar, picker, secret, pattern, el, pickPhoto, locked: () => { const a = get(); return !!(a.pw || a.quick) && a.open !== "none"; } };
})();
