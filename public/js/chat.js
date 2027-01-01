/* Math Hacks live chat: channels, replies, reactions, typing, edit/delete, emoji and GIFs. */
window.mhTicket = async (uid) => { const r = await fetch("/api/acct/ticket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid }), signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error("HTTP " + r.status); return (await r.json()).ticket; };
(() => {
  const root = $("#v-chat"), box = $("#chMsgs"), input = $("#chIn"), pop = $("#chPop");
  const EMOJI = "😀 😂 🤣 😊 😍 😎 🤔 😅 😭 😤 😴 🤯 🥳 😇 🙃 😬 👍 👎 👏 🙌 🙏 💪 🤝 👀 🔥 ✨ 🎉 💯 ❤️ 💔 💀 🤡 🐐 🐸 🐱 🐶 🍕 🍔 🌮 🍿 ⚽ 🏀 🎮 🎧 🎵 📚 ✏️ 🧠 ➕ ➖ ✖️ ➗ 📐 📏 ✅ ❌ ❓ ❗".split(" ");
  let secret = store.get("chatKey", "");
  if (!secret) { secret = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join(""); store.set("chatKey", secret); }
  let name = store.get("name", "") || "Guest" + (1000 + Math.floor(Math.random() * 9000));
  store.set("name", name);
  let chan = store.get("chan", "general"), es = null, me = "", channels = [], reactions = [], msgs = [], members = [];
  let replying = null, editing = null, typing = new Map(), lastTyped = 0;
  const unread = new Set(), FACES = { general: "👋", "math-help": "🧮", games: "🎮", music: "🎧", "off-topic": "🍿" };
  let sound = store.get("chatSound", true), mod = sessionStorage.getItem("chatMod") || "", query = "", missed = 0, firstNew = 0, audio = null;
  let favs = store.get("gifFavs", []);
  const viaServer = (u) => "/api/gif?u=" + encodeURIComponent(u); // GIFs load from this site, not from the GIF service
  const atBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const beep = () => {
    if (!sound) return;
    try {
      audio ||= new AudioContext(); const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.frequency.value = 880; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.25);
    } catch {}
  };
  const pinged = (m) => m.uid !== me && (new RegExp(`@${name.replace(/ /g, "")}\\b`, "i").test(m.text) || m.replyTo?.name === name);

  const label = (id) => { const c = channels.find((x) => x.id === id); return id === "discord" ? c?.label || "Discord" : (id[0].toUpperCase() + id.slice(1)).replace(/-/g, " "); };
  const DISCORD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" stroke="none" d="M19.3 5.300A17 17 0 0 0 15.1 4l-.6 1.200a15.7 15.7 0 0 0-5 0L8.9 4a17 17 0 0 0-4.2 1.300C2 9.3 1.3 13.2 1.7 17a17 17 0 0 0 5.2 2.600l1.1-1.800a11 11 0 0 1-1.7-.8l.4-.3a12.2 12.2 0 0 0 10.6 0l.4.3a11 11 0 0 1-1.7.8l1.1 1.800a17 17 0 0 0 5.2-2.600c.5-4.4-.7-8.3-3-11.700zM8.7 14.700c-1 0-1.9-.9-1.9-2.100s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.100zm6.6 0c-1 0-1.9-.9-1.9-2.100s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.100z"/></svg>';
  const tagOf = (id) => label(id).toLowerCase().replace(/ /g, "-");
  const room = (id) => (id === "discord" ? DISCORD : FACES[id] || "💬"), ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "now" : m < 60 ? m + "m" : m < 1440 ? Math.round(m / 60) + "h" : m < 10080 ? Math.round(m / 1440) + "d" : Math.round(m / 10080) + "w"; };
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  // Original avatar decorations, drawn as SVG
  const ring = (n, r, draw) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${(360 / n) * i} 50 50) translate(50 ${50 - r})">${draw(i)}</g>`).join("");
  const circle = (c, w, dash = "") => `<circle cx="50" cy="50" r="40" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="${dash}"/>`;
  const DECOR = {
    orbit: circle("#38bdf8", 2.5, "90 36") + ring(3, 40, (i) => `<circle r="${6 - i}" fill="#e0f2fe"/>`),
    bubbles: ring(11, 41, (i) => `<circle r="${3 + (i * 5) % 6}" fill="#67e8f955" stroke="#a5f3fc" stroke-width="1.5"/>`),
    crown: circle("#fbbf24", 3) + `<path d="M28 18 25 1l13 9L50 0l12 10 13-9-3 17q-22-9-44 0z" fill="#fbbf24" stroke="#fef3c7" stroke-width="1.5"/>`,
    leaves: ring(14, 42, (i) => `<path d="M-9 0Q0-9 9 0Q0 7-9 0z" fill="${i % 2 ? "#4ade80" : "#15803d"}"/>`),
    storm: circle("#818cf8", 2) + ring(6, 42, () => `<path d="M2-9-6 2h5l-3 9 10-13H1z" fill="#fde047"/>`),
    night: circle("#312e81", 5) + ring(9, 42, (i) => i ? `<path d="M0-6 1.6-1.6 6 0 1.6 1.6 0 6-1.6 1.6-6 0-1.6-1.6z" fill="#fff" transform="scale(${0.5 + (i % 3) / 3})"/>` : `<path d="M3-10a10 10 0 1 0 7 15A9 9 0 0 1 3-10z" fill="#fde68a"/>`),
    pixel: ring(24, 42, (i) => `<rect x="-4" y="-4" width="8" height="8" fill="hsl(${i * 15},90%,62%)"/>`),
    prism: ["#f43f5e", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"].map((c, i) => `<circle cx="50" cy="50" r="40" fill="none" stroke="${c}" stroke-width="7" pathLength="100" stroke-dasharray="20 80" stroke-dashoffset="${-i * 20}"/>`).join(""),
  };
  let decor = store.get("chatDecor", ""), font = store.get("chatFont", "Default"), color = store.get("chatColor", ""), plate = store.get("chatPlate", ""), fx = store.get("chatFx", "");
  const FONTS = { Default: "inherit", Serif: "Georgia,serif", Mono: "ui-monospace,monospace", Rounded: "ui-rounded,'Trebuchet MS',sans-serif", Script: "'Segoe Script','Brush Script MT',cursive", Heavy: "Impact,'Arial Black',sans-serif" };
  const nameStyle = (f, c) => `font-family:${FONTS[f] || "inherit"};color:${/^#[0-9a-f]{6}$/i.test(c) ? c : "#d6d6d7"}`;
  const silver = "#d6d6d7";
  Object.assign(DECOR, {
    halo: `<ellipse cx="50" cy="8" rx="28" ry="8" fill="none" stroke="#fff" stroke-width="4"/>` + circle(silver, 2),
    wings: circle(silver, 2.5) + [1, -1].map((x) => `<path transform="translate(50 50) scale(${x} 1)" d="M38-6 58-26 53-9l8-3-10 14 7 0-17 14z" fill="${silver}"/>`).join(""),
    laurel: ring(16, 42, (i) => i === 0 ? "" : `<path d="M-8 0Q0-7 8 0Q0 5-8 0z" fill="${i % 2 ? silver : "#8a8a90"}"/>`),
    chrome: circle("#6b6b72", 7) + circle("#fff", 3, "50 30 12 30"),
  });
  for (const [k, v] of Object.entries(Goods.DECOR)) DECOR[k] = v[3];
  const framed = (html, d) => Object.hasOwn(DECOR, d) ? `<span class="dx-deco d-${d}">${html}${Goods.strip(d) || `<svg viewBox="0 0 100 100" aria-hidden="true">${DECOR[d]}</svg>`}</span>` : html;
  const face = (n, bot) => bot ? `<div class="dx-av bot">✦</div>` : `<div class="dx-av" style="background:linear-gradient(145deg,hsl(${hue(n)} 72% 58%),hsl(${(hue(n) + 34) % 360} 68% 40%))">${esc(n[0].toUpperCase())}</div>`;
  const avatar = (n, bot, d) => framed(face(n, bot), d);
  const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const day = (ts) => new Date(ts).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

  async function post(path, body) {
    try {
      const r = await fetch("/api/room/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ch: chan, uid: secret, name, decor, fx, font, color, ...body }) });
      if (r.ok) return true;
      toast((await r.json().catch(() => ({}))).error || "That didn't work");
    } catch { toast("Couldn't reach chat. Check your connection."); }
    return false;
  }

  const I = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`, IC = { react: I("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14c.8 1.5 2 2.3 3.5 2.300s2.7-.8 3.5-2.300M9 9.500v.5M15 9.500v.5"), reply: I("M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"), pin: I("M9 3h6l-1 7 4 4H6l4-4zM12 14v7"), edit: I("M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"), delete: I("M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13") };
  // Only pictures from Discord's own servers, which the server checked too.
  const fromDiscord = (u) => (/^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//.test(u || "") ? u : "");
  const photo = (m) => (fromDiscord(m.pic) ? `<div class="dx-av"><img src="${esc(m.pic)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>` : avatar(m.name, m.bot, m.decor));
  const joined = (a, b) => a && b && !b.replyTo && a.uid === b.uid && a.name === b.name && b.ts - a.ts < 300000 && day(a.ts) === day(b.ts);
  const stamp = (ts) => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5); return (d === 0 ? "" : d === 1 ? "Yesterday " : d < 7 ? new Date(ts).toLocaleDateString([], { weekday: "long" }) + " " : new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" }) + " ") + clock(ts); };
  function msgHtml(m, prev) {
    const first = !joined(prev, m), mine = m.uid === me, ping = pinged(m), big = /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\s){1,12}$/u.test(m.text);
    const reacts = Object.entries(m.reactions).map(([e, who]) => `<button type="button" class="dx-react ${who.includes(me) ? "on" : ""}" data-react="${e}">${e}<b>${who.length}</b></button>`).join("");
    const body = editing === m.id
      ? `<textarea class="dx-edit" rows="2" maxlength="4000">${esc(m.text)}</textarea><small class="dx-hint">Enter to save, Esc to cancel</small>`
      : `${m.text ? `<div class="dx-text ${big ? "big" : ""}">${md(m.text).replace(/\|\|([^|<]+)\|\|/g, '<span class="dx-spoiler" tabindex="0">$1</span>')}${m.edited ? ' <span class="dx-edited">(edited)</span>' : ""}</div>` : ""}${(m.pics || []).map(fromDiscord).filter(Boolean).map((u) => `<img class="dx-gif" src="${esc(u)}" alt="Picture from ${esc(m.name)}" loading="lazy" referrerpolicy="no-referrer">`).join("")}${m.gif ? `<span class="dx-gifwrap"><img class="dx-gif" src="${viaServer(m.gif)}" alt="GIF" loading="lazy"><button class="dx-fav ${favs.includes(m.gif) ? "on" : ""}" data-fav="${esc(m.gif)}" title="Favorite GIF" aria-label="Favorite GIF">★</button></span>` : ""}`;
    const tag = m.bot ? "<em>APP</em>" : m.via === "discord" ? '<em class="dc">Discord</em>' : "", act = (n, label) => `<button type="button" data-act="${n}" title="${label}" aria-label="${label}">${IC[n]}</button>`;
    const t = new Date(m.ts), gone = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(m.ts).setHours(0, 0, 0, 0)) / 864e5), when = (gone === 0 ? "Today at " : gone === 1 ? "Yesterday at " : t.toLocaleDateString([], { month: "2-digit", day: "2-digit", year: "numeric" }) + " ") + clock(m.ts);
    return (!prev || day(prev.ts) !== day(m.ts) ? `<div class="dx-day"><span>${t.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}</span></div>` : "") +
      `<div class="dx-msg ${mine ? "mine" : ""} ${m.bot ? "bot" : ""} ${first ? "a" : ""} ${ping ? "ping" : ""}" data-id="${m.id}">
        ${m.replyTo ? `<button type="button" class="dx-reply" data-jump="${m.replyTo.id}"><b>@${esc(m.replyTo.name)}</b> ${esc(m.replyTo.text)}</button>` : ""}
        ${first ? photo(m) : `<span class="dx-time">${clock(m.ts)}</span>`}<div class="dx-body">${first ? `<div class="dx-head"><b style="${m.color || m.font ? nameStyle(m.font, m.color) : ""}">${esc(m.name)}</b>${tag}<span>${when}</span>${m.pinned ? "<span>Pinned</span>" : ""}</div>` : ""}${body}${reacts ? `<div class="dx-reacts">${reacts}</div>` : ""}${m.lost ? '<div class="dx-lost">Not sent to Discord</div>' : ""}</div>
        <div class="dx-actions">${act("react", "Add reaction")}${act("reply", "Reply")}${mod ? act("pin", m.pinned ? "Unpin" : "Pin") : ""}${mine ? act("edit", "Edit") : ""}${mine || mod ? act("delete", "Delete") : ""}</div>
      </div>`;
  }
  function render(toBottom) {
    const near = atBottom(), at = box.scrollTop;
    const info = channels.find((c) => c.id === chan);
    const q = query.toLowerCase();
    if (q) {
      const found = msgs.filter((m) => m.text.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
      box.innerHTML = `<div class="dx-start"><p>${found.length} result${found.length === 1 ? "" : "s"} for “${esc(query)}” in ${esc(label(chan))}</p></div>` + found.map((m) => msgHtml(m)).join("");
    } else {
      box.innerHTML = `<div class="dx-start hi"><div>#</div><h2>Welcome to #${esc(tagOf(chan))}!</h2><p>This is the start of the #${esc(tagOf(chan))} channel. ${esc(info?.topic || "")}</p>${msgs.length ? "" : `<div class="dx-ideas">${["👋 Hey everyone", "🎮 Who wants to play?", "@ai tell us a joke"].map((t) => `<button type="button" data-idea="${esc(t)}">${esc(t)}</button>`).join("")}</div>`}</div>` +
        msgs.map((m, i) => (m.id === firstNew ? '<div class="dx-new"><span>New</span></div>' : "") + msgHtml(m, msgs[i - 1], msgs[i + 1])).join("");
    }
    box.scrollTop = toBottom || (near && !q) ? box.scrollHeight : at;
    // GIFs change height when they load; stay pinned to the bottom if we were there.
    if (toBottom || (near && !q)) box.querySelectorAll(".dx-gif").forEach((i) => i.addEventListener("load", () => (box.scrollTop = box.scrollHeight), { once: true }));
    renderJump();
  }
  function renderJump() {
    const b = $("#chJump");
    if (atBottom()) { missed = 0; b.hidden = true; return; }
    b.hidden = false; b.textContent = missed ? `↓ ${missed} new message${missed > 1 ? "s" : ""}` : "↓ Jump to latest";
  }
  function renderSide() {
    const info = channels.find((c) => c.id === chan);
    $("#chList").innerHTML = '<div class="dx-label">Text channels</div>' + channels.map((c) => `<a class="dx-ch ${c.id === chan ? "on" : ""} ${unread.has(c.id) ? "unread" : ""}" data-ch="${c.id}" tabindex="0" title="${esc(c.topic || "")}"><i>${c.id === "discord" ? DISCORD : "#"}</i><span>${esc(tagOf(c.id))}</span></a>`).join("");
    $("#chTitle").textContent = tagOf(chan); const pic = $("#chTitle").closest("header").querySelector("i"); pic.textContent = "#"; $("#chTopic").textContent = info?.topic || ""; const inv = $("#chInvite"); inv.hidden = !info?.invite; if (info?.invite) inv.href = info.invite;
    input.placeholder = "Message #" + tagOf(chan);
    $("#chMe").innerHTML = avatar(name, false, decor) + `<span><b>${esc(name)}</b><small>Online</small></span>`;
  }
  function renderMembers() {
    $("#chN").textContent = members.filter((m) => !m.bot).length;
    $("#chMem").innerHTML = members.map((m) => `<button type="button" class="dx-member ${/^[a-z]+$/.test(m.plate || "") ? "np np-" + m.plate : ""}" data-who="${esc(m.id)}">${avatar(m.name, m.bot, m.decor)}<span style="${m.bot ? "" : nameStyle(m.font, m.color)}">${esc(m.name)}</span>${m.bot ? "<em>APP</em>" : ""}</button>`).join("");
  }
  function renderTyping() {
    const who = [...typing.values()].map((t) => t.name);
    $("#chTyping").textContent = !who.length ? "" : who.length > 2 ? "Several people are typing…" : `${who.join(" and ")} ${who.length > 1 ? "are" : "is"} typing…`;
  }
  const stopTyping = (id) => { clearTimeout(typing.get(id)?.timer); typing.delete(id); renderTyping(); };
  function renderReply() {
    $("#chReply").hidden = !replying;
    if (replying) $("#chReplyName").textContent = replying.name;
  }

  // Who you are goes in the body of a request and comes back as a ticket for one stream, so it is never part of an address.
  // A stream that drops comes back by itself, a little later each time, and what was on the page stays on the page.
  let turn = 0, tries = 0, again = 0;
  const lost = (mine) => { if (mine !== turn) return; es?.close(); tries++; $("#chTyping").textContent = navigator.onLine ? "Connection lost. Trying again…" : "You're offline. This picks up when you're back."; if (tries === 3 && !msgs.length) box.innerHTML = `<div class="dx-start"><div>!</div><h2>Chat isn't answering</h2><p>It keeps trying by itself.</p></div>`; again = setTimeout(connect, Math.min(15000, 700 * 2 ** tries), true); };
  addEventListener("online", () => { if (es && tries) { clearTimeout(again); connect(true); } });
  async function connect(quiet) {
    const mine = ++turn; clearTimeout(again); es?.close(); if (quiet !== true) { tries = 0; msgs = []; editing = replying = null; typing.clear(); unread.delete(chan);
    box.innerHTML = `<div class="dx-start"><p>Connecting…</p></div>`; query = ""; $("#chSearch").value = ""; missed = firstNew = 0; hideSuggest(); renderSide(); renderReply(); renderTyping(); closePop(); }
    es ||= { close() {} }; let ticket; try { ticket = await window.mhTicket(secret); } catch { return lost(mine); } if (mine !== turn) return;
    es = new EventSource(`/api/room/stream?ticket=${ticket}&ch=${encodeURIComponent(chan)}&name=${encodeURIComponent(name)}&decor=${decor}&plate=${plate}&fx=${fx}&font=${font}&color=${encodeURIComponent(color)}`);
    es.onerror = () => lost(mine); const on = (ev, fn) => es.addEventListener(ev, (e) => mine === turn && fn(JSON.parse(e.data)));
    on("hello", (d) => { tries = 0; renderTyping(); me = d.id; channels = d.channels; reactions = d.reactions; renderSide(); });
    on("history", (d) => {
      msgs = d;
      const seen = store.get("seen." + chan, 0);
      firstNew = seen ? d.find((m) => m.id > seen && m.uid !== me)?.id || 0 : 0;
      if (d.length) store.set("seen." + chan, d[d.length - 1].id);
      render(true);
    });
    on("members", (d) => { members = d; renderMembers(); });
    on("msg", (m) => {
      msgs.push(m); if (msgs.length > 200) msgs.shift(); stopTyping(m.uid); store.set("seen." + chan, m.id);
      const c = channels.find((x) => x.id === chan); if (c) { c.last = { name: m.name, text: (m.text || (m.gif ? "Sent a GIF" : "Sent a picture")).slice(0, 80), ts: m.ts }; renderSide(); }
      if (m.uid !== me && !atBottom()) missed++;
      if (pinged(m)) beep();
      render(m.uid === me);
    });
    on("update", (m) => { const i = msgs.findIndex((x) => x.id === m.id); if (i >= 0 && editing !== m.id) { msgs[i] = m; render(); } });
    on("delete", (d) => { msgs = msgs.filter((m) => m.id !== d.id); render(); });
    on("activity", (d) => { const c = channels.find((x) => x.id === d.ch); if (c && d.last) c.last = d.last; unread.add(d.ch); renderSide(); });
    on("typing", (d) => {
      if (d.id === me) return;
      stopTyping(d.id);
      if (d.ms) { typing.set(d.id, { name: d.name, timer: setTimeout(() => stopTyping(d.id), d.ms) }); renderTyping(); }
    });
  }

  /* ---------- popovers: emoji, reactions, GIFs ---------- */
  function closePop() { pop.hidden = true; pop.dataset.kind = ""; pop.innerHTML = ""; }
  function emojiPop(list, onPick, kind) {
    if (pop.dataset.kind === kind) return closePop();
    pop.hidden = false; pop.dataset.kind = kind;
    pop.innerHTML = `<div class="dx-emoji">${list.map((e) => `<button type="button">${e}</button>`).join("")}</div>`;
    pop.onclick = (e) => { const b = e.target.closest(".dx-emoji button"); if (b) onPick(b.textContent); };
  }
  async function sendGif(url) {
    closePop();
    if (await post("send", { gif: url, text: "", replyTo: replying?.id })) { replying = null; renderReply(); }
  }
  const gifButton = (url, preview, alt) => `<button type="button" data-gif="${esc(url)}"><img src="${viaServer(preview)}" alt="${esc(alt)}" loading="lazy"></button>`;
  function gifPop(start = "") {
    if (pop.dataset.kind === "gif") return closePop();
    pop.hidden = false; pop.dataset.kind = "gif";
    pop.innerHTML = `<input class="dx-gifq" type="search" placeholder="Search GIFs" aria-label="Search GIFs"><div class="dx-chips">${["Trending", "★ Favorites", "lol", "hype", "bruh", "gg", "study"].map((c) => `<button type="button" data-chip="${c}">${c}</button>`).join("")}</div><div class="dx-gifs"><p>Loading…</p></div><small class="dx-gifby"></small>`;
    const q = pop.querySelector("input"), grid = pop.querySelector(".dx-gifs");
    let timer, seq = 0;
    const load = async () => {
      const n = ++seq;
      try {
        const d = await (await fetch("/api/gifs?q=" + encodeURIComponent(q.value.trim()))).json();
        if (n !== seq) return;
        if (d.error) return (grid.innerHTML = `<p>${esc(d.error)}</p>`);
        if (!d.ready) return (grid.innerHTML = `<p>GIF search needs a free GIPHY or Klipy key in ai.env.</p>`);
        pop.querySelector(".dx-gifby").textContent = "Powered by " + d.provider;
        grid.innerHTML = d.gifs.map((g) => gifButton(g.url, g.preview, g.alt)).join("") || "<p>No GIFs found</p>";
      } catch { grid.innerHTML = "<p>Couldn't load GIFs</p>"; }
    };
    q.oninput = () => { clearTimeout(timer); timer = setTimeout(load, 350); };
    pop.onclick = (e) => {
      const chip = e.target.closest("[data-chip]")?.dataset.chip;
      if (chip === "★ Favorites") { seq++; grid.innerHTML = favs.map((u) => gifButton(u, u, "Favorite GIF")).join("") || "<p>Tap ★ on any GIF in chat to keep it here.</p>"; return; }
      if (chip) { q.value = chip === "Trending" ? "" : chip; return load(); }
      const b = e.target.closest("[data-gif]"); if (b) sendGif(b.dataset.gif);
    };
    q.value = start; load(); q.focus();
  }

  /* ---------- @mention and /command suggestions ---------- */
  const COMMANDS = [
    ["/ai", "Ask MathHacks AI"], ["/gif", "Search for a GIF"], ["/me", "Describe what you're doing"],
    ["/roll", "Roll a die, e.g. /roll 20"], ["/flip", "Flip a coin"], ["/shrug", "¯\\_(ツ)_/¯"], ["/tableflip", "(╯°□°)╯︵ ┻━┻"], ["/mod", "Moderator sign in"],
  ];
  const suggest = $("#chSuggest"); let options = [], chosen = 0;
  function hideSuggest() { options = []; suggest.hidden = true; }
  function updateSuggest() {
    const before = input.value.slice(0, input.selectionStart);
    const cmd = before.match(/^\/(\w*)$/), at = before.match(/(^|\s)@(\w*)$/);
    if (cmd) options = COMMANDS.filter(([c]) => c.startsWith("/" + cmd[1].toLowerCase())).map(([c, d]) => ({ label: c, detail: d, from: 0, text: c + " " }));
    else if (at) {
      const names = ["ai", ...new Set(members.filter((m) => !m.bot).map((m) => m.name.replace(/ /g, "")))];
      options = names.filter((n) => n.toLowerCase().startsWith(at[2].toLowerCase())).slice(0, 8).map((n) => ({ label: "@" + n, detail: n === "ai" ? "MathHacks AI" : "", from: before.length - at[2].length - 1, text: `@${n} ` }));
    } else options = [];
    chosen = 0; drawSuggest();
  }
  function drawSuggest() {
    suggest.hidden = !options.length;
    suggest.innerHTML = options.map((o, i) => `<button type="button" role="option" aria-selected="${i === chosen}" data-i="${i}"><b>${esc(o.label)}</b><span>${esc(o.detail)}</span></button>`).join("");
  }
  function accept(i) {
    const o = options[i];
    input.value = input.value.slice(0, o.from) + o.text + input.value.slice(input.selectionStart);
    input.selectionStart = input.selectionEnd = o.from + o.text.length;
    hideSuggest(); input.focus(); grow();
  }
  suggest.onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) { e.stopPropagation(); accept(+b.dataset.i); } };

  // Returns the text to send, or null when the command was handled here.
  async function command(raw) {
    const [, cmd, rest = ""] = raw.match(/^\/(\w+)(?:\s+([\s\S]*))?$/) || [];
    const roll = (n) => 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % n);
    switch (cmd) {
      case "ai": return rest ? "@ai " + rest : null;
      case "gif": closePop(); gifPop(rest); return null;
      case "me": return rest ? `*${rest.replace(/\*/g, "")}*` : null;
      case "shrug": return `${rest} ¯\\_(ツ)_/¯`.trim();
      case "tableflip": return `${rest} (╯°□°)╯︵ ┻━┻`.trim();
      case "roll": { const n = Math.min(Math.max(parseInt(rest, 10) || 6, 2), 1000); return `🎲 rolled **${roll(n)}** (1-${n})`; }
      case "flip": return `🪙 flipped **${roll(2) === 1 ? "heads" : "tails"}**`;
      case "mod":
        if (await post("mod", { mod: rest })) { mod = rest; sessionStorage.setItem("chatMod", rest); toast("Moderator tools on"); render(); }
        return null;
      default: return raw;
    }
  }

  /* ---------- composer ---------- */
  const PLANE = I("M3 20.5l18.5-8.5L3 3.5v6.6l12 1.9-12 1.9z"), LIKE = I("M2 21h4V9.5H2zM22 10.5a2 2 0 0 0-2-2h-6.2l.9-4.4v-.3c0-.4-.2-.8-.4-1L13.2 2 6.9 8.3c-.4.4-.6.9-.6 1.4V19c0 1.1.9 2 2 2h8.7c.8 0 1.5-.5 1.8-1.2l3-7c.1-.3.2-.5.2-.8z"), end = root.querySelector(".dx-send");
  const grow = () => { const full = !!input.value.trim(); if (end.dataset.full !== String(full)) { end.dataset.full = full; end.innerHTML = full ? PLANE : LIKE; end.title = full ? "Send" : "Send a thumbs up"; end.setAttribute("aria-label", end.title); } input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 160) + "px"; };
  async function submit() {
    const raw = input.value.trim(); if (!raw) return;
    hideSuggest();
    let out = raw;
    if (raw.startsWith("/")) { input.value = ""; grow(); out = await command(raw); if (out === null) return; }
    const link = /^https:\/\/[\w.-]*(klipy|giphy)\.com\/\S+\.(gif|webp)(\?\S*)?$/i.test(out);
    const reply = replying;
    input.value = ""; grow(); replying = null; renderReply(); closePop(); lastTyped = 0;
    const ok = await post("send", link ? { gif: out, text: "", replyTo: reply?.id } : { text: out, replyTo: reply?.id });
    if (ok) window.Shop?.earn(5);
    if (!ok && !input.value) { input.value = raw; replying = reply; renderReply(); grow(); }
  }
  input.addEventListener("input", () => { grow(); updateSuggest(); if (input.value && !input.value.startsWith("/") && Date.now() - lastTyped > 3000) { lastTyped = Date.now(); post("typing", {}); } });
  input.addEventListener("keydown", (e) => {
    if (options.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); chosen = (chosen + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length; return drawSuggest(); }
      // Enter on an already complete command sends it.
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && input.value.trim() !== options[chosen].text.trim())) { e.preventDefault(); return accept(chosen); }
      if (e.key === "Escape") { e.stopPropagation(); return hideSuggest(); }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    if (e.key === "ArrowUp" && !input.value) { const m = [...msgs].reverse().find((x) => x.uid === me); if (m) { e.preventDefault(); startEdit(m.id); } }
  });
  $("#chForm").onsubmit = (e) => { e.preventDefault(); if (!input.value.trim()) input.value = "👍"; submit(); }; grow();
  $("#chEmoji").onclick = () => emojiPop(EMOJI, (e) => { input.value += e; grow(); input.focus(); }, "emoji");
  $("#chGif").onclick = () => gifPop();
  $("#chJump").onclick = () => { box.scrollTop = box.scrollHeight; renderJump(); };
  box.addEventListener("scroll", renderJump, { passive: true });
  $("#chSearch").oninput = (e) => { query = e.target.value.trim(); render(!query); };
  $("#chPins").onclick = (e) => {
    e.stopPropagation();
    if (pop.dataset.kind === "pins") return closePop();
    const list = msgs.filter((m) => m.pinned);
    pop.hidden = false; pop.dataset.kind = "pins"; pop.onclick = null;
    pop.innerHTML = `<div class="dx-pins"><b>Pinned in ${esc(label(chan))}</b>${list.map((m) => `<p><b>${esc(m.name)}</b> ${esc(m.text || "GIF")}</p>`).join("") || "<p>Nothing pinned yet.</p>"}</div>`;
  };
  const drawSound = () => { $("#chSound").innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4${sound ? "" : "M4 3l17 18"}"/></svg>`; $("#chSound").title = sound ? "Mention sound on" : "Mention sound off"; };
  $("#chSound").onclick = () => { sound = !sound; store.set("chatSound", sound); drawSound(); beep(); };
  drawSound();
  $("#chReplyX").onclick = () => { replying = null; renderReply(); };

  function startEdit(id) {
    editing = id; render();
    const t = box.querySelector(".dx-edit"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  }
  box.addEventListener("keydown", async (e) => {
    if (!e.target.classList.contains("dx-edit")) return;
    if (e.key === "Escape") { e.stopPropagation(); editing = null; render(); }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const id = editing, text = e.target.value;
      if (await post("edit", { id, text })) { const m = msgs.find((x) => x.id === id); if (m) { m.text = text.trim(); m.edited = true; } editing = null; render(); }
    }
  });
  box.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-u]"); if (a) { e.preventDefault(); return openUrl(a.dataset.u); }
    const jump = e.target.closest("[data-jump]");
    if (jump) { const t = box.querySelector(`[data-id="${jump.dataset.jump}"]`); if (t) { t.scrollIntoView({ block: "center" }); t.classList.add("flash"); setTimeout(() => t.classList.remove("flash"), 1200); } return; }
    const fav = e.target.closest("[data-fav]");
    if (fav) { const u = fav.dataset.fav; favs = favs.includes(u) ? favs.filter((x) => x !== u) : [u, ...favs].slice(0, 40); store.set("gifFavs", favs); fav.classList.toggle("on", favs.includes(u)); return; }
    const sp = e.target.closest(".dx-spoiler"); if (sp) return sp.classList.add("shown");
    const row = e.target.closest(".dx-msg"); if (!row) return;
    const id = +row.dataset.id, m = msgs.find((x) => x.id === id);
    const r = e.target.closest("[data-react]"); if (r) return post("react", { id, emoji: r.dataset.react });
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "reply") { replying = m; renderReply(); input.focus(); }
    else if (act === "edit") startEdit(id);
    else if (act === "delete") { if (confirm("Delete this message?")) post("delete", { id, mod }); }
    else if (act === "pin") post("pin", { id, mod });
    else if (act === "react") { closePop(); emojiPop(reactions, (emoji) => { post("react", { id, emoji }); closePop(); }, "react-" + id); }
    else if (matchMedia("(pointer:coarse)").matches) { box.querySelectorAll(".dx-msg.tap").forEach((x) => x !== row && x.classList.remove("tap")); row.classList.toggle("tap"); }
  });

  /* ---------- sidebar ---------- */
  const pickChannel = (e) => { const x = e.target.closest("[data-ch]"); if (x) { chan = x.dataset.ch; store.set("chan", chan); root.classList.remove("drawer"); connect(); } };
  $("#chList").onclick = pickChannel;
  $("#chList").onkeydown = (e) => { if (e.key === "Enter") pickChannel(e); };
  const person = (who, by) => window.Shop?.profile({ ...who, mention() { input.value += `${input.value && !input.value.endsWith(" ") ? " " : ""}@${who.bot ? "ai" : who.name.replace(/ /g, "")} `; grow(); root.classList.remove("people"); input.focus(); } }, by);
  $("#chMem").onclick = (e) => { const b = e.target.closest("[data-who]"), m = b && members.find((x) => x.id === b.dataset.who); if (m) person(m, b); };
  box.addEventListener("click", (e) => { const h = e.target.closest(".dx-msg>:is(.dx-av,.dx-deco),.dx-head>b"); if (!h) return; e.stopPropagation(); const m = msgs.find((x) => x.id === +h.closest(".dx-msg").dataset.id); if (m) person({ ...m, ...members.find((x) => x.id === m.uid) }, h); });
  // profile options live in Settings
  const card = document.createElement("div"); card.className = "card mh-prof"; card.id = "chatProfile";
  document.querySelector("#v-settings .cards").prepend(card);
  function drawProfile() {
    card.innerHTML = `<h3>Chat profile</h3><div class="mh-prev">${framed(face(name), decor)}<b style="${nameStyle(font, color)}">${esc(name)}</b></div>
      <label>Display name<input id="cpName" maxlength="20" value="${esc(name)}"></label>
      <label>Name font<select id="pFont">${Object.keys(FONTS).map((f) => `<option ${f === font ? "selected" : ""}>${f}</option>`).join("")}</select></label>
      <label>Name color<input type="color" id="pColor" value="${color || "#d6d6d7"}"></label>
      <div class="dx-decobox">${["", ...Object.keys(DECOR)].map((d) => `<button type="button" data-d="${d}" aria-pressed="${d === decor}">${framed(face(name), d)}<small>${d || "none"}</small></button>`).join("")}</div>`;
  }
  const saved = () => { drawProfile(); renderSide(); if (es) connect(true); };
  card.onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) { decor = b.dataset.d; store.set("chatDecor", decor); saved(); } };
  card.onchange = (e) => {
    const { id, value } = e.target;
    if (id === "cpName") { const n = value.replace(/[^\w ]/g, "").trim().slice(0, 20); if (n.length >= 2) { name = n; store.set("name", n); } }
    if (id === "pFont") { font = value; store.set("chatFont", value); }
    if (id === "pColor") { color = value; store.set("chatColor", value); }
    saved();
  };
  drawProfile();
  $("#chMe").onclick = () => { show("settings"); card.scrollIntoView(); };
  $("#chMenu").onclick = () => root.classList.toggle("drawer");
  $("#chPeople").onclick = () => root.classList.toggle(matchMedia("(max-width:1100px)").matches ? "people" : "nopeople");
  document.addEventListener("click", (e) => { if (!pop.hidden && e.target.isConnected && !e.target.closest("#chPop,#chEmoji,#chGif,#chPins,#chSuggest,[data-act=react]")) closePop(); });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePop(); if (replying) { replying = null; renderReply(); } root.classList.remove("drawer", "people"); } });

  box.addEventListener("click", (e) => { const b = e.target.closest("[data-idea]"); if (b) { input.value = b.dataset.idea; grow(); input.focus(); } }); $("#chCall").onclick = () => show("cherry");
  window.Chat = { avatar, nameStyle, equip(k, v) { if (k === "decor") { decor = v; store.set("chatDecor", v); } else if (k === "plate") { plate = v; store.set("chatPlate", v); } else { fx = v; store.set("chatFx", v); } saved(); }, get look() { return { id: me, name, decor, plate, fx, font, color }; }, open: () => connect(), close() { turn++; clearTimeout(again); es?.close(); es = null; } };
})();
