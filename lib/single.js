// The whole site in one file, SVG or HTML, that opens without a frame around it. What runs inside is lib/single.src.js; pages, games and
// websites keep coming from this server. scripts/build-single.mjs writes the file to disk, lib/links.js puts it on FreeDNS names.
import fs from "node:fs";
let source = "";
// Every copy starts with these words, so a copy can be told from any other page.
export const MARK = "// Math Hacks in one file, without a frame around it";
// As a picture it is exactly this big. That is how the link page sees from a browser that an address shows it (public/js/links.js).
export const SIZE = [1600, 1000];
// May that file be used with this server? Not with one that runs at home, where a strange page could look around (SINGLE_FILE=1
// says yes anyway, 0 says never).
const HOMELY = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[|[^.]+$|.*\.local$)/i;
export const fileWelcome = (req) => process.env.SINGLE_FILE !== "0" && (process.env.SINGLE_FILE === "1" || !HOMELY.test(String(req.headers.host || "").replace(/:\d+$/, "")));
// Its games are frames of this server on a page that isn't. Nothing in a game can be pressed by mistake, so they may.
const GAMES = /^\/(?:games|library|gh|api\/gameframe)(?:\/|$)/;
export const gameForFile = (req) => GAMES.test(req.path) && fileWelcome(req);
export function singleFile(addresses, kind = "svg") {
  const list = [...new Set(addresses.map((a) => new URL(a).origin))]; if (!list.length) throw new Error("The file needs at least one address to open.");
  source ||= fs.readFileSync(new URL("./single.src.js", import.meta.url), "utf8"); const js = source.replace("__HOSTS__", () => JSON.stringify(list)); if (js.includes("]]>")) throw new Error("The script can't contain ]]>.");
  if (kind === "html") return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Math Hacks</title></head><body style="background:#08080b"><script>\n${js.replace(/<\/(?=script)/gi, "<\\/")}</script></body></html>\n`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE[0]}" height="${SIZE[1]}" style="background:#08080b"><title>Math Hacks</title><rect width="100%" height="100%" fill="#08080b"/><script><![CDATA[\n${js}]]></script></svg>\n`;
}
