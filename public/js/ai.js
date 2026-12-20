/* Math Hacks AI: chats, markdown, memory ("brain") */
let chats = store.get("ai.chats", []), cur = null, busy = null;
let memories = store.get("ai.mem", []);
const saveChats = () => store.set("ai.chats", chats.slice(0, 60));
const MEM_RE = /<memory>([\s\S]*?)<\/memory>/g;
const stripMem = (t) => t.replace(MEM_RE, "").replace(/<memory>[\s\S]*$/, "").replace(/<mem[a-z]*$/, "").trimEnd();

function md(src) {
  const blocks = []; src = esc(src).replace(/```(\w*)\n?([\s\S]*?)(```|$)/g, (_, l, c) => { blocks.push(`<pre><button class="cp" type="button">Copy</button><code>${c.replace(/\n$/, "")}</code></pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  const inl = (t) => t.replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="#" data-u="$2">$1</a>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const ln of src.split("\n")) {
    let m;
    if ((m = ln.match(/^\s*[-*]\s+(.*)/))) { if (list !== "ul") { close(); out.push("<ul>"); list = "ul"; } out.push(`<li>${inl(m[1])}</li>`); }
    else if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); out.push("<ol>"); list = "ol"; } out.push(`<li>${inl(m[1])}</li>`); }
    else { close(); if ((m = ln.match(/^(#{1,3})\s+(.*)/))) out.push(`<h3>${inl(m[2])}</h3>`); else if ((m = ln.match(/^&gt;\s?(.*)/))) out.push(`<blockquote>${inl(m[1])}</blockquote>`); else if (/^\u0000\d+\u0000$/.test(ln.trim())) out.push(ln.trim()); else if (ln.trim()) out.push(`<p>${inl(ln)}</p>`); }
  }
  close(); return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}

function aiOpen() {
  if (!cur || !chats.find((c) => c.id === cur)) cur = chats[0]?.id || null;
  renderList(); renderMsgs(); $("#memN").textContent = memories.length; setTimeout(() => $("#aiIn").focus(), 50);
}
function renderList() {
  $("#aiList").innerHTML = chats.map((c) => `<div class="aichat ${c.id === cur ? "on" : ""}" data-id="${c.id}"><span>${esc(c.title)}</span><b data-del="${c.id}">✕</b></div>`).join("");
}
function renderMsgs() {
  const box = $("#aiMsgs"), c = chats.find((x) => x.id === cur);
  if (!c || !c.msgs.length) {
    box.innerHTML = `<div class="aiempty"><h3>What's on your mind?</h3><p>I'm Math Hacks AI. I can solve math step by step, explain topics, help you write and code, and I remember things you tell me.</p><div class="sugg">${["Solve 3x² − 12x + 9 = 0 step by step", "Explain the Pythagorean theorem simply", "Help me study for a history test", "Write a Python script to sort a list"].map((s) => `<button type="button">${esc(s)}</button>`).join("")}</div></div>`;
    return;
  }
  box.innerHTML = c.msgs.map((m, i) => `<div class="msg ${m.role === "user" ? "user" : "ai"}"><div class="av">${m.role === "user" ? "🙂" : "✦"}</div><div class="body ${busy && i === c.msgs.length - 1 && m.role === "assistant" ? "cursor" : ""}">${m.role === "user" ? esc(m.content).replace(/\n/g, "<br>") : md(stripMem(m.content)) || "&nbsp;"}</div></div>`).join("");
  box.scrollTop = box.scrollHeight;
}
function newChat() { cur = null; renderList(); renderMsgs(); $("#aiIn").focus(); }
$("#aiNew").onclick = newChat;
$("#aiList").onclick = (e) => {
  const d = e.target.closest("[data-del]"); if (d) { chats = chats.filter((c) => c.id !== d.dataset.del); if (cur === d.dataset.del) cur = null; saveChats(); return aiOpen(); }
  const c = e.target.closest("[data-id]"); if (c && !busy) { cur = c.dataset.id; renderList(); renderMsgs(); }
};
$("#aiMsgs").onclick = (e) => {
  const cp = e.target.closest(".cp"); if (cp) { navigator.clipboard?.writeText(cp.nextElementSibling.textContent); cp.textContent = "Copied"; setTimeout(() => (cp.textContent = "Copy"), 1200); return; }
  const a = e.target.closest("a[data-u]"); if (a) { e.preventDefault(); openUrl(a.dataset.u); return; }
  const s = e.target.closest(".sugg button"); if (s) send(s.textContent);
};
const ta = $("#aiIn");
ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 180) + "px"; });
ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#aiForm").requestSubmit(); } });
$("#aiForm").onsubmit = (e) => { e.preventDefault(); if (busy) { busy.abort(); return; } const t = ta.value.trim(); if (t) { ta.value = ""; ta.style.height = "auto"; send(t); } };
$("#aiModel").value = store.get("ai.model", "smart"); $("#aiModel").onchange = (e) => store.set("ai.model", e.target.value);

async function send(text) {
  let c = chats.find((x) => x.id === cur);
  if (!c) { c = { id: Math.random().toString(36).slice(2), title: text.slice(0, 40), msgs: [] }; chats.unshift(c); cur = c.id; }
  c.msgs.push({ role: "user", content: text }); const reply = { role: "assistant", content: "" }; c.msgs.push(reply);
  busy = new AbortController(); $("#aiSend").textContent = "Stop"; renderList(); renderMsgs();
  try {
    const r = await fetch("/api/chat", { method: "POST", signal: busy.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: c.msgs.slice(0, -1).map(({ role, content }) => ({ role, content })), memories, model: $("#aiModel").value }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "Something went wrong."); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2); if (!line.startsWith("data:")) continue;
        const d = JSON.parse(line.slice(5));
        if (d.t) { reply.content += d.t; if (cur === c.id) renderMsgs(); } if (d.error) throw new Error(d.error);
      }
    }
  } catch (e) {
    if (e.name !== "AbortError") reply.content += (reply.content ? "\n\n" : "") + "⚠️ " + e.message;
  }
  // "brain": pull out anything the AI decided to remember
  for (const m of reply.content.matchAll(MEM_RE)) { const f = m[1].trim().slice(0, 300); if (f && !memories.some((x) => x.toLowerCase() === f.toLowerCase())) memories.push(f); }
  memories = memories.slice(-50); store.set("ai.mem", memories); $("#memN").textContent = memories.length;
  reply.content = stripMem(reply.content); if (!reply.content) c.msgs.pop();
  busy = null; $("#aiSend").textContent = "Send"; saveChats(); renderList(); renderMsgs();
}

$("#aiMem").onclick = () => {
  const w = document.createElement("div"); w.style.cssText = "position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.6);display:grid;place-items:center";
  const draw = () => { w.innerHTML = `<div class="card" style="width:min(520px,92vw);max-height:80vh;overflow:auto"><h3>🧠 What I remember about you</h3>${memories.length ? memories.map((m, i) => `<div class="memrow"><span>${esc(m)}</span><button data-i="${i}">✕</button></div>`).join("") : '<p style="color:var(--mut)">Nothing yet. Tell me about yourself and I\'ll remember it.</p>'}<div style="display:flex;gap:8px;margin-top:8px"><button class="btn" id="mClose">Close</button>${memories.length ? '<button class="btn ghost" id="mClear">Forget everything</button>' : ""}</div></div>`; };
  draw(); document.body.appendChild(w);
  w.onclick = (e) => { if (e.target === w || e.target.id === "mClose") return w.remove(); if (e.target.id === "mClear") memories = []; const b = e.target.closest("[data-i]"); if (b) memories.splice(+b.dataset.i, 1);
    store.set("ai.mem", memories); $("#memN").textContent = memories.length; draw(); };
};
