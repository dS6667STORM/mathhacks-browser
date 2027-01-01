/* Sign in, profiles, voice channels and animations for chat. */
(() => {
  const root = $("#v-chat"), side = root.querySelector(".dx-side"), msgs = $("#chMsgs");
  let token = store.get("acct", ""), profiles = {}, seen = new Set(), voice = null;
  const api = async (path, body) => {
    const r = await fetch("/api/" + path, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "That didn't work. Try again.");
    return d;
  };
  const myName = () => store.get("name", "Guest");

  const modal = document.createElement("dialog");
  modal.className = "so-modal"; root.append(modal);
  modal.onclick = (e) => { if (e.target === modal || e.target.closest("[data-x]")) modal.close(); };
  const card = (p) => `<div class="so-banner" style="background:${p.banner ? `url(${p.banner}) center/cover` : `linear-gradient(120deg,${p.c1},${p.c2})`}"></div>
    <div class="so-pic">${p.avatar ? `<img src="${p.avatar}" alt="">` : esc(p.name[0])}</div>
    <h3>${esc(p.name)}</h3><p class="so-status">${esc(p.status)}</p><p class="so-bio">${esc(p.bio)}</p>`;
  const show = (html) => { modal.innerHTML = `<button data-x aria-label="Close">✕</button>${html}`; if (!modal.open) modal.showModal(); };

  function auth() {
    show(`<form><h3>Welcome to Math Hacks</h3><label>Username<input name="name" autocomplete="username" required></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" minlength="8" required></label>
      <button class="so-go" value="login">Sign in</button><button class="so-alt" value="signup">Create account</button></form>`);
    modal.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        const d = await api("acct/" + e.submitter.value, Object.fromEntries(new FormData(e.target)));
        store.set("acct", d.token); store.set("chatKey", d.token); store.set("name", d.user.name); location.reload();
      } catch (err) { toast(err.message); }
    };
  }
  const read = (f) => new Promise((ok) => { if (!f?.size) return ok(); const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
  function edit() {
    const p = profiles[myName()];
    if (!token || !p) return auth();
    show(`${card(p)}<form><label>Status<input name="status" maxlength="60" value="${esc(p.status)}"></label>
      <label>About me<textarea name="bio" maxlength="300" rows="3">${esc(p.bio)}</textarea></label>
      <label>Profile picture (GIFs animate)<input name="avatar" type="file" accept="image/*"></label>
      <label>Banner<input name="banner" type="file" accept="image/*"></label>
      <label>Theme colors<span><input name="c1" type="color" value="${p.c1}"><input name="c2" type="color" value="${p.c2}"></span></label>
      <button class="so-go">Save profile</button><button type="button" class="so-alt">Sign out</button></form>`);
    modal.querySelector(".so-alt").onclick = async () => {
      await api("acct/logout", { token }).catch(() => {});
      ["acct", "chatKey", "name"].forEach((k) => store.set(k, "")); location.reload();
    };
    modal.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target), body = { ...Object.fromEntries(f), token };
      body.avatar = await read(f.get("avatar")); body.banner = await read(f.get("banner"));
      try { await api("acct/profile", body); await load(); modal.close(); toast("Profile saved"); } catch (err) { toast(err.message); }
    };
  }

  function decorate() {
    root.querySelectorAll(".dx-msg, .dx-member, #chMe").forEach((el) => {
      const b = el.matches(".dx-msg") ? el.querySelector(".dx-head b") : el.querySelector("span b") || el.querySelector(":scope > span"), name = el.id === "chMe" ? myName() : b?.textContent, p = profiles[name];
      if (!p || el.querySelector(".bot")) return;
      const av = el.querySelector(".dx-av");
      if (av && p.avatar && !av.querySelector("img")) av.innerHTML = `<img src="${p.avatar}" alt="">`;
      if (b) { b.classList.add("so-name"); b.style.setProperty("--c1", p.c1); b.style.setProperty("--c2", p.c2); }
    });
    msgs.querySelectorAll(".dx-msg").forEach((m) => { if (!seen.has(m.dataset.id)) { seen.add(m.dataset.id); m.classList.add("in"); } });
  }
  async function load() {
    try { profiles = Object.fromEntries((await api("acct/profiles")).map((p) => [p.name, p])); } catch { return; }
    root.querySelectorAll(".dx-av img").forEach((i) => i.remove()); decorate();
  }
  for (const el of [msgs, $("#chMem"), $("#chMe")]) new MutationObserver(decorate).observe(el, { childList: true });
  root.addEventListener("click", (e) => {
    const hit = e.target.closest(".dx-msg .dx-av, .dx-msg .so-name");
    const p = hit && profiles[hit.closest(".dx-msg").querySelector(".dx-head b")?.textContent];
    void p; // the card in js/shop.js shows people
  });
  $("#chMe").onclick = (e) => window.Shop ? window.Shop.profile(window.Chat.look, e.currentTarget) : edit(); window.Social = { edit, profile: (n) => (Object.hasOwn(profiles, n) ? profiles[n] : null) };

  const box = document.createElement("div");
  box.className = "so-voice"; $("#chMe").before(box);
  let rooms = [];
  function draw() {
    box.innerHTML = `<div class="dx-label">Voice channels</div>` + rooms.map((r) => `<button data-room="${r.name}" class="${voice?.room === r.name ? "on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>${r.name}</button>${r.users.map((n) => `<small data-voice="${esc(n)}">${esc(n)}</small>`).join("")}`).join("") +
      (voice ? `<div class="so-bar"><button data-mute>${voice.muted ? "Unmute" : "Mute"}</button><button data-leave>Leave</button></div>` : "");
  }
  const refresh = async () => { if (root.hidden && !voice) return; try { rooms = await api("voice/rooms"); draw(); } catch {} };
  setInterval(refresh, 3000); refresh(); new MutationObserver(refresh).observe(root, { attributeFilter: ["hidden"] });

  function leave() {
    if (!voice) return;
    voice.es?.close(); voice.mic.getTracks().forEach((t) => t.stop());
    voice.peers.forEach((p) => { p.pc.close(); p.audio.remove(); });
    voice = null; draw(); setTimeout(refresh, 300);
  }
  async function join(room) {
    leave();
    if (!navigator.mediaDevices) return toast("Voice needs HTTPS (or localhost).");
    let mic;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return toast("Allow microphone access, then join again."); }
    const v = voice = { room, mic, peers: new Map(), muted: false };
    let ticket; try { ticket = await window.mhTicket(store.get("chatKey", "")); } catch { leave(); return toast("Voice isn't answering. Try again in a moment."); } if (voice !== v) return;
    v.es = new EventSource(`/api/voice/stream?ticket=${ticket}&room=${encodeURIComponent(room)}&name=${encodeURIComponent(myName())}`);
    let me, key, ice;
    const signal = (to, data) => api("voice/signal", { id: me, key, to, data }).catch(() => {});
    const peer = (id) => {
      if (v.peers.has(id)) return v.peers.get(id);
      const pc = new RTCPeerConnection({ iceServers: ice }), audio = document.createElement("audio");
      const p = { pc, audio, wait: [] };
      audio.autoplay = true; audio.playsInline = true; root.append(audio);
      mic.getTracks().forEach((t) => pc.addTrack(t, mic));
      pc.ontrack = (e) => { audio.srcObject = e.streams[0]; audio.play().catch(() => toast("Tap the page to hear voice.")); };
      pc.onicecandidate = (e) => e.candidate && signal(id, { ice: e.candidate });
      pc.onconnectionstatechange = () => pc.connectionState === "failed" && toast("Couldn't connect to someone. This network may need a TURN server.");
      v.peers.set(id, p); return p;
    };
    let queue = Promise.resolve();
    const handle = async (m) => {
      if (voice !== v) return;
      if (m.type === "hello") {
        ({ id: me, key, ice } = m);
        for (const o of m.peers) { const { pc } = peer(o.id); await pc.setLocalDescription(await pc.createOffer()); signal(o.id, { sdp: pc.localDescription }); }
      } else if (m.type === "left") { const p = v.peers.get(m.id); p?.pc.close(); p?.audio.remove(); v.peers.delete(m.id); }
      else {
        const p = peer(m.from), { sdp, ice: c } = m.data;
        if (sdp) {
          await p.pc.setRemoteDescription(sdp);
          for (const x of p.wait.splice(0)) await p.pc.addIceCandidate(x);
          if (sdp.type === "offer") { await p.pc.setLocalDescription(await p.pc.createAnswer()); signal(m.from, { sdp: p.pc.localDescription }); }
        } else if (p.pc.remoteDescription) await p.pc.addIceCandidate(c); else p.wait.push(c);
      }
      refresh();
    };
    v.es.onmessage = (e) => { queue = queue.then(() => handle(JSON.parse(e.data))).catch(console.error); };
    v.es.onerror = () => { if (voice === v) { leave(); toast("Voice disconnected. Join again."); } };
    draw();
  }
  box.onclick = (e) => {
    const r = e.target.closest("[data-room]");
    if (r) return join(r.dataset.room);
    if (e.target.closest("[data-leave]")) return leave();
    if (e.target.closest("[data-mute]")) { voice.muted = !voice.muted; voice.mic.getAudioTracks()[0].enabled = !voice.muted; draw(); }
  };
  document.addEventListener("click", () => voice?.peers.forEach((p) => p.audio.play().catch(() => {})));

  load(); setInterval(() => !root.hidden && load(), 30000);
  if (token) api("acct/profile", { token }).catch((e) => { if (e.message === "Sign in again.") { store.set("acct", ""); token = ""; } });
})();
