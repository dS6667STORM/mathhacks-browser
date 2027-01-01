// Multi-provider AI gateway. API keys stay on the server; the browser only ever sees provider and model names.
import { jsonaiReady } from "./jsonai.js";
const env = (k) => (process.env[k] || "").trim();
const num = (k, d) => (Number(env(k)) > 0 ? Number(env(k)) : d);

const openai = (base) => ({ base: () => base, headers: (key) => ({ authorization: "Bearer " + key }) });

// prefer: patterns tried in order to pick the default model from the provider's live list.
const PROVIDERS = {
  groq:        { label: "Groq", keys: ["GROQ_API_KEY"], ...openai("https://api.groq.com/openai/v1"), fallback: "llama-3.3-70b-versatile", prefer: [/gpt-oss-120b/, /^llama-3\.3-70b/, /llama/] },
  google:      { label: "Google AI Studio", keys: ["GOOGLE_API_KEY", "GEMINI_API_KEY"], ...openai("https://generativelanguage.googleapis.com/v1beta/openai"), fallback: "gemini-2.5-flash", prefer: [/^gemini-[\d.]+-flash$/, /^gemini.*flash/] },
  mistral:     { label: "Mistral", keys: ["MISTRAL_API_KEY"], ...openai("https://api.mistral.ai/v1"), fallback: "mistral-small-latest", prefer: [/^mistral-large-latest$/, /^mistral-.*latest$/] },
  cloudflare:  { label: "Cloudflare", keys: ["CLOUDFLARE_API_TOKEN"], needs: "CLOUDFLARE_ACCOUNT_ID",
                 base: () => `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env("CLOUDFLARE_ACCOUNT_ID"))}/ai/v1`,
                 headers: (key) => ({ authorization: "Bearer " + key }),
                 modelsUrl: () => `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env("CLOUDFLARE_ACCOUNT_ID"))}/ai/models/search?task=Text%20Generation&per_page=100`,
                 fallback: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", prefer: [/llama-3\.3-70b/, /llama/] },
  nvidia:      { label: "NVIDIA NIM", keys: ["NVIDIA_API_KEY"], ...openai("https://integrate.api.nvidia.com/v1"), fallback: "meta/llama-3.3-70b-instruct", prefer: [/llama-3\.3-70b-instruct/, /llama.*instruct/] },
  zhipu:       { label: "Zhipu AI", keys: ["ZHIPU_API_KEY"], ...openai("https://open.bigmodel.cn/api/paas/v4"), fallback: "glm-4-flash", prefer: [/^glm-[\d.]+-flash$/, /flash/] },
  openrouter:  { label: "OpenRouter", keys: ["OPENROUTER_API_KEY"], ...openai("https://openrouter.ai/api/v1"), fallback: "openrouter/free", prefer: [/^openrouter\/free$/, /:free$/] },
  huggingface: { label: "Hugging Face", keys: ["HF_API_KEY", "HF_TOKEN"], ...openai("https://router.huggingface.co/v1"), fallback: "meta-llama/Llama-3.3-70B-Instruct", prefer: [/Llama-3\.3-70B-Instruct/, /Instruct/] },
  navy:        { label: "NavyAI", keys: ["NAVY_API_KEY"], ...openai("https://api.navy/v1"), fallback: "gpt-4o-mini", prefer: [/^gpt-[\d.]+-mini$/, /mini|flash/] },
  anthropic:   { label: "Anthropic", keys: ["ANTHROPIC_API_KEY"], anthropic: true,
                 base: () => (env("ANTHROPIC_BASE_URL") || "https://api.anthropic.com") + "/v1",
                 headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
                 fallback: "claude-sonnet-5-6", prefer: [/sonnet/, /haiku/] },
};
const NOT_CHAT = /embed|whisper|tts|speech|audio|transcri|voxtral|moderat|guard|safety|rerank|imagen|image|veo|dall|sora|flux|diffusion|lyria|realtime|ocr|video|reward|parse|clip|retriev|translat|orpheus|playai|aqa/i;

const keyOf = (id) => PROVIDERS[id].keys.map(env).find(Boolean) || "";
// Base URLs can be overridden per provider, e.g. ZHIPU_BASE_URL=https://api.z.ai/api/paas/v4
const baseOf = (id) => (env(id.toUpperCase() + "_BASE_URL") && id !== "anthropic" ? env(id.toUpperCase() + "_BASE_URL").replace(/\/$/, "") : PROVIDERS[id].base());
const usable = (id) => Boolean(PROVIDERS[id] && keyOf(id) && (!PROVIDERS[id].needs || env(PROVIDERS[id].needs)));

export function configured() {
  const order = env("AI_PROVIDER_ORDER").split(",").map((x) => x.trim()).filter(Boolean);
  return [...new Set([...order, ...Object.keys(PROVIDERS)])].filter(usable);
}

/* ---------- model lists (live from each provider, cached 10 min) ---------- */
const cache = new Map();
const down = new Map(); // provider -> skip-until time
const VISION = { groq: /llama-4|vision|-vl|qwen3\.[6-9]/i, google: /gemini.*flash/i, mistral: /pixtral|mistral-(small|medium)-latest/i, cloudflare: /vision|llama-4/i, nvidia: /vision|-vl|llama-4/i, zhipu: /glm-[\d.]+v/i, openrouter: /vision|-vl|gemini|llama-4|^openrouter\/free$/i, huggingface: /vision|-vl|llama-4/i, navy: /gpt-[45]|gemini|claude/i, anthropic: /claude/i };
function withImages(messages, anthropic) {
  return messages.map(({ role, content, images }) => !images?.length ? { role, content } : { role, content: [
    { type: "text", text: content },
    ...images.map((u) => anthropic
      ? { type: "image", source: { type: "base64", media_type: u.slice(5, u.indexOf(";")), data: u.slice(u.indexOf(",") + 1) } }
      : { type: "image_url", image_url: { url: u } })] });
}
async function listModels(id) {
  const hit = cache.get(id);
  if (hit && hit.exp > Date.now()) return hit.p;
  const p = (async () => {
    const P = PROVIDERS[id];
    const url = P.modelsUrl && !env(id.toUpperCase() + "_BASE_URL") ? P.modelsUrl() : baseOf(id) + "/models";
    try {
      const r = await fetch(url, { headers: P.headers(keyOf(id)), signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      const list = Array.isArray(j) ? j : j.data || j.result || j.models || [];
      let names = list.map((m) => String((P.modelsUrl ? m.name : m.id || m.name) || "").replace(/^models\//, ""))
        .filter((n) => n && !NOT_CHAT.test(n));
      if (id === "openrouter") {
        names.push("openrouter/free");
        if (env("OPENROUTER_FREE_ONLY") === "1") names = names.filter((n) => n === "openrouter/free" || n.endsWith(":free"));
      }
      names = [...new Set(names)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!names.length) throw new Error("empty list");
      return { names, live: true };
    } catch (e) {
      console.error(`[ai] ${id} model list failed: ${e.message}`);
      cache.get(id) && (cache.get(id).exp = Date.now() + 30000); // retry soon
      return { names: [P.fallback], live: false };
    }
  })();
  cache.set(id, { p, exp: Date.now() + 10 * 60 * 1000 });
  return p;
}

async function defaultModel(id) {
  const set = env(id.toUpperCase() + "_MODEL");
  if (set) return set;
  const { names, live } = await listModels(id);
  if (live) for (const re of PROVIDERS[id].prefer) {
    const m = names.filter((n) => re.test(n));
    if (m.length) return m[m.length - 1]; // list is sorted, so the last match is the newest version
  }
  return live ? names[0] : PROVIDERS[id].fallback;
}

/* ---------- one streaming completion ---------- */
async function open(id, model, system, history, signal) {
  const P = PROVIDERS[id];
  const messages = withImages(history, P.anthropic);
  const headers = { ...P.headers(keyOf(id)), "content-type": "application/json" };
  const body = P.anthropic
    ? { model, system, messages, max_tokens: 8192, stream: true }
    : { model, messages: [{ role: "system", content: system }, ...messages], max_tokens: 8192, stream: true };
  // Give a provider 25 s to start answering before moving on to the next one.
  const slow = new AbortController();
  const timer = setTimeout(() => slow.abort(), num("AI_FIRST_BYTE_MS", 9000));
  const send = () => fetch(baseOf(id) + (P.anthropic ? "/messages" : "/chat/completions"), {
    method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.any([signal, slow.signal]),
  });
  try {
    let r = await send();
    if (r.status === 400 && !P.anthropic) { delete body.max_tokens; r = await send(); } // some models reject max_tokens
    if (!r.ok) {
      const detail = (await r.text().catch(() => "")).slice(0, 300);
      console.error(`[ai] ${id} ${model} -> ${r.status} ${detail}`);
      throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
    }
    return r;
  } finally { clearTimeout(timer); }
}

async function* deltas(res) {
  const dec = new TextDecoder(); let buf = "";
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      let d; try { d = JSON.parse(line.slice(5)); } catch { continue; }
      if (d.error || d.type === "error") throw new Error("stream error");
      let t = d.type === "content_block_delta" ? d.delta?.text : d.choices?.[0]?.delta?.content;
      if (Array.isArray(t)) t = t.map((p) => (p.type === "text" ? p.text : "")).join("");
      if (typeof t === "string" && t) yield t;
    }
  }
}

/**
 * provider "auto" (or empty): try each configured provider until one starts answering.
 * Calls onStart({provider, model}) then onText(chunk) as text arrives.
 */
export async function generate({ provider, model, system, messages, signal, onStart, onText }) {
  const picked = provider && provider !== "auto";
  if (picked && !usable(provider)) throw Object.assign(new Error("That AI provider isn't set up on the server."), { status: 400 });
  const ids = picked ? [provider] : configured();
  if (!ids.length) throw Object.assign(new Error("The AI isn't set up yet. The site owner needs to add an API key on the server."), { status: 503 });
  let last;
  const vision = messages.some((m) => m.images?.length);
  const healthy = ids.filter((id) => !(down.get(id) > Date.now()));
  for (const id of picked || !healthy.length ? ids : healthy) {
    let use = await defaultModel(id);
    if (vision && !(picked && model)) {
      const found = [use, ...(await listModels(id)).names].find((n) => VISION[id]?.test(n));
      if (!found) { last = Object.assign(new Error("no vision"), { noVision: true }); continue; }
      use = found;
    }
    if (picked && model && model !== use) {
      // Only models the provider really lists, so a visitor can't send arbitrary strings on your account.
      if (!(await listModels(id)).names.includes(model)) throw Object.assign(new Error("That model isn't available."), { status: 400 });
      use = model;
    }
    let sent = false;
    try {
      const res = await open(id, use, system, messages, signal);
      for await (const t of deltas(res)) {
        if (!sent) { sent = true; onStart?.({ provider: PROVIDERS[id].label, model: use }); }
        onText(t);
      }
      if (sent) return;
      last = new Error("empty answer");
    } catch (e) {
      if (signal.aborted || sent) throw e; // never splice a second model onto a half-written answer
      last = e;
      if (!vision) down.set(id, Date.now() + 30000);
    }
  }
  const s = last?.status;
  const msg = vision ? "No model could read that image. Add a vision model key (Google AI Studio works) or pick a vision model." : s === 401 || s === 403 ? "The AI key on the server was rejected." : s === 429 ? "That AI is out of quota or busy. Pick another model." : "The AI didn't answer. Try again or pick another model.";
  throw Object.assign(new Error(msg), { status: 502 });
}

/* ---------- limits ---------- */
const hits = new Map(); let day = "", used = 0;
export function takeQuota(ip) {
  const now = Date.now(), today = new Date().toDateString();
  if (today !== day) { day = today; used = 0; }
  const b = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (b.length >= num("AI_RATE_PER_MIN", 20)) return "You're sending messages too fast. Wait a few seconds and try again.";
  if (used >= num("AI_DAILY_LIMIT", 2000)) return "The AI has reached today's limit. Try again tomorrow.";
  b.push(now); hits.set(ip, b); used++;
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > 60000) hits.delete(k);
  return null;
}

export const SYSTEM = `You are Math Hacks AI, a friendly assistant built into Math Hacks.
You are excellent at math, science, writing, coding, studying and everyday questions. Many users are students, so keep everything age-appropriate.
- For math and logic, work step by step, double-check the arithmetic, and state the final answer clearly.
- Be direct and conversational. Match the length to the question; use Markdown (lists, code blocks) when it helps.
- Before answering a hard problem, work out what is being asked and plan the steps. Verify results by substituting back or using a second method, and fix mistakes before replying.
- For code, give working code, handle likely errors and say what caused the bug.
- If a question could mean two different things, say which you assumed or ask one short question.
- If you are unsure, say so instead of guessing. Never invent facts, sources or links.
- When asked for homework answers, give the answer and a short explanation they can follow.
- Use what was said earlier in the chat, and follow every requirement in the request.
- For multi-part questions, answer every part. Check units, edge cases and whether the result is reasonable.
- If the user says you are wrong, re-solve it from scratch before agreeing or disagreeing.
- Write math clearly, with one step per line.`;
const MEMORY_RULES = `
MEMORY: You can remember lasting facts about the user across chats (first name, interests, preferences, goals).
When you learn one, add it at the very END of your reply as <memory>short fact</memory> (max 2 per reply).
Never mention the tags, and never store sensitive data (passwords, addresses, phone numbers, health details).`;

/* ---------- HTTP routes ---------- */
export function mountAi(app, express) {
  for (const id of configured()) listModels(id).catch(() => {}); // warm up so the first reply is quick
  app.get("/api/ai/status", (req, res) => res.json({ ready: configured().length > 0, quiz: jsonaiReady() }));

  app.get("/api/ai/models", async (req, res) => {
    const providers = await Promise.all(configured().map(async (id) => ({
      id, label: PROVIDERS[id].label, default: await defaultModel(id), models: (await listModels(id)).names,
    })));
    res.json({ providers });
  });

  app.post("/api/chat", express.json({ limit: "8mb" }), async (req, res) => {
    const { messages, memories, provider, model } = req.body || {};
    if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: "No messages." });
    const clean = messages.slice(-40)
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      
      .map((m) => ({ role: m.role, content: m.content.slice(0, 12000),
        images: m.role === "user" && Array.isArray(m.images) ? m.images.filter((u) => typeof u === "string" && u.length < 2e6 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u)).slice(0, 4) : undefined }));
    let kept = 0; // only the newest 4 images are resent
    for (let i = clean.length - 1; i >= 0; i--) if (clean[i].images && (kept += clean[i].images.length) > 4) delete clean[i].images;
    while (clean.length && clean[0].role !== "user") clean.shift();
    if (!clean.length || clean[clean.length - 1].role !== "user") return res.status(400).json({ error: "Invalid conversation." });
    const over = takeQuota(req.ip);
    if (over) return res.status(429).json({ error: over });

    const mem = (Array.isArray(memories) ? memories : []).slice(0, 50).map((m) => String(m).slice(0, 300).replace(/[<>]/g, ""));
    const system = SYSTEM + "\n- Write formulas in LaTeX: \\( ... \\) inside a sentence and \\[ ... \\] on their own line." + MEMORY_RULES + `\n\nToday's date: ${new Date().toDateString()}.` +
      (mem.length ? `\n\nThings you remember about this user:\n- ${mem.join("\n- ")}` : "");

    const ctrl = new AbortController();
    res.on("close", () => ctrl.abort());
    const send = (o) => {
      if (!res.headersSent) res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write(`data: ${JSON.stringify(o)}\n\n`);
    };
    try {
      await generate({
        provider: String(provider || "auto"), model: String(model || ""), system, messages: clean,
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(120000)]),
        onStart: (meta) => send({ meta }), onText: (t) => send({ t }),
      });
      send({ done: true });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (!res.headersSent) return res.status(e.status || 502).json({ error: e.status ? e.message : "Couldn't reach the AI service." });
      send({ error: "Connection to the AI was interrupted." });
    }
    res.end();
  });
}
