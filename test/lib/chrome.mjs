// A real browser (Chrome, Edge or Chromium), driven over its debugging port. No packages needed.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { wait } from "./app.mjs";

const PLACES = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"];
export const chromeAt = () => PLACES.find((p) => p && fs.existsSync(p)) || "";

export async function browser(extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mhtest-")), WS = globalThis.WebSocket || (await import("ws")).default;
  const p = spawn(chromeAt(), ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + dir, "--no-first-run", "--no-default-browser-check", "--mute-audio", "--disable-extensions", ...extra, "--window-size=1280,760", ...(process.getuid?.() === 0 || process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
  let port = 0; for (let i = 0; i < 150 && !port; i++) { await wait(100); try { port = Number(fs.readFileSync(path.join(dir, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch {} }
  let t; for (let i = 0; i < 80 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page"); } catch {} if (!t) await wait(100); }
  const ws = new WS(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const calls = new Map(), logs = [], heard = new Map(), on = (method, fn) => heard.set(method, fn); // on: for events like Fetch.requestPaused
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { calls.get(m.id)?.(m); calls.delete(m.id); } else if (heard.has(m.method)) heard.get(m.method)(m.params); else if (m.method === "Runtime.exceptionThrown") logs.push("error: " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text) + " " + (m.params.exceptionDetails.url || "")); else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") logs.push(m.params.entry.text + " " + (m.params.entry.url || "")); };
  const cmd = (method, params = {}) => new Promise((r) => { calls.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }); for (const d of ["Page", "Runtime", "Log", "Network"]) await cmd(d + ".enable");
  // js("return 1 + 1") runs in the page. until("return ready") waits for something true.
  const js = async (code, ms = 20000) => { const r = await Promise.race([cmd("Runtime.evaluate", { expression: `(async()=>{${code}\n})()`, awaitPromise: true, returnByValue: true, userGesture: true }), wait(ms).then(() => null)]); if (!r) throw new Error("no answer in time: " + code.slice(0, 120)); if (r.result?.exceptionDetails) throw new Error((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text) + "\n  in: " + code.slice(0, 160)); return r.result?.result?.value; };
  const until = async (code, ms = 12000, what = code) => { const t = Date.now(); for (;;) { let v; try { v = await js(code, 6000); } catch {} if (v) return v; if (Date.now() - t > ms) throw new Error("never happened: " + what); await wait(120); } };
  const go = async (url) => { await cmd("Page.navigate", { url }); await until("return document.readyState==='complete'", 25000, "loading " + url); };
  const size = async (w, h, touch = false) => { await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: touch }); await cmd("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: 5 }); };
  const key = async (key, code = key, mod = 0) => { const vk = { Enter: 13, Escape: 27, ArrowDown: 40, ArrowUp: 38 }[key] || (code.startsWith("Key") || code.startsWith("Digit") ? code.at(-1).charCodeAt(0) : 0); for (const type of ["keyDown", "keyUp"]) await cmd("Input.dispatchKeyEvent", { type, key, code, modifiers: mod, windowsVirtualKeyCode: vk, ...(type === "keyDown" && key === "Enter" ? { text: "\r" } : {}) }); };
  const click = async (sel) => { const r = await js(`const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]`); if (!r) throw new Error("nothing to click: " + sel); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await cmd("Input.dispatchMouseEvent", { type, x: r[0], y: r[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 }); };
  const shot = async (file) => fs.writeFileSync(file, Buffer.from((await cmd("Page.captureScreenshot", { format: "png" })).result.data, "base64"));
  const stop = async () => { try { await Promise.race([cmd("Browser.close"), wait(1500)]); } catch {} await wait(300); try { if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(p.pid), "/t", "/f"], { stdio: "ignore" }); else p.kill("SIGKILL"); } catch {} try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} };
  return { cmd, on, js, until, go, size, key, click, shot, stop, logs };
}
