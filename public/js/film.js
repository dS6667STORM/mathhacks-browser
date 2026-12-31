/* YouTube's player on this site's own name, for Music opened on the number address (labels' videos need a name to play).
   It passes the player's messages on in both directions and does nothing else. */
(() => {
  "use strict"; const id = new URLSearchParams(location.search).get("v") || ""; if (!/^[\w-]{11}$/.test(id) || parent === window) return;
  const f = document.createElement("iframe"); f.title = "YouTube"; f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture"; f.referrerPolicy = "strict-origin-when-cross-origin"; f.src = `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&autoplay=1&playsinline=1&controls=0&rel=0&iv_load_policy=3&origin=${encodeURIComponent(location.origin)}`;
  addEventListener("message", (e) => { if (e.source === parent && typeof e.data === "string") f.contentWindow?.postMessage(e.data, "https://www.youtube-nocookie.com"); else if (e.source === f.contentWindow) parent.postMessage(e.data, "*"); });
  f.onload = () => f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); document.body.append(f);
})();
