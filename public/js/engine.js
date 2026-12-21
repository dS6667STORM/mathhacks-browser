/* Halo Engine proxy bridge. Halo Engine runs as a separate Node service. */
const Engine = (() => {
  const S = { status: "idle", starting: null };
  const listeners = new Set();
  let runtimeOrigin = "";
  let configLoaded = false;
  function setStatus(status, detail) {
    S.status = status;
    for (const fn of listeners) { try { fn(status, detail); } catch {} }
  }
  const localOrigin = () => {
    if (["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(location.hostname) && location.port !== "8080") {
      return `${location.protocol}//${location.hostname}:8080`;
    }
    return "";
  };
  const validOrigin = (value) => {
    try {
      const u = new URL(value);
      if (!/^https?:$/.test(u.protocol) || (location.protocol === "https:" && u.protocol !== "https:")) return "";
      return u.origin;
    } catch { return ""; }
  };
  const origin = () => {
    const configured = localStorage.getItem("halo.engine") || document.documentElement.dataset.haloEngine;
    return validOrigin(configured) || runtimeOrigin || localOrigin();
  };
  function healthUrl() { return origin() + "/healthz"; }
  async function resolveOrigin() {
    if (origin()) return origin();
    if (configLoaded) return "";
    configLoaded = true;
    try {
      const response = await fetch("/api/proxy-config", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        runtimeOrigin = validOrigin(data.halo_backend_url);
      }
    } catch {}
    return origin();
  }
  async function check() {
    const started = performance.now();
    const backend = await resolveOrigin();
    if (!backend) {
      const error = new Error("Halo backend URL is not configured for this host");
      setStatus("error", error);
      return { ok: false, unconfigured: true, error };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(backend + "/healthz", { method: "GET", mode: "no-cors", cache: "no-store", signal: controller.signal });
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
  function proxyUrl(raw) { const u = new URL(raw, location.href), base = origin(); if (!/^https?:$/.test(u.protocol)) throw new Error("Halo backend supports HTTP and HTTPS pages"); if (!base) throw new Error("Halo backend URL is not configured for this host"); return base + "/p/" + u.protocol.slice(0,-1) + "/" + u.host + u.pathname + u.search + u.hash; }
  async function start() { const result = await check(); if (!result.ok) throw result.error || new Error("Halo backend is offline"); return result; }
  function createFrame(element) { return { element, go(url){ element.src=proxyUrl(url); }, back(){try{element.contentWindow.history.back()}catch{}}, forward(){try{element.contentWindow.history.forward()}catch{}}, reload(){try{element.contentWindow.location.reload()}catch{element.src=element.src}}, get prefix(){return origin()+"/p/";} }; }
  function inspect(frame) { try {const w=frame.element.contentWindow; return {url:w.location.href,title:w.document.title||""};}catch{return {url:null,title:""};} }
  return {start, check, healthUrl, async setTransport(){}, createFrame, inspect, serveDocument(){}, get kind(){return "Halo Engine";}, get status(){return S.status;}, onStatus(f){ listeners.add(f); if(S.status!=="idle")f(S.status); } };
})();
