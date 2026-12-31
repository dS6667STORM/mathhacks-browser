/* Switchable proxy engines: Halo (server side), Ultraviolet, Scramjet v1. */
const Engine = (() => {
  const NAMES = { halo: "Halo", uv: "Ultraviolet", sj: "Scramjet v1", sj2: "Scramjet v2", sj3: "Scramjet v3 (alpha)" };
  let kind = localStorage.getItem("mh.engine"); if (!NAMES[kind]) kind = "halo";
  let status = "idle", ready = null, sj = null, ctl = null;
  const modern = () => kind === "sj2" || kind === "sj3";
  const wispUrl = () => location.origin.replace(/^http/, "ws") + "/wisp/";
  const script = (src) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("Could not load " + src)); document.head.append(s); });
  async function worker(url, scope) {
    const reg = await navigator.serviceWorker.register(url, { scope });
    const w = reg.installing || reg.waiting;
    if (!reg.active && w) await new Promise((ok) => w.addEventListener("statechange", () => w.state === "activated" && ok()));
    return reg;
  }
  async function boot() {
    if (kind === "halo") return;
    if (modern()) {
      const n = kind.slice(2), lib = "/eng/pkg/sj" + n, c = "/eng/pkg/sjc" + n;
      await script(lib + "/scramjet.js"); await script(c + "/controller.api.js");
      const { default: Epoxy } = await import("/eng/pkg/epoxy3/index.mjs");
      const reg = await worker("/eng/" + kind + "/sw.js", "/eng/" + kind + "/service/");
      ctl = new $scramjetController.Controller({ serviceworker: reg.active, transport: new Epoxy({ wisp: wispUrl() }),
        config: { prefix: "/eng/" + kind + "/service/", scramjetPath: lib + "/scramjet.js", wasmPath: lib + "/scramjet.wasm", injectPath: c + "/controller.inject.js" } });
      await ctl.wait();
      return;
    }
    await script("/eng/baremux/index.js");
    await new BareMux.BareMuxConnection("/eng/baremux/worker.js").setTransport("/eng/epoxy/index.mjs", [{ wisp: wispUrl() }]);
    if (kind === "uv") {
      await script("/eng/uv/dist/uv.bundle.js"); await script("/eng/uv/config.js");
      await worker("/eng/uv/sw.js", "/eng/uv/service/");
    } else {
      await script("/eng/sj/dist/scramjet.all.js");
      const { ScramjetController } = $scramjetLoadController();
      sj = new ScramjetController({ prefix: "/eng/sj/service/", files: { wasm: "/eng/sj/dist/scramjet.wasm.wasm", all: "/eng/sj/dist/scramjet.all.js", sync: "/eng/sj/dist/scramjet.sync.js" } });
      await sj.init();
      await worker("/eng/sj/sw.js", "/eng/sj/service/");
    }
  }
  // Halo can start on a page before it is opened. It ties that work to this browser with the __pd_sid cookie; without
  // the cookie its page preloading, parallel file fetching and instant Back/Forward are all off.
  const halo = kind === "halo";
  if (halo && !/(?:^|; )__pd_sid=/.test(document.cookie)) document.cookie = "__pd_sid=" + (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now()) + "; path=/; max-age=31536000; samesite=lax";
  // Links you point at inside a page start loading too, so the click is quick.
  if (halo && !/(?:^|; )__pd_preload=/.test(document.cookie)) document.cookie = "__pd_preload=1; path=/; max-age=31536000; samesite=lax";

  /* ---------- the wall ---------- */
  // Websites have an address of their own (lib/view-wall.js), so no page can reach into this site. "" when there isn't one.
  const VIEW = (() => { const v = halo && decodeURIComponent(/(?:^|; )__pd_view=([^;]*)/.exec(document.cookie)?.[1] || ""); return !v ? "" : /^\d+$/.test(v) ? location.protocol + "//" + location.hostname + ":" + v : /^https?:\/\/[\w.:-]+$/.test(v) ? v : ""; })();
  const states = new WeakMap(), hears = new Set(), frameOf = (w) => [...document.querySelectorAll("iframe")].find((f) => f.contentWindow === w);
  const tell = (el, what, more) => { try { el.contentWindow.postMessage({ __pd: "do", what, ...more }, VIEW); } catch {} };
  if (VIEW) addEventListener("message", (e) => {
    const m = e.data; if (e.origin !== VIEW || !m || typeof m !== "object" || typeof m.__pd !== "string" || m.__pd === "do") return; const el = frameOf(e.source); if (!el) return;
    if (m.doc && /^https?:\/\//.test(m.url || "")) states.set(el, { url: String(m.url).slice(0, 4000), title: String(m.title || "").slice(0, 300), doc: String(m.doc), ready: m.__pd === "ready" || (states.get(el)?.doc === m.doc && states.get(el).ready) });
    // keys and clicks inside a page still work as shortcuts and bring its window to the front
    if (m.__pd === "key") el.dispatchEvent(new KeyboardEvent(m.up ? "keyup" : "keydown", { key: String(m.key), code: String(m.code), altKey: !!m.alt, ctrlKey: !!m.ctrl, metaKey: !!m.meta, shiftKey: !!m.shift, bubbles: true, cancelable: true }));
    if (m.__pd === "down") el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    for (const f of hears) f(m, el);
  });
  // A page can't send the whole window somewhere else: what it wanted to open there opens as a page instead.
  if (VIEW && window === top && window.navigation) navigation.addEventListener("navigate", (e) => { let u; try { u = new URL(e.destination.url); } catch { return; } if (!e.cancelable || u.origin === location.origin || Engine.leaving) return; e.preventDefault(); const p = /^\/p\/(https?)\/(.+)$/.exec(u.origin === VIEW ? u.pathname + u.search + u.hash : ""); for (const f of hears) f({ __pd: "open", url: p ? p[1] + "://" + p[2] : u.href }, document.activeElement); });
  // What sites and games had saved here before there was a wall moves over, once. Nothing is deleted.
  const OURS = /^(?:mh|halo|cine_|cinify|livetv_|lm-|guide_theme|figm-|px_|ps5-|ps_purchased|cg\.|ciri_key)/, OUR_DBS = /^(?:mhos|mh-|psport)/;
  async function moveSaves() {
    if (!VIEW || window.top !== window && window.parent.document.querySelector("iframe[data-keeper]")) return; try { if (localStorage.getItem("mh.moved")) return; } catch { return; }
    const items = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!OURS.test(k)) items.push([k, localStorage.getItem(k)]); }
    const names = (await indexedDB.databases?.().catch(() => []) || []).filter((d) => d.name && !OUR_DBS.test(d.name)); if (!items.length && !names.length) return localStorage.setItem("mh.moved", "1");
    const dbs = []; for (const d of names) try { const o = await new Promise((ok, no) => { const r = indexedDB.open(d.name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(); }), stores = []; for (const n of o.objectStoreNames) { const st = o.transaction(n).objectStore(n), rows = await new Promise((ok, no) => { const l = [], c = st.openCursor(); c.onsuccess = () => { const x = c.result; if (!x) return ok(l); l.push([x.primaryKey, x.value]); x.continue(); }; c.onerror = () => no(c.error); }); stores.push({ name: n, keyPath: st.keyPath, auto: st.autoIncrement, rows, indexes: [...st.indexNames].map((i) => { const x = st.index(i); return { name: x.name, keyPath: x.keyPath, unique: x.unique, multi: x.multiEntry }; }) }); } dbs.push({ name: d.name, version: o.version, stores }); o.close(); } catch {}
    keeper((el) => el.contentWindow.postMessage({ keep: "take", items, dbs }, VIEW), (m, done) => { if (m.kept !== undefined) { localStorage.setItem("mh.moved", "1"); done(); } });
  }
  function keeper(go, hear) { // a hidden page on the other side of the wall, for as long as it's needed
    const el = document.createElement("iframe"); el.dataset.keeper = "1"; el.hidden = true; el.src = VIEW + "/__pd/keep.html"; const off = () => { removeEventListener("message", on); clearTimeout(t); el.remove(); }, t = setTimeout(off, 60000);
    const on = (e) => { if (e.origin !== VIEW || e.source !== el.contentWindow || !e.data) return; if (e.data.keeper) go(el); else hear(e.data, off); }; addEventListener("message", on); document.body.append(el);
  }
  // Can a page on the other side reach this one? Gives the list of things it could read (empty is right), or null without a wall.
  const testWall = () => new Promise((ok) => { if (!VIEW) return ok(null); setTimeout(ok, 6000, null); keeper((el) => el.contentWindow.postMessage({ keep: "test" }, VIEW), (m, done) => { if (m.wall) { done(); ok(m.wall); } }); });
  if (VIEW) (window.requestIdleCallback || setTimeout)(() => moveSaves().catch(() => {}));

  const told = new Map(); // what we already asked for -> when
  function hint(what, url, every) {
    if (!halo || (url && !url.startsWith("https://"))) return;
    const key = what + url, now = Date.now();
    if (now - (told.get(key) || 0) < every) return;
    if (told.size > 200) told.clear();
    told.set(key, now);
    fetch("/__pd/" + what, { method: url ? "POST" : "GET", body: url || undefined, keepalive: true }).catch(() => {});
  }
  const preload = (url) => hint("preload", url, 15000);                                             // download the page now
  const preconnect = (url) => { try { hint("preconnect", new URL(url).origin + "/", 9000); } catch {} }; // only open a connection
  const warmSearch = () => hint("warm", "", 20000);
  const start = () => (ready ||= boot().then(() => { status = "ready"; }, (e) => { ready = null; throw e; }));
  function proxyUrl(raw) {
    const u = new URL(raw, location.href);
    if (!/^https?:$/.test(u.protocol)) throw new Error("Only HTTP and HTTPS pages are supported");
    if (kind === "uv") return __uv$config.prefix + __uv$config.encodeUrl(u.href);
    if (kind === "sj") return sj.encodeUrl(u.href);
    return VIEW + "/p/" + u.protocol.slice(0, -1) + "/" + u.host + u.pathname + u.search + u.hash;
  }
  // The address to show a page at through Halo, whichever engine is chosen for browsing (games always use Halo).
  const haloUrl = (raw) => VIEW + "/p/" + raw.replace("://", "/");
  const createFrame = (element) => { let frame; return { element,
    go(url) { states.delete(element); start().then(() => { if (modern()) (frame ||= ctl.createFrame(element)).go(new URL(url, location.href).href); else element.src = proxyUrl(url); }).catch((e) => { element.srcdoc = "<p style='font:16px system-ui;color:#888'>Engine failed to start. Switch engine and retry.</p>"; console.error(e); }); },
    back() { if (VIEW) return tell(element, "back"); try { element.contentWindow.history.back(); } catch {} },
    forward() { if (VIEW) return tell(element, "forward"); try { element.contentWindow.history.forward(); } catch {} },
    reload() { if (VIEW) return tell(element, "reload"); try { element.contentWindow.location.reload(); } catch { element.src = element.src; } },
    get prefix() { return (VIEW || location.origin) + (kind === "halo" ? "/p/" : "/eng/" + kind + "/service/"); } }; };
  function inspect(frame) {
    if (VIEW) return states.get(frame.element) || { url: null, title: "" };
    try {
      const w = frame.element.contentWindow; let url = w.location.href;
      const enc = url.split("/eng/" + kind + "/service/")[1];
      if (enc && modern()) url = ctl.config.codec.decode(enc.slice(enc.indexOf("/", enc.indexOf("/") + 1) + 1));
      else if (enc) url = kind === "uv" ? __uv$config.decodeUrl(enc) : sj.decodeUrl(url);
      url = url.replace(/^[^?#]*?\/p\/(https?)\//, "$1://");
      // Halo pages hide their /p/ address; ask the page for the real one, and never report our own origin.
      const real = w.__pdRealUrl; const told = typeof real === "function" ? real() : real;
      if (/^https?:/.test(told || "")) url = String(told);
      if (url.startsWith(location.origin)) url = null;
      return { url, title: w.document.title || "" };
    } catch { return { url: null, title: "" }; }
  }
  /* ---------- a page kept ready ---------- */
  // The page you're pointing at opens out of sight and silent, next to the others, so it's simply there when you click.
  let spare = null; const dropSpare = () => { if (!spare) return; clearTimeout(spare.t); spare.el.remove(); spare = null; };
  const NOT_READY = /^https?:\/\/[^/]*(?:accounts\.|login\.|signin|auth|bank|paypal|checkout)|[?&](?:logout|signout|delete|unsubscribe)|\/(?:logout|signout|log-out|sign-out|delete|unsubscribe|checkout)\b/i; // never open these before you do
  function warm(url, box, attrs) {
    if (!halo || !VIEW || !/^https?:/.test(url) || NOT_READY.test(url) || spare?.url === url || navigator.connection?.saveData || document.hidden) return; dropSpare();
    const el = document.createElement("iframe"); Object.assign(el, attrs || {}); el.dataset.spare = "1"; el.tabIndex = -1; el.style.cssText = "visibility:hidden;pointer-events:none"; el.src = proxyUrl(url); el.addEventListener("load", () => { if (el.dataset.spare) tell(el, "volume", { v: 0 }); }); box.prepend(el); spare = { url, el, t: setTimeout(dropSpare, 30000) };
  }
  function take(url) { if (spare?.url !== url || !spare.el.isConnected) return null; const { el, t } = spare; clearTimeout(t); spare = null; delete el.dataset.spare; el.style.cssText = ""; el.removeAttribute("tabindex"); tell(el, "volume", { v: 1 }); return el; }

  addEventListener("DOMContentLoaded", () => {
    const s = document.createElement("select");
    s.setAttribute("aria-label", "Proxy engine");
    s.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:9999;padding:7px 10px;border-radius:8px;background:#111722;color:#e8edf5;border:1px solid #344055;font:13px system-ui";
    for (const [k, n] of Object.entries(NAMES)) s.add(new Option("Engine: " + n, k, false, k === kind));
    s.onchange = () => { localStorage.setItem("mh.engine", s.value); location.reload(); };
    const nav = [...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === "Games")?.parentElement;
    s.style.cssText = "width:100%;margin-top:8px;padding:10px 12px;border-radius:12px;background:#141416;color:#f4f4f5;border:1px solid #2a2a2e;font:600 13px Inter,system-ui";
    (nav || document.body).append(s);
  });
  return { view: VIEW, haloUrl, tell, hear: (f) => { hears.add(f); return () => hears.delete(f); }, state: (el) => states.get(el) || null, testWall, warm, take, dropSpare, start, preload, preconnect, warmSearch, async setTransport() {}, createFrame, inspect, serveDocument() {}, wispUrl, get kind() { return NAMES[kind]; }, get status() { return status; }, onStatus(f) { if (status !== "idle") f(status); } };
})();
