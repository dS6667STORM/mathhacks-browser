// The whole site in one SVG file that opens without a frame around it. What runs inside is lib/single.src.js; pages, games and
// websites keep coming from this server. scripts/build-single.mjs writes the file to disk, lib/links.js puts it on FreeDNS names.
import fs from "node:fs";
let source = "";
// Every copy starts with these words, so a copy can be told from any other page.
export const MARK = "// Math Hacks in one file, without a frame around it";
// As a picture it is exactly this big. That is how the link page sees from a browser that an address shows it (public/js/links.js).
export const SIZE = [1600, 1000];
export function singleFile(addresses) {
  const list = [...new Set(addresses.map((a) => new URL(a).origin))]; if (!list.length) throw new Error("The file needs at least one address to open.");
  source ||= fs.readFileSync(new URL("./single.src.js", import.meta.url), "utf8"); const js = source.replace("__HOSTS__", () => JSON.stringify(list)); if (js.includes("]]>")) throw new Error("The script can't contain ]]>.");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE[0]}" height="${SIZE[1]}" style="background:#08080b"><title>Math Hacks</title><rect width="100%" height="100%" fill="#08080b"/><script><![CDATA[\n${js}]]></script></svg>\n`;
}
