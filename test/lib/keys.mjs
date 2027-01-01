const AT = { freedns: "freedns.example", cloudflare: "pages.example", firebase: "web.example", surge: "surge.example", cdn: "cdn.example", envpm: "envpm.example" };
// Stand-ins for JsonAI and Linklet that follow their written rules, and remember what they were asked.
import http from "node:http";
export async function services() {
  const seen = [], state = { slow: 0, busy: 0, code: 429, after: "1", quiz: null, odd: null, down: "", most: 0 }, jobs = new Map(), files = new Map(), points = new Map(), asks = []; // most: how many links a second it takes before it says "too many"
  const s = http.createServer((q, r) => { let t = ""; q.on("data", (d) => (t += d)); q.on("end", async () => {
    const b = t ? JSON.parse(t) : null, out = (c, j, h = {}) => { r.writeHead(c, { "content-type": "application/json", ...h }); r.end(JSON.stringify(j)); }; seen.push({ method: q.method, path: q.url, auth: q.headers.authorization, body: b });
    if (q.headers.authorization !== "Bearer test-key-0123456789") return out(401, { error: { code: "invalid_api_key" } }); if (state.slow) await new Promise((ok) => setTimeout(ok, state.slow)); if (state.busy > 0) { state.busy--; return out(state.code, { error: {} }, { "retry-after": state.after }); }
    if (q.url === "/v1/moderations") { if (b.input.length > 4 || b.input.some((x) => x.type === "text" && x.text.length > 2000)) return out(400, { error: { code: "too_long" } }); return out(200, { model: b.model, results: b.input.map((x) => { const bad = /badword/.test(x.text || "") || (x.image_url?.url || "").includes("QkFE"); return { flagged: bad, categories: { harassment: bad } }; }) }); }
    if (q.url === "/v1/chat/completions" && b.stream) { r.writeHead(200, { "content-type": "text/event-stream" }); return r.end("data: " + JSON.stringify({ choices: [{ delta: { content: "Here:\n" + JSON.stringify(state.quiz || { title: "Otters", questions: [0, 1, 2].map((n) => ({ question: "Question " + n, right: "yes", wrong: ["b", "c", "d"], why: "Because " + n })) }) } }] }) + "\n\ndata: [DONE]\n\n"); }
    if (q.url === "/v1/chat/completions") return out(200, { choices: [{ message: { role: "assistant", content: "{}" } }] });
    if (q.url === "/v1/generate") {
      const now = Date.now(); while (asks.length && now - asks[0] > 1000) asks.shift(); if (state.most) asks.push(now); if (state.most && asks.length > state.most) return out(429, { error: {} }, { "retry-after": "1" });
      if (b.provider === state.down) return out(500, { error: { code: "provider_down" } }); if (!AT[b.provider] || b.amount !== 1 || (b.provider === "envpm" ? !/^\d+(\.\d+){3}$/.test(b.ip) : !/^[\w-]+\.(svg|html)$/.test(b.fileName) || !/^(image\/svg\+xml|text\/html)$/.test(b.contentType))) return out(400, { error: { code: "invalid_request" } }); const n = jobs.size + 1, id = "job-" + n + "-abcdef"; jobs.set(id, { n: 0, provider: b.provider, host: `quiet-otter${n}.${AT[b.provider]}`, file: b.contentBase64 && Buffer.from(b.contentBase64, "base64").toString("utf8"), ip: b.ip }); return out(202, { id, statusUrl: "/v1/generate/" + id, status: "queued" });
    }
    const j = jobs.get(q.url.split("/").pop()); if (!j) return out(404, { error: {} }); if (!j.n++) return out(200, { id: q.url.split("/").pop(), status: "running", requested: 1, completed: 0, results: [], failures: [] }); if (state.odd) return out(200, { provider: j.provider, ...state.odd });
    j.ip ? points.set(j.host, j.ip) : files.set(j.host, j.file); return out(200, { id: q.url.split("/").pop(), provider: j.provider, status: "complete", requested: 1, completed: 1, results: [{ provider: j.provider, url: `https://${j.host}/` + (j.provider === "cdn" ? "f/links@1/math-hacks.svg?v=1" : ""), fileName: "math-hacks.svg" }], failures: [] });
  }); }); await new Promise((r) => s.listen(0, "127.0.0.1", r)); const at = `http://127.0.0.1:${s.address().port}/v1`;
  return { at, seen, state, files, points, stop: () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }) };
}
