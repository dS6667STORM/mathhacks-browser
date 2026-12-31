/* md(text): chat messages to safe HTML. The AI page has its own, larger version in /ai/ai.js. */
(() => {
  // Small, safe Markdown: everything is escaped first, code is set aside before other rules run.
  window.md = (src) => {
    const keep = [], hold = (html) => `\u0000${keep.push(html) - 1}\u0000`;
    src = esc(String(src).replace(/\u0000/g, ""))
      .replace(/```(\w*)\n?([\s\S]*?)(```|$)/g, (_, l, c) => hold(`<pre><button class="cp" type="button">Copy</button><code>${c.replace(/\n$/, "")}</code></pre>`))
      .replace(/`([^`\n]+)`/g, (_, c) => hold(`<code>${c}</code>`));
    const inl = (t) => t
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<]+[^\s<.,!?)])/g, (_, label, url, bare) => hold(`<a href="#" data-u="${url || bare}">${label || bare}</a>`))
      .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>").replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
      .replace(/(^|\s)@(\w+)/g, '$1<span class="at">@$2</span>');
    const out = []; let list = null;
    const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
    const open = (tag) => { if (list !== tag) { close(); out.push(`<${tag}>`); list = tag; } };
    for (const ln of src.split("\n")) {
      let m;
      if ((m = ln.match(/^\s*[-*]\s+(.*)/))) { open("ul"); out.push(`<li>${inl(m[1])}</li>`); }
      else if ((m = ln.match(/^\s*(\d+)[.)]\s+(.*)/))) { open("ol"); out.push(`<li value="${+m[1]}">${inl(m[2])}</li>`); }
      else {
        close();
        if ((m = ln.match(/^(#{1,4})\s+(.*)/))) out.push(`<h3>${inl(m[2])}</h3>`);
        else if ((m = ln.match(/^&gt;\s?(.*)/))) out.push(`<blockquote>${inl(m[1])}</blockquote>`);
        else if (/^\u0000\d+\u0000$/.test(ln.trim())) out.push(ln.trim());
        else if (ln.trim()) out.push(`<p>${inl(ln)}</p>`);
      }
    }
    close();
    let html = out.join("");
    for (let i = 0; i < 3 && html.includes("\u0000"); i++) html = html.replace(/\u0000(\d+)\u0000/g, (_, n) => keep[n] ?? "");
    return html;
  };
})();
