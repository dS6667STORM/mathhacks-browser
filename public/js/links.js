// Link Gen. lib/links.js makes the links, and the key for some of them never leaves the server. The last ones stay on this device.
(() => {
  "use strict";
  const $ = (q) => document.querySelector(q), make = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k); return e; }, nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const svg = (d) => { const t = document.createElement("template"); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; return t.content.firstChild; };
  const COPY = "M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2", DONE = "M20 6L9 17l-5-5", CROSS = "M18 6L6 18M6 6l12 12", CHAIN = $("#go path").getAttribute("d"), TURN = "M21 12a9 9 0 1 1-6.200-8.560";
  const TYPES = { freedns: "FreeDNS", surge: "Surge", cloudflare: "Cloudflare", firebase: "Firebase", cdn: "Linklet CDN", envpm: "env.pm", sslip: "sslip.io", nip: "nip.io" }, GOOD = /^https?:\/\/[a-z0-9.-]+(\/[\w.~%!$&'()*+,;=:@/?-]*)?$/i;
  if (parent !== window) document.body.classList.add("in"); // a window on the desktop
  let all = Object.keys(TYPES), know = { ip: "", kinds: all, day: [], why: "" }, asked = false, n = 1, busy = false, at = 0;
  const or = (l) => (l.length > 1 ? l.slice(0, -1).join(", ") + " or " + l.at(-1) : l[0] || "");

  /* ---------- what to make ---------- */
  const picked = new Set([].concat(get("mh.linktypes", [])).filter((k) => TYPES[k])), day = $("#day"), type = $("#type"), types = $("#types"), isDay = () => day.getAttribute("aria-checked") === "true", can = (k) => (isDay() ? know.day : know.kinds).includes(k);
  const item = Object.fromEntries(all.map((k) => { const li = make("li", { id: "type-" + k, onpointerenter: () => mark(all.indexOf(k)), onclick: () => toggle(k) }, make("i", {}, svg(DONE)), TYPES[k], make("small")); li.setAttribute("role", "option"); return [k, li]; })); types.append(...all.map((k) => item[k]));
  function draw() {
    const now = all.filter((k) => picked.has(k) && can(k)); $("#picked").textContent = !now.length ? "Any type" : now.length === 1 ? TYPES[now[0]] : now.length + " selected"; type.classList.toggle("any", !now.length);
    for (const k of all) { const li = item[k], on = can(k); li.setAttribute("aria-selected", on && picked.has(k)); li.setAttribute("aria-disabled", !on); li.querySelector("small").textContent = on || !asked ? (k === "freedns" ? "afraid.org" : "") : know.kinds.includes(k) ? "not for 24 hours" : know.why; }
    if (know.ip) $("#about").textContent = "All links point to " + know.ip + ". The type is picked for you: " + or(all.filter(can).map((k) => TYPES[k])) + ", at random unless you choose.";
    $("#n").textContent = n; $("#less").disabled = busy || n === 1; $("#more").disabled = busy || n === 5; $("#go").disabled = busy || (asked && !know.kinds.length);
  }
  const mark = (i) => { at = i; all.forEach((k, j) => item[k].classList.toggle("at", i === j)); item[all[i]].scrollIntoView({ block: "nearest" }); type.setAttribute("aria-activedescendant", "type-" + all[i]); };
  const open = (on) => { types.classList.toggle("open", on); type.setAttribute("aria-expanded", on); if (on) mark(Math.max(0, all.findIndex((k) => picked.has(k) && can(k)))); else type.removeAttribute("aria-activedescendant"); }, isOpen = () => types.classList.contains("open");
  function toggle(k) { if (!can(k)) return; picked.has(k) ? picked.delete(k) : picked.add(k); put("mh.linktypes", [...picked]); draw(); }
  type.onclick = () => open(!isOpen()); addEventListener("pointerdown", (e) => { if (!e.target.closest?.("#pick")) open(false); });
  type.onkeydown = (e) => { const k = e.key, go = { ArrowDown: 1, ArrowUp: -1 }[k]; if (!isOpen()) { if (go) { e.preventDefault(); open(true); } return; } if (go) { e.preventDefault(); mark((at + go + all.length) % all.length); } else if (k === "Enter" || k === " ") { e.preventDefault(); toggle(all[at]); } else if (k === "Escape") { e.preventDefault(); open(false); } else if (k === "Tab") open(false); };
  const setDay = (on) => day.setAttribute("aria-checked", on); setDay(get("mh.linkday") === true); day.onclick = () => { setDay(!isDay()); put("mh.linkday", isDay()); draw(); };
  $("#less").onclick = () => { n = Math.max(1, n - 1); draw(); }; $("#more").onclick = () => { n = Math.min(5, n + 1); draw(); };

  /* ---------- the links ---------- */
  const left = (e) => { const h = Math.ceil((e - Date.now()) / 36e5); return e <= Date.now() ? "expired" : h >= 48 ? "expires in " + Math.floor(h / 24) + "d" : "expires in " + Math.max(1, h) + "h"; };
  async function copy(l, b, i) { try { await navigator.clipboard.writeText(l.url); } catch { i.select(); document.execCommand("copy"); } b.classList.add("done"); b.ariaLabel = b.title = "Copied"; b.replaceChildren(svg(DONE)); setTimeout(() => { b.classList.remove("done"); b.ariaLabel = b.title = "Copy link"; b.replaceChildren(svg(COPY)); }, 1500); }
  function row(l) {
    const i = make("input", { type: "text", readOnly: true, spellcheck: false, value: l.url.replace(/^(https?:\/\/[^/]+)\/$/, "$1"), ariaLabel: "Generated link", onfocus: () => i.select() }), b = make("button", { type: "button", title: "Copy link", ariaLabel: "Copy link", onclick: () => copy(l, b, i) }, svg(COPY));
    return make("label", { className: "link" }, make("a", { href: l.url, target: "_blank", rel: "noopener", title: "Open", ariaLabel: "Open this link" }, svg(CHAIN)), make("span", {}, TYPES[l.kind] || l.kind), ...(l.ends ? [make("span", { className: "end" }, left(l.ends))] : []), i, b);
  }
  let rows = new Map(); const show = (links, instant) => { const old = rows; rows = new Map(links.filter((l) => GOOD.test(l.url)).map((l) => [l.url, old.get(l.url) || row(l)])); const box = $("#list"); for (const e of [...box.children]) if (![...rows.values()].includes(e)) e.remove(); for (const e of rows.values()) if (!e.isConnected) box.append(e); $("#out").hidden = !rows.size; $("#count").textContent = rows.size + " verified link" + (rows.size === 1 ? "" : "s") + (instant ? " · served instantly" : ""); };
  const wrong = (list) => { $("#wrong").hidden = !list.length; $("#wrong").replaceChildren(...list.map((t) => make("p", {}, svg(CROSS), make("span", {}, t)))); };
  let clock = 0; const work = (on, since = Date.now()) => { busy = on; clearInterval(clock); const go = $("#go"), t = () => { const s = Math.floor((Date.now() - since) / 1000); go.lastElementChild.textContent = on ? "Working… " + (s > 0 ? s + "s" : "") : "Generate link"; }; go.classList.toggle("busy", on); go.firstElementChild.replaceWith(svg(on ? TURN : CHAIN)); t(); if (on) clock = setInterval(t, 500); draw(); };
  // The server makes them side by side; every one shows up as soon as it has been seen to open.
  async function follow(job) {
    for (let miss = 0; ; ) {
      let j; try { const r = await fetch("/api/links/job/" + job.id); if (r.status === 404) return wrong(["The server started again in the middle of it. Press Generate once more."]); if (!r.ok) throw 0; j = await r.json(); miss = 0; } catch { if (++miss > 15) return wrong(["The server doesn't answer. Try again in a minute."]); await nap(2000); continue; }
      if (j.links.length || j.done) show(j.links, j.instant); if (j.done) { put("mh.links", j.links); return wrong(j.errors); } await nap(Date.now() - job.since < 3000 ? 350 : 1100);
    }
  }
  async function run(job) { work(true, job.since); try { await follow(job); } finally { put("mh.linkjob", null); work(false); } }
  $("#gen").onsubmit = async (e) => {
    e.preventDefault(); if (busy) return; open(false); work(true); show([]); wrong([]); put("mh.links", null); const since = Date.now();
    try { const r = await fetch("/api/links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kinds: [...picked], count: n, day: isDay() }) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "The link generator is having trouble. Try again in a minute."); const job = { id: j.job, since }; put("mh.linkjob", job); await run(job); }
    catch (x) { work(false); wrong([x instanceof TypeError ? "The server didn't answer. Try again." : x.message]); }
  };

  draw(); fetch("/api/links").then((r) => r.json()).then((j) => { know = j; asked = true; all = [...all.filter((k) => j.kinds.includes(k)), ...all.filter((k) => !j.kinds.includes(k))]; types.append(...all.map((k) => item[k])); draw(); if (!j.kinds.length) wrong(["This copy of the site runs at home, so it has no public address to link to."]); }).catch(() => {});
  const was = get("mh.linkjob"), had = get("mh.links", []); if (Array.isArray(had)) { const l = had.filter((x) => x && typeof x.url === "string" && !(x.ends < Date.now())); if (l.length) show(l); } if (was && /^[\w-]{20,60}$/.test(was.id) && Number(was.since)) run(was);
})();
