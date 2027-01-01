/* The proxy engines behind one door: Halo (on the server), Scramjet and Ultraviolet (in the browser, over a relay).
   Everything here says what is really going on: "ready" only after the engine answered, and the true reason when it didn't. */
const Engine = (() => {
  const NAMES = { halo: "Halo", sj: "Scramjet", sj2: "Scramjet 2", sj3: "Scramjet 3 (early version)", uv: "Ultraviolet" };
  let kind = localStorage.getItem("mh.engine"); if (!NAMES[kind]) kind = "halo";
  // The first Scramjet needs a freedom the pages don't have otherwise (lib/shield.js). It is asked for with a cookie, only while it is in use.
  const sjCookie = (on) => { document.cookie = "__mh_sj=" + (on ? 1 : "") + "; path=/; samesite=lax; max-age=" + (on ? 31536000 : 0); }, hasSj = /(?:^|; )__mh_sj=1/.test(document.cookie); if (kind === "sj" && !hasSj) { sjCookie(true); if (window === top) location.reload(); } else if (kind !== "sj" && hasSj) sjCookie(false);
  const picked = kind; let status = "idle", why = "", ready = null, sj = null, ctl = null, info = {}; const watchers = new Set();
  const set = (s, message = "") => { status = s; why = message; for (const f of [...watchers]) try { f(s, { message }); } catch (e) { console.error(e); } };
  const modern = () => kind === "sj2" || kind === "sj3";
  const say = (text, cause) => Object.assign(new Error(text), { cause, plain: true });
  const within = (p, ms, text) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(say(text)), ms); })]).finally(() => clearTimeout(t)); };

  /* ---------- the relay (Scramjet and Ultraviolet only) ---------- */
  const ownRelay = location.origin.replace(/^http/, "ws") + "/wisp/";
  const wispUrl = () => { const u = localStorage.getItem("mh.wisp") || ""; return /^wss?:\/\/[^\s]+$/i.test(u) ? u.replace(/\/?$/, "/") : ownRelay; };
  // Opens a connection and waits for the relay's first word. A browser won't say why a relay turned it down, so the server is asked.
  async function testRelay(url = wispUrl()) {
    const t = performance.now(), ws = new WebSocket(url); ws.binaryType = "arraybuffer";
    try { await within(new Promise((ok, no) => { ws.onmessage = ok; ws.onclose = ws.onerror = () => no(new Error("closed")); }), 8000, "The relay didn't answer in 8 seconds."); return Math.round(performance.now() - t); }
    catch (e) {
      if (e.plain) throw e; let reason = ""; if (url === ownRelay) try { reason = (await (await fetch("/api/wisp", { signal: AbortSignal.timeout(5000) })).json()).reason; } catch {}
      throw say(reason || (navigator.onLine ? "The relay can't be reached. Your network may block WebSocket connections, or its address is wrong." : "You're offline."));
    } finally { try { ws.close(); } catch {} }
  }

  /* ---------- the wall ---------- */
  // Websites have an address of their own (lib/view-wall.js), so no page can reach into this site. "" when there isn't one.
  let VIEW = (() => { const v = kind === "halo" && decodeURIComponent(/(?:^|; )__pd_view=([^;]*)/.exec(document.cookie)?.[1] || ""); return !v ? "" : /^\d+$/.test(v) ? location.protocol + "//" + location.hostname + ":" + v : /^https?:\/\/[\w.:-]+$/.test(v) ? v : ""; })(), near = false;
  // Some networks only let the usual ports through. Then websites share this site's address, and Settings says so.
  async function reachView() {
    if (!VIEW) return; const ask = (u, o) => fetch(u, { cache: "no-store", signal: AbortSignal.timeout(6000), ...o });
    try { await ask(VIEW + "/healthz", { mode: "no-cors" }); return; } catch {}
    try { if (!(await ask("/healthz")).ok) return; await ask("/api/near", { method: "POST" }); VIEW = ""; near = true; } catch {}
  }
  async function noNear() { await fetch("/api/near?on=0", { method: "POST" }).catch(() => {}); location.reload(); }

  /* ---------- starting ---------- */
  const loaded = new Map(), script = (src) => { if (!loaded.has(src)) loaded.set(src, new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { loaded.delete(src); s.remove(); no(say("Part of " + NAMES[kind] + " didn't load. Check your connection and try again.")); }; document.head.append(s); })); return loaded.get(src); };
  async function worker(url, scope) {
    if (!navigator.serviceWorker) throw say(NAMES[kind] + " needs a secure address (https) and a browser that isn't in private mode. Halo works without.");
    const reg = await navigator.serviceWorker.register(url, { scope }), w = reg.installing || reg.waiting;
    if (!reg.active && w) await within(new Promise((ok, no) => w.addEventListener("statechange", () => (w.state === "activated" ? ok() : w.state === "redundant" && no(say(NAMES[kind] + " couldn't start in this browser."))))), 12000, NAMES[kind] + " took too long to start in this browser.");
    return reg;
  }
  async function boot() {
    if (kind === "halo") {
      const ask = async () => { const r = await fetch("/api/engine", { cache: "no-store", signal: AbortSignal.timeout(8000) }); if (r.status === 404) return { missing: true }; if (r.status === 401) throw say("Sign in to this site first, then try again."); if (!r.ok) throw say("The server answered with an error (" + r.status + ")."); return r.json(); };
      const [now] = await Promise.all([ask().catch((e) => { if (e.plain) throw e; return new Promise((ok) => setTimeout(ok, 700)).then(ask); }), reachView()]);
      info = now; if (!now.missing && now.halo !== false) return; kind = "sj"; // a server without Halo (Cloudflare): Scramjet does the work
    }
    await testRelay();
    if (modern()) {
      const n = kind.slice(2), lib = "/eng/pkg/sj" + n, c = "/eng/pkg/sjc" + n; await script(lib + "/scramjet.js"); await script(c + "/controller.api.js");
      const { default: Epoxy } = await import("/eng/pkg/epoxy3/index.mjs"), reg = await worker("/eng/" + kind + "/sw.js", "/eng/" + kind + "/service/");
      ctl = new $scramjetController.Controller({ serviceworker: reg.active, transport: new Epoxy({ wisp: wispUrl() }), config: { prefix: "/eng/" + kind + "/service/", scramjetPath: lib + "/scramjet.js", wasmPath: lib + "/scramjet.wasm", injectPath: c + "/controller.inject.js" } });
      return ctl.wait();
    }
    await script("/eng/baremux/index.js"); await new BareMux.BareMuxConnection("/eng/baremux/worker.js").setTransport("/eng/epoxy/index.mjs", [{ wisp: wispUrl() }]);
    if (kind === "uv") { await script("/eng/uv/dist/uv.bundle.js"); await script("/eng/uv/config.js"); await worker("/eng/uv/sw.js", "/eng/uv/service/"); }
    else { await script("/eng/sj/dist/scramjet.all.js"); const { ScramjetController } = $scramjetLoadController(); sj = new ScramjetController({ prefix: "/eng/sj/service/", files: { wasm: "/eng/sj/dist/scramjet.wasm.wasm", all: "/eng/sj/dist/scramjet.all.js", sync: "/eng/sj/dist/scramjet.sync.js" } }); await sj.init(); await worker("/eng/sj/sw.js", "/eng/sj/service/"); }
  }
  // Starts once, however many ask. After a failure the next call tries again; while disconnected it says so.
  const start = () => {
    if (status === "off") return Promise.reject(say("The proxy is disconnected. Connect it in Settings.")); if (ready) return ready; set("starting");
    const mine = (ready = within(boot(), 30000, NAMES[kind] + " took too long to start.").then(() => { if (ready !== mine) throw say("Stopped."); set("ready"); }, (e) => { if (ready === mine) { ready = null; set("error", e.plain ? e.message : navigator.onLine ? "The server can't be reached. Try again in a moment." : "You're offline."); } if (!e.plain) console.error("[engine]", e); throw e; })); return mine;
  };
  async function stop() { ready = null; ctl = null; sj = null; dropSpare(); set("off"); if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations().catch(() => [])) if (/\/eng\//.test(r.scope)) await r.unregister().catch(() => {}); }
  const restart = () => { ready = null; status = "idle"; return start(); };
  const use = (k) => { if (!NAMES[k]) return; k === "halo" ? localStorage.removeItem("mh.engine") : localStorage.setItem("mh.engine", k); sjCookie(k === "sj"); location.reload(); };
  // Asks now, instead of trusting what was true a minute ago. Gives the time an answer took.
  async function check() { if (status === "off") throw say("Disconnected."); if (kind !== "halo") return testRelay(); const t = performance.now(), r = await fetch((VIEW || "") + "/healthz", { cache: "no-store", signal: AbortSignal.timeout(8000), ...(VIEW ? { mode: "no-cors" } : {}) }).catch(() => { throw say(navigator.onLine ? "Halo isn't answering." : "You're offline."); }); if (r.type !== "opaque" && !r.ok) throw say("Halo answered with an error (" + r.status + ")."); return Math.round(performance.now() - t); }

  // Halo can start on a page before it is opened. It ties that work to this browser with the __pd_sid cookie; without
  // the cookie its page preloading, parallel file fetching and instant Back/Forward are all off.
  const halo = kind === "halo", keepCookie = (k, v) => { document.cookie = k + "=" + v + "; path=/; max-age=31536000; samesite=lax" + (location.protocol === "https:" ? "; secure" : ""); }, rnd = () => crypto.randomUUID?.() || [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (halo && !/(?:^|; )__pd_sid=/.test(document.cookie)) keepCookie("__pd_sid", rnd());
  // Links you point at inside a page start loading too, so the click is quick.
  if (halo && !/(?:^|; )__pd_preload=/.test(document.cookie)) keepCookie("__pd_preload", 1);
  // Ads and trackers are left out by Halo itself, which reads this cookie (Settings, Block ads and trackers).
  const shield = (on) => keepCookie("__pd_shield", on ? 1 : 0), wanted = localStorage.getItem("halo.adblock") !== "false"; if (halo && !new RegExp("(?:^|; )__pd_shield=" + (wanted ? 1 : 0)).test(document.cookie)) shield(wanted);

  /* ---------- what the pages say ---------- */
  const at = () => VIEW || location.origin, states = new WeakMap(), hears = new Set(), frameOf = (w) => [...document.querySelectorAll("iframe")].find((f) => f.contentWindow === w);
  const tell = (el, what, more) => { try { el.contentWindow.postMessage({ __pd: "do", what, ...more }, at()); } catch {} }, spread = (m, el) => { for (const f of [...hears]) try { f(m, el); } catch (e) { console.error(e); } };
  addEventListener("message", (e) => {
    const m = e.data; if (e.origin !== at() || !m || typeof m !== "object" || typeof m.__pd !== "string" || m.__pd === "do") return; const el = frameOf(e.source); if (!el) return;
    if (m.doc && /^https?:\/\//.test(m.url || "")) states.set(el, { url: String(m.url).slice(0, 4000), title: String(m.title || "").slice(0, 300), doc: String(m.doc), back: m.back, forward: m.forward, ready: m.__pd === "ready" || (states.get(el)?.doc === m.doc && states.get(el).ready) });
    // keys and clicks inside a page still work as shortcuts and bring its window to the front
    if (m.__pd === "key") el.dispatchEvent(new KeyboardEvent(m.up ? "keyup" : "keydown", { key: String(m.key), code: String(m.code), altKey: !!m.alt, ctrlKey: !!m.ctrl, metaKey: !!m.meta, shiftKey: !!m.shift, bubbles: true, cancelable: true }));
    if (m.__pd === "down") el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse" }));
    spread(m, el);
  });
  // A page can't send the whole window somewhere else: what it wanted to open there opens as a page instead.
  if (window === top && window.navigation) navigation.addEventListener("navigate", (e) => {
    let u; try { u = new URL(e.destination.url); } catch { return; } if (!e.cancelable || Engine.leaving) return; const p = /^\/p\/(https?)\/(.+)$/.exec(u.origin === at() ? u.pathname + u.search + u.hash : ""); if (!p && (u.origin === location.origin || !VIEW)) return;
    e.preventDefault(); spread({ __pd: "open", url: p ? p[1] + "://" + p[2] : u.href }, document.activeElement);
  });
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
    if (kind !== "halo" || (url && !url.startsWith("https://"))) return;
    const key = what + url, now = Date.now();
    if (now - (told.get(key) || 0) < every) return;
    if (told.size > 200) told.clear();
    told.set(key, now);
    fetch("/__pd/" + what, { method: url ? "POST" : "GET", body: url || undefined, keepalive: true }).catch(() => {});
  }
  const preload = (url) => filmOf(url) || hint("preload", url, 15000);                                             // download the page now
  const preconnect = (url) => { try { hint("preconnect", new URL(url).origin + "/", 9000); } catch {} }; // only open a connection
  const warmSearch = () => hint("warm", "", 20000);
  function proxyUrl(raw) {
    const u = new URL(raw, location.href); if (!/^https?:$/.test(u.protocol)) throw say("Only web pages (http and https) can be opened here.");
    if (kind === "uv") return __uv$config.prefix + __uv$config.encodeUrl(u.href); if (kind === "sj") return sj.encodeUrl(u.href);
    return VIEW + "/p/" + u.protocol.slice(0, -1) + "/" + u.host + u.pathname + u.search + u.hash;
  }
  // The address to show a page at through Halo, whichever engine is chosen for browsing (games always use Halo).
  const haloUrl = (raw) => VIEW + "/p/" + raw.replace("://", "/");
  const createFrame = (element) => { let frame; const plain = () => kind === "halo"; return { element,
    async go(url) { states.delete(element); try { await start(); const to = modern() ? null : proxyUrl(url); if (to) element.src = to; else (frame ||= ctl.createFrame(element)).go(new URL(url, location.href).href); } catch (e) { spread({ __pd: "error", status: 0, title: status === "off" ? "Disconnected" : "This page didn't open", detail: e.plain ? e.message : why || "The engine didn't start.", engine: true }, element); } },
    back() { if (plain()) return tell(element, "back"); try { element.contentWindow.history.back(); } catch {} },
    forward() { if (plain()) return tell(element, "forward"); try { element.contentWindow.history.forward(); } catch {} },
    reload() { if (plain() && states.has(element)) return tell(element, "reload"); try { element.contentWindow.location.reload(); } catch { element.src = element.src; } },
    stop() { if (plain() && states.has(element)) return tell(element, "stop"); try { element.contentWindow.stop(); } catch { element.src = "about:blank"; } },
    get prefix() { return (VIEW || location.origin) + (kind === "halo" ? "/p/" : "/eng/" + kind + "/service/"); } }; };
  function inspect(frame) {
    if (kind === "halo") { const s = states.get(frame.element); if (s || VIEW) return s || { url: null, title: "" }; }
    try {
      const w = frame.element.contentWindow; let url = w.location.href; const enc = url.split("/eng/" + kind + "/service/")[1];
      if (enc && modern()) url = ctl.config.codec.decode(enc.slice(enc.indexOf("/", enc.indexOf("/") + 1) + 1)); else if (enc) url = kind === "uv" ? __uv$config.decodeUrl(enc) : sj.decodeUrl(url);
      url = url.replace(/^[^?#]*?\/p\/(https?)\//, "$1://"); if (!/^https?:/.test(url) || url.startsWith(location.origin)) url = null; return { url, title: w.document.title || "" };
    } catch { return { url: null, title: "" }; }
  }

  // The name of a file that has just begun to download, once; "" when there is none.
  function download() { const m = /(?:^|; )__pd_dl=([^;]*)/.exec(document.cookie); if (!m) return ""; document.cookie = "__pd_dl=; path=/; max-age=0"; try { return decodeURIComponent(m[1]).replace(/[\\/\0-\x1f]/g, " ").trim() || "file"; } catch { return "file"; } }

  /* ---------- a page kept ready ---------- */
  // The page you're pointing at opens out of sight and silent, next to the others, so it's simply there when you click.
  let spare = null; function dropSpare() { if (!spare) return; clearTimeout(spare.t); spare.el.remove(); spare = null; }
  const NOT_READY = /^https?:\/\/[^/]*(?:accounts\.|login\.|signin|auth|bank|paypal|checkout)|[?&](?:logout|signout|delete|unsubscribe)|\/(?:logout|signout|log-out|sign-out|delete|unsubscribe|checkout)\b/i, SMALL = (navigator.deviceMemory || 8) <= 4 || matchMedia("(pointer:coarse)").matches; // never open these before you do
  function warm(url, box, attrs) { if (filmOf(url)) return;
    if (kind !== "halo" || status !== "ready" || SMALL || !/^https?:/.test(url) || NOT_READY.test(url) || spare?.url === url || navigator.connection?.saveData || document.hidden) return; dropSpare();
    const el = document.createElement("iframe"); Object.assign(el, attrs || {}); el.dataset.spare = "1"; el.tabIndex = -1; el.style.cssText = "visibility:hidden;pointer-events:none"; el.src = proxyUrl(url); el.addEventListener("load", () => { if (el.dataset.spare) tell(el, "volume", { v: 0 }); }); box.prepend(el); spare = { url, el, t: setTimeout(dropSpare, 30000) };
  }
  function take(url) { if (spare?.url !== url || !spare.el.isConnected) return null; const { el, t } = spare; clearTimeout(t); spare = null; delete el.dataset.spare; el.style.cssText = ""; el.removeAttribute("tabindex"); tell(el, "volume", { v: 1 }); return el; }

  /* ---------- sites that turn servers away ---------- */
  // Big sites ask robots to prove themselves, and to them a server looks like one. Where the site itself has another way, offer it.
  const videoOf = (u) => { try { const x = new URL(u); if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(x.hostname)) return ""; const v = x.hostname.endsWith("youtu.be") ? x.pathname.slice(1, 12) : x.pathname === "/watch" ? x.searchParams.get("v") : /^\/(?:shorts|live|embed)\/([\w-]{11})/.exec(x.pathname)?.[1]; return /^[\w-]{11}$/.test(v || "") ? v : ""; } catch { return ""; } };
  const embedOf = (id) => "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
  // The address of YouTube's own player for a video, from where it was told to start. Labels don't let their videos play on a bare
  // number address, so there the player comes from this site's name, when it has one (SITE_NAME, film.html).
  const playerOf = (u) => { const id = videoOf(u); if (!id) return ""; let from = 0; try { const q = new URL(u).searchParams, m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(q.get("t") || q.get("start") || ""); if (m) from = (m[1] || 0) * 3600 + (m[2] || 0) * 60 + Number(m[3] || 0); } catch {} const more = from ? "&start=" + from : ""; return /^(\d+\.){3}\d+$/.test(location.hostname) && info.site && info.site !== location.host ? "https://" + info.site + "/film.html?ui=1&v=" + id + more : embedOf(id) + more; };
  // Does this server need that? localStorage mh.youtube: "player" always, "page" never.
  const tube = () => { const w = localStorage.getItem("mh.youtube"); return w === "player" || (w !== "page" && kind === "halo" && !!info.tube); }, filmOf = (u) => { if (!tube()) return ""; const q = /[?&](v=[\w-]{11})(&start=\d+)?$/.exec(playerOf(u).replace(/\/embed\/([\w-]{11})\?.*?(&start=\d+)?$/, "?v=$1$2")); return q ? "/film.html?ui=1&via=1&" + q[1] + (q[2] || "") : ""; };
  // Calls back when the player in el didn't play through this site, so it can come straight from YouTube.
  const filmFails = (el, fn) => { const on = (e) => { if (!el.isConnected && e.source === null) return removeEventListener("message", on); if (e.source !== el.contentWindow || e.origin !== location.origin || e.data?.film !== "straight") return; removeEventListener("message", on); fn(); }; addEventListener("message", on); };
  const nameOf = async (u) => { try { return String((await (await fetch("/p/https/www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + videoOf(u)), { signal: AbortSignal.timeout(9000) })).json()).title || ""); } catch { return ""; } };
  // Looks at the page in el, a few seconds after it opened. ok({ text, button, embed | url }) when there is something to offer.
  function help(url, el, ok) {
    let u; try { u = new URL(url); } catch { return () => {}; }
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith("/sorry/")) { let q = ""; try { q = new URL(u.searchParams.get("continue")).searchParams.get("q") || ""; } catch {} ok({ text: "Google turns this server away. Another search engine does the same job.", button: "Search with DuckDuckGo", url: "https://duckduckgo.com/" + (q ? "?q=" + encodeURIComponent(q) : "") }); return () => {}; }
    const id = videoOf(url), list = !id && /(^|\.)youtube\.com$/.test(u.hostname); if ((!id && !list) || kind !== "halo") return () => {}; const me = "help" + Math.random(), off = () => { un(); times.forEach(clearTimeout); }, un = api.hear((m, f) => { if (f === el && m.__pd === "look" && m.id === me && m.found) { off(); info.tube = true; const q = u.searchParams.get("search_query") || ""; ok(id ? { film: filmOf(url) || playerOf(url) } : { text: "YouTube turns this server away. Find videos with DuckDuckGo: they open in YouTube's own player.", button: "Find videos", url: "https://duckduckgo.com/?iax=videos&ia=videos&q=" + encodeURIComponent(q || "youtube") }); } });
    const times = [3500, 8000, 15000].map((ms) => setTimeout(() => tell(el, "look", { id: me, find: list ? "unusual traffic from your computer" : "unusual traffic from your computer|confirm you.{1,3}re not a (?:ro)?bot|content isn.t available|unable to play|video unavailable|playback error|(?:an error occurred|something went wrong).{0,40}(?:try|refresh)" }), ms)); return off;
  }

  const api = { NAMES, get view() { return VIEW; }, get near() { return near; }, noNear, haloUrl, tell, hear: (f) => { hears.add(f); return () => hears.delete(f); }, state: (el) => states.get(el) || null, testWall, warm, take, dropSpare, start, stop, restart, use, shield, check, testRelay, help, download, embedOf, videoOf, playerOf, filmOf, filmFails, nameOf, preload, preconnect, warmSearch, async setTransport() {}, createFrame, inspect, serveDocument() {}, wispUrl, ownRelay,
    get id() { return kind; }, get picked() { return picked; }, get kind() { return NAMES[kind]; }, get status() { return status; }, get why() { return why; }, get info() { return info; }, onStatus(f) { watchers.add(f); if (status !== "idle") f(status, { message: why }); return () => watchers.delete(f); } };
  return api;
})();
