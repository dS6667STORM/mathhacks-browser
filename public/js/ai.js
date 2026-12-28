/* Math Hacks AI: streaming chats, model picker, memory. Also provides md() for the chat view. */
(() => {
  // Small, safe Markdown: everything is escaped first, code is set aside before other rules run.
  window.md = (src) => {
    const keep = [], hold = (html) => `\u0000${keep.push(html) - 1}\u0000`;
    src = esc(String(src).replace(/\u0000/g, ""))
      .replace(/```(\w*)\n?([\s\S]*?)(```|$)/g, (_, l, c) => hold(`<pre><button class="cp" type="button">Copy</button><code>${c.replace(/\n$/, "")}</code></pre>`))
      .replace(/`([^`\n]+)`/g, (_, c) => hold(`<code>${c}</code>`));
    const inl = (t) => t
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,!?)])/g, (_, label, url, bare) => hold(`<a href="#" data-u="${url || bare}">${label || bare}</a>`))
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>").replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
      .replace(/(^|\s)@(\w+)/g, '$1<span class="at">@$2</span>');
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    const open = (tag) => { if (list !== tag) { close(); out.push(`<${tag}>`); list = tag; } };
    for (const ln of src.split("\n")) {
      let m;
      if ((m = ln.match(/^\s*[-*]\s+(.*)/))) { open("ul"); out.push(`<li>${inl(m[1])}</li>`); }
      else if ((m = ln.match(/^\s*(\d+)[.)]\s+(.*)/))) { open("ol"); out.push(`<li value="${+m[1]}">${inl(m[2])}</li>`); }
      else {
        close();
        if ((m = ln.match(/^(#{1,4})\s+(.*)/))) out.push(`<h3>${inl(m[2])}</h3>`);
        else if ((m = ln.match(/^&gt;\s?(.*)/))) out.push(`<blockquote>${inl(m[1])}</blockquote>`);
        else if (/^\u0000\d+\u0000$/.test(ln.trim())) out.push(ln.trim());
        else if (ln.trim()) out.push(`<p>${inl(ln)}</p>`);
      }
    }
    close();
    let html = out.join("");
    for (let i = 0; i < 3 && html.includes("\u0000"); i++) html = html.replace(/\u0000(\d+)\u0000/g, (_, n) => keep[n] ?? "");
    return html;
  };

  let chats = store.get("ai.chats", []), memories = store.get("ai.mem", []), cur = null, busy = null, providers = null;
  let pick = store.get("ai.pick", { provider: "auto", model: "" });
  // pictures stay in memory only, so they never fill up localStorage
  const save = () => store.set("ai.chats", chats.slice(0, 60).map((c) => ({ ...c, msgs: c.msgs.map(({ images, ...m }) => m) })));
  let pending = [];
  const thumbs = (a) => (a || []).map((u) => `<img class="ax-img" src="${esc(u)}" alt="Attached image">`).join("");
  const tray = () => { $("#aiTray").innerHTML = pending.map((u, i) => `<button type="button" data-i="${i}" title="Remove">${thumbs([u])}</button>`).join(""); };
  async function addFiles(files) {
    for (const f of files) {
      if (!f.type.startsWith("image/") || pending.length >= 4) continue;
      try {
        const b = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(b.width, b.height));
        const cv = Object.assign(document.createElement("canvas"), { width: Math.round(b.width * k), height: Math.round(b.height * k) });
        const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(b, 0, 0, cv.width, cv.height);
        pending.push(cv.toDataURL("image/jpeg", 0.82));
      } catch { toast("Couldn't read that image"); }
    }
    tray();
  }
  $("#aiClip").onclick = () => $("#aiFile").click();
  $("#aiFile").onchange = (e) => { addFiles([...e.target.files]); e.target.value = ""; };
  $("#aiTray").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { pending.splice(+b.dataset.i, 1); tray(); } };
  $("#aiIn").addEventListener("paste", (e) => addFiles([...e.clipboardData.files]));
  $("#v-ai").addEventListener("dragover", (e) => e.preventDefault());
  $("#v-ai").addEventListener("drop", (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });
  const MEM = /<memory>([\s\S]*?)<\/memory>/g;
  const visible = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(MEM, "").replace(/<memory>[\s\S]*$/, "").replace(/<(m(e(m(o(r(y)?)?)?)?)?|th?i?n?k?)?$/, "").trim();
  const chat = () => chats.find((c) => c.id === cur);
  const input = $("#aiIn"), box = $("#aiMsgs");

  async function loadModels() {
    try { providers = (await (await fetch("/api/ai/models")).json()).providers || []; } catch { providers = null; }
    renderPicker();
  }
  function renderPicker() {
    const p = $("#aiProvider"), m = $("#aiModel");
    if (!providers || !providers.length) {
      p.innerHTML = `<option>${providers ? "No API key on server" : "Server not reachable"}</option>`; p.disabled = true; m.hidden = true; return;
    }
    p.disabled = false;
    const sel = providers.find((x) => x.id === pick.provider);
    p.innerHTML = `<option value="auto">Auto (best available)</option>` + providers.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
    p.value = sel ? sel.id : "auto";
    m.hidden = !sel;
    if (sel) {
      m.innerHTML = sel.models.map((n) => `<option>${esc(n)}</option>`).join("");
      m.value = sel.models.includes(pick.model) ? pick.model : sel.default;
    }
  }
  $("#aiProvider").onchange = (e) => { pick = { provider: e.target.value, model: "" }; store.set("ai.pick", pick); renderPicker(); };
  $("#aiModel").onchange = (e) => { pick.model = e.target.value; store.set("ai.pick", pick); };

  function renderList() {
    $("#aiList").innerHTML = chats.map((c) => `<div class="dx-ch ${c.id === cur ? "on" : ""}" data-id="${esc(c.id)}"><span>${esc(c.title)}</span><button data-del="${esc(c.id)}" title="Delete chat" aria-label="Delete chat">✕</button></div>`).join("") || `<p class="dx-empty">No chats yet</p>`;
    $("#memN").textContent = memories.length;
  }
  function msgHtml(m, i, c) {
    const mine = m.role === "user", last = i === c.msgs.length - 1, typing = busy && last && !mine;
    const text = mine ? esc(m.content).replace(/\n/g, "<br>") : md(visible(m.content));
    const tools = mine || typing ? "" : `<div class="ax-tools"><button data-copy="${i}">Copy</button>${last ? `<button data-regen>Try again</button>` : ""}</div>`;
    return `<div class="ax-msg ${mine ? "me" : "bot"}"><div class="dx-av">${mine ? "You"[0] : "✦"}</div><div class="dx-body"><div class="dx-head"><b>${mine ? "You" : "Math Hacks AI"}</b>${m.via ? `<span>${esc(m.via)}</span>` : ""}</div><div class="dx-text">${thumbs(m.images)}${text || (typing ? '<span class="dx-dots"><i></i><i></i><i></i></span>' : "")}</div>${m.error ? `<div class="ax-err">${esc(m.error)}</div>` : ""}${tools}</div></div>`;
  }
  function render(stick = true) {
    const c = chat(), near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    $("#aiTitle").textContent = c ? c.title : "New chat";
    if (!c || !c.msgs.length) {
      box.innerHTML = `<div class="ax-hello"><img class="ax-orb" src="/img/mathhacks-logo.svg" alt="Math Hacks logo"><h2>What are we working on?</h2><p>Math step by step, essays, code, study help.</p><div class="ax-sugg">${["Solve 3x² − 12x + 9 = 0 step by step", "Explain photosynthesis like I'm 12", "Quiz me on World War II", "Help me fix a Python error"].map((s) => `<button type="button">${esc(s)}</button>`).join("")}</div></div>`;
    } else box.innerHTML = c.msgs.map((m, i) => msgHtml(m, i, c)).join("");
    if (stick && near) box.scrollTop = box.scrollHeight;
    $("#aiSend").textContent = busy ? "Stop" : "Send";
  }

  async function run(c) {
    const reply = { role: "assistant", content: "" };
    c.msgs.push(reply); busy = new AbortController(); renderList(); render(); box.scrollTop = box.scrollHeight;
    let queued = false;
    const paint = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (chat() === c) render(); }); } };
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "content-type": "application/json" }, signal: busy.signal,
        body: JSON.stringify({ messages: c.msgs.slice(0, -1).map((m) => ({ role: m.role, content: m.role === "assistant" ? visible(m.content) : m.content, images: m.images })), memories, provider: pick.provider, model: pick.model || $("#aiModel").value }),
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error || "The AI couldn't answer.");
      const rd = res.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (!line.startsWith("data:")) continue;
          const d = JSON.parse(line.slice(5));
          if (d.meta) reply.via = `${d.meta.provider} · ${d.meta.model}`;
          if (d.t) reply.content += d.t;
          if (d.error) reply.error = d.error;
          paint();
        }
      }
    } catch (e) { if (e.name !== "AbortError") reply.error = e.message; }
    busy = null;
    for (const m of reply.content.matchAll(MEM)) { const f = m[1].trim().slice(0, 300); if (f && !memories.includes(f)) memories.push(f); }
    store.set("ai.mem", memories = memories.slice(-50));
    if (!reply.content && !reply.error) c.msgs.pop();
    save(); renderList(); render();
  }
  function send(text) {
    text = text.trim(); if ((!text && !pending.length) || busy) return;
    text = text || "What is in this image?";
    let c = chat();
    if (!c) { c = { id: Date.now().toString(36), title: text.slice(0, 40), msgs: [] }; chats.unshift(c); cur = c.id; }
    c.msgs.push({ role: "user", content: text.slice(0, 12000), images: pending.length ? pending : undefined });
    pending = []; tray();
    input.value = ""; grow(); run(c);
  }

  const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 180) + "px"; };
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) send(input.value); } });
  $("#aiForm").onsubmit = (e) => { e.preventDefault(); busy ? busy.abort() : send(input.value); };
  $("#aiNew").onclick = () => { if (busy) return; cur = null; renderList(); render(); $("#v-ai").classList.remove("drawer"); input.focus(); };
  $("#aiList").onclick = (e) => {
    if (busy) return;
    const d = e.target.closest("[data-del]");
    if (d) { chats = chats.filter((c) => c.id !== d.dataset.del); if (cur === d.dataset.del) cur = null; save(); renderList(); return render(); }
    const c = e.target.closest("[data-id]"); if (c) { cur = c.dataset.id; renderList(); render(); box.scrollTop = box.scrollHeight; $("#v-ai").classList.remove("drawer"); }
  };
  $("#aiMenu").onclick = () => $("#v-ai").classList.toggle("drawer");
  $("#aiMem").onclick = () => {
    if (!memories.length) return toast("Nothing remembered yet");
    if (confirm("The AI remembers:\n\n• " + memories.join("\n• ") + "\n\nForget all of it?")) { store.set("ai.mem", memories = []); renderList(); }
  };
  box.onclick = (e) => {
    const cp = e.target.closest(".cp"); if (cp) { navigator.clipboard?.writeText(cp.nextElementSibling.textContent); cp.textContent = "Copied"; setTimeout(() => (cp.textContent = "Copy"), 1200); return; }
    const a = e.target.closest("a[data-u]"); if (a) { e.preventDefault(); return openUrl(a.dataset.u); }
    const s = e.target.closest(".ax-sugg button"); if (s) return send(s.textContent);
    const c = chat(); if (!c) return;
    const copy = e.target.closest("[data-copy]"); if (copy) { navigator.clipboard?.writeText(visible(c.msgs[+copy.dataset.copy].content)); copy.textContent = "Copied"; return; }
    if (e.target.closest("[data-regen]") && !busy) { c.msgs.pop(); run(c); }
  };

  window.AI = {
    open() {
      if (!chat()) cur = chats[0]?.id || null;
      renderList(); render(); box.scrollTop = box.scrollHeight; loadModels();
      if (matchMedia("(pointer:fine)").matches) setTimeout(() => input.focus(), 50);
    },
  };
})();
