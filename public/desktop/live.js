/* Math Hacks OS: weather and the widgets board, clipboard history, the emoji panel, window previews and the
   power-on screen. shell.js calls these; everything from the internet comes through this site's own engine. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, props = {}, ...kids) => { const { data, aria, style, ...rest } = props, e = Object.assign(document.createElement(tag), rest); for (const k in data) e.dataset[k] = data[k]; for (const k in aria) e.setAttribute("aria-" + k, aria[k]); if (style) e.style.cssText = style; e.append(...kids.flat().filter((k) => k != null && k !== false)); return e; };
  const glyph = (n) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH[n]}"/></svg>`; return t.content.firstChild; };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const via = (u) => "/p/" + u.replace("://", "/"), json = async (u) => { const r = await fetch(via(u), { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
  const OS = () => window.OS, go = (url) => { OS().flyout(null); OS().open("browser", url); };

  /* ---------- weather (Open-Meteo) ---------- */
  const SUN = '<circle cx="32" cy="32" r="13" fill="#ffc83d"/><path d="M32 8v7M32 49v7M8 32h7M49 32h7M15 15l5 5M44 44l5 5M49 15l-5 5M20 44l-5 5" stroke="#ffc83d" stroke-width="4" stroke-linecap="round"/>', MOON = '<path d="M41 11a22 22 0 1 0 13 30A18 18 0 0 1 41 11z" fill="#c9d6f5"/>';
  const PUFF = (y = 0, a = "#f4f7fc", b = "#c4cfdf") => `<g transform="translate(0 ${y})"><path d="M19 47a11 11 0 0 1-1-22 15 15 0 0 1 28.500-3A12.500 12.500 0 0 1 47 47z" fill="${a}"/><path d="M8.500 40A11 11 0 0 0 19 47h28a12.500 12.500 0 0 0 11.500-8c-4 3-8 3.500-14 3.500H20c-5 0-8.500-.5-11.500-2.500z" fill="${b}"/></g>`;
  const drops = (c, d) => `<path d="${d}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`, small = (x) => `<g transform="translate(18 -5) scale(.72)">${x}</g>`;
  const art = (code, day) => { // WMO weather codes
    const sky = day ? SUN : MOON; if (code === 0) return sky; if (code <= 2) return small(sky) + `<g transform="translate(-3 9) scale(.9)">${PUFF()}</g>`; if (code === 3) return PUFF(-2, "#dfe6f0", "#aab7ca");
    if (code <= 48) return PUFF(-8, "#dfe6f0", "#b3bfd0") + '<path d="M12 49h40M18 57h30" stroke="#b3bfd0" stroke-width="4" stroke-linecap="round"/>'; if (code >= 95) return PUFF(-8, "#b9c5d8", "#8896ae") + '<path d="M34 38l-8 12h7l-3 11 11-15h-7l4-8z" fill="#ffc83d"/>';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return PUFF(-8) + '<g fill="#8fc4ff"><circle cx="21" cy="49" r="3"/><circle cx="33" cy="54" r="3"/><circle cx="44" cy="48" r="3"/><circle cx="27" cy="60" r="2.500"/><circle cx="40" cy="60" r="2.500"/></g>'; return PUFF(-8, "#dbe3ef", "#a5b3c8") + drops("#4aa3ff", code < 60 ? "M23 47l-1 4M33 47l-1 4M43 47l-1 4" : "M22 46l-3 9M33 46l-3 9M44 46l-3 9");
  };
  const SKY = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Cloudy", 45: "Fog", 48: "Icy fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm", 99: "Thunderstorm" };
  const icon = (code, day = 1, size = 24) => { const t = document.createElement("template"); t.innerHTML = `<svg class="sky" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" fill="none">${art(code, day)}</svg>`; return t.content.firstChild; };
  let place = read("mhos.place", null), wx = read("mhos.weather", null), metric = read("mhos.metric", !/-(US|LR|MM|BS|BZ|KY|PW)$/i.test(navigator.language || "en-US"));
  // The first guess is the city in the computer's time zone. Nobody's location is looked up; the city can be changed on the board.
  async function where() { if (place) return place; const mine = OS()?.prefs || {}, zone = mine.tz || Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York", city = mine.city || zone.split("/").pop().replace(/_/g, " "), j = await json("https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name=" + encodeURIComponent(city)), hit = (j.results || []).find((r) => r.timezone === zone) || j.results?.[0]; if (!hit) throw new Error("place"); return (place = { name: hit.name, lat: hit.latitude, lon: hit.longitude, guess: true }); }
  let asking = null;
  function weather(force) {
    if (!force && wx && Date.now() - wx.at < 20 * 60000 && wx.metric === metric) return Promise.resolve(wx);
    return (asking ||= (async () => { try {
      const p = await where(), j = await json(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max&timezone=auto&forecast_days=6${metric ? "" : "&temperature_unit=fahrenheit&wind_speed_unit=mph"}`);
      const c = j.current, h = j.hourly, from = Math.max(0, h.time.findIndex((t) => t > c.time) - 1), d = j.daily, r = Math.round;
      wx = { at: Date.now(), metric, place: p.name, t: r(c.temperature_2m), feels: r(c.apparent_temperature), code: c.weather_code, day: c.is_day, wet: c.relative_humidity_2m, wind: r(c.wind_speed_10m), rise: d.sunrise[0], set: d.sunset[0], hours: h.time.slice(from, from + 24).map((t, i) => ({ t, v: r(h.temperature_2m[from + i]), c: h.weather_code[from + i], d: h.is_day[from + i], p: h.precipitation_probability[from + i] })), days: d.time.map((t, i) => ({ t, c: d.weather_code[i], hi: r(d.temperature_2m_max[i]), lo: r(d.temperature_2m_min[i]), p: d.precipitation_probability_max[i] })) };
      write("mhos.weather", wx); return wx;
    } catch { return wx; } finally { asking = null; } })());
  }
  function chip() { // the corner of the taskbar
    const b = $("#btn-board"); if (!b) return; const w = wx && Date.now() - wx.at < 6 * 3600000 ? wx : null;
    b.replaceChildren(...(w ? [icon(w.code, w.day, 26), el("span", {}, el("b", { textContent: w.t + "°" }), el("small", { textContent: SKY[w.code] || "" }))] : [glyph("board")])); b.setAttribute("aria-label", w ? `Widgets. ${w.t} degrees, ${SKY[w.code]}` : "Widgets");
  }
  const refresh = () => { if (!document.hidden && navigator.onLine) weather().then(() => { chip(); OS()?.drawWidgets(); }); };
  // The desktop widget (with the next hours) and the lock screen (without).
  function glance(hours) {
    const w = wx && Date.now() - wx.at < 6 * 3600000 ? wx : null; if (!w) return null; const next = w.hours.slice(1, 1 + hours);
    return [el("header", {}, el("b", { textContent: w.place }), el("small", { textContent: `${w.days[0].hi}° / ${w.days[0].lo}°` })), el("div", { className: "wnow" }, icon(w.code, w.day, hours ? 56 : 44), el("strong", { textContent: w.t + "°" }), el("span", {}, el("b", { textContent: SKY[w.code] || "" }), el("small", { textContent: "Feels like " + w.feels + "°" }))), next.length ? el("div", { className: "wsteps" }, ...next.map((h) => el("div", {}, el("small", { textContent: hour(h.t).replace(":00", "") }), icon(h.c, h.d, 24), el("b", { textContent: h.v + "°" })))) : null].filter(Boolean);
  }

  /* ---------- the board ---------- */
  let feed = null, feedDay = "", games = null;
  async function wikipedia() { // today's front page of Wikipedia: news, picture, history, most read
    const d = new Date(), day = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`; if (feed && feedDay === day) return feed;
    feed = await json("https://en.wikipedia.org/api/rest_v1/feed/featured/" + day); feedDay = day; return feed;
  }
  const plain = (html) => { const d = new DOMParser().parseFromString(html || "", "text/html"); d.querySelectorAll("style,script").forEach((x) => x.remove()); return d.body.textContent.replace(/\s*\(pictured\)/g, "").trim(); };
  const card = (title, cls, ...kids) => el("section", { className: "wtile " + cls, aria: { label: title } }, title ? el("h3", { textContent: title }) : null, ...kids);
  const pic = (src, alt = "") => el("img", { src: via(src), alt, loading: "lazy", decoding: "async", draggable: false });
  const link = (page) => page?.content_urls?.desktop?.page || "https://en.wikipedia.org/";
  const hour = (t) => { const h = +t.slice(11, 13); return OS().prefs.h24 ? String(h).padStart(2, "0") + ":00" : (h % 12 || 12) + (h < 12 ? " AM" : " PM"); };
  function weatherCard(box) {
    const w = wx; if (!w) return card("Weather", "wx", el("p", { className: "dim", textContent: navigator.onLine ? "Getting the weather" : "You're offline" }));
    const lo = Math.min(...w.days.map((d) => d.lo)), hi = Math.max(...w.days.map((d) => d.hi)), span = Math.max(1, hi - lo);
    const find = el("form", { className: "find", hidden: true, onsubmit: async (e) => { e.preventDefault(); const q = e.target.city.value.trim(); if (!q) return; const r = (await json("https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=" + encodeURIComponent(q)).catch(() => ({}))).results || []; list.replaceChildren(...(r.length ? r.map((x) => el("button", { type: "button", textContent: [x.name, x.admin1, x.country_code].filter(Boolean).join(", "), onclick: async () => { place = { name: x.name, lat: x.latitude, lon: x.longitude }; write("mhos.place", place); await weather(true); chip(); board(box); } })) : [el("p", { className: "dim", textContent: "No city by that name" })])); } }, el("input", { name: "city", placeholder: "Search for a city", autocomplete: "off", spellcheck: false, aria: { label: "City" } })), list = el("div", { className: "cities" }); find.append(list);
    return card("", "wx " + (w.day ? "sunny" : "night"), el("header", {}, el("button", { type: "button", className: "where", title: "Change city", onclick: () => { find.hidden = !find.hidden; if (!find.hidden) find.city.focus(); } }, w.place, glyph("down")), el("button", { type: "button", className: "unit", title: "Change units", textContent: metric ? "°C" : "°F", onclick: async () => { metric = !metric; write("mhos.metric", metric); await weather(true); chip(); board(box); } })), find,
      el("div", { className: "nowx" }, icon(w.code, w.day, 72), el("strong", { textContent: w.t + "°" }), el("div", {}, el("b", { textContent: SKY[w.code] || "" }), el("span", { textContent: `Feels like ${w.feels}°` }), el("span", { textContent: `Wind ${w.wind} ${w.metric ? "km/h" : "mph"} · Humidity ${w.wet}%` }))),
      el("div", { className: "hours" }, ...w.hours.slice(0, 12).map((h, i) => el("div", {}, el("small", { textContent: i ? hour(h.t) : "Now" }), icon(h.c, h.d, 26), el("b", { textContent: h.v + "°" }), el("small", { className: "rain", textContent: h.p >= 15 ? h.p + "%" : "" })))),
      el("div", { className: "daysx" }, ...w.days.slice(0, 5).map((d, i) => el("div", {}, el("span", { textContent: i ? new Date(d.t + "T12:00").toLocaleDateString([], { weekday: "short" }) : "Today" }), icon(d.c, 1, 24), el("small", { textContent: d.lo + "°" }), el("i", {}, el("u", { style: `left:${(d.lo - lo) / span * 100}%;right:${(hi - d.hi) / span * 100}%` })), el("b", { textContent: d.hi + "°" })))),
      el("small", { className: "src", textContent: "Weather data by Open-Meteo.com" }));
  }
  function newsCards(f) {
    const out = [], news = (f.news || []).slice(0, 4), art1 = f.tfa, day = f.onthisday || [], shot = f.image, most = f.mostread?.articles || [];
    if (news.length) out.push(card("In the news", "news", ...news.map((n) => { const p = n.links?.find((l) => l.thumbnail) || n.links?.[0]; return el("button", { type: "button", onclick: () => go(link(p)) }, p?.thumbnail ? pic(p.thumbnail.source) : el("i"), el("span", { textContent: plain(n.story) })); })));
    if (shot?.thumbnail) out.push(card("", "photo", el("button", { type: "button", onclick: () => go(shot.file_page) }, pic(shot.thumbnail.source, plain(shot.description?.html || shot.description?.text)), el("span", {}, el("b", { textContent: "Picture of the day" }), el("small", { textContent: plain(shot.description?.html || shot.description?.text || "").slice(0, 150) })))));
    if (day.length) out.push(card("On this day", "past", ...day.slice(0, 4).map((e) => el("button", { type: "button", onclick: () => go(link(e.pages?.[0])) }, el("b", { textContent: e.year }), el("span", { textContent: e.text })))));
    if (art1) out.push(card("", "photo", el("button", { type: "button", onclick: () => go(link(art1)) }, art1.thumbnail ? pic(art1.thumbnail.source) : null, el("span", {}, el("b", { textContent: art1.titles?.normalized || art1.title }), el("small", { textContent: (art1.extract || "").slice(0, 170) })))));
    if (most.length) out.push(card("Most read today", "most", ...most.filter((a) => a.title !== "Main_Page").slice(0, 5).map((a, i) => el("button", { type: "button", onclick: () => go(link(a)) }, el("b", { textContent: i + 1 }), el("span", {}, a.titles?.normalized || a.title, el("small", { textContent: Number(a.views).toLocaleString() + " views" }))))));
    return out;
  }
  function board(box) {
    const W = OS().WIDGETS, d = OS().nowTz(), left = el("div", { className: "col" }), right = el("div", { className: "col" });
    const todo = el("section", { className: "wtile widget reminders", aria: { label: "Reminders" } }), fill = () => todo.replaceChildren(...W.reminders[1]()); fill(); todo.addEventListener("click", () => setTimeout(fill)); todo.addEventListener("submit", () => setTimeout(fill));
    const cal = el("section", { className: "wtile widget calendar", aria: { label: "Calendar" } }, ...W.calendar[1]());
    const play = card("Play something", "play"); left.append(weatherCard(box), todo, cal); right.append(play);
    box.replaceChildren(el("header", {}, el("h2", { textContent: d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: !OS().prefs.h24 }) }), el("span", { textContent: d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) }), el("button", { type: "button", title: "Refresh", aria: { label: "Refresh" }, onclick: async () => { feed = null; await weather(true); chip(); board(box); } }, glyph("restart"))), el("div", { className: "cols" }, left, right), el("small", { className: "src", textContent: "News, picture and history from Wikipedia, CC BY-SA" }));
    if (!wx || Date.now() - wx.at > 20 * 60000) weather().then((w) => { if (w && !box.hidden) { left.firstChild.replaceWith(weatherCard(box)); chip(); } });
    (async () => { try { games ||= (await (await fetch("/api/games")).json()).filter((g) => g.ok && g.image && !g.quiet).slice(0, 60); play.append(el("div", {}, ...[...games].sort(() => Math.random() - .5).slice(0, 6).map((g) => el("button", { type: "button", title: g.name, onclick: () => { OS().flyout(null); OS().openGame(g); } }, el("img", { src: g.image, alt: "", loading: "lazy", draggable: false }), el("span", { textContent: g.name }))))); } catch { play.remove(); } })();
    wikipedia().then((f) => { const cards = newsCards(f), days = cards.splice(cards.findIndex((c) => c.getAttribute("aria-label") === "On this day") >>> 0, 1); right.append(...cards); left.append(...days); }).catch(() => right.append(card("In the news", "news", el("p", { className: "dim", textContent: navigator.onLine ? "Wikipedia isn't answering right now." : "You're offline. News comes back when you are." }))));
  }

  /* ---------- typing help: the last text field used, in any window ---------- */
  let field = null, clips = [], pinned = read("mhos.pinned", []);
  const editable = (n) => n && (n.isContentEditable || n.tagName === "TEXTAREA" || (n.tagName === "INPUT" && /^(text|search|url|email|tel|)$/.test(n.type)));
  function watch(doc) {
    doc.addEventListener("focusin", (e) => { if (editable(e.target) && !e.target.closest("#picker")) field = e.target; }, true);
    for (const ev of ["copy", "cut"]) doc.addEventListener(ev, () => { const a = doc.activeElement; if (a?.type === "password") return; const t = a && "selectionStart" in a && a.value !== undefined && a.selectionStart !== a.selectionEnd ? a.value.slice(a.selectionStart, a.selectionEnd) : String(doc.getSelection()); if (t.trim()) clips = [t.slice(0, 20000), ...clips.filter((x) => x !== t)].slice(0, 25); }, true);
  }
  // The text field that was in use: the last one focused, or the one the front window still has selected.
  const target = () => { if (field?.isConnected) return field; try { const a = OS().wins().find((w) => w.front)?.frame.contentDocument.activeElement; return editable(a) ? a : null; } catch { return null; } };
  function type(text) {
    const f = target(); OS().flyout(null); if (!f?.isConnected) { navigator.clipboard?.writeText(text).catch(() => {}); return OS().notify("Copied", "Click where you want it, then press Ctrl+V.", ICON.clipboard); }
    f.ownerDocument.defaultView.focus(); f.focus(); if (!f.ownerDocument.execCommand("insertText", false, text) && "value" in f) { f.setRangeText(text, f.selectionStart ?? f.value.length, f.selectionEnd ?? f.value.length, "end"); f.dispatchEvent(new Event("input", { bubbles: true })); }
  }
  const FACES = { Smileys: "😀 grin,😃 happy,😄 smile,😁 beam,😆 laugh,😅 sweat,🤣 rofl,😂 joy tears,🙂 slight smile,😉 wink,😊 blush,😇 angel,🥰 love hearts,😍 heart eyes,🤩 star struck,😘 kiss,😋 yum,😜 tongue wink,🤪 crazy,😎 cool sunglasses,🤓 nerd,🧐 monocle,🥳 party,😏 smirk,😒 unamused,🙄 eye roll,😬 grimace,😌 relieved,😔 sad,😴 sleep,🤒 sick,🤢 gross,🥵 hot,🥶 cold,😵 dizzy,🤯 mind blown,😮 wow,😳 flushed,🥺 please,😢 cry,😭 sob,😱 scream,😤 huff,😡 angry,🤬 swear,💀 skull dead,👻 ghost,👽 alien,🤖 robot,💩 poop,🤔 think,🤫 shush,🤗 hug,🫡 salute,😈 devil", Hands: "👍 thumbs up yes,👎 thumbs down no,👌 ok,✌️ peace,🤞 fingers crossed,🤟 love you,🤘 rock,👋 wave hi bye,🙌 praise,👏 clap,🤝 handshake deal,🙏 thanks pray,💪 strong,👀 eyes look,🧠 brain,🫶 heart hands,👉 right,👈 left,👆 up,👇 down,✊ fist,👊 bump,✍️ write,🤷 shrug,🤦 facepalm,🏃 run", Hearts: "❤️ red heart love,🧡 orange,💛 yellow,💚 green,💙 blue,💜 purple,🖤 black,🤍 white,💔 broken,💕 two hearts,💯 hundred,✨ sparkles,⭐ star,🌟 glowing star,🔥 fire lit,💥 boom,💫 dizzy star,🎉 party tada,🎊 confetti,✅ check done,❌ cross no,❗ exclamation,❓ question,⚠️ warning,💤 sleep zzz", Animals: "🐶 dog,🐱 cat,🐭 mouse,🐹 hamster,🐰 rabbit,🦊 fox,🐻 bear,🐼 panda,🐨 koala,🐯 tiger,🦁 lion,🐮 cow,🐷 pig,🐸 frog,🐵 monkey,🐔 chicken,🐧 penguin,🐦 bird,🦆 duck,🦉 owl,🐺 wolf,🐴 horse,🦄 unicorn,🐝 bee,🦋 butterfly,🐢 turtle,🐍 snake,🐙 octopus,🦈 shark,🐬 dolphin,🐳 whale,🦖 dinosaur,🌵 cactus,🌲 tree,🌸 flower,🌈 rainbow,☀️ sun,🌙 moon,❄️ snow,⚡ lightning,🌊 wave", Food: "🍎 apple,🍌 banana,🍓 strawberry,🍉 watermelon,🍇 grapes,🍍 pineapple,🥑 avocado,🌽 corn,🍕 pizza,🍔 burger,🍟 fries,🌭 hot dog,🌮 taco,🌯 burrito,🍣 sushi,🍜 noodles ramen,🍝 pasta,🍗 chicken,🍿 popcorn,🍩 donut,🍪 cookie,🎂 cake birthday,🍦 ice cream,🍫 chocolate,☕ coffee,🥤 soda,🧋 boba", Things: "🎮 game controller,🕹️ joystick,🎯 target,🏀 basketball,⚽ soccer,🏈 football,⚾ baseball,🎾 tennis,🏆 trophy win,🥇 gold medal,🎵 music,🎧 headphones,🎬 movie,📷 camera,📱 phone,💻 laptop,⌨️ keyboard,🖥️ computer,💡 idea,📚 books study,✏️ pencil,📎 clip,📌 pin,📅 calendar,⏰ alarm,🔒 lock,🔑 key,💰 money,🎁 gift,🚗 car,✈️ plane,🚀 rocket,🏠 house,🏫 school,🌍 earth" };
  const ALL = Object.entries(FACES).map(([k, v]) => [k, v.split(",").map((x) => { const i = x.indexOf(" "); return [x.slice(0, i), x.slice(i + 1)]; })]);
  function picker(box, tab = picker.tab || "emoji") {
    picker.tab = tab; const recent = read("mhos.emoji", []), body = el("div", { className: "body", tabIndex: -1 }), q = el("input", { type: "search", placeholder: tab === "emoji" ? "Search emoji" : "Search what you copied", spellcheck: false, autocomplete: "off", aria: { label: "Search" } });
    const face = ([e, name]) => el("button", { type: "button", title: name, textContent: e, onclick: () => { write("mhos.emoji", [[e, name], ...recent.filter((x) => x[0] !== e)].slice(0, 24)); type(e); } });
    const row = (t, on) => el("div", { className: "clip" }, el("button", { type: "button", textContent: t.slice(0, 400), title: "Paste", onclick: () => type(t) }), el("button", { type: "button", className: on ? "pin on" : "pin", title: on ? "Unpin" : "Keep this one", aria: { label: on ? "Unpin" : "Keep this one", pressed: on }, onclick: () => { pinned = on ? pinned.filter((x) => x !== t) : [t, ...pinned].slice(0, 20); write("mhos.pinned", pinned); show(); } }, glyph("pin")));
    const show = () => { const s = q.value.trim().toLowerCase(); if (tab === "emoji") { const hits = s && ALL.flatMap(([, l]) => l).filter(([, n]) => n.includes(s)); body.replaceChildren(...(s ? [hits.length ? el("div", { className: "faces" }, ...hits.map(face)) : el("p", { className: "dim", textContent: "Nothing matches" })] : [...(recent.length ? [["Recent", recent]] : []), ...ALL].flatMap(([k, l]) => [el("h3", { textContent: k }), el("div", { className: "faces" }, ...l.map(face))]))); } else { const l = [...pinned.map((t) => [t, true]), ...clips.filter((t) => !pinned.includes(t)).map((t) => [t, false])].filter(([t]) => t.toLowerCase().includes(s)); body.replaceChildren(...(l.length ? l.map(([t, on]) => row(t, on)) : [el("p", { className: "dim", textContent: s ? "Nothing matches" : "Text you copy in this desktop shows up here until you close it. Pin something to keep it." })])); } };
    q.oninput = show; q.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); body.querySelector("button")?.click(); } };
    box.replaceChildren(el("nav", {}, ...[["emoji", "Emoji"], ["clips", "Clipboard"]].map(([k, n]) => el("button", { type: "button", textContent: n, aria: { pressed: k === tab }, onclick: () => picker(box, k) }))), q, body); show(); setTimeout(() => q.focus(), 30);
  }

  /* ---------- window previews: a still copy of what the window shows ---------- */
  function preview(w, W = 216, H = 128) {
    try {
      const d = w.frame.contentDocument, fw = w.frame.clientWidth, fh = w.frame.clientHeight; if (!d?.body || !fw || !fh || d.querySelectorAll("*").length > 3500) return null;
      const inner = d.querySelector("iframe"), big = inner && inner.clientWidth * inner.clientHeight > fw * fh * .5; if (big) return null; // a page inside a page: its icon says more than a blank
      const copy = d.documentElement.cloneNode(true), from = d.querySelectorAll("canvas"), to = copy.querySelectorAll("canvas"); from.forEach((c, i) => { try { const m = d.createElement("img"); m.src = c.toDataURL(); m.style.cssText = getComputedStyle(c).cssText || `width:${c.clientWidth}px;height:${c.clientHeight}px`; m.className = c.className; to[i].replaceWith(m); } catch {} });
      copy.querySelectorAll("script,noscript,iframe,video,audio,link[rel=preload],meta[http-equiv]").forEach((n) => n.remove()); const base = d.createElement("base"); base.href = d.baseURI; copy.querySelector("head")?.prepend(base); copy.querySelector("head")?.append(Object.assign(d.createElement("style"), { textContent: "*{animation:none!important;transition:none!important}html,body{overflow:hidden!important}" }));
      const k = Math.min(W / fw, H / fh), f = el("iframe", { tabIndex: -1, title: "", style: `width:${fw}px;height:${fh}px;transform:scale(${k});transform-origin:0 0` }); f.setAttribute("sandbox", "allow-same-origin"); f.setAttribute("aria-hidden", "true");
      f.onload = () => { try { const live = [...d.querySelectorAll("*")].filter((n) => n.scrollTop > 4).slice(0, 12), all = [...d.querySelectorAll("*")], cd = f.contentDocument, ca = [...cd.querySelectorAll("*")]; if (d.scrollingElement?.scrollTop) cd.scrollingElement.scrollTop = d.scrollingElement.scrollTop; if (Math.abs(all.length - ca.length) < 40) for (const n of live) { const same = n.id ? cd.getElementById(n.id) : null; if (same) same.scrollTop = n.scrollTop; } } catch {} };
      f.srcdoc = "<!DOCTYPE html>" + copy.outerHTML; return el("div", { className: "still", style: `width:${Math.round(fw * k)}px;height:${Math.round(fh * k)}px` }, f);
    } catch { return null; }
  }

  /* ---------- power-on screen and firmware setup: the real numbers of this computer ---------- */
  const fw = () => ({ fast: true, beep: true, ...read("mhos.firmware", {}) });
  async function facts() {
    let gpu = "", quota = 0; try { const g = document.createElement("canvas").getContext("webgl"), x = g?.getExtension("WEBGL_debug_renderer_info"); gpu = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : ""; g?.getExtension("WEBGL_lose_context")?.loseContext(); } catch {} try { quota = (await navigator.storage.estimate()).quota || 0; } catch {}
    gpu = gpu.replace(/^ANGLE \((?:[^,]+, )?/, "").replace(/ \(0x[\da-f]+\)/i, "").replace(/ Direct3D.*$/, "").replace(/\)$/, "").slice(0, 60);
    return [["Processor", `${navigator.hardwareConcurrency || "?"} threads`], ["Memory", navigator.deviceMemory ? `${navigator.deviceMemory} GB${navigator.deviceMemory >= 8 ? " or more" : ""}` : "Detected"], ["Graphics", gpu || "Detected"], ["Display", `${Math.round(screen.width * devicePixelRatio)} x ${Math.round(screen.height * devicePixelRatio)}`], ["Storage", quota ? `${Math.round(quota / 1e9)} GB available` : "Detected"], ["Network", navigator.onLine ? "Connected" : "Not connected"]];
  }
  const VERSION = "8.0";
  // Shows the self-test, then gives back "setup" if F2 or Delete was pressed.
  async function post(b) {
    if (fw().fast) return ""; const rows = await facts(), wait = (ms) => new Promise((r) => setTimeout(r, ms)); let want = "";
    const key = (e) => { if (e.key === "F2" || e.key === "Delete") { e.preventDefault(); want = "setup"; foot.textContent = "Entering setup"; } else if (e.key === "Escape" || e.key === "Enter") want ||= "skip"; }, foot = el("footer", { textContent: "Press F2 or Delete for setup, Esc to skip" }), list = el("dl"); addEventListener("keydown", key, true);
    const box = el("div", { id: "post" }, el("header", {}, el("img", { src: "/img/mathhacks-logo.svg", alt: "" }), el("div", {}, el("b", { textContent: "Math Hacks UEFI" }), el("span", { textContent: `Version ${VERSION}` }))), list, foot); foot.onclick = () => { want = "setup"; }; b.replaceChildren(box);
    for (const [k, v] of rows) { if (want) break; list.append(el("dt", { textContent: k }), el("dd", { textContent: v })); await wait(110); } for (let i = 0; i < 7 && !want; i++) await wait(100); if (want === "setup") await wait(250); removeEventListener("keydown", key, true); return want === "setup" ? "setup" : "";
  }
  async function firmware(b) {
    const rows = await facts(), f = fw(); return new Promise((done) => {
      const out = () => { removeEventListener("keydown", key, true); done(); }, saveOut = () => { write("mhos.firmware", f); out(); }, items = [["fast", "Fast start", "Skip the self-test screen when turning on"], ["beep", "Start-up beep", "One short beep when the test passes"]], opts = items.map(([k, n, d]) => { const s = el("span", { textContent: f[k] ? "[Enabled]" : "[Disabled]" }); return el("button", { type: "button", data: { d }, onclick: () => { f[k] = !f[k]; s.textContent = f[k] ? "[Enabled]" : "[Disabled]"; } }, el("i", { textContent: n }), s); });
      const help = el("aside", {}, el("b", { textContent: "Item help" }), el("p", { textContent: items[0][2] })), all = [...opts, el("button", { type: "button", data: { d: "Keep the changes and start the computer" }, onclick: saveOut }, el("i", { textContent: "Save and start" })), el("button", { type: "button", data: { d: "Start without keeping the changes" }, onclick: out }, el("i", { textContent: "Start without saving" }))]; for (const x of all) x.onfocus = x.onpointerenter = () => { help.lastChild.textContent = x.dataset.d; };
      const key = (e) => { const i = all.indexOf(document.activeElement); if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length].focus(); } else if (e.key === "F10") { e.preventDefault(); saveOut(); } else if (e.key === "Escape") out(); }; addEventListener("keydown", key, true);
      const clock = el("time"), t = setInterval(() => { if (!clock.isConnected) return clearInterval(t); clock.textContent = new Date().toLocaleString(); }, 250);
      b.replaceChildren(el("div", { id: "firmware" }, el("header", {}, el("b", { textContent: "Math Hacks UEFI Setup" }), clock), el("div", { className: "cols" }, el("main", {}, el("h3", { textContent: "This computer" }), el("dl", {}, ...rows.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])), el("h3", { textContent: "Start-up" }), ...all), help), el("footer", { textContent: "Up and Down: choose    Enter: change    F10: save and start    Esc: start without saving" }))); all[0].focus();
    });
  }
  function beep() { if (!fw().beep || OS()?.prefs.mute) return; try { const a = new AudioContext(); if (a.state !== "running") return void a.close(); const o = a.createOscillator(), g = a.createGain(); o.type = "square"; o.frequency.value = 880; g.gain.value = .025; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .09); setTimeout(() => a.close(), 400); } catch {} }

  window.LIVE = { moved() { place = null; wx = null; localStorage.removeItem("mhos.place"); localStorage.removeItem("mhos.weather"); refresh(); }, facts, glance, board, picker, watch, preview, post, firmware, beep, chip, version: VERSION, start() { chip(); refresh(); setInterval(refresh, 5 * 60000); document.addEventListener("visibilitychange", refresh); addEventListener("online", refresh); watch(document); } };
})();
