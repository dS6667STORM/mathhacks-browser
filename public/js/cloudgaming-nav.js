addEventListener("DOMContentLoaded", () => {
  const games = [...document.querySelectorAll("button, a")].find((e) => e.textContent.trim() === "Games");
  if (!games) return;
  const b = games.cloneNode(true);
  for (const a of [...b.attributes]) if (a.name !== "class" && a.name !== "type") b.removeAttribute(a.name);
  b.classList.remove("active", "on");
  const t = [...b.querySelectorAll("*"), b].flatMap((e) => [...e.childNodes]).find((n) => n.nodeType === 3 && n.textContent.trim() === "Games");
  t.textContent = "Cloud Gaming";
  games.after(b);
  let f;
  b.onclick = () => {
    if (f) return;
    f = document.createElement("iframe"); f.src = "/cloud/"; f.title = "Cloud gaming"; f.allow = "fullscreen; autoplay; gamepad; microphone; clipboard-read; clipboard-write";
    const left = Math.max(0, games.parentElement.getBoundingClientRect().right);
    f.style.cssText = `position:fixed;top:0;bottom:0;left:${left}px;width:calc(100% - ${left}px);height:100%;border:0;z-index:9000;background:#050505`;
    document.body.append(f);
  };
  document.addEventListener("click", (e) => { const n = e.target.closest("button, a"); if (f && n && n !== b && n.parentElement === b.parentElement) { f.remove(); f = null; } }, true);
});
