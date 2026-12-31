/* Cloud gaming. "Big games" are the makers' own services: they need a sign-in on their own address, so they open in a tab
   of their own and never pass through this server. "No account" is the instant catalogue (quick.html). */
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s), el = (tag, props = {}, ...kids) => { const { style, ...rest } = props, e = Object.assign(document.createElement(tag), rest); if (style) e.style.cssText = style; e.append(...kids.flat().filter(Boolean)); return e; };
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua), brands = (navigator.userAgentData?.brands || []).map((b) => b.brand).join(" ");
  const chrome = brands ? /Google Chrome/.test(brands) : /Chrome\//.test(ua) && !/Edg|OPR|SamsungBrowser|Brave|CriOS/.test(ua), inBrowser = chrome && !ios; // where Roblox's own browser version runs
  const open = (u) => { if (!window.open(u, "_blank", "noopener")) location.hash = ""; }, app = (id) => { location.href = "roblox://experiences/start?placeId=" + id; };
  const btn = (cls, text, fn) => el("button", { type: "button", className: cls, textContent: text, onclick: fn });
  const GAMES = [["Adopt Me!", 920587237], ["Brookhaven RP", 4924922222], ["Blox Fruits", 2753915549], ["Murder Mystery 2", 142823291], ["Grow a Garden", 126884695634066], ["Steal a Brainrot", 109983668079237], ["Dress To Impress", 15101393044], ["RIVALS", 17625359962], ["99 Nights in the Forest", 79546208627805], ["Fisch", 16732694052], ["Jailbreak", 606849621], ["Natural Disaster Survival", 189707]];
  const store = ios ? "https://apps.apple.com/us/app/roblox/id431946152" : android ? "https://play.google.com/store/apps/details?id=com.roblox.client" : "https://www.roblox.com/download";
  const page = (id) => "https://www.roblox.com/games/" + id, start = (id) => (inBrowser ? open(page(id)) : ios || android ? app(id) : open(page(id)));

  const pics = new Map(), game = ([name, id], i) => { const pic = el("span", { className: "pic", textContent: name[0] }); pics.set(String(id), pic); return el("button", { type: "button", className: "game", title: name, style: "--n:" + ((i * 47) % 360), onclick: () => start(id) }, pic, el("b", { textContent: name })); };
  const home = (name, about, need, a, url) => el("button", { type: "button", className: "home", style: "--a:" + a, onclick: () => open(url) }, el("b", { textContent: name }), el("span", { textContent: about }), el("small", { textContent: need }));
  const pad = ios && !/iPhone|iPod/.test(ua), device = pad ? "iPad" : "iPhone", tip = (t) => el("li", { textContent: t });
  document.documentElement.classList.toggle("ios", ios); $("#big").append(...[
    el("div", { className: "duo" + (ios ? " ios" : "") },
      el("section", { className: "card roblox" }, el("span", { className: "need", textContent: "Free, with your Roblox account" }), el("h2", { textContent: "Roblox" }),
        el("p", { textContent: inBrowser ? "Roblox now runs right in Chrome. Open a game, press Play and pick “Play in browser”. It is new, so not every account has the button yet." : ios ? "No cloud service streams Roblox to an " + device + " right now, and its browser version isn't out for it yet. Its free app plays at the full speed of your screen." : android ? "It plays in the Roblox app, or right in Chrome with “Play in browser” on a game's page." : "Roblox's own browser version needs Google Chrome for now. In this browser it opens the Roblox app." }),
        el("div", { className: "acts" }, btn("go", inBrowser ? "Pick a game" : "Open Roblox", () => (ios || (android && !inBrowser) ? (location.href = "roblox://") : open("https://www.roblox.com/charts"))), btn("alt", ios || android ? "Get the app" : "Get the Roblox app", () => open(store)))),
      el("section", { className: "card fort" }, el("span", { className: "need", textContent: "Free, with a Microsoft account" }), el("h2", { textContent: "Fortnite" }),
        el("p", { textContent: ios ? "Streamed to your " + device + " by Xbox Cloud Gaming. The game runs on their computers, so yours stays cool. No download, no Game Pass, and it works with your fingers or a controller. Not every country has it." : "Streamed by Xbox Cloud Gaming. No download and no Game Pass, on computers, phones and iPads. Not every country has it." }),
        el("div", { className: "acts" }, btn("go", "Play Fortnite", () => open("https://www.xbox.com/play/launch/fortnite/BT5P2X999VH2")), btn("alt", "On GeForce NOW", () => open("https://play.geforcenow.com/"))))),
    ios && el("section", { className: "row" }, el("h2", { textContent: "Best on your " + device }), el("ul", { className: "tips" }, tip("Use Safari. In the game's tab, tap Share, then Add to Home Screen. From there it fills the whole screen."), tip("Stay on Wi-Fi, close to the router. A streamed game needs about 10 to 20 Mbps all the time."), tip("An Xbox or PlayStation controller over Bluetooth works right away."))),
    el("section", { className: "row" }, el("h2", { textContent: "Popular on Roblox" }), el("p", { textContent: inBrowser ? "Opens the game's own page." : ios || android ? "Opens in the Roblox app." : "Opens the game's own page. Press Play there." }), el("div", { className: "line" }, GAMES.map(game))),
    el("section", { className: "row" }, el("h2", { textContent: "More places to play" }), el("p", { textContent: "Each has its own account and its own rules about what is free." }), el("div", { className: "homes" },
      home("Xbox Cloud Gaming", "Fortnite for free, hundreds more with Game Pass.", "Microsoft account", "#0f7a3c", "https://www.xbox.com/play"),
      home("GeForce NOW", "PC games you own, on a fast computer far away. Free sessions last an hour, after a short wait and ads.", "NVIDIA account", "#4d7a00", "https://play.geforcenow.com/"),
      home("Amazon Luna", "A changing set of games for Prime members.", "Amazon account", "#5a35c9", "https://luna.amazon.com/"),
      home("now.gg", "Phone games that run in the browser.", "Some need no account", "#c2410c", "https://now.gg/")))].filter(Boolean));

  // The games' own pictures, straight from Roblox's picture service, through this site's engine. Letters stay if it doesn't answer.
  fetch("/p/https/thumbnails.roblox.com/v1/places/gameicons?placeIds=" + GAMES.map((g) => g[1]).join(",") + "&size=256x256&format=Webp&isCircular=false", { signal: AbortSignal.timeout(9000) }).then((r) => r.json()).then((j) => { for (const p of j.data || []) { const pic = pics.get(String(p.targetId)); if (!pic || !/^https:\/\/[\w.-]+\.rbxcdn\.com\//.test(p.imageUrl || "")) continue; const i = el("img", { alt: "", decoding: "async", loading: "lazy" }); i.onload = () => pic.replaceChildren(i); i.src = "/p/" + p.imageUrl.replace("://", "/"); } }).catch(() => {});

  const LEAD = { big: "Big games, run by the people who make them. They open in a tab of their own.", quick: "These start here, without an account. How long you wait depends on how many people play." };
  function pick(which) {
    for (const k of ["big", "quick"]) { $("#" + k).hidden = k !== which; $("#t-" + k).setAttribute("aria-selected", k === which); $("#t-" + k).tabIndex = k === which ? 0 : -1; } $("#lead").textContent = LEAD[which]; try { sessionStorage.setItem("cloud.tab", which); } catch {}
    if (which !== "quick" || $("#quick").childElementCount) return; const wait = el("div", { className: "wait", role: "status" }, el("i", { className: "spin" }), el("b", { textContent: "Opening the catalogue" })), f = el("iframe", { title: "Games without an account", allow: "fullscreen; autoplay; gamepad; microphone; clipboard-read; clipboard-write", src: "quick.html" });
    const late = setTimeout(() => wait.replaceChildren(el("b", { textContent: "The catalogue isn't answering" }), btn("go", "Try again", () => { $("#quick").replaceChildren(); pick("quick"); })), 20000); f.onload = () => { clearTimeout(late); wait.remove(); }; $("#quick").append(f, wait);
  }
  $("#t-big").onclick = () => pick("big"); $("#t-quick").onclick = () => pick("quick"); $("#tabs").addEventListener("keydown", (e) => { if (!/^Arrow(Left|Right)$/.test(e.key)) return; const n = $("#t-big").getAttribute("aria-selected") === "true" ? "quick" : "big"; pick(n); $("#t-" + n).focus(); });
  if (sessionStorage.getItem("cloud.tab") === "quick") pick("quick");
})();
