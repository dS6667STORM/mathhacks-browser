// Famous music for the Music app. Famous artists play nonstop from live stations of their own (lib/stars.js): whole songs, no
// video, and each station says which song is on. Names, covers and charts come from Deezer's public catalog, words from lrclib.net.
// For listeners who turn it on, single songs play in YouTube's own player: their addresses come from Wikidata, and from YouTube's
// search when YOUTUBE_API_KEY is set (then nearly every song has one). What was found once is kept in chat-data/music.json.
//   SITE_NAME   this site's name, without https:// (record labels don't let their videos play on a bare number address)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { STARS } from "./stars.js";
const DZ = process.env.DEEZER_API || "https://api.deezer.com", env = (k) => (process.env[k] || "").trim(), HOUR = 36e5;
const FAMOUS = ["The Weeknd", "Taylor Swift", "Drake", "Billie Eilish", "Kendrick Lamar", "Bad Bunny", "Ariana Grande", "Travis Scott", "SZA", "Bruno Mars", "Eminem", "Olivia Rodrigo", "Michael Jackson", "Rihanna", "Post Malone", "Lady Gaga", "Sabrina Carpenter", "Beyoncé", "Tyler, The Creator", "Coldplay", "Ed Sheeran", "Playboi Carti", "Juice WRLD", "Dua Lipa"];
const cache = new Map(); async function kept(key, ms, make) { const h = cache.get(key); if (h && h.until > Date.now()) return h.v; const v = make(); if (cache.size > 3000) for (const k of [...cache.keys()].slice(0, 800)) cache.delete(k); cache.set(key, { v, until: Date.now() + ms }); v.catch(() => cache.delete(key)); return v; }
async function ask(url, headers = {}) { let last; for (const t of [0, 600]) { if (t) await new Promise((r) => setTimeout(r, t)); try { const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "MathHacksMusic/1.0", ...headers }, signal: AbortSignal.timeout(9000) }); if (!r.ok) throw new Error("HTTP " + r.status); const j = await r.json(); if (j.error?.code === 800) return {}; if (j.error) throw new Error(j.error.message || "refused"); return j; } catch (e) { last = e; } } throw last; }
const dz = (path, ms = HOUR) => kept(path, ms, () => ask(DZ + path));
const song = (t) => t?.id && t.artist && { id: "d:" + t.id, t: t.title, by: t.artist.name, who: t.artist.id, pic: t.album?.cover_big || t.album?.cover_medium || "", len: t.duration, bad: !!t.explicit_lyrics }, songs = (l) => (l?.data || []).map(song).filter(Boolean);
const artist = (a) => ({ id: a.id, t: a.name, by: "Artist", pic: a.picture_big || a.picture_medium || "", fans: a.nb_fan }), album = (a) => ({ id: a.id, t: a.title, by: a.artist?.name || (a.release_date || "").slice(0, 4), pic: a.cover_big || a.cover_medium || "", year: (a.release_date || "").slice(0, 4) }), mix = (p) => ({ id: p.id, t: p.title, by: p.nb_tracks ? p.nb_tracks + " songs" : "Playlist", pic: p.picture_big || p.picture_medium || "" });
const flat = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/\(.*?\)|\[.*?\]| - .*$| (feat|ft)\. .*/g, "").replace(/[^\p{L}\p{N}]/gu, ""), OTHER = /\b(remix|live|acoustic|sped|slowed|instrumental|karaoke|demo|cover)\b/i;
// Songs with a video, for many artists in one question: { artist: { title: [addresses] } }
const videos = new Map(); let asking = Promise.resolve();
async function learn(ids) {
  const want = [...new Set(ids.map(Number))].filter((i) => i && !(videos.get(i)?.until > Date.now())).slice(0, 60); if (!want.length) return;
  const q = `SELECT ?i ?l ?v WHERE { VALUES ?i { ${want.map((i) => '"' + i + '"').join(" ")} } ?a wdt:P2722 ?i. ?s wdt:P175 ?a; wdt:P1651 ?v; (rdfs:label|skos:altLabel) ?l. FILTER(LANG(?l) IN ("en","mul","es")) } LIMIT 12000`, go = async () => { const j = await ask("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), { accept: "application/sparql-results+json" }), all = Object.fromEntries(want.map((i) => [i, {}])); for (const b of j.results?.bindings || []) if (/^[\w-]{11}$/.test(b.v.value)) { const l = (all[b.i.value][flat(b.l.value)] ||= []); if (l.length < 4 && !l.includes(b.v.value)) l.push(b.v.value); } for (const i of want) videos.set(i, { m: all[i], until: Date.now() + 72 * HOUR }); if (videos.size > 4000) videos.delete(videos.keys().next().value); };
  const mine = asking.then(go); asking = mine.catch(() => {}); return mine; // one question at a time
}
const known = (s) => (OTHER.test(s.t) ? [] : videos.get(s.who)?.m[flat(s.t)] || []);
const dir = () => process.env.CHAT_DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "chat-data"); let found = null, late = 0;
const book = () => { if (!found) try { found = JSON.parse(fs.readFileSync(path.join(dir(), "music.json"), "utf8")); } catch { found = {}; } return found; }, note = (k, v) => { book()[k] = v; const ks = Object.keys(found); if (ks.length > 20000) for (const x of ks.slice(0, 4000)) delete found[x]; clearTimeout(late); late = setTimeout(() => { try { fs.mkdirSync(dir(), { recursive: true }); fs.writeFileSync(path.join(dir(), "music.json"), JSON.stringify(found)); } catch {} }, 3000); late.unref?.(); };
// Which of these songs can be played whole. Lists say so before anyone presses play.
async function mark(l) { await Promise.race([learn(l.map((s) => s.who)).catch(() => {}), new Promise((r) => setTimeout(r, 6500))]); const key = !!env("YOUTUBE_API_KEY"); return l.map((s) => ({ ...s, full: key || !!book()[s.id] || known(s).length > 0 })).sort((a, b) => b.full - a.full); }
const plain = (x) => String(x).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
async function video({ id, who, by, t }) {
  const f = flat(t), k = "d:" + id; if (!f) return ""; if (book()[k]) return book()[k];
  // "Artist - Topic" uploads are the record itself with its cover, so they come first; then the artist's own video.
  const best = async (ids) => { const l = (await Promise.all(ids.slice(0, 5).map(async (v) => { const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + v), { signal: AbortSignal.timeout(7000) }).catch(() => null); if (!r?.ok) return null; const j = await r.json(), title = plain(j.title), from = String(j.author_name); if (!title.includes(f) || (OTHER.test(j.title) && !OTHER.test(t))) return null; return { v, n: / - Topic$/.test(from) ? 4 : /audio|visuali[sz]er|lyric/i.test(j.title) ? 3 : plain(from).includes(plain(by)) ? 2 : 1 }; }))).filter(Boolean).sort((x, y) => y.n - x.n); return l[0]?.v || ""; };
  await learn([who]).catch(() => {}); let v = await best(known({ who: +who, t }));
  if (!v && env("YOUTUBE_API_KEY")) { const j = await ask("https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=5&q=" + encodeURIComponent(by + " " + t + " topic") + "&key=" + encodeURIComponent(env("YOUTUBE_API_KEY"))).catch((e) => (console.error("[music] YouTube search:", e.message), {})); v = await best((j.items || []).map((x) => x.id?.videoId || "").filter((x) => /^[\w-]{11}$/.test(x))); }
  if (v) note(k, v); return v;
}
async function words({ by, t, len }) { const q = new URLSearchParams({ artist_name: by, track_name: t.replace(/\s*[([].*?[)\]]/g, "").replace(/ - .*$/, "") }), one = async (u) => { const r = await fetch(u, { headers: { "user-agent": "MathHacksMusic/1.0" }, signal: AbortSignal.timeout(9000) }); if (r.status === 404) return null; if (!r.ok) throw new Error("lyrics " + r.status); return r.json(); }; let j = await one("https://lrclib.net/api/get?" + q + (len ? "&duration=" + len : "")); if (!j?.syncedLyrics) { const l = await one("https://lrclib.net/api/search?" + q).catch(() => null); j = (l || []).filter((x) => x.syncedLyrics && (!len || Math.abs(x.duration - len) < 4))[0] || j || (l || [])[0]; } return j ? { timed: j.syncedLyrics || "", plain: j.plainLyrics || "" } : { timed: "", plain: "" }; }
// The name of the song inside a stream: null when the station doesn't play.
export async function onAir(u) {
  const c = new AbortController(), late = setTimeout(() => c.abort(), 9000); try {
    const r = await fetch(u, { headers: { "user-agent": "MathHacksMusic/1.0", "icy-metadata": "1" }, signal: c.signal }), every = Number(r.headers.get("icy-metaint")); if (!r.ok || !/^audio\/(mpeg|aacp?)/.test(r.headers.get("content-type") || "")) return null; if (!every || every > 2e5) return "";
    let got = Buffer.alloc(0); for await (const x of r.body) { got = Buffer.concat([got, x]); const n = got.length > every ? got[every] * 16 : Infinity; if (got.length >= every + 1 + n) return /StreamTitle='(.*?)';/s.exec(got.subarray(every + 1, every + 1 + n).toString("utf8"))?.[1] || ""; } return null;
  } catch { return null; } finally { clearTimeout(late); c.abort(); }
}
const STAR = new Map(STARS.map((s) => [String(s.id), s])), tidy = (x) => String(x || "").replace(/[\uFEFF\u0000-\u001F]/g, "").replace(/\s*[([](official|lyrics?|audio|video|hd|hq|explicit|dirty)\b.*?[)\]]|\s*\|.*$/gi, "").replace(/\s+and\s{2,}|\s{2,}and\s+/g, " & ").replace(/\s+/g, " ").trim().slice(0, 120);
async function airing(s) {
  const laut = /^https:\/\/[\w-]+\.stream\.laut\.fm\/([\w-]+)$/.exec(s.u); let by = "", t = ""; if (laut) { const j = await ask(`https://api.laut.fm/station/${laut[1]}/current_song`).catch(() => ({})); by = tidy(j.artist?.name); t = tidy(j.title); } else [, by, t] = /^(.+?) - (.+)$/.exec(tidy(await onAir(s.u))) || ["", "", ""];
  if (!/\p{L}/u.test(by) || !/[\p{L}\p{N}]/u.test(t)) return { t: "" }; // some stations send numbers there
  // The catalog knows the cover and the whole name: stations cut names at an apostrophe ("Journey - Don").
  const lead = by.split(/ (?:feat\.?|ft\.?|ftg\.?|featuring|with|x|&) |, /i)[0], f = flat(t), l = f ? await kept("is" + by + "|" + t, 24 * HOUR, async () => { const q = async (x) => songs(await ask(DZ + "/search?limit=12&q=" + encodeURIComponent(x))); const a = await q(`artist:"${lead}" track:"${t.replace(/"/g, "")}"`); return a.length ? a : q(lead + " " + t); }).catch(() => []) : [];
  const near = l.filter((x) => plain(x.by).includes(plain(lead)) || plain(lead).includes(plain(x.by))), hit = near.find((x) => flat(x.t) === f) || near.find((x) => flat(x.t).startsWith(f)); return hit ? { t: hit.t, by: hit.by, pic: hit.pic, who: hit.who, len: hit.len } : { t, by };
}
const DO = {
  stars: async () => ({ stars: STARS.map(({ pic, ...s }) => ({ ...s, pic: pic && `https://cdn-images.dzcdn.net/images/artist/${pic}/500x500-000000-80-0-0.jpg` })) }),
  air: async ({ id }) => kept("air" + id, 10000, () => airing(STAR.get(id))),
  about: async () => ({ name: /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(env("SITE_NAME")) ? env("SITE_NAME") : "" }),
  home: async () => { const [c, a] = await Promise.all([dz("/chart/0?limit=50"), kept("famous", 24 * HOUR, async () => (await Promise.all(FAMOUS.map((n) => dz("/search/artist?limit=1&q=" + encodeURIComponent(n), 24 * HOUR).then((j) => j.data?.[0], () => null)))).filter(Boolean).map(artist))]); return { songs: await mark(songs(c.tracks)), artists: a.length ? a : (c.artists?.data || []).map(artist), albums: (c.albums?.data || []).map(album), lists: (c.playlists?.data || []).map(mix) }; },
  genre: async ({ id }) => ({ songs: await mark(songs(await dz(`/chart/${id}/tracks?limit=100`))) }),
  artist: async ({ id }) => { const [a, top, al, near] = await Promise.all([dz("/artist/" + id), dz(`/artist/${id}/top?limit=50`), dz(`/artist/${id}/albums?limit=40`).catch(() => ({})), dz(`/artist/${id}/related?limit=14`).catch(() => ({}))]); const s = new Set(); return { artist: artist(a), songs: await mark(songs(top)), albums: (al.data || []).filter((x) => !s.has(x.title) && s.add(x.title)).map((x) => ({ ...album(x), by: (x.release_date || "").slice(0, 4) })), like: (near.data || []).map(artist) }; },
  album: async ({ id }) => { const a = await dz("/album/" + id); return { head: album(a), songs: await mark(songs(a.tracks).map((s) => ({ ...s, pic: s.pic || album(a).pic }))) }; },
  list: async ({ id }) => { const p = await dz("/playlist/" + id); return { head: mix(p), songs: await mark(songs(p.tracks)) }; },
  find: async ({ q }) => { const e = encodeURIComponent(q), [s, a, al] = await Promise.all([dz("/search?limit=40&q=" + e), dz("/search/artist?limit=8&q=" + e).catch(() => ({})), dz("/search/album?limit=12&q=" + e).catch(() => ({}))]); return { songs: await mark(songs(s)), artists: (a.data || []).map(artist), albums: (al.data || []).map(album) }; },
  song: async (x) => ({ video: await video(x) }),
  words: async (x) => kept("w" + x.by + "|" + x.t + "|" + x.len, 24 * HOUR, () => words(x)),
};
export function mountTunes(app) {
  const hits = new Map(); setInterval(() => hits.clear(), 60000).unref?.();
  app.get("/api/tunes", async (req, res) => {
    const what = String(req.query.do || ""), id = String(req.query.id || ""), q = String(req.query.q || "").trim().slice(0, 100), text = (k) => String(req.query[k] || "").trim().slice(0, 140), x = { id, q, who: text("who"), by: text("by"), t: text("t"), len: Math.round(Number(req.query.len)) || 0 }; if (!Object.hasOwn(DO, what) || (/^(genre|artist|album|list|song)$/.test(what) && !/^\d{1,16}$/.test(id)) || (what === "air" && !STAR.has(id)) || (what === "find" && !q) || (/^(song|words)$/.test(what) && (!x.by || !x.t)) || (what === "song" && !/^\d{1,16}$/.test(x.who))) return res.status(400).json({ error: "Bad request." });
    const n = (hits.get(req.ip) || 0) + (what === "air" ? 0 : 1); hits.set(req.ip, n); // everyone listening asks for "air" all the time, and it is kept here if (n > 240) return res.status(429).json({ error: "Slow down a little." });
    try { const out = await DO[what](x); res.set("Cache-Control", /^(song|air)$/.test(what) ? "no-store" : "public, max-age=300"); res.json(out); } catch (e) { console.error("[music]", what, e.message); res.status(502).json({ error: "The music catalog isn't answering." }); }
  });
}
