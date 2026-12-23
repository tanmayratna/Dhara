// Section reader: paragraph classification (port of ui/Reader.kt) and HTML rendering.

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const hasDeva = s => /[\u0900-\u097F]/.test(s || "");

const B = String.raw`^(?:\d{0,2}\[)?\s*`;
const explRe = new RegExp(B + String.raw`(Explanation|स्पष्टीकरण)\s*(\d+)?\s*\.?\s*[—–-]+\s*(.*)$`);
const excRe = new RegExp(B + String.raw`(Exception|अपवाद)\s*(\d+)?\s*\.?\s*[—–-]+\s*(.*)$`);
const illusHeadRe = new RegExp(B + String.raw`(Illustrations?|दृष्टांत|दृष्टान्त)\s*\.?\]?$`);
const provisoRe = new RegExp(B + "(Provided|परन्तु|परंतु)");
const clauseRe = new RegExp(B + String.raw`\((\d+)\)\s*(.*)$`);
const itemRe = new RegExp(B + String.raw`\(([a-z]{1,3}|[ivxl]+|[\u0915-\u0939][\u093E-\u094C]?)\)\s*(.*)$`);

/** -> [{i, kind, num, label, text}] kind: clause|item|plain|expl|illhead|ill|exc|proviso */
export function classify(paragraphs) {
  let inIllus = false;
  return paragraphs.map((raw, i) => {
    const p = raw.trim();
    let m;
    if (illusHeadRe.test(p)) { inIllus = true; return { i, kind: "illhead", text: p.replace(/[\[\]]/g, "") }; }
    if ((m = explRe.exec(p))) { inIllus = false; return { i, kind: "expl", label: m[1] + (m[2] ? " " + m[2] : ""), text: m[3] }; }
    if ((m = excRe.exec(p))) { inIllus = false; return { i, kind: "exc", label: m[1] + (m[2] ? " " + m[2] : ""), text: m[3] }; }
    if (provisoRe.test(p)) { inIllus = false; return { i, kind: "proviso", text: p }; }
    if (inIllus && !clauseRe.test(p)) { m = itemRe.exec(p); return { i, kind: "ill", num: m ? `(${m[1]})` : null, text: m ? m[2] : p }; }
    if ((m = clauseRe.exec(p))) { inIllus = false; return { i, kind: "clause", num: `(${m[1]})`, text: m[2] }; }
    if ((m = itemRe.exec(p))) return { i, kind: "item", num: `(${m[1]})`, text: m[2] };
    return { i, kind: "plain", text: p };
  });
}

/** Escapes text and marks search words (light stemming so "cheating" also marks "cheats"). */
export function marked(text, words = []) {
  let h = esc(text);
  for (const w of words) {
    const latin = /^[a-z]+$/.test(w);
    const stem = latin ? (["ing", "ed", "es", "ly", "s"].find(x => w.endsWith(x) && w.length - x.length >= 4) ? w.slice(0, -["ing", "ed", "es", "ly", "s"].find(x => w.endsWith(x) && w.length - x.length >= 4).length) : w) : w;
    const re = latin ? new RegExp(String.raw`\b(${stem}[a-z]*)`, "gi") : new RegExp(`(${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "g");
    // only outside tags/entities
    h = h.split(/(<[^>]+>|&[a-z#0-9]+;)/).map(part => part.startsWith("<") || part.startsWith("&") ? part : part.replace(re, "<mark>$1</mark>")).join("");
  }
  return h;
}

function provisoHtml(text, words) {
  const m = /^(\[?\s*(?:Provided(?: further| also)? that|परन्तु(?: यह और कि)?|परंतु(?: यह और कि)?))/.exec(text);
  return m ? `<em>${esc(m[1])}</em>` + marked(text.slice(m[1].length), words) : marked(text, words);
}

/** Renders paragraphs; subStarts tell which paragraph opens each clause (for ids and the sticky pill). */
export function renderText(parsed, words, focusSub) {
  const blocks = classify(parsed.paragraphs);
  const subAt = new Map(parsed.subStarts.map(([s, i]) => [i, s]));
  let cur = null;
  return blocks.map(b => {
    if (subAt.has(b.i)) cur = subAt.get(b.i);
    const id = subAt.has(b.i) ? ` id="sub-${esc(subAt.get(b.i))}"` : "";
    const lang = hasDeva(b.text) ? ' lang="hi"' : "";
    const sel = cur && cur === focusSub ? " sel" : "";
    const data = cur ? ` data-sub="${esc(cur)}"` : "";
    switch (b.kind) {
      case "clause": return `<p class="p cl${sel}"${id}${data}${lang}>${subAt.has(b.i) ? `<button type="button" class="n" data-sub="${esc(cur)}" aria-pressed="${!!sel}" aria-label="Select clause ${esc(cur)}">${esc(b.num)}</button>` : `<span class="n">${esc(b.num)}</span>`}${marked(b.text, words)}</p>`;
      case "item": return `<p class="p it${sel}"${data}${lang}><span class="n">${esc(b.num)}</span>${marked(b.text, words)}</p>`;
      case "expl": return `<div class="p ex${sel}"${data}${lang}><span class="lb">${esc(b.label)}</span><p>${marked(b.text, words)}</p></div>`;
      case "exc": return `<div class="p xc${sel}"${data}${lang}><span class="lb">${esc(b.label)}</span><p>${marked(b.text, words)}</p></div>`;
      case "illhead": return `<p class="p ih"${lang}>${esc(b.text)}</p>`;
      case "ill": return `<p class="p il${sel}"${data}${lang}>${b.num ? `<span class="n">${esc(b.num)}</span>` : ""}${marked(b.text, words)}</p>`;
      case "proviso": return `<p class="p pv${sel}"${data}${lang}>${provisoHtml(b.text, words)}</p>`;
      default: return `<p class="p pl${sel}"${id}${data}${lang}>${marked(b.text, words)}</p>`;
    }
  }).join("");
}

// ---------------- word diff for Compare ----------------

export function diff(a, b) {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean);
  if (x.length * y.length > 2_500_000) return null;
  const norm = w => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const xn = x.map(norm), yn = y.map(norm), n = x.length, m = y.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = xn[i] === yn[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ra = [], rb = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (xn[i] === yn[j]) { ra.push([x[i++], 0]); rb.push([y[j++], 0]); }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ra.push([x[i++], -1]);
    else rb.push([y[j++], 1]);
  }
  while (i < n) ra.push([x[i++], -1]);
  while (j < m) rb.push([y[j++], 1]);
  return [ra, rb];
}

export const diffHtml = toks => toks.map(([w, k]) => k === 0 ? esc(w) : k < 0 ? `<del>${esc(w)}</del>` : `<ins>${esc(w)}</ins>`).join(" ");
