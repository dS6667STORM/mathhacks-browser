// What the single file (lib/single.src.js) runs once it has found this server: the site's own pages are fetched and built in
// that document. Pages, games and websites keep coming from this server.
(async () => {
  "use strict";
  const at = window.MH_AT, X = "http://www.w3.org/1999/xhtml", PAGES = /^\/(?:$|index\.html$|play\/(?:index\.html)?$|ai\/(?:index\.html)?$|music\.html$)/;
  const H = document.implementation.createHTMLDocument(""), E = Element.prototype, own = Object.getOwnPropertyDescriptor(E, "innerHTML"), make = (n) => Document.prototype.createElementNS.call(document, X, n);
  const root = document.documentElement, head = document.head, body = document.body;
  /* ---------- an SVG file is strict XML; the pages expect the ordinary web, which an HTML file is anyway ---------- */
  if (document.contentType !== "text/html") {
    Document.prototype.createElement = function (n) { return this.createElementNS(X, String(n).toLowerCase()); };
    const parse = (name, html) => { const c = H.createElement(name); own.set.call(c, html); return c.localName === "template" ? c.content : c; }, web = (e) => e.namespaceURI === X;
    Object.defineProperty(E, "innerHTML", { configurable: true, get() { const c = H.createElement(web(this) ? this.localName : "div"); for (const k of (this.localName === "template" && this.content ? this.content : this).childNodes) c.append(H.importNode(k, true)); return own.get.call(c); }, set(v) { if (!web(this)) return own.set.call(this, v); (this.localName === "template" && this.content ? this.content : this).replaceChildren(...parse(this.localName, v === null ? "" : String(v)).childNodes); } });
    E.insertAdjacentHTML = function (where, html) { const k = [...parse(/^(before|after)(begin|end)$/i.test(where) && /(beforebegin|afterend)/i.test(where) ? this.parentNode?.localName || "div" : this.localName, html).childNodes]; ({ beforebegin: () => this.before(...k), afterbegin: () => this.prepend(...k), beforeend: () => this.append(...k), afterend: () => this.after(...k) })[where.toLowerCase()](); };
    for (const [o, n] of [[E, "tagName"], [Node.prototype, "nodeName"]]) { const d = Object.getOwnPropertyDescriptor(o, n); Object.defineProperty(o, n, { configurable: true, get() { const v = d.get.call(this); return this.nodeType === 1 && web(this) ? v.toUpperCase() : v; } }); }
  }
  /* ---------- moving between pages: the page's address is kept behind the # ---------- */
  const go = (to) => { let u; try { u = new URL(to, document.baseURI); } catch { return; } if (u.origin === at && PAGES.test(u.pathname)) { const want = "#" + u.pathname + u.search + u.hash; if (location.hash === want) location.reload(); else location.hash = want; } else location.assign(u.href); };
  const real = window.location, MH = { at, host: new URL(at).host, hostname: new URL(at).hostname, go: { get href() { return document.baseURI; }, set href(v) { go(v); } } }; window.MH_FILE = MH;
  const want = /^#(\/[^#]*)(#.*)?$/.exec(real.hash) || [], page = new URL(want[1] || "/", at); addEventListener("hashchange", () => { if (/^#?(\/|$)/.test(real.hash)) real.reload(); }); MH.page = page; MH.hash = want[2] || "";
  const state = (n) => { const f = History.prototype[n]; History.prototype[n] = function (s, t, u) { try { return f.call(this, s, t); } catch {} }; }; state("pushState"); state("replaceState");
  document.addEventListener("click", (e) => { const a = e.target.closest?.("a[href]"); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || a.target === "_blank" || a.hasAttribute("download")) return; e.preventDefault(); go(a.href); });
  // The site shows its own apps in frames on its home page. Here they open as the page itself.
  const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src"); Object.defineProperty(HTMLIFrameElement.prototype, "src", { configurable: true, get: src.get, set(v) { let u = null; try { u = new URL(v, document.baseURI); } catch {} if (u?.origin === at && !/^\/(?:p|__pd|eng|gh|games|library|film\.html|api)(?:\/|$)/.test(u.pathname)) return go(u.pathname.replace(/^\/play\/$/, "/play/") + (u.pathname.startsWith("/play/") ? "" : u.search)); src.set.call(this, v); } });
  try { document.cookie = "__pd_view=" + encodeURIComponent(at) + ";path=/;samesite=lax"; } catch {}
  try { localStorage.setItem("mh.moved", "1"); } catch {}
  // Going to another page of this file isn't leaving (js/engine.js would open it as a website).
  window.navigation?.addEventListener("navigate", (e) => { const u = e.destination.url.split("#")[0]; if (u === real.href.split("#")[0]) e.stopImmediatePropagation(); });
  // A website says it is ready to the address it came from, which this file isn't on. Its frame having loaded says the same.
  let n = 0; document.addEventListener("load", (e) => { const f = e.target; if (f?.localName !== "iframe") return; const m = new RegExp("/p/(https?)/(.+)$").exec(f.src || ""); if (!m || !f.src.startsWith(at)) return; const url = m[1] + "://" + m[2]; window.dispatchEvent(new MessageEvent("message", { data: { __pd: "ready", doc: "file" + ++n, url, title: new URL(url).hostname.replace(/^www\./, "") }, origin: at, source: f.contentWindow })); }, true);
  /* ---------- build the page ---------- */
  const text = async (u) => { const r = await fetch(u, { credentials: "omit" }); if (!r.ok) throw new Error(u + " " + r.status); return r.text(); };
  const ours = (js) => js.replace(/(?<![\w$.])(?:window\.)?location\.(origin|host|hostname|protocol|search|hash|pathname)\b(?!\s*=[^=])/g, (m, k) => ({ origin: "MH_FILE.at", host: "MH_FILE.host", hostname: "MH_FILE.hostname", protocol: "'https:'", search: "MH_FILE.page.search", hash: "MH_FILE.hash", pathname: "MH_FILE.page.pathname" })[k]).replace(/(?<![\w$.])(?:window\.)?location\.href\b/g, "MH_FILE.go.href").replace(/(?<![\w$.])document\.cookie(?=\)\?\.\[1\])/g, "('__pd_view='+encodeURIComponent(MH_FILE.at))");
  try {
    const d = new DOMParser().parseFromString(await text(page), "text/html"), list = [...d.querySelectorAll("script")].filter((x) => !x.type || /javascript/.test(x.type)).map((x) => (x.src || x.getAttribute("src") ? text(new URL(x.getAttribute("src"), page)) : Promise.resolve(x.textContent))); list.forEach((x) => x.catch(() => {})); d.querySelectorAll("script,base").forEach((x) => x.remove());
    // The front page keeps an empty frame for each of its apps. Here those open as the page itself, so there is no frame at all.
    const slots = page.pathname === "/" ? [...d.querySelectorAll("iframe:not([src])")].map((f) => { const s = d.createElement("div"); for (const a of f.attributes) s.setAttribute(a.name, a.value); f.replaceWith(s); return s.id; }).filter(Boolean) : [];
    for (const e of [root, body]) for (const a of [...e.attributes]) e.removeAttribute(a.name); for (const a of d.documentElement.attributes) root.setAttribute(a.name, a.value); for (const a of d.body.attributes) body.setAttribute(a.name, a.value);
    const base = make("base"); base.href = new URL(".", page).href; const keep = [...d.head.childNodes].map((x) => document.importNode(x, true)); for (const x of keep) if (x.localName === "link") { const h = x.getAttribute("href"); if (h) x.setAttribute("href", new URL(h, page).href); } head.replaceChildren(base, ...keep);
    await Promise.all(keep.filter((x) => x.localName === "link" && x.getAttribute("rel") === "stylesheet").map((x) => new Promise((ok) => { x.onload = x.onerror = ok; setTimeout(ok, 6000); }))); body.replaceChildren(...[...d.body.childNodes].map((x) => document.importNode(x, true))); for (const id of slots) Object.defineProperty(document.getElementById(id), "src", { configurable: true, get: () => "", set: (v) => { const u = new URL(v, document.baseURI); go(u.pathname + (u.pathname.startsWith("/play/") ? "" : u.search)); } });
    for (const x of list) { const js = await x.catch((e) => (console.warn("single file:", e.message), "")); const s = make("script"); s.textContent = ours(js); body.append(s); }
    // The front page hands a game to the games page and a question to the AI page. Here those are pages of their own, so it goes along.
    const frame = window.inFrame; if (typeof frame === "function") window.inFrame = (name, tell) => (tell && name === "games" ? tell({ open: (h) => go("/play/#" + h) }) : tell && name === "ai" ? tell({ ask: (t) => { try { sessionStorage["mh.ask"] = t; } catch {} go("/ai/"); } }) : frame(name, tell));
    document.dispatchEvent(new Event("DOMContentLoaded", { bubbles: true })); window.dispatchEvent(new Event("load"));
    let ask = ""; try { ask = sessionStorage["mh.ask"] || ""; delete sessionStorage["mh.ask"]; } catch {} if (ask && page.pathname === "/ai/") setTimeout(() => window.AIPage?.ask?.(ask), 400);
  } catch (e) { console.error("single file:", e); body.append(Object.assign(make("p"), { textContent: "This page didn't open. Reload to try again." })); }
})();
