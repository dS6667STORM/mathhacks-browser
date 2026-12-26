/* Black screen? Cycle through other ways of loading the current game. */
(() => {
  const full = document.querySelector("#pFull"); if (!full) return;
  const b = document.createElement("button");
  b.className = full.className; b.type = "button"; b.textContent = "Black screen?";
  full.before(b);
  let last = null, i = -1;
  b.onclick = () => {
    const g = playing; if (!g || !g.url) return;
    const local = g.url.startsWith("/");
    const modes = local ? [["Reload", null]] : [
      ["Server copy", (f) => { f.src = "/api/gameframe?url=" + encodeURIComponent(g.url); }],
      ["Proxy", (f) => Engine.createFrame(f).go(g.url)],
      // Plain-text hosts would show source code if loaded directly.
      ...(needsFetch(g) ? [] : [["Direct", (f) => { f.src = g.url; }]])];
    if (last !== g.id) { last = g.id; i = -1; }
    i = (i + 1) % modes.length;
    if (local) return play(g.id);
    playToken++; hideLoad();
    modes[i][1](freshPlayerFrame());
    toast("Trying: " + modes[i][0]);
  };
})();

/* Ads run in a sandbox WITHOUT allow-same-origin, so they cannot read this site's storage,
   cookies or proxied logins. Never add allow-same-origin here. */
(() => {
  const tag = (src) => '<script data-cfasync="false" src="' + src + '"><\/script>';
  const box = document.createElement("aside"); box.id = "adSlot";
  box.innerHTML = '<span>Ad</span><a target="_blank" rel="sponsored noopener noreferrer" href="https://araplhn.org/4/af9fd699db1f56afccaed6b2eae22d1b">Sponsored link</a><button type="button" aria-label="Close ad">✕</button>';
  const f = document.createElement("iframe"); f.title = "Advertisement";
  f.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox");
  f.srcdoc = '<!doctype html><body style="margin:0">' + tag("https://abscloud.org/1/364051b6bba7eff73827439900e45d63") + tag("https://bauval.org/14/62159afbf9282bf60da464c3f7c46d6b");
  box.append(f); box.querySelector("button").onclick = () => box.remove();
  document.body.append(box);
})();

/* MathTube link. Videos play straight from YouTube, not through the server. */
(() => {
  const games = [...document.querySelectorAll("button, a")].find((e) => e.textContent.trim().endsWith("Games"));
  if (!games) return;
  const a = document.createElement("a"); a.href = "/mathtube/"; a.target = "_blank"; a.rel = "noopener";
  a.textContent = "▶ MathTube"; a.className = games.className;
  games.after(a);
})();
