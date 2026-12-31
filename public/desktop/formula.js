/* Spreadsheet formulas: SHEET.make(cells) gives value(ref). cells is { "A1": "=B1*2" }. No eval: formulas are parsed here. */
(() => {
  const NAME = (n) => { let s = ""; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const COL = (s) => [...s].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const split = (ref) => { const m = /^\$?([A-Z]{1,2})\$?(\d{1,4})$/.exec(ref); return m ? [COL(m[1]), +m[2] - 1] : null; };
  class Oops extends Error {}
  const fail = (t) => { throw new Oops(t); };
  function tokens(s) {
    const out = [], re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|"((?:[^"]|"")*)"|(\$?[A-Za-z]{1,2}\$?\d{1,4}(?![A-Za-z0-9_(]))|([A-Za-z][A-Za-z0-9_.]*)|(<=|>=|<>|[-+*\/^&=<>(),:;%]))/y;
    while (re.lastIndex < s.length) { const at = re.lastIndex, m = re.exec(s); if (!m) { if (!s.slice(at).trim()) break; fail("#ERROR"); } out.push(m[1] !== undefined ? ["n", +m[1]] : m[2] !== undefined ? ["s", m[2].replace(/""/g, '"')] : m[3] ? ["r", m[3].toUpperCase().replace(/\$/g, "")] : m[4] ? ["w", m[4].toUpperCase()] : ["o", m[5]]); }
    return out;
  }
  const num = (v) => { if (Array.isArray(v)) v = v[0]; if (v === "" || v === undefined || v === null) return 0; if (typeof v === "boolean") return +v; const n = typeof v === "number" ? v : Number(v); return Number.isNaN(n) ? fail("#VALUE") : n; };
  const one = (v) => (Array.isArray(v) ? v[0] : v), text = (v) => { v = one(v); return v === true ? "TRUE" : v === false ? "FALSE" : typeof v === "number" ? String(+v.toPrecision(15)) : String(v ?? ""); };
  const flat = (a) => a.flat(Infinity), nums = (a) => flat(a.map((x) => (Array.isArray(x) ? x.filter((v) => typeof v === "number") : [num(x)]))), sum = (l) => l.reduce((a, b) => a + b, 0), some = (l) => (l.length ? l : fail("#DIV/0"));
  const truth = (v) => { v = one(v); return typeof v === "string" ? (v === "" ? false : fail("#VALUE")) : !!v; };
  const mean = (l) => sum(some(l)) / l.length, spread = (l, d) => { const m = mean(l); if (l.length - d < 1) fail("#DIV/0"); return Math.sqrt(sum(l.map((x) => (x - m) ** 2)) / (l.length - d)); };
  const test = (c) => { const m = /^(<=|>=|<>|=|<|>)?(.*)$/.exec(text(c)), op = m[1] || "=", b = m[2] !== "" && !Number.isNaN(+m[2]) ? +m[2] : m[2].toLowerCase(); return (v) => { const a = typeof v === "string" ? v.toLowerCase() : v; if (op === "=") return a === b; if (op === "<>") return a !== b; if (typeof a !== typeof b) return false; return op === "<" ? a < b : op === ">" ? a > b : op === "<=" ? a <= b : a >= b; }; };
  const round = (f) => (a) => { const p = 10 ** (a.length > 1 ? num(a[1]) : 0), x = num(a[0]); return f(+(x * p).toPrecision(15)) / p; }, m1 = (f) => (a) => { const v = f(num(a[0])); return Number.isFinite(v) ? v : fail("#NUM"); };
  const F = {
    SUM: (a) => sum(nums(a)), AVERAGE: (a) => mean(nums(a)), MIN: (a) => { const l = nums(a); return l.length ? Math.min(...l) : 0; }, MAX: (a) => { const l = nums(a); return l.length ? Math.max(...l) : 0; }, COUNT: (a) => flat(a).filter((x) => typeof x === "number").length, COUNTA: (a) => flat(a).filter((x) => x !== "").length, PRODUCT: (a) => nums(a).reduce((x, y) => x * y, 1),
    MEDIAN: (a) => { const l = some(nums(a)).sort((x, y) => x - y), h = l.length >> 1; return l.length % 2 ? l[h] : (l[h - 1] + l[h]) / 2; }, MODE: (a) => { const n = new Map(); let best = null; for (const x of some(nums(a))) { n.set(x, (n.get(x) || 0) + 1); if (best === null || n.get(x) > n.get(best)) best = x; } return n.get(best) > 1 ? best : fail("#N/A"); }, STDEV: (a) => spread(nums(a), 1), STDEVP: (a) => spread(nums(a), 0),
    ROUND: round((x) => Math.sign(x) * Math.round(Math.abs(x))), ROUNDUP: round((x) => Math.sign(x) * Math.ceil(Math.abs(x))), ROUNDDOWN: round(Math.trunc), INT: m1(Math.floor), ABS: m1(Math.abs), SQRT: m1(Math.sqrt), EXP: m1(Math.exp), LN: m1(Math.log), LOG: (a) => m1((x) => (a.length > 1 ? Math.log(x) / Math.log(num(a[1])) : Math.log10(x)))(a), SIN: m1(Math.sin), COS: m1(Math.cos), TAN: m1(Math.tan), RADIANS: m1((x) => x * Math.PI / 180), DEGREES: m1((x) => x * 180 / Math.PI), PI: () => Math.PI, POWER: (a) => m1((x) => x ** num(a[1]))(a), MOD: (a) => { const b = num(a[1]); return b ? ((num(a[0]) % b) + b) % b : fail("#DIV/0"); }, SIGN: m1(Math.sign), RAND: () => Math.random(),
    AND: (a) => flat(a).every(truth), OR: (a) => flat(a).some(truth), NOT: (a) => !truth(a[0]), TRUE: () => true, FALSE: () => false,
    CONCAT: (a) => flat(a).map(text).join(""), LEN: (a) => text(a[0]).length, UPPER: (a) => text(a[0]).toUpperCase(), LOWER: (a) => text(a[0]).toLowerCase(), TRIM: (a) => text(a[0]).trim().replace(/ +/g, " "), LEFT: (a) => text(a[0]).slice(0, a.length > 1 ? num(a[1]) : 1), RIGHT: (a) => { const t = text(a[0]), n = a.length > 1 ? num(a[1]) : 1; return n ? t.slice(-n) : ""; }, MID: (a) => text(a[0]).slice(num(a[1]) - 1, num(a[1]) - 1 + num(a[2])),
    COUNTIF: (a) => { const t = test(a[1]); return flat([a[0]]).filter(t).length; }, SUMIF: (a) => { const t = test(a[1]), from = flat([a[0]]), of = a[2] ? flat([a[2]]) : from; return sum(from.map((v, i) => (t(v) && typeof of[i] === "number" ? of[i] : 0))); }, AVERAGEIF: (a) => { const t = test(a[1]), from = flat([a[0]]), of = a[2] ? flat([a[2]]) : from; return mean(from.map((v, i) => (t(v) && typeof of[i] === "number" ? of[i] : null)).filter((x) => x !== null)); },
    TODAY: () => new Date().toLocaleDateString(), NOW: () => new Date().toLocaleString(),
  };
  function make(cells) {
    const known = new Map(), busy = new Set();
    function value(ref) {
      if (known.has(ref)) { const k = known.get(ref); if (k instanceof Oops) throw k; return k; }
      const raw = cells[ref]?.v ?? cells[ref] ?? ""; if (typeof raw !== "string") return ""; if (raw[0] !== "=") { const t = raw.trim(), m = /^(-?)\$?([\d,]*\.?\d+)(%?)$/.exec(t); const v = m && t ? Number(m[1] + m[2].replace(/,/g, "")) / (m[3] ? 100 : 1) : raw; known.set(ref, v); return v; }
      if (busy.has(ref)) fail("#LOOP"); busy.add(ref);
      try { const v = one(run(raw.slice(1))); known.set(ref, v ?? ""); return v ?? ""; } catch (e) { const o = e instanceof Oops ? e : new Oops("#ERROR"); known.set(ref, o); throw o; } finally { busy.delete(ref); }
    }
    function range(a, b) { const p = split(a), q = split(b), out = []; if (!p || !q) fail("#REF"); for (let r = Math.min(p[1], q[1]); r <= Math.max(p[1], q[1]); r++) for (let c = Math.min(p[0], q[0]); c <= Math.max(p[0], q[0]); c++) out.push(value(NAME(c) + (r + 1))); return out; }
    function run(src) {
      const t = tokens(src); let i = 0; const is = (o) => t[i]?.[0] === "o" && t[i][1] === o, eat = (o) => (is(o) ? (i++, true) : false), need = (o) => eat(o) || fail("#ERROR");
      const compare = () => { let a = join(); while (t[i]?.[0] === "o" && /^(=|<>|<|>|<=|>=)$/.test(t[i][1])) { const o = t[i++][1]; let x = one(a), y = one(join()); if (typeof x === "string") x = x.toLowerCase(); if (typeof y === "string") y = y.toLowerCase(); if (x === "" && typeof y === "number") x = 0; if (y === "" && typeof x === "number") y = 0; a = o === "=" ? x === y : o === "<>" ? x !== y : o === "<" ? x < y : o === ">" ? x > y : o === "<=" ? x <= y : x >= y; } return a; };
      const join = () => { let a = add(); while (eat("&")) a = text(a) + text(add()); return a; };
      const add = () => { let a = mul(); for (;;) { if (eat("+")) a = num(a) + num(mul()); else if (eat("-")) a = num(a) - num(mul()); else return a; } };
      const mul = () => { let a = unary(); for (;;) { if (eat("*")) a = num(a) * num(unary()); else if (eat("/")) { const b = num(unary()); a = b ? num(a) / b : fail("#DIV/0"); } else return a; } };
      const unary = () => (eat("-") ? -num(unary()) : eat("+") ? num(unary()) : power());
      const power = () => { let a = post(); if (eat("^")) a = num(a) ** num(unary()); return a; };
      const post = () => { let a = atom(); while (eat("%")) a = num(a) / 100; return a; };
      const skip = () => { let d = 0; for (; i < t.length; i++) { if (is("(")) d++; else if (is(")")) { if (!d) return; d--; } else if (!d && (is(",") || is(";"))) return; } };
      const atom = () => { const k = t[i++]; if (!k) fail("#ERROR"); if (k[0] === "n" || k[0] === "s") return k[1]; if (k[0] === "r") { if (eat(":")) { const b = t[i++]; if (b?.[0] !== "r") fail("#REF"); return range(k[1], b[1]); } return value(k[1]); }
        if (k[0] === "o") { if (k[1] !== "(") fail("#ERROR"); const v = compare(); need(")"); return v; }
        if (k[1] === "TRUE" && !is("(")) return true; if (k[1] === "FALSE" && !is("(")) return false; need("(");
        if (k[1] === "IF") { const c = truth(compare()); let v = false; const sep = () => eat(",") || eat(";"); if (!sep()) fail("#ERROR"); if (c) { v = compare(); if (sep()) skip(); } else { skip(); if (sep()) v = compare(); } need(")"); return v; }
        if (k[1] === "IFERROR") { let v, bad = false; const at = i; try { v = one(compare()); } catch (e) { if (!(e instanceof Oops)) throw e; bad = true; i = at; skip(); } if (!(eat(",") || eat(";"))) fail("#ERROR"); if (bad) v = compare(); else skip(); need(")"); return v; }
        const f = Object.hasOwn(F, k[1]) ? F[k[1]] : k[1] === "AVG" ? F.AVERAGE : k[1] === "CONCATENATE" ? F.CONCAT : null; if (!f) fail("#NAME"); const args = []; if (!is(")")) do args.push(compare()); while (eat(",") || eat(";")); need(")"); return f(args); };
      const v = compare(); if (i < t.length) fail("#ERROR"); if (typeof v === "number" && !Number.isFinite(v)) fail("#NUM"); return v;
    }
    return (ref) => { try { return value(ref); } catch (e) { return { error: e.message }; } };
  }
  // =A1+$B$2 moved by (dc, dr)
  const shift = (f, dc, dr) => (f[0] !== "=" ? f : f.replace(/"(?:[^"]|"")*"|(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4})(?![A-Za-z0-9_(])/g, (all, a, c, b, r) => { if (!c) return all; const C = a ? COL(c.toUpperCase()) : COL(c.toUpperCase()) + dc, R = b ? +r : +r + dr; return C < 0 || R < 1 ? "#REF" : a + NAME(C) + b + R; }));
  const api = { make, NAME, COL, split, shift, names: Object.keys(F).concat("IF", "IFERROR").sort() }; if (typeof window !== "undefined") window.SHEET = api; else globalThis.SHEET = api;
})();
