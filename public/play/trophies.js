/* Trophies: earned by playing, kept in this browser. play.js calls check() and shows what is new. */
(() => {
  "use strict";
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem("halo." + k)) ?? d; } catch { return d; } }, set = (k, v) => { try { localStorage.setItem("halo." + k, JSON.stringify(v)); } catch {} };
  // [id, name, how, tier, (stats) => [how far, how far to go], unit]
  const LIST = [
    ["first", "Press start", "Play your first game", "bronze", (s) => [s.games, 1]], ["five", "Warming up", "Play 5 different games", "bronze", (s) => [s.games, 5]], ["explorer", "Explorer", "Play 25 different games", "silver", (s) => [s.games, 25]], ["all100", "Seen it all", "Play 100 different games", "gold", (s) => [s.games, 100]],
    ["hour", "Just one more", "Play one game for an hour", "silver", (s) => [Math.floor(s.best / 60), 60], "min"], ["devoted", "Devoted", "Play one game for 10 hours", "gold", (s) => [Math.floor(s.best / 3600), 10], "h"], ["total", "Well played", "Play for 24 hours in all", "gold", (s) => [Math.floor(s.total / 3600), 24], "h"],
    ["kinds", "All-rounder", "Play 10 different kinds of game", "gold", (s) => [s.kinds, 10]], ["friend", "Bring a friend", "Play a two-player game", "bronze", (s) => [s.two, 1]], ["retro", "Old school", "Play a retro console game", "bronze", (s) => [s.retro, 1]], ["retro10", "Time traveller", "Play 10 retro console games", "silver", (s) => [s.retro, 10]],
    ["keeper", "Curator", "Keep 10 favorites", "bronze", (s) => [s.favs, 10]], ["lucky", "Feeling lucky", "Play what Surprise me picks", "bronze", (s) => [s.flags.dice || 0, 1]], ["machine", "Machine room", "Start a virtual machine", "bronze", (s) => [s.flags.vm || 0, 1]], ["friend7", "Old friend", "Come back to a game after a week", "silver", (s) => [s.flags.back || 0, 1]],
    ["three", "On a roll", "Play three days in a row", "bronze", (s) => [s.row, 3], "days"], ["week", "Seven days", "Play seven days in a row", "silver", (s) => [s.row, 7], "days"], ["all", "Math Hacks platinum", "Earn every other trophy", "platinum", (s) => [s.earned, 17]],
  ].map(([id, name, how, tier, need, unit = ""]) => ({ id, name, how, tier, need, unit }));
  const WORTH = { bronze: 15, silver: 30, gold: 90, platinum: 300 }, dayOf = (t) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 864e5);
  let byId = new Map();
  function stats() {
    const time = get("time", {}), games = [...new Set(Object.keys(get("recent", {})).map((id) => byId.get(id)).filter(Boolean))], days = get("days", []), had = get("trophies", {}); let row = 0; for (let i = days.length - 1, d = days[i]; i >= 0 && days[i] === d; i--, d--) row++;
    return { games: games.length, best: Math.max(0, ...Object.values(time)), total: Object.values(time).reduce((a, b) => a + b, 0), kinds: new Set(games.map((g) => g.genre).filter(Boolean)).size, two: games.filter((g) => g.two).length, retro: games.filter((g) => g.console).length, favs: get("favs", []).length, flags: get("flags", {}), row, earned: LIST.filter((t) => t.id !== "all" && had[t.id]).length };
  }
  // Gives back what was earned just now.
  function check() { const had = get("trophies", {}), fresh = []; for (let turn = 0; turn < 2; turn++) { const s = stats(); for (const t of LIST) { const [n, of] = t.need(s); if (!had[t.id] && n >= of) { had[t.id] = Date.now(); fresh.push(t); set("trophies", had); } } } return fresh; }
  function all() { const had = get("trophies", {}), s = stats(); return LIST.map((t) => { const [n, of] = t.need(s); return { ...t, at: had[t.id] || 0, n: Math.min(n, of), of }; }); }
  function level() { const had = get("trophies", {}), points = LIST.reduce((n, t) => n + (had[t.id] ? WORTH[t.tier] : 0), 0); let l = 1, need = 30, left = points; while (left >= need) { left -= need; l++; need = Math.min(120, need + 15); } return { level: l, part: left / need, earned: Object.keys(had).length, of: LIST.length, points }; }
  const today = () => { const d = dayOf(Date.now()), l = get("days", []); if (l[l.length - 1] !== d) set("days", [...l, d].slice(-60)); }, flag = (k) => { const f = get("flags", {}); if (!f[k]) { f[k] = 1; set("flags", f); } };
  const METAL = { bronze: ["#ffc79c", "#b0602f"], silver: ["#ffffff", "#8d99ad"], gold: ["#fff0a8", "#cf9310"], platinum: ["#dff8ff", "#8f8bff"] }; let n = 0;
  const cup = (tier) => { const id = "cup" + ++n, [a, b] = METAL[tier]; return `<svg class="cup" viewBox="0 0 48 48" aria-hidden="true"><defs><linearGradient id="${id}" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><g fill="url(#${id})"><path d="M14 6h20v12c0 7-4 12-10 12S14 25 14 18z"/><path d="M21.500 29h5v6h-5zM15 35h18a2 2 0 0 1 2 2v4H13v-4a2 2 0 0 1 2-2z"/></g><path d="M14 10H7.500c0 7 2.500 11 8 12.500M34 10h6.500c0 7-2.500 11-8 12.500" fill="none" stroke="url(#${id})" stroke-width="3" stroke-linecap="round"/><path d="M18.500 10v8c0 3 1 5.500 2.500 7" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.200" stroke-linecap="round"/></svg>`; };
  window.TROPHIES = { use: (map) => { byId = map; }, check, all, level, today, flag, cup };
})();
