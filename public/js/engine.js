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
  const start = () => (ready ||= boot().then(() => { status = "ready"; }, (e) => { ready = null; throw e; }));
  function proxyUrl(raw) {
    const u = new URL(raw, location.href);
    if (!/^https?:$/.test(u.protocol)) throw new Error("Only HTTP and HTTPS pages are supported");
    if (kind === "uv") return __uv$config.prefix + __uv$config.encodeUrl(u.href);
    if (kind === "sj") return sj.encodeUrl(u.href);
    return "/p/" + u.protocol.slice(0, -1) + "/" + u.host + u.pathname + u.search + u.hash;
  }
  const createFrame = (element) => { let frame; return { element,
    go(url) { start().then(() => { if (modern()) (frame ||= ctl.createFrame(element)).go(new URL(url, location.href).href); else element.src = proxyUrl(url); }).catch((e) => { element.srcdoc = "<p style='font:16px system-ui;color:#888'>Engine failed to start. Switch engine and retry.</p>"; console.error(e); }); },
    back() { try { element.contentWindow.history.back(); } catch {} },
    forward() { try { element.contentWindow.history.forward(); } catch {} },
    reload() { try { element.contentWindow.location.reload(); } catch { element.src = element.src; } },
    get prefix() { return location.origin + (kind === "halo" ? "/p/" : "/eng/" + kind + "/service/"); } }; };
  function inspect(frame) {
    try {
      const w = frame.element.contentWindow; let url = w.location.href;
      const enc = url.split("/eng/" + kind + "/service/")[1];
      if (enc && modern()) url = ctl.config.codec.decode(enc.slice(enc.indexOf("/", enc.indexOf("/") + 1) + 1));
      else if (enc) url = kind === "uv" ? __uv$config.decodeUrl(enc) : sj.decodeUrl(url);
      url = url.replace(/^[^?#]*?\/p\/(https?)\//, "$1://");
      return { url, title: w.document.title || "" };
    } catch { return { url: null, title: "" }; }
  }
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
  return { start, async setTransport() {}, createFrame, inspect, serveDocument() {}, wispUrl, get kind() { return NAMES[kind]; }, get status() { return status; }, onStatus(f) { if (status !== "idle") f(status); } };
})();
