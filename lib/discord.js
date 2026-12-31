// A Discord bot that joins one channel of your Discord server to one room of the site's chat, both ways.
//   DISCORD_BOT_TOKEN    the bot's token, from discord.com/developers (it stays on this server)
//   DISCORD_CHANNEL_ID   the channel: right-click it in Discord and choose Copy Channel ID, or use its link
//   DISCORD_INVITE       optional: an invite link, shown in the room as a button
// It reads that channel only, and nothing it passes on can ping anyone. deploy/discord.sh sets it up and tests it.
const API = process.env.DISCORD_API || "https://discord.com/api/v10", env = (k) => (process.env[k] || "").trim();
export const channelOf = (v) => /(\d{16,21})\/?$/.exec(String(v || "").trim())?.[1] || "";
export const discordSetUp = () => !!(env("DISCORD_BOT_TOKEN") && channelOf(env("DISCORD_CHANNEL_ID")));
export const discordInvite = () => (/^https:\/\/(discord\.gg|discord\.com\/invite)\/[\w-]+$/.test(env("DISCORD_INVITE")) ? env("DISCORD_INVITE") : "");
const wait = (ms) => new Promise((r) => setTimeout(r, ms).unref?.()), newer = (a, b) => BigInt(a) > BigInt(b);

// room: { list(), add(message), change(message), drop(message), gone(id), watched() } — the site's side (lib/chat.js)
export function startDiscord(room) {
  const channel = channelOf(env("DISCORD_CHANNEL_ID")), state = { ready: false, name: "", server: "", error: "" }; let me = null, hook = null, started = null;
  async function call(method, path, body, auth = true) {
    for (let i = 0; i < 4; i++) {
      const r = await fetch(API + path, { method, headers: { ...(auth && { Authorization: "Bot " + env("DISCORD_BOT_TOKEN") }), ...(body && { "Content-Type": "application/json" }), "User-Agent": "DiscordBot (https://github.com/discord/discord-api-docs, 10)" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (r.status === 429) { const j = await r.json().catch(() => ({})); await wait(Math.min(30, Number(j.retry_after) || 2) * 1000 + 100); continue; }
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error({ 401: "Discord doesn't accept the bot's token.", 403: "The bot isn't allowed into that channel.", 404: "The bot can't find that channel. Is it in your server?" }[r.status] || "Discord answered " + r.status), { status: r.status, code: j.code }); }
      return r.status === 204 ? null : r.json();
    }
    throw new Error("Discord is busy.");
  }
  async function begin() {
    me = await call("GET", "/users/@me"); const c = await call("GET", "/channels/" + channel); state.name = c.name || "discord";
    // With a webhook, messages carry each person's name. Without the right to make one, the bot writes the name in front.
    try { const all = await call("GET", `/channels/${channel}/webhooks`); hook = all.find((h) => h.token && h.application_id === me.id) || (await call("POST", `/channels/${channel}/webhooks`, { name: "Math Hacks" })); } catch (e) { if (e.status !== 403) throw e; hook = null; }
    state.ready = true; state.error = "";
  }

  /* ---------- Discord to the site ---------- */
  const safe = (u) => { try { const x = new URL(u); return x.protocol === "https:" && /^(cdn\.discordapp\.com|media\.discordapp\.net)$/.test(x.hostname) ? x.href : ""; } catch { return ""; } };
  const nameOf = (m) => m.member?.nick || m.author.global_name || m.author.username || "Someone";
  function words(m) {
    const by = new Map((m.mentions || []).map((u) => [u.id, u.global_name || u.username]));
    let t = String(m.content || "").replace(/<@!?(\d+)>/g, (_, id) => "@" + (by.get(id) || "someone")).replace(/<@&\d+>/g, "@role").replace(/<#\d+>/g, "#channel").replace(/<a?:(\w+):\d+>/g, ":$1:");
    for (const s of m.sticker_items || []) t += (t && "\n") + "[sticker: " + s.name + "]"; for (const f of m.attachments || []) if (!/^image\//.test(f.content_type || "")) t += (t && "\n") + "[file: " + f.filename + "]"; return t.trim();
  }
  const shape = (m) => ({ dc: m.id, uid: "dc-" + m.author.id, name: nameOf(m), via: "discord", pic: m.author.avatar && /^\w+$/.test(m.author.avatar) ? `https://cdn.discordapp.com/avatars/${m.author.id}/${m.author.avatar}.webp?size=80` : undefined, ts: Date.parse(m.timestamp) || Date.now(), text: words(m), pics: (m.attachments || []).filter((f) => /^image\//.test(f.content_type || "")).map((f) => safe(f.proxy_url) || safe(f.url)).filter(Boolean).slice(0, 4) });
  const bare = (l) => (l || []).map((u) => u.split("?")[0]).join();
  function sync(list) {
    if (!list.length) return; const have = new Map(room.list().filter((m) => m.dc).map((m) => [m.dc, m])), here = new Set(list.map((m) => m.id)), last = list[0].id, first = list.at(-1).id; let blind = 0;
    for (const m of [...list].reverse()) {
      if (m.webhook_id ? m.webhook_id === hook?.id : m.author.id === me.id) continue; if (![0, 19].includes(m.type)) continue; // ours, or "Ann joined"
      const s = shape(m), old = have.get(m.id); if (!s.text && !s.pics.length) { if (!m.embeds?.length && !m.poll && !m.message_snapshots) blind++; continue; } if (room.gone(m.id)) continue;
      if (!old) room.add(s); else if (old.said !== s.text || bare(old.pics) !== bare(s.pics)) room.change(old, { text: s.text, pics: s.pics, edited: true }); else if (s.pics.length) old.pics = s.pics; // picture addresses run out, so keep the fresh ones
    }
    state.error = blind ? "Turn on Message Content Intent for the bot (Discord developer page, Bot), or it can't read messages." : "";
    for (const [id, m] of have) if (!here.has(id) && !newer(id, last) && (list.length < 50 || newer(id, first))) room.drop(m); // deleted in Discord (older than these 50: nobody knows)
  }
  (async () => {
    for (let bad = 0; ; ) {
      try { if (!started) { await begin(); started = true; } sync(await call("GET", `/channels/${channel}/messages?limit=50`)); if (bad) console.log("[discord] back again"); bad = 0; }
      catch (e) { bad++; state.error = e.message; if ([401, 403, 404].includes(e.status)) { state.ready = false; started = null; } if (bad === 1) console.error("[discord]", e.message); }
      await wait(bad ? Math.min(300000, 4000 * 2 ** bad) : room.watched() ? 2500 : 15000);
    }
  })();

  /* ---------- the site to Discord ---------- */
  const QUIET = { parse: [] }, named = (n) => (String(n).replace(/discord|clyde/gi, "***").slice(0, 60) + " (site)").trim(), body = (m) => ((m.replyTo ? `> **${m.replyTo.name}:** ${m.replyTo.text.replace(/\s+/g, " ").slice(0, 90)}\n` : "") + [m.text, m.gif].filter(Boolean).join("\n")).slice(0, hook ? 2000 : 1900);
  const text = (m) => ({ content: hook ? body(m) : `**${m.name.replace(/[*_`]/g, "")}:** ${body(m)}`, allowed_mentions: QUIET });
  let line = Promise.resolve(), waiting = 0; const inTurn = (fn) => { if (waiting > 40) return Promise.reject(new Error("Discord is behind.")); waiting++; const p = line.then(fn); line = p.catch(() => {}).finally(() => waiting--); return p; };
  const at = (id) => (hook ? `/webhooks/${hook.id}/${hook.token}/messages/${id}` : `/channels/${channel}/messages/${id}`);
  return {
    state, send: (m) => inTurn(async () => { if (!state.ready) throw new Error("Discord isn't connected right now."); const r = hook ? await call("POST", `/webhooks/${hook.id}/${hook.token}?wait=true`, { ...text(m), username: named(m.name) }, false) : await call("POST", `/channels/${channel}/messages`, text(m)); return r.id; }),
    edit: (m) => inTurn(() => call("PATCH", at(m.dc), text(m), !hook)).catch(() => {}), remove: (m) => inTurn(() => call("DELETE", at(m.dc), undefined, !hook)).catch(() => {}),
  };
}
