// A stand-in for Discord's API: one channel, a bot, webhooks. For tests and pictures.
import http from "node:http";
export async function fakeDiscord({ hooks = true } = {}) {
  let n = 0; const id = () => String(1100000000000000000n + BigInt(++n)), list = [], seen = [], me = { id: "9000000000000000001", username: "mathhacks" }, hook = { id: "8000000000000000001", token: "tok", application_id: me.id }; let made = false;
  const put = (m) => { const x = { id: id(), type: 0, timestamp: new Date().toISOString(), attachments: [], mentions: [], embeds: [], ...m }; list.unshift(x); return x; };
  const s = http.createServer(async (q, r) => {
    let t = ""; for await (const c of q) t += c; const b = t ? JSON.parse(t) : null, p = q.url.split("?")[0]; seen.push({ m: q.method, p: q.url, b, auth: q.headers.authorization || "" }); const ok = (o, c = 200) => { r.writeHead(c, { "content-type": "application/json" }); r.end(c === 204 ? "" : JSON.stringify(o)); };
    if (!p.startsWith("/webhooks/") && q.headers.authorization !== "Bot good") return ok({ message: "401" }, 401); let m;
    if (p === "/users/@me") return ok(me); if (/^\/channels\/\d+$/.test(p)) return ok({ id: p.split("/")[2], name: "hangout" });
    if (/^\/channels\/\d+\/webhooks$/.test(p)) { if (!hooks) return ok({ code: 50013 }, 403); if (q.method === "POST") { made = true; return ok(hook); } return ok(made ? [hook] : []); }
    if (/^\/channels\/\d+\/messages$/.test(p)) return q.method === "GET" ? ok(list.slice(0, 50)) : ok(put({ author: { ...me, bot: true }, content: b.content }));
    if (/^\/webhooks\/\d+\/tok$/.test(p)) return ok(put({ author: { id: hook.id, username: b.username }, webhook_id: hook.id, content: b.content }));
    if ((m = /\/messages\/(\d+)$/.exec(p))) { const i = list.findIndex((x) => x.id === m[1]); if (i < 0) return ok({}, 404); if (q.method === "DELETE") { list.splice(i, 1); return ok(null, 204); } list[i].content = b.content; return ok(list[i]); }
    ok({}, 404);
  }); await new Promise((r) => s.listen(0, "127.0.0.1", r)); return { at: `http://127.0.0.1:${s.address().port}`, list, seen, put, stop: () => { s.close(); s.closeAllConnections(); } };
}
