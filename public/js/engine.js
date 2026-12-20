/* Halo Engine proxy bridge. Halo Engine runs as a separate Node service. */
const Engine = (() => {
  const S = { status: "idle", starting: null };
  const listeners = new Set();
  function setStatus(status, detail) {
    S.status = status;
    for (const fn of listeners) { try { fn(status, detail); } catch {} }
  }
  const origin = () => {
    const configured = localStorage.getItem("halo.engine") || document.documentElement.dataset.haloEngine;
    if (configured) return configured.replace(/\/$/, "");
    // The Mathhacks UI runs on port 3000 locally; Halo Engine's proxy server
    // runs on 8080. Falling back to the UI origin sends /p/... to Express,
    // which has no proxy route and responds with "Cannot GET /p/...".
    if ((location.hostname === "localhost" || location.hostname === "127.0.0.1") && location.port !== "8080") {
      return `${location.protocol}//${location.hostname}:8080`;
    }
    return location.origin;
  };
  function healthUrl() { return origin() + "/healthz"; }
  async function check() {
    const started = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(healthUrl(), { method: "GET", mode: "no-cors", cache: "no-store", signal: controller.signal });
      if (response.type !== "opaque" && !response.ok) throw new Error("Halo backend returned HTTP " + response.status);
      const result = { ok: true, ms: Math.round(performance.now() - started) };
      setStatus("ready", result);
      return result;
    } catch (error) {
      setStatus("error", error);
      return { ok: false, error };
    } finally {
      clearTimeout(timeout);
    }
  }
  function proxyUrl(raw) { const u = new URL(raw, location.href); if (!/^https?:$/.test(u.protocol)) throw new Error("Halo Engine supports HTTP and HTTPS pages"); return origin() + "/p/" + u.protocol.slice(0,-1) + "/" + u.host + u.pathname + u.search + u.hash; }
  async function start() { const result = await check(); if (!result.ok) throw new Error("Halo backend is offline"); return result; }
  function createFrame(element) { return { element, go(url){ element.src=proxyUrl(url); }, back(){try{element.contentWindow.history.back()}catch{}}, forward(){try{element.contentWindow.history.forward()}catch{}}, reload(){try{element.contentWindow.location.reload()}catch{element.src=element.src}}, get prefix(){return origin()+"/p/";} }; }
  function inspect(frame) { try {const w=frame.element.contentWindow; return {url:w.location.href,title:w.document.title||""};}catch{return {url:null,title:""};} }
  return {start, check, healthUrl, async setTransport(){}, createFrame, inspect, serveDocument(){}, get kind(){return "Halo Engine";}, get status(){return S.status;}, onStatus(f){ listeners.add(f); if(S.status!=="idle")f(S.status); } };
})();
