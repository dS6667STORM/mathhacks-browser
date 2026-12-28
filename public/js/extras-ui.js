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
