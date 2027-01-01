/* Math Hacks AI. Shares its saved chats with earlier versions (halo.ai.chats, halo.ai.mem, halo.ai.pick). */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), body = document.body, root = document.documentElement;
  const el = (tag, props = {}, ...kids) => { const { data, aria, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data) e.dataset[k] = data[k]; for (const k in aria) e.setAttribute("aria-" + k, aria[k]); e.append(...kids.filter((k) => k != null && k !== false)); return e; };
  const svg = (d) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("halo." + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("halo." + k, JSON.stringify(v)); return true; } catch { return false; } } };
  const OS = (() => { try { return parent !== window && parent.OS ? parent.OS : null; } catch { return null; } })();
  const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 1900); };
  const copy = (t, b) => navigator.clipboard?.writeText(t).then(() => { if (!b) return; const was = b.textContent; b.textContent = "Copied"; setTimeout(() => (b.textContent = was), 1300); }, () => toast("Copying isn't allowed here"));
  function look() { root.classList.toggle("os", !!OS); body.classList.toggle("os", !!OS); if (!OS) return; let p = {}; try { p = JSON.parse(localStorage.getItem("mh_os")) || {}; } catch {} root.classList.toggle("light", p.theme === "light"); root.style.setProperty("--accent", p.accent || "#2f7df6"); root.style.setProperty("--on", getComputedStyle(parent.document.documentElement).getPropertyValue("--on-accent") || "#fff"); if (OS.grab) root.style.setProperty("--ctl", "140px"); }
  look(); addEventListener("storage", (e) => { if (e.key === "mh_os") look(); });

  /* ---------- Markdown: everything is escaped before any tag is added ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const WORDS = new Set("abstract and as assert async await bool boolean break case catch char class const continue def default del do double elif else enum export extends extern false False final finally float fn for from func function global if impl implements import in include instanceof int interface is lambda let long match mut namespace new nil None not null or package pass private protected public pub raise return self short signed static struct super switch this throw throws trait true True try type typeof undefined union unsigned use using var virtual void while with yield SELECT FROM WHERE INSERT INTO UPDATE DELETE JOIN ON GROUP ORDER BY LIMIT CREATE TABLE VALUES SET AND OR NOT NULL".split(" "));
  function paint(code, lang) {
    if (/^(text|txt|plain)?$/.test(lang) && code.length > 4000) return esc(code);
    const hash = /^(py|python|sh|bash|shell|zsh|ruby|rb|yaml|yml|toml|r|perl|make)$/i.test(lang), re = new RegExp(`(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*${hash ? "|#[^\\n]*" : ""}|<!--[\\s\\S]*?-->)|("""[\\s\\S]*?"""|"(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|\\b(\\d[\\w.]*)\\b|([A-Za-z_$][\\w$]*)(?=(\\s*\\()?)`, "g");
    let out = "", at = 0, m; while ((m = re.exec(code))) { out += esc(code.slice(at, m.index)); const t = m[0], c = m[1] ? "tc" : m[2] ? "ts" : m[3] ? "tn" : WORDS.has(t) ? "tk" : m[5] ? "tf" : ""; out += c ? `<span class="${c}">${esc(t)}</span>` : esc(t); at = m.index + t.length; }
    return out + esc(code.slice(at));
  }
  const math = (src, display) => { try { if (window.katex) return katex.renderToString(src.trim(), { displayMode: display, throwOnError: false, strict: false, trust: false, maxSize: 20, maxExpand: 500 }); } catch {} return `<code>${esc(src.trim())}</code>`; };
  function md(src) {
    const keep = [], hold = (h) => `\u0001${keep.push(h) - 1}\u0002`; src = String(src).replace(/[\u0001\u0002]/g, "").replace(/\r/g, "");
    src = src.replace(/^([ \t]*)```([\w+#-]*)[^\n]*\n([\s\S]*?)(?:^[ \t]*```[ \t]*$|$(?![\s\S]))/gm, (_, pad, lang, code) => { code = code.replace(/\n$/, ""); if (pad) code = code.replace(new RegExp("^" + pad, "gm"), ""); return `\n${pad}${hold(`<div class="code"><div><span>${esc(lang || "code")}</span><button type="button" data-copycode>Copy</button></div><pre><code>${paint(code, lang)}</code></pre></div>`)}\n`; })
      .replace(/(`+)([^\n]*?[^`])\1(?!`)/g, (_, t, c) => hold(`<code>${esc(c.trim())}</code>`))
      .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a, b) => hold(math(a ?? b, true))).replace(/\\\(([\s\S]+?)\\\)/g, (_, a) => hold(math(a, false)))
      .replace(/(^|[^\\$\w])\$(?![\s$])([^$\n]*?[^\s$\\])\$(?![\w$])/g, (_, b, a) => (/^[\d,.]+$/.test(a) && !b ? _ : b + hold(math(a, false))));
    const inl = (t) => esc(t).replace(/\\([*_`#$[\]()~>-])/g, (_, c) => hold(c)).replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,!?):;])/g, (_, l, u, b) => hold(`<a href="${u || b}" target="_blank" rel="noopener noreferrer">${l || b}</a>`))
      .replace(/\*\*\*([^\n]+?)\*\*\*/g, "<b><i>$1</i></b>").replace(/\*\*([^\n]+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(>])\*([^*\s][^*\n]*)\*/g, "$1<i>$2</i>").replace(/(^|[\s(])_([^_\s][^_\n]*)_(?=[\s).,!?:;]|$)/g, "$1<i>$2</i>").replace(/~~([^~\n]+)~~/g, "<s>$1</s>");
    const lines = src.split("\n"), cells = (l) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => inl(c.trim().replace(/\\\|/g, "|")));
    function block(from, to) {
      let out = "", para = []; const flush = () => { if (para.length) out += `<p>${para.map(inl).join("<br>")}</p>`; para = []; };
      for (let i = from; i < to; i++) {
        const l = lines[i]; let m;
        if (!l.trim()) { flush(); continue; }
        if (/^\s*\u0001\d+\u0002\s*$/.test(l)) { flush(); out += l.trim(); continue; }
        if ((m = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/.exec(l))) { flush(); const n = Math.min(4, Math.max(2, m[1].length)); out += `<h${n}>${inl(m[2])}</h${n}>`; continue; }
        if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out += "<hr>"; continue; }
        if (l.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || "") && (lines[i + 1] || "").includes("-") && i + 1 < to) { flush(); let t = `<div class="tbl"><table><tr>${cells(l).map((c) => `<th>${c}</th>`).join("")}</tr>`; i += 2; while (i < to && lines[i].includes("|")) t += `<tr>${cells(lines[i++]).map((c) => `<td>${c}</td>`).join("")}</tr>`; i--; out += t + "</table></div>"; continue; }
        if (/^\s*>/.test(l)) { flush(); const a = i; while (i < to && /^\s*>/.test(lines[i])) { lines[i] = lines[i].replace(/^\s*>\s?/, ""); i++; } out += `<blockquote>${block(a, i)}</blockquote>`; i--; continue; }
        if ((m = /^(\s*)([-*+]|(\d+)[.)])\s+/.exec(l))) {
          flush(); const pad = m[1].length, tag = m[3] ? "ol" : "ul"; let t = `<${tag}${m[3] && m[3] !== "1" ? ` start="${+m[3]}"` : ""}>`;
          while (i < to) {
            const n = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]); if (!n || n[1].length < pad || n[1].length > pad + 1 || /\d/.test(n[2]) !== (tag === "ol")) break; let j = i + 1;
            while (j < to && (/^\s*$/.test(lines[j]) ? /^\s{2,}\S/.test(lines[j + 1] || "") : /^(\s*)/.exec(lines[j])[1].length > pad + 1)) j++;
            const inner = i + 1 < j ? block(i + 1, j) : ""; t += `<li>${inl(n[3])}${inner}</li>`; i = j; while (i < to && !lines[i].trim() && /^\s*([-*+]|\d+[.)])\s/.test(lines[i + 1] || "")) i++;
          } i--; out += t + `</${tag}>`; continue;
        }
        para.push(l.trim());
      } flush(); return out;
    }
    let html = block(0, lines.length); for (let i = 0; i < 5 && html.includes("\u0001"); i++) html = html.replace(/\u0001(\d+)\u0002/g, (_, n) => keep[n] ?? ""); return html;
  }

  /* ---------- state ---------- */
  let chats = store.get("ai.chats", []), memories = store.get("ai.mem", []), pick = store.get("ai.pick", { provider: "auto", model: "" }), providers = null, cur = null, busy = null, pending = [], q = "";
  const chat = () => chats.find((c) => c.id === cur), save = () => store.set("ai.chats", chats.slice(0, 200).map((c) => ({ ...c, msgs: c.msgs.map(({ images, ...m }) => m) }))) || toast("This browser is out of space for chats"); // pictures stay in memory only
  const MEM = /<memory>([\s\S]*?)<\/memory>/g, visible = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(MEM, "").replace(/<memory>[\s\S]*$/, "").replace(/<(m(e(m(o(r(y)?)?)?)?)?|th?i?n?k?)?$/, "").trim();
  const when = (c) => c.at || (parseInt(c.id, 36) > 1.5e12 && parseInt(c.id, 36) < 4e12 ? parseInt(c.id, 36) : 0);
  const input = $("#ask textarea"), log = $("#log"), talk = $("#talk");

  /* ---------- chat list ---------- */
  function drawList() {
    const day = new Date().setHours(0, 0, 0, 0), groupOf = (c) => { const t = when(c); return c.pin ? "Pinned" : t >= day ? "Today" : t >= day - 864e5 ? "Yesterday" : t >= day - 6048e5 ? "Last 7 days" : t >= day - 2592e6 ? "Last 30 days" : "Older"; };
    const want = q.toLowerCase(), list = chats.filter((c) => !want || c.title.toLowerCase().includes(want) || c.msgs.some((m) => m.content.toLowerCase().includes(want))).sort((a, b) => !!b.pin - !!a.pin || when(b) - when(a)); let g = "";
    $("#list").replaceChildren(...list.flatMap((c) => { const n = groupOf(c), head = n !== g && el("h2", { textContent: (g = n) }), b = el("button", { type: "button", textContent: c.title, title: c.title, onclick: () => openChat(c.id) });
      return [head, el("div", { className: "chat" + (c.id === cur ? " on" : ""), data: { id: c.id } }, b, el("button", { type: "button", className: "ico", aria: { label: "Options for " + c.title }, onclick: (e) => chatMenu(c, e.currentTarget) }, svg("M5 12h.01M12 12h.01M19 12h.01")))]; }).filter(Boolean));
    if (!list.length) $("#list").append(el("p", { textContent: want ? "No chats match that." : "Your chats will be listed here." }));
  }
  function openChat(id) { if (busy) return toast("Wait for the answer, or stop it"); cur = id; drawList(); draw(); log.scrollTop = log.scrollHeight; if (innerWidth <= 760) body.classList.add("folded"); if (matchMedia("(pointer:fine)").matches) input.focus(); }
  function chatMenu(c, b) { menu(b, [["Rename", () => { const row = $(`[data-id="${CSS.escape(c.id)}"]`), i = el("input", { value: c.title, maxLength: 80, aria: { label: "Chat name" } }); let off = false; const end = (ok) => { if (off) return; off = true; if (ok && i.value.trim()) { c.title = i.value.trim(); save(); } drawList(); }; i.onblur = () => end(true); i.onkeydown = (e) => { if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); }; row.replaceChildren(i); i.focus(); i.select(); }],
    [c.pin ? "Unpin" : "Pin to top", () => { c.pin = !c.pin; save(); drawList(); }], ["Copy whole chat", () => { copy(c.msgs.map((m) => (m.role === "user" ? "You: " : "AI: ") + visible(m.content)).join("\n\n")); toast("Chat copied"); }],
    ["Delete", () => { if (busy && cur === c.id) return toast("Stop the answer first"); chats = chats.filter((x) => x !== c); if (cur === c.id) cur = null; save(); drawList(); draw(); toast("Chat deleted"); }]]); }

  /* ---------- menus ---------- */
  const closeMenu = () => document.querySelectorAll(".menu").forEach((m) => m.remove());
  function menu(at, items, custom) { closeMenu(); const m = el("div", { className: "menu" }, ...(custom || items.map(([t, fn, on]) => (fn ? el("button", { type: "button", textContent: t, className: on ? "on" : "", onclick: () => { closeMenu(); fn(); } }) : el("h3", { textContent: t }))))); body.append(m); const r = at.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + "px"; m.style.top = (r.bottom + 6 + m.offsetHeight > innerHeight ? Math.max(8, r.top - m.offsetHeight - 6) : r.bottom + 6) + "px"; return m; }
  addEventListener("pointerdown", (e) => { if (!e.target.closest(".menu")) closeMenu(); }, true);

  /* ---------- models ---------- */
  async function loadModels() { try { const r = await fetch("/api/ai/models"); providers = r.ok ? (await r.json()).providers || [] : null; } catch { providers = null; } drawModel(); if (!chat()) draw(); }
  const chosen = () => providers?.find((p) => p.id === pick.provider), nice = (n) => n.split("/").pop().replace(/:free$/, "");
  function drawModel() { const p = chosen(); $("#model b").textContent = !providers ? "Math Hacks AI" : !providers.length ? "Math Hacks AI" : p ? nice(p.models.includes(pick.model) ? pick.model : p.default) : "Automatic"; $("#model span").textContent = !providers ? "Can't reach the server" : !providers.length ? "Not set up yet" : p ? p.label : "picks the best one available"; $("#model svg").style.display = providers?.length ? "" : "none"; }
  $("#model").onclick = (e) => {
    if (!providers) return loadModels(); if (!providers.length) return; const choose = (provider, model) => { pick = { provider, model }; store.set("ai.pick", pick); drawModel(); }, find = el("input", { type: "search", placeholder: "Search models", aria: { label: "Search models" } }), box = el("div");
    const fill = () => { const w = find.value.toLowerCase(), b = (t, fn, on) => el("button", { type: "button", textContent: t, className: on ? "on" : "", onclick: () => { closeMenu(); fn(); } }); box.replaceChildren(...[!w && b("Automatic", () => choose("auto", ""), !chosen()), ...providers.flatMap((p) => { const l = p.models.filter((n) => n.toLowerCase().includes(w)); return l.length ? [el("h3", { textContent: p.label }), ...l.map((n) => b(nice(n), () => choose(p.id, n), p === chosen() && n === (p.models.includes(pick.model) ? pick.model : p.default)))] : []; })].filter(Boolean)); };
    find.oninput = fill; fill(); menu(e.currentTarget, null, [find, box]); find.focus();
  };

  /* ---------- conversation ---------- */
  const STARTS = [["Solve $3x^2 - 12x + 9 = 0$ step by step", "Solve 3x² − 12x + 9 = 0 step by step"], ["Explain why $\\int \\frac{1}{x}\\,dx = \\ln|x| + C$", "Explain why the integral of 1/x is ln|x| + C"], ["Quiz me on World War II, one question at a time"], ["Find the bug in my code"]];
  function node(m, i, c) {
    const mine = m.role === "user", last = i === c.msgs.length - 1, live = busy && last && !mine, box = el("article", { className: "msg " + (mine ? "me" : "ai") }), b = (t, fn) => el("button", { type: "button", textContent: t, onclick: fn });
    if (mine) {
      if (m.images?.length) box.append(el("div", { className: "pics" }, ...m.images.map((src) => el("img", { src, alt: "Attached picture" })))); box.append(el("div", { className: "say", textContent: m.content }));
      box.append(el("div", { className: "tools" }, b("Copy", (e) => copy(m.content, e.currentTarget)), b("Edit", () => { if (busy) return; const t = el("textarea", { value: m.content, maxLength: 12000 }), go = () => { if (!t.value.trim()) return; m.content = t.value.trim(); c.msgs.length = i + 1; run(c); }; t.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } if (e.key === "Escape") draw(); }; box.replaceChildren(t, el("div", { className: "tools", style: "opacity:1" }, b("Cancel", () => draw()), b("Send", go))); t.focus(); }))); return box;
    }
    const text = visible(m.content), out = el("div", { className: "md" }); out.innerHTML = md(text); if (live && !text) out.append(el("span", { className: "wait", role: "status", ariaLabel: m.content.includes("<think>") ? "Thinking" : "Waiting for the answer" })); box.append(out);
    if (m.error) box.append(el("div", { className: "err" }, m.error, last && !busy ? b("Try again", () => again(c)) : null));
    if (!live && text) box.append(el("div", { className: "tools" }, b("Copy", (e) => copy(text, e.currentTarget)), last ? b("Try again", () => again(c)) : null, m.via ? el("span", { textContent: m.via }) : null)); return box;
  }
  const again = (c) => { if (busy) return; while (c.msgs.length && c.msgs.at(-1).role !== "user") c.msgs.pop(); if (c.msgs.length) run(c); };
  function draw() {
    const c = chat(), empty = !c?.msgs.length; body.classList.toggle("empty", empty); OS?.title(window, c?.title || "AI"); document.title = c?.title || "Math Hacks AI"; button();
    if (!empty) { talk.replaceChildren(...c.msgs.map((m, i) => node(m, i, c))); return; }
    talk.replaceChildren(); const h = new Date().getHours(), off = providers && !providers.length; $("#hello").textContent = h < 5 ? "Working late?" : h < 12 ? "Good morning. What are we solving?" : h < 18 ? "Good afternoon. What are we solving?" : "Good evening. What are we solving?";
    $("#starts").classList.toggle("off", !!off);
    if (off) { const s = el("div", { className: "setup" }); s.innerHTML = "<b>The AI needs a key before it can answer</b>Whoever runs this server adds one, for example <code>GROQ_API_KEY</code> or <code>GOOGLE_API_KEY</code>, in the server's settings and restarts it. Both companies offer free keys. The README lists every supported one."; $("#starts").replaceChildren(...(quizzes ? [el("button", { type: "button", className: "quizme", onclick: quizAsk }, "Make a quiz")] : [s])); if (quizzes) $("#starts").classList.remove("off"); }
    else $("#starts").replaceChildren(...(quizzes ? [el("button", { type: "button", className: "quizme", onclick: quizAsk }, "Make a quiz")] : []), ...STARTS.map(([show, ask]) => { const b = el("button", { type: "button", onclick: () => { if (/bug/.test(show)) { input.value = "Find the bug in this code:\n\n"; grow(); input.focus(); } else send(ask || show); } }); b.innerHTML = md(show).replace(/^<p>|<\/p>$/g, ""); return b; }));
  }
  // A quiz about anything: the questions come back in a fixed shape (lib/jsonai.js), so they can be buttons.
  let quizzes = false; fetch("/api/ai/status").then((r) => r.json()).then((j) => { quizzes = !!j.quiz; if (quizzes) draw(); }).catch(() => {});
  function quizAsk() {
    const d = el("dialog", { className: "quiz" }), q = el("input", { type: "text", placeholder: "Photosynthesis, chapter 4 of Gatsby, fractions", maxLength: 300, aria: { label: "What should the quiz be about?" } }), n = el("select", { aria: { label: "How many questions" } }, ...[3, 5, 10].map((v) => el("option", { value: v, textContent: v + " questions", selected: v === 5 }))), err = el("p", { className: "err", hidden: true }), go = el("button", { className: "go", textContent: "Make it" });
    const f = el("form", {}, el("h2", { textContent: "What should the quiz be about?" }), q, err, el("div", { className: "row" }, n, el("span", { className: "gap" }), el("button", { type: "button", textContent: "Close", onclick: () => d.close() }), go)); d.append(f); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); q.focus();
    f.onsubmit = async (e) => { e.preventDefault(); if (!q.value.trim()) return q.focus(); go.disabled = true; go.textContent = "Writing it"; err.hidden = true; let j = {}; try { const r = await fetch("/api/ai/quiz", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ topic: q.value, count: +n.value }) }); j = await r.json(); if (!r.ok) throw new Error(j.error); } catch (x) { err.textContent = x.message || "The quiz didn't work out. Try again."; err.hidden = false; go.disabled = false; go.textContent = "Make it"; return; } if (d.open) quizRun(d, j); };
  }
  function quizRun(d, quiz) {
    let i = 0, right = 0; const step = () => { const x = quiz.questions[i], say = el("p", { className: "why", role: "status" }), next = el("button", { type: "button", className: "go", textContent: i + 1 < quiz.questions.length ? "Next question" : "See my score", hidden: true, onclick: () => { i++; i < quiz.questions.length ? step() : end(); } }), opts = x.choices.map((c, k) => el("button", { type: "button", className: "opt", textContent: c, onclick: () => { const ok = k === x.answer; if (ok) right++; opts.forEach((b, m) => { b.disabled = true; if (m === x.answer) b.classList.add("yes"); else if (m === k) b.classList.add("no"); }); say.textContent = (ok ? "Right. " : "Not quite. ") + x.why; next.hidden = false; next.focus(); } })); d.replaceChildren(el("div", { className: "bar" }, el("i", { style: "width:" + i / quiz.questions.length * 100 + "%" })), el("small", { textContent: quiz.title + ", question " + (i + 1) + " of " + quiz.questions.length }), el("h2", { textContent: x.question }), ...opts, say, el("div", { className: "row" }, el("button", { type: "button", textContent: "Close", onclick: () => d.close() }), el("span", { className: "gap" }), next)); };
    const end = () => d.replaceChildren(el("h2", { textContent: right + " of " + quiz.questions.length + " right" }), el("p", { className: "why", textContent: right === quiz.questions.length ? "Every single one." : "The AI can be wrong too, so check anything that surprises you." }), el("div", { className: "row" }, el("button", { type: "button", textContent: "Close", onclick: () => d.close() }), el("span", { className: "gap" }), el("button", { type: "button", textContent: "Again", onclick: () => { i = right = 0; step(); } }), el("button", { type: "button", className: "go", textContent: "New quiz", onclick: () => { d.close(); quizAsk(); } }))); step();
  }
  const near = () => log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  log.addEventListener("scroll", () => { $("#down").hidden = near(); }, { passive: true }); $("#down").onclick = () => log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
  async function run(c) {
    const reply = { role: "assistant", content: "" }; c.msgs.push(reply); c.at = Date.now(); busy = new AbortController(); drawList(); draw(); log.scrollTop = log.scrollHeight; let queued = false;
    const show = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (chat() !== c || !busy) return; const stick = near(); talk.lastElementChild.replaceWith(Object.assign(node(reply, c.msgs.length - 1, c), { style: "animation:none" })); if (stick) log.scrollTop = log.scrollHeight; }); };
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, signal: busy.signal, body: JSON.stringify({ messages: c.msgs.slice(0, -1).filter((m) => m.content).map((m) => ({ role: m.role, content: m.role === "assistant" ? visible(m.content) : m.content, images: m.images })), memories, provider: chosen() ? pick.provider : "auto", model: chosen() ? pick.model || chosen().default : "" }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error || "The AI couldn't answer."); const rd = res.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf("\n\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); if (!line.startsWith("data:")) continue; const d = JSON.parse(line.slice(5)); if (d.meta) reply.via = `${nice(d.meta.model)}, ${d.meta.provider}`; if (d.t) reply.content += d.t; if (d.error) reply.error = d.error; show(); } }
    } catch (e) { if (e.name !== "AbortError") reply.error = /fetch|network/i.test(e.message) ? "The connection dropped. Check your internet and try again." : e.message; }
    busy = null; for (const m of reply.content.matchAll(MEM)) { const f = m[1].trim().slice(0, 300); if (f && !memories.includes(f)) memories.push(f); } store.set("ai.mem", memories = memories.slice(-50));
    if (!reply.content && !reply.error) c.msgs.pop(); const stick = near(); save(); drawList(); draw(); if (stick) log.scrollTop = log.scrollHeight;
  }
  function send(text) {
    text = text.trim(); if ((!text && !pending.length) || busy) return; text ||= "What is in this picture?"; let c = chat(); if (!c) { c = { id: Date.now().toString(36), title: text.replace(/\s+/g, " ").slice(0, 60), msgs: [] }; chats.unshift(c); cur = c.id; }
    c.msgs.push({ role: "user", content: text.slice(0, 12000), images: pending.length ? pending : undefined }); pending = []; tray(); input.value = ""; grow(); run(c);
  }
  function button() { const b = $("#send"); b.classList.toggle("stop", !!busy); b.replaceChildren(svg(busy ? "M5 5h14v14H5z" : "M12 19V5M6 11l6-6 6 6")); b.setAttribute("aria-label", busy ? "Stop" : "Send"); b.disabled = !busy && !input.value.trim() && !pending.length; }
  const grow = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 220) + "px"; button(); };
  input.oninput = grow; input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) send(input.value); } }; $("#ask").onsubmit = (e) => { e.preventDefault(); busy ? busy.abort() : send(input.value); };
  talk.onclick = (e) => { const b = e.target.closest("[data-copycode]"); if (b) return copy(b.closest(".code").querySelector("pre").textContent, b); const a = e.target.closest("a[href]"); if (a && OS) { e.preventDefault(); OS.open("browser", a.href); } };

  /* ---------- pictures, symbols, memory ---------- */
  function tray() { $("#tray").hidden = !pending.length; $("#tray").replaceChildren(...pending.map((src, i) => el("button", { type: "button", aria: { label: "Remove picture" }, onclick: () => { pending.splice(i, 1); tray(); } }, el("img", { src, alt: "" })))); button(); }
  async function add(files) { for (const f of files) { if (!f.type.startsWith("image/")) { toast("Only pictures can be added"); continue; } if (pending.length >= 4) { toast("Up to 4 pictures at a time"); break; } try { const b = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(b.width, b.height)), cv = el("canvas", { width: Math.round(b.width * k), height: Math.round(b.height * k) }), g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(b, 0, 0, cv.width, cv.height); pending.push(cv.toDataURL("image/jpeg", .82)); } catch { toast("Couldn't read that picture"); } } tray(); }
  $("#clip").onclick = () => $("#file").click(); $("#file").onchange = (e) => { add([...e.target.files]); e.target.value = ""; }; input.addEventListener("paste", (e) => { if (e.clipboardData.files.length) { e.preventDefault(); add([...e.clipboardData.files]); } }); addEventListener("dragover", (e) => e.preventDefault()); addEventListener("drop", (e) => { e.preventDefault(); add([...e.dataTransfer.files]); });
  $("#sym").onclick = (e) => { const m = menu(e.currentTarget, null, [el("div", { className: "keys" }, ..."² ³ √ π θ ∞ ± × ÷ ≤ ≥ ≠ ≈ ∫ ∑ Δ α β λ μ σ ° → ∈".split(" ").map((s) => el("button", { type: "button", textContent: s, onclick: () => { input.setRangeText(s, input.selectionStart, input.selectionEnd, "end"); input.focus(); grow(); } })))]); m.onpointerdown = (ev) => ev.preventDefault(); };
  $("#mem").onclick = () => { const d = el("dialog"), fill = () => d.replaceChildren(el("h2", { textContent: "Memory" }), el("p", { textContent: memories.length ? "Things the AI remembers about you. They're kept on this device and sent along with your questions." : "Nothing yet. When you mention something lasting, like your grade or a goal, the AI can remember it for later chats." }), el("ul", {}, ...memories.map((f, i) => el("li", {}, f, el("button", { type: "button", textContent: "Forget", onclick: () => { memories.splice(i, 1); store.set("ai.mem", memories); fill(); } })))), el("div", { className: "end" }, memories.length ? el("button", { type: "button", textContent: "Forget everything", onclick: () => { store.set("ai.mem", memories = []); fill(); } }) : null, el("button", { type: "button", textContent: "Done", onclick: () => d.close() }))); fill(); d.onclose = () => d.remove(); d.onclick = (e) => { if (e.target === d) d.close(); }; body.append(d); d.showModal(); };

  const fresh = () => { if (busy) return toast("Wait for the answer, or stop it"); cur = null; drawList(); draw(); if (innerWidth <= 760) body.classList.add("folded"); input.focus(); };
  $("#new").onclick = fresh; $("#fold").onclick = () => { body.classList.add("folded"); store.set("ai.fold", 1); grab(); }; $("#unfold").onclick = () => { body.classList.remove("folded"); store.set("ai.fold", 0); grab(); }; $("#veil").onclick = () => body.classList.add("folded"); $("#find input").oninput = (e) => { q = e.target.value.trim(); drawList(); };
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyO") { e.preventDefault(); fresh(); } });
  function grab() { if (!OS?.grab) return; const r = $("#top .gap").getBoundingClientRect(); OS.grab(window, r.left, innerWidth - r.right, 52); }
  addEventListener("resize", grab); if (store.get("ai.fold", 0) || innerWidth <= 760) body.classList.add("folded");
  window.AIPage = { md, ask: (t) => { cur = null; draw(); send(t); }, fresh }; addEventListener("load", () => { draw(); grab(); });
  drawList(); draw(); button(); loadModels(); if (matchMedia("(pointer:fine)").matches) input.focus();
})();
