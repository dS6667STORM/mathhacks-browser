// Writes the site as one HTML file and one SVG file (single/math-hacks.html and .svg).   npm run single -- https://my-site.example [https://another ...]
// Anyone can open the file from anywhere; it uses the first of these addresses that answers.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { singleFile } from "../lib/single.js";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), hosts = process.argv.slice(2).filter((a) => /^https?:\/\//.test(a)), dir = process.env.SINGLE_OUT || path.join(root, "single");
if (!hosts.length) { console.log("Give at least one address: npm run single -- https://my-site.example"); process.exit(1); }
fs.mkdirSync(dir, { recursive: true }); for (const kind of ["html", "svg"]) { const to = path.join(dir, "math-hacks." + kind); fs.writeFileSync(to, singleFile(hosts, kind)); console.log("wrote " + path.relative(root, to) + ", " + Math.round(fs.statSync(to).size / 1024) + " KB, for " + hosts.join(", ")); }
