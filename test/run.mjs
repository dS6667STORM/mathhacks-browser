// npm test: every part, one after the other (each starts a site of its own). npm test -- server ui: only those.
import { spawnSync } from "node:child_process";
import { chromeAt } from "./lib/chrome.mjs";
const PARTS = { server: ["test/server.test.mjs"], keys: ["test/keys.test.mjs"], links: ["test/links.test.mjs"], engine: ["test/engine.test.mjs"], halo: ["--test-concurrency=2", "halo-engine/test/"], ui: ["test/ui.test.mjs"], cherry: ["test/cherry.test.mjs"] }, want = process.argv.slice(2).filter((a) => PARTS[a]), bad = [];
for (const p of want.length ? want : Object.keys(PARTS)) { console.log("\n== " + p); if (/^(ui|cherry)$/.test(p) && !chromeAt()) { console.log("skipped: no Chrome, Edge or Chromium here (or set CHROME=/path/to/it)"); continue; } const r = p === "halo" ? spawnSync(process.execPath, ["--test"], { stdio: "inherit", cwd: "halo-engine" }) : spawnSync(process.execPath, ["--test", ...PARTS[p]], { stdio: "inherit" }); if (r.status) bad.push(p); }
console.log(bad.length ? "\nFAILED: " + bad.join(", ") : "\nEverything passed"); process.exit(bad.length ? 1 : 0);
