/* Virtual machines, using the v86 PC emulator (BSD-2-Clause, https://github.com/copy/v86).
   vm.html shows the list, vm.html#<id> starts that machine. Their network goes through this site's relay (/wisp/). */
(() => {
  const look = () => { let p = {}; try { p = JSON.parse(localStorage.getItem("mh_os")) || {}; } catch {} document.documentElement.classList.toggle("light", p.theme === "light"); document.documentElement.style.setProperty("--accent", p.accent || "#2f7df6"); };
  look(); addEventListener("storage", (e) => { if (e.key === "mh_os") look(); });
  const $ = (s) => document.querySelector(s), MB = 1048576, BIOS = "/p/https/cdn.jsdelivr.net/gh/copy/v86@master/bios/";
  const el = (t, p = {}, ...kids) => { const n = Object.assign(document.createElement(t), p); n.append(...kids.filter((k) => k != null)); return n; };
  let OS = null; try { OS = parent !== window ? parent.OS : null; } catch {}
  let pc = null, last = null, paused = false, picked = null;

  // Name lookups go straight to Cloudflare; where that is blocked, they go through this site instead.
  const plain = window.fetch.bind(window); window.fetch = (u, o) => (typeof u === "string" && u.startsWith("https://cloudflare-dns.com/") ? plain(u, o).catch(() => plain("/p/https/" + u.slice(8), o)) : plain(u, o));

  /* ---------- saved machines ---------- */
  const db = new Promise((ok, no) => { const r = indexedDB.open("mh-machines", 1); r.onupgradeneeded = () => r.result.createObjectStore("saved"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); db.catch(() => {});
  const ask = async (mode, fn) => { const t = (await db).transaction("saved", mode), r = fn(t.objectStore("saved")); return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  const saved = { get: (id) => ask("readonly", (s) => s.get(id)), put: (id, v) => ask("readwrite", (s) => s.put(v, id)), drop: (id) => ask("readwrite", (s) => s.delete(id)), ids: () => ask("readonly", (s) => s.getAllKeys()).catch(() => []) };
  const squeeze = (buf) => new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
  const unpack = (blob) => new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

  /* ---------- the list ---------- */
  const size = (mb) => (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + " MB";
  async function list() {
    const have = new Set(await saved.ids()), q = $("#q").value.trim().toLowerCase(), box = $("#list"), hits = MACHINES.filter((m) => !q || `${m.name} ${m.kind} ${m.about} ${m.web || ""}`.toLowerCase().includes(q));
    box.replaceChildren(...["Desktop", "Linux", "Unix", "Retro"].flatMap((k) => { const l = hits.filter((m) => m.kind === k); return l.length ? [el("h2", { textContent: { Desktop: "Desktops", Linux: "Linux", Unix: "Unix family", Retro: "Retro" }[k] }), ...l.map((m) => { const b = el("button", { type: "button", onclick: () => show(m), ondblclick: () => start(m) }, el("img", { src: m.shot, alt: "", loading: "lazy" }), el("span", {}, el("b", { textContent: m.name }), el("small", { textContent: have.has(m.id) ? "Saved" : m.web ? "Has a web browser" : size(m.get) }))); b.dataset.id = m.id; return b; })] : []; }));
    if (!hits.length) box.append(el("h2", { textContent: "No machine matches that" }));
    mark();
  }
  const mark = () => document.querySelectorAll("#list button").forEach((b) => b.setAttribute("aria-current", b.dataset.id === picked?.id));
  async function show(m) {
    picked = m; mark(); const s = await saved.get(m.id).catch(() => null); if (picked !== m) return;
    const rows = [["Memory", m.ram + " MB"], ["Download", "About " + size(m.get) + " to start"], ["Internet", m.net ? "Yes" : "No"], ["Web browser", m.web || "None"], ...(m.tip ? [["Good to know", m.tip]] : []), ["Saved", s ? new Date(s.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Not saved"]];
    $("#info").replaceChildren(el("h1", { textContent: m.name }), el("p", { textContent: m.about }), el("button", { id: "pic", type: "button", onclick: () => start(m), ariaLabel: "Start " + m.name }, el("img", { src: m.shot, alt: "" })),
      el("div", { id: "acts" }, el("button", { type: "button", className: "btn go", textContent: s ? "Resume" : "Start", onclick: () => start(m) }), s ? el("button", { type: "button", className: "btn", textContent: "Start fresh", onclick: () => start(m, true) }) : null, s ? el("button", { type: "button", className: "btn", textContent: "Delete saved copy", onclick: async () => { await saved.drop(m.id); list(); show(m); } }) : null),
      el("dl", { id: "facts" }, ...rows.flatMap(([a, b]) => [el("dt", { textContent: a }), el("dd", { textContent: b })])));
  }
  $("#q").oninput = list;
  $("#file").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; start({ name: f.name, ram: 512, net: true, set: { [f.size <= 2949120 ? "fda" : /\.iso$/i.test(f.name) ? "cdrom" : "hda"]: { buffer: f } } }); };

  /* ---------- running ---------- */
  const say = (t) => { $("#state").textContent = t; };
  function fit() { // as large as the window allows, keeping the shape
    const s = $("#screen"), c = s.querySelector("canvas"), d = s.firstElementChild; if (!c) return; const k = c.style.display !== "none" && c.width ? Math.min(s.clientWidth / c.width, s.clientHeight / c.height) : 0;
    if (k) { c.style.width = Math.floor(c.width * k) + "px"; c.style.height = Math.floor(c.height * k) + "px"; c.style.imageRendering = k >= 2 ? "pixelated" : "auto"; }
    else if (d.offsetWidth) d.style.zoom = 1; if (!k && d.offsetWidth) d.style.zoom = Math.min(1.6, s.clientWidth / d.offsetWidth, s.clientHeight / d.offsetHeight);
  }
  addEventListener("resize", fit);
  async function start(m, fresh) {
    await stop(); last = m; paused = false; document.body.classList.add("on");
    $("#side").hidden = $("#info").hidden = true; $("#run").hidden = false; $("#load").hidden = false; $("#save").hidden = !m.id;
    $("#name").textContent = m.name; $("#what").textContent = "Starting " + m.name; $("#far").textContent = "Downloading"; $("#bar2").removeAttribute("value"); $("#pause").textContent = "Pause"; say(""); OS?.title(window, m.name);
    const screen = el("div", { id: "screen" }, el("div"), el("canvas")); $("#screen").replaceWith(screen);
    const set = { ...m.set }; if (m.id && !fresh) try { const s = await saved.get(m.id); if (s) { $("#far").textContent = "Opening your saved machine"; set.initial_state = { buffer: await unpack(s.data) }; } } catch { say("The saved copy couldn't be read, so this is a fresh start"); }
    let quick = false; if (m.pack && !set.initial_state?.buffer) try { // shipped already started
      const bits = []; for (let i = 0; i < m.pack; i++) { const r = await fetch(`/vm/${m.id}.${i}.bin`); if (!r.ok) throw 0; bits.push(await r.blob()); $("#bar2").value = (i + 1) / m.pack; } $("#far").textContent = "Waking it up"; set.initial_state = { buffer: await unpack(new Blob(bits)) }; quick = true;
    } catch {}
    if (last !== m) return;
    const vm = pc = new V86({ wasm_path: "/eng/v86/v86.wasm", memory_size: m.ram * MB, vga_memory_size: 8 * MB, screen_container: screen, bios: { url: BIOS + "seabios.bin" }, vga_bios: { url: BIOS + "vgabios.bin" }, autostart: true,
      net_device: { type: m.nic || "ne2k", relay_url: `${location.protocol === "https:" ? "wisps" : "wisp"}://${location.host}/wisp/` }, ...set });
    vm.add_listener("download-progress", (e) => { if (pc !== vm || !e.total) return; $("#bar2").value = e.loaded / e.total; $("#far").textContent = `${(e.loaded / MB).toFixed(1)} of ${(e.total / MB).toFixed(1)} MB`; });
    vm.add_listener("download-error", () => { if (pc === vm) $("#far").textContent = "The download failed. Check your connection, then press Restart."; });
    vm.add_listener("emulator-started", () => { if (pc === vm) { $("#load").hidden = true; if (!paused) say("Running"); fit(); } });
    vm.add_listener("screen-set-size", () => setTimeout(fit, 30));
    if (!quick && (!set.initial_state || m.set.initial_state === set.initial_state)) hands(vm, m.auto);
    screen.onclick = () => window.focus(); window.focus(); clearInterval(fit.t); fit.t = setInterval(fit, 1500);
  }
  const words = () => $("#screen").firstElementChild.textContent.replace(/\u00a0/g, " ");
  // presses the keys a machine needs while it starts (boot menus, sign-in)
  function hands(vm, auto = []) {
    const todo = auto.map((a) => ({ ...a })); let t = 0; if (!todo.length) return;
    const tick = setInterval(() => { if (pc !== vm) return clearInterval(tick); if (!$("#load").hidden || paused) return; t += .5; if (todo[0].n && !words().includes(todo[0].see)) { todo.shift(); t = 0; if (!todo.length) return clearInterval(tick); } const next = todo[0]; if (next.n && t % 2) return; const hit = next.see ? words().includes(next.see) : t >= next.after; if (!hit) return; vm.keyboard_send_text(next.type, 110); if (next.menu && (next.n = (next.n || 0) + 1) < 8) return; todo.shift(); t = 0; if (!todo.length) clearInterval(tick); }, 500);
  }
  async function stop() { const vm = pc; pc = null; clearInterval(fit.t); if (document.pointerLockElement) document.exitPointerLock(); try { await vm?.destroy(); } catch {} }
  async function home() { const m = last; last = null; await stop(); if (location.search.includes("app") && OS) return OS.close(window); if (location.search.includes("solo")) { try { if (parent.Games?.closeMachine?.()) return; } catch {} } document.body.classList.remove("on"); $("#run").hidden = true; $("#side").hidden = $("#info").hidden = false; OS?.title(window, "Virtual Machines"); history.replaceState(null, "", location.pathname + location.search); await list(); show(m?.id ? m : MACHINES[0]); }
  $("#off").onclick = home;
  $("#restart").onclick = () => start(last, true);
  $("#save").onclick = async () => {
    if (!pc || !last?.id) return; const m = last, b = $("#save"); b.disabled = true; say("Saving. Large machines take a few seconds.");
    try { await pc.stop(); const data = await squeeze(await pc.save_state()); navigator.storage?.persist?.(); await saved.put(m.id, { at: Date.now(), data }); await home(); }
    catch { say("There wasn't room to save this machine"); pc?.run(); } finally { b.disabled = false; }
  };
  $("#pause").onclick = async () => { if (!pc) return; paused = !paused; await (paused ? pc.stop() : pc.run()); $("#pause").textContent = paused ? "Resume" : "Pause"; say(paused ? "Paused" : "Running"); };
  $("#cad").onclick = () => pc?.keyboard_send_scancodes([0x1D, 0x38, 0x53, 0x9D, 0xB8, 0xD3]);
  $("#paste").onclick = async () => { const q = "Type into the machine", t = OS?.ask ? await OS.ask(q, "Useful for web addresses and long commands. Press Enter in the machine afterwards.", "Type it", "") : prompt(q); if (t) pc?.keyboard_send_text(t, 60); window.focus(); };
  $("#mouse").onclick = () => { $("#screen").requestPointerLock?.(); say("Press Esc to release the mouse"); };
  $("#full").onclick = () => { document.fullscreenElement ? document.exitFullscreen() : $("#run").requestFullscreen?.(); };
  for (const b of document.querySelectorAll("#tools button")) b.addEventListener("click", () => b.blur()); // so typing goes to the machine
  const open = () => { const m = MACHINES.find((x) => x.id === location.hash.slice(1)); if (m) start(m); return !!m; };
  addEventListener("hashchange", open); window.VM = { start: (id) => start(MACHINES.find((m) => m.id === id)), list: () => MACHINES, pc: () => pc, home };
  if (!open()) { list(); show(MACHINES[0]); }
})();
