// npm run check: does every script of ours parse? (Scripts written into pages too.)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile), SKIP = /^(node_modules|halo-engine\/node_modules|halo-engine\/data|halo-engine\/public\/vendor|public\/library|public\/desktop\/Videos|cf-public|\.git|\.claude|\.wrangler|chat-data)$/, files = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mhcheck-"));
(function walk(d) { for (const e of fs.readdirSync(d || ".", { withFileTypes: true })) { const f = d ? d + "/" + e.name : e.name; if (SKIP.test(f)) continue; if (e.isDirectory()) walk(f); else if (/\.(m?js|cjs)$/.test(e.name)) files.push([f, f]); else if (e.name.endsWith(".html")) { let n = 0; for (const m of fs.readFileSync(f, "utf8").matchAll(/<script(?![^>]*\bsrc\s*=)([^>]*)>([\s\S]*?)<\/script>/gi)) { if (/type\s*=\s*["']?(?!module|text\/javascript)/i.test(m[1]) || !m[2].trim()) continue; const to = path.join(tmp, files.length + (/module/.test(m[1]) ? ".mjs" : ".cjs")); fs.writeFileSync(to, m[2]); files.push([to, `${f} (script ${++n})`]); } } } })("");
const bad = [], todo = [...files]; await Promise.all(Array.from({ length: Math.min(6, os.cpus().length) }, async () => { for (let x; (x = todo.pop()); ) try { await run(process.execPath, ["--check", x[0]]); } catch (e) { bad.push(x[1] + "\n" + String(e.stderr).split("\n").slice(0, 5).join("\n")); } }));
fs.rmSync(tmp, { recursive: true, force: true }); for (const b of bad) console.error("✖ " + b); console.log(bad.length ? `${bad.length} of ${files.length} scripts don't parse` : `${files.length} scripts, all fine`); process.exit(bad.length ? 1 : 0);
