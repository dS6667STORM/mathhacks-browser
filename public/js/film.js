/* YouTube's player on this site's own name, for Music and the browsers opened on the number address (labels' videos need a name
   to play). ui=1 keeps YouTube's own buttons, start=90 begins there.
   It passes the player's messages on in both directions and does nothing else. */
(() => {
  "use strict"; const q = new URLSearchParams(location.search), id = q.get("v") || "", ui = q.has("ui"), from = Math.round(Number(q.get("start"))) || 0; if (!/^[\w-]{11}$/.test(id) || parent === window) return;
  const f = document.createElement("iframe"); f.title = "YouTube"; f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin"; f.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&autoplay=1&playsinline=1&rel=0${ui ? "" : "&controls=0&iv_load_policy=3"}${from > 0 ? "&start=" + from : ""}&origin=${encodeURIComponent(location.origin)}`; f.allowFullscreen = true;
  addEventListener("message", (e) => { if (e.source === parent && typeof e.data === "string") f.contentWindow?.postMessage(e.data, "https://www.youtube-nocookie.com"); else if (e.source === f.contentWindow) parent.postMessage(e.data, "*"); });
  f.onload = () => f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); document.body.append(f);
})();
