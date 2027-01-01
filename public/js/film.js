/* YouTube's player on this site's own name, for Music and the browsers opened on the number address (labels' videos need a name
   to play). ui=1 keeps YouTube's own buttons, start=90 begins there.
   It passes the player's messages on in both directions. via=1 loads the player through this site's engine; when YouTube doesn't
   play there, the page around this one is told and opens it straight from YouTube. */
(() => {
  "use strict"; const q = new URLSearchParams(location.search), id = q.get("v") || "", ui = q.has("ui"), from = Math.round(Number(q.get("start"))) || 0; if (!/^[\w-]{11}$/.test(id) || parent === window) return;
  if (q.has("via")) {
    const v = document.createElement("iframe"); v.title = "YouTube"; v.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; v.allowFullscreen = true; v.referrerPolicy = "strict-origin-when-cross-origin"; v.src = `/p/https/www.youtube.com/embed/${id}?autoplay=1&playsinline=1&rel=0${from > 0 ? "&start=" + from : ""}`; let over = false;
    const no = () => { if (!over) { over = true; parent.postMessage({ film: "straight" }, location.origin); } };
    addEventListener("message", (e) => { const m = e.data; if (e.source !== v.contentWindow || !m || typeof m !== "object") return; if (m.__pd === "error" || (m.__pd === "look" && m.id === "film" && m.found)) no(); else if (m.__pd === "open" || m.__pd === "key") parent.postMessage(m, location.origin); });
    for (const t of [4000, 7000, 11000, 16000, 24000]) setTimeout(() => over || v.contentWindow?.postMessage({ __pd: "do", what: "look", id: "film", find: "error 15\\d|confirm you.{1,3}re not a (?:ro)?bot|unusual traffic from your computer|player configuration error|(?:an error occurred|something went wrong).{0,60}(?:try|refresh)" }, "*"), t);
    return void document.body.append(v);
  }
  const f = document.createElement("iframe"); f.title = "YouTube"; f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin"; f.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&autoplay=1&playsinline=1&rel=0${ui ? "" : "&controls=0&iv_load_policy=3"}${from > 0 ? "&start=" + from : ""}&origin=${encodeURIComponent(location.origin)}`; f.allowFullscreen = true;
  addEventListener("message", (e) => { if (e.source === parent && typeof e.data === "string") f.contentWindow?.postMessage(e.data, "https://www.youtube-nocookie.com"); else if (e.source === f.contentWindow) parent.postMessage(e.data, "*"); });
  f.onload = () => f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); document.body.append(f);
})();
