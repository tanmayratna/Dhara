// Data layer: a port of the Android app's LawDb.kt and Models.kt.
// The data comes in parts (gzip + AES-GCM, see tools/web_split.py): headings, links and punishments first,
// an act's text when one of its sections is opened, and the full-text index on the first word search.
import { FILES, K, M } from "./k.js?v=12";

export const CODES = {
  BNS: { label: "BNS", title: "Bharatiya Nyaya Sanhita, 2023", actNo: "Act No. 45 of 2023", isNew: true, family: "Offences", short: "BNS 2023", cp: "IPC", since: "In force from 1 July 2024" },
  IPC: { label: "IPC", title: "Indian Penal Code, 1860", actNo: "Act No. 45 of 1860", isNew: false, family: "Offences", short: "IPC 1860", cp: "BNS", since: "Offences before 1 July 2024" },
  BNSS: { label: "BNSS", title: "Bharatiya Nagarik Suraksha Sanhita, 2023", actNo: "Act No. 46 of 2023", isNew: true, family: "Procedure", short: "BNSS 2023", cp: "CRPC", since: "In force from 1 July 2024" },
  CRPC: { label: "CrPC", title: "Code of Criminal Procedure, 1973", actNo: "Act No. 2 of 1974", isNew: false, family: "Procedure", short: "CrPC 1973", cp: "BNSS", since: "Cases begun before 1 July 2024" },
  BSA: { label: "BSA", title: "Bharatiya Sakshya Adhiniyam, 2023", actNo: "Act No. 47 of 2023", isNew: true, family: "Evidence", short: "BSA 2023", cp: "IEA", since: "In force from 1 July 2024" },
  IEA: { label: "IEA", title: "Indian Evidence Act, 1872", actNo: "Act No. 1 of 1872", isNew: false, family: "Evidence", short: "IEA 1872", cp: "BSA", since: "Cases begun before 1 July 2024" },
  MVA: { label: "MV", title: "Motor Vehicles Act, 1988", actNo: "Act No. 59 of 1988", isNew: true, family: "Motor vehicles", short: "MV Act 1988", cp: null, since: "As amended up to 15 August 2026", mv: true },
};
// Two modes share one UI: criminal law (six acts) and the Motor Vehicles Act on its own.
// ORDER and NEW_CODES are live bindings: read them as D.ORDER, not copies.
export const MODES = { crim: ["BNS", "IPC", "BNSS", "CRPC", "BSA", "IEA"], mv: ["MVA"] };
export let mode = "crim";
export let ORDER = MODES.crim;
export let NEW_CODES = ORDER.filter(c => CODES[c].isNew);
export function setMode(m) {
  mode = MODES[m] ? m : "crim";
  ORDER = MODES[mode];
  NEW_CODES = ORDER.filter(c => CODES[c].isNew);
}
/** Search the other mode's acts without switching: for "Also in ..." suggestions. */
export function searchIn(m, raw, limit) {
  const keep = mode;
  setMode(m);
  try { return search(raw, limit); } finally { setMode(keep); }
}
export const modeOf = code => CODES[code]?.mv ? "mv" : "crim";

export const refLabel = r => `${CODES[r.code].label} ${r.num}` + (r.sub ? `(${r.sub})` : "");
export const numLabel = r => r.num + (r.sub ? `(${r.sub})` : "");

// ---------------- loading ----------------

async function download(name, onProgress) {
  const [file, total] = FILES[name];
  const res = await fetch("data/" + file);
  if (!res.ok) throw new Error("the server answered " + res.status);
  const reader = res.body.getReader(), buf = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf.push(value); got += value.length;
    onProgress?.(got, total);
  }
  return new Blob(buf).arrayBuffer();
}

async function decrypt(buf) {
  const key = await crypto.subtle.importKey("raw", new Uint8Array(K.map((b, i) => b ^ M[i])), "AES-GCM", false, ["decrypt"]);
  const bytes = new Uint8Array(buf);
  const gz = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  const stream = new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

let SQL = null, db = null;
const finders = {};          // find, find-hi: full-text indexes, kept as separate databases
const parts = new Map();     // part name -> promise
const ready = new Set();
export const has = name => ready.has(name);
export async function open(onProgress) {
  const [sql, buf] = await Promise.all([initSqlJs({ locateFile: f => "vendor/" + f }), download("core", onProgress)]);
  SQL = sql;
  db = new SQL.Database(await decrypt(buf));
  ready.add("core");
  index();
  tidy();
}
/** Load parts by name ("BNS", "BNS-hi", "find"); a failed one can be tried again. */
export const load = names => Promise.all(names.filter(n => FILES[n]).map(n => {
  if (!parts.has(n)) parts.set(n, fetchPart(n).catch(e => { parts.delete(n); throw e; }));
  return parts.get(n);
}));
async function fetchPart(name) {
  const part = new SQL.Database(await decrypt(await download(name)));
  if (name.startsWith("find")) {
    finders[name] = part;
    for (const c in CODES) if (ready.has(c)) feed(part, c);
  } else {
    const rows = (sql) => part.exec(sql)[0]?.values || [];
    const put = (sql, rs) => { const st = db.prepare(sql); for (const r of rs) st.run(r); st.free(); };
    db.run("BEGIN");
    if (name.endsWith("-hi")) put("UPDATE sections SET text_hi=?2 WHERE id=?1", rows("SELECT id,text_hi FROM t"));
    else {
      put("UPDATE sections SET text=?2 WHERE id=?1", rows("SELECT id,text FROM t"));
      put("INSERT OR IGNORE INTO simple VALUES(?,?,?,?,?,?)", rows("SELECT * FROM simple"));
      put("INSERT OR IGNORE INTO simple_hi VALUES(?,?,?,?,?,?,?)", rows("SELECT * FROM simple_hi"));
    }
    db.run("COMMIT");
    part.close();
    for (const f of Object.values(finders)) feed(f, name.replace("-hi", ""));
  }
  ready.add(name);
}
/** Give a full-text index the text of an act that is already here, so it can cut excerpts from it. */
function feed(f, code) {
  const hi = f === finders["find-hi"], cols = "id,num,heading,chapter_title,text,tags,heading_hi" + (hi ? ",text_hi" : "");
  f.run("BEGIN");
  const st = f.prepare(`INSERT OR REPLACE INTO sections(${cols}) VALUES(${cols.replace(/\w+/g, "?")})`);
  for (const r of q(`SELECT ${cols} FROM sections WHERE code=?`, [code])) st.run(r);
  st.free();
  f.run("COMMIT");
}
/** Remove what earlier versions stored: the old single file, and parts that have since changed. */
async function tidy() {
  try {
    indexedDB.deleteDatabase("dhara");
    const now = new Set(Object.values(FILES).map(f => f[0])), c = await caches.open("dhara-data");
    for (const r of await c.keys()) if (!now.has(r.url.split("/").pop())) c.delete(r);
  } catch { /* storage is blocked: nothing to tidy */ }
}

function q(sql, params = [], from = db) {
  const st = from.prepare(sql);
  st.bind(params);
  const out = [];
  while (st.step()) out.push(st.get());
  st.free();
  return out;
}

// ---------------- sections ----------------

export function chapterCase(s) {
  const t = (s || "").replace(/[\[\]*]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\bindia\b/g, "India");
}

export function section(code, num) {
  const r = q("SELECT code,num,heading,chapter,chapter_title,text,repealed,heading_hi,chapter_title_hi,text_hi,has_hi FROM sections WHERE code=? AND num=?", [code, String(num).toUpperCase()])[0];
  if (!r) return null;
  return { code: r[0], num: r[1], heading: r[2], chapter: r[3], chapterTitle: chapterCase(r[4]), text: r[5] || "", repealed: r[6] === 1, headingHi: r[7], chapterTitleHi: r[8], textHi: r[9], hasHi: r[10] === 1 };
}

export const sectionCount = code => q("SELECT count(*) FROM sections WHERE code=?", [code])[0][0];

export function chapters(code) {
  return q(`SELECT chapter, chapter_title, count(*),
      (SELECT num FROM sections s2 WHERE s2.code=s.code AND s2.chapter=s.chapter ORDER BY ord LIMIT 1),
      (SELECT num FROM sections s2 WHERE s2.code=s.code AND s2.chapter=s.chapter ORDER BY ord DESC LIMIT 1)
    FROM sections s WHERE code=? GROUP BY chapter ORDER BY min(ord)`, [code])
    .map(r => ({ code, chapter: r[0], title: chapterCase(r[1]), count: r[2], first: r[3], last: r[4] }));
}

const toRow = r => ({ code: r[0], num: r[1], heading: r[2], chapter: r[3], chapterTitle: chapterCase(r[4]) });

export const chapterSections = (code, ch) =>
  withLinks(q("SELECT code,num,heading,chapter,chapter_title FROM sections WHERE code=? AND chapter=? ORDER BY ord", [code, ch]).map(toRow));

export function rowsFor(refs) {
  const out = new Map();
  for (const r of refs) {
    const k = r.code + " " + r.num;
    if (out.has(k)) continue;
    const x = q("SELECT code,num,heading,chapter,chapter_title FROM sections WHERE code=? AND num=?", [r.code, r.num])[0];
    if (x) out.set(k, toRow(x));
  }
  return out;
}

/** First Schedule rows: BNSS schedule for BNS; CrPC schedule (cross-checked) for IPC. */
export const classification = (code, num) =>
  q("SELECT sub, clause, offence, punishment, cognizable, bailable, court FROM schedule WHERE code=? AND num=? ORDER BY ord", [code, num])
    .map(r => ({ sub: r[0], clause: r[1], offence: r[2], punishment: r[3], cognizable: r[4] === "Cognizable", bailable: r[5] === "Bailable", court: r[6] }));

// ---------------- plain-language layer (website only) ----------------

/** Plain-language explanation of a section, if one is written: {meaning, example, points, punish} */
export function simple(code, num) {
  const r = q("SELECT meaning, example, points, punish FROM simple WHERE code=? AND num=?", [code, num])[0];
  return r ? { meaning: r[0], example: r[1], points: JSON.parse(r[2] || "[]"), punish: r[3] } : null;
}

/** Easy Hindi for a section, if one is written: {title, meaning, example, points, punish} */
export function simpleHi(code, num) {
  const r = q("SELECT title, meaning, example, points, punish FROM simple_hi WHERE code=? AND num=?", [code, num])[0];
  return r ? { title: r[0], meaning: r[1], example: r[2], points: JSON.parse(r[3] || "[]"), punish: r[4] } : null;
}

let gloss = null;
/** Glossary terms, longest phrase first so "anticipatory bail" wins over "bail". */
export function glossary() {
  if (!gloss) gloss = q("SELECT term, also, meaning FROM glossary ORDER BY term COLLATE NOCASE")
    .map(r => ({ term: r[0], also: JSON.parse(r[1] || "[]"), meaning: r[2] }));
  return gloss;
}

// ---------------- old <-> new links ----------------

/** What became of an old section: {kind:'replaced', targets, official} | {kind:'none', official} | {kind:'unknown'} */
export function fate(code, num) {
  const rows = q("SELECT new_num, new_sub, source FROM links WHERE old_code=? AND old_num=? ORDER BY rowid", [code, num]);
  if (!rows.length) return { kind: "unknown" };
  if (rows[0][0] == null) return { kind: "none", official: rows[0][2].startsWith("ncrb") };
  return { kind: "replaced", official: rows[0][2] === "ncrb", targets: rows.filter(r => r[0] != null).map(r => ({ code: CODES[code].cp, num: r[0], sub: r[1] })) };
}

/** Old sections linked to a new section, in the old act's order. */
export const oldFor = (code, num) =>
  q(`SELECT l.old_num, l.new_sub, l.source FROM links l JOIN sections s ON s.code=l.old_code AND s.num=l.old_num
     WHERE l.new_code=? AND l.new_num=? ORDER BY s.ord, l.new_sub`, [code, num])
    .map(r => ({ num: r[0], sub: r[1], official: r[2] === "ncrb" }));

export const isNewSection = (code, num) => q("SELECT 1 FROM new_sections WHERE code=? AND num=?", [code, num]).length > 0;

export function compactNums(nums) {
  const out = []; let i = 0;
  const dig = s => /^\d+$/.test(s);
  while (i < nums.length) {
    let j = i;
    while (j + 1 < nums.length && dig(nums[j]) && dig(nums[j + 1]) && +nums[j + 1] === +nums[j] + 1) j++;
    out.push(j - i >= 2 ? `${nums[i]}–${nums[j]}` : nums.slice(i, j + 1).join(", "));
    i = j + 1;
  }
  return out.join(", ");
}

const linkCache = new Map();
/** "was IPC 415, 417", "new in BNSS" or "now BNS 318(4)". */
export function linkLabel(code, num) {
  const k = code + " " + num;
  if (linkCache.has(k)) return linkCache.get(k);
  const c = CODES[code], other = CODES[c.cp];
  if (!other) return null;
  let v = null;
  if (c.isNew) {
    const olds = [...new Set(oldFor(code, num).map(o => o.num))];
    v = olds.length ? `was ${other.label} ${compactNums(olds)}` : isNewSection(code, num) ? `new in ${c.label}` : null;
  } else {
    const f = fate(code, num);
    v = f.kind === "replaced" ? `now ${other.label} ` + f.targets.map(numLabel).join(", ") : f.kind === "none" ? `no ${other.label} equivalent` : null;
  }
  linkCache.set(k, v);
  return v;
}

function withLinks(rows) { return rows.map(r => ({ ...r, link: r.link ?? linkLabel(r.code, r.num) })); }

// ---------------- search ----------------

const STOP = new Set(["the", "of", "a", "an", "and", "or", "to", "in", "by", "for", "on", "is", "section", "sec", "u", "s"]);
const ACT = String.raw`m\.?\s?v\.?\s?act|mva|mv|m\.v\.|bnss|bns|ipc|cr\.?\s?p\.?\s?c\.?|crpc|bsa|iea|i\.?e\.?a\.?|evidence\s+act|evidence`;
const numRe = new RegExp(String.raw`^(?:(${ACT})\s*)?(?:u\/?s\.?|sec(?:tion)?\.?|s\.)?\s*(\d{1,3}[a-z]{0,2})\s*(?:\(\s*(\d+)\s*\))?(?:\s*(${ACT}))?$`, "i");

/** "BNS 103", "crpc 438", "65B evidence", "318(4)" -> {code|null, num, sub|null} */
export function parseNumber(s) {
  const m = numRe.exec(s.trim());
  if (!m) return null;
  const name = (m[1] || m[4] || "").toLowerCase().replace(/[.\s]/g, "");
  const code = !name ? null : name.startsWith("mv") ? "MVA" : name === "crpc" ? "CRPC" : (name === "iea" || name.startsWith("evidence")) ? "IEA" : name.toUpperCase();
  return { code, num: m[2].toUpperCase(), sub: m[3] || null };
}

export function numSort(n) {
  const m = /(\d+)([A-Z]*)/.exec(n);
  if (!m) return 0;
  return +m[1] * 100 + [...m[2]].reduce((a, ch) => a * 27 + (ch.charCodeAt(0) - 64), 0);
}

const groupTitle = code => `${CODES[code].label} · ${CODES[code].title}` + (CODES[code].isNew ? "" : " · old");

/** Groups carry `total`; a word search only builds the first `limit` rows of each group, which is what keeps typing fast. */
export function search(raw, limit = 60) {
  const s = raw.trim();
  const n = parseNumber(s);
  if (!n) return wordSearch(s, limit);
  const r = numberSearch(s, n.code, n.num);
  for (const g of r.groups) g.total = g.rows.length;
  return r;
}

function numberSearch(s, only, n) {
  const groups = [];
  const codes = only ? [only] : ORDER;
  for (const code of codes) {
    const c = CODES[code];
    const exact = q("SELECT code,num,heading,chapter,chapter_title FROM sections WHERE code=? AND num=?", [code, n]).map(toRow);
    if (exact.length) {
      groups.push({ title: groupTitle(code), rows: withLinks(exact) });
      if (!c.isNew) {
        const f = fate(code, n);
        if (f.kind === "replaced") {
          const rows = rowsFor(f.targets);
          const seen = new Set();
          groups.push({ title: `${c.label} ${n} is now`, rows: f.targets.map(t => {
            const r = rows.get(t.code + " " + t.num);
            if (!r || seen.has(t.num + t.sub)) return null;
            seen.add(t.num + t.sub);
            return { ...r, sub: t.sub, link: `was ${c.label} ${n}` };
          }).filter(Boolean) });
        }
      }
    }
    if (c.isNew) {
      const oc = c.cp;
      const old = oldFor(code, n).filter(o => only || o.num !== n);
      if (old.length) {
        const rows = rowsFor(old.map(o => ({ code: oc, num: o.num })));
        const seen = new Set();
        groups.push({ title: `Old sections that are now ${c.label} ${n}`, rows: old.map(o => {
          const r = rows.get(oc + " " + o.num);
          if (!r || seen.has(o.num)) return null;
          seen.add(o.num);
          return { ...r, link: `now ${c.label} ${n}` + (o.sub ? `(${o.sub})` : "") };
        }).filter(Boolean) });
      }
    }
  }
  if (!groups.length) {
    for (const code of codes) {
      const near = q("SELECT code,num,heading,chapter,chapter_title FROM sections WHERE code=? AND num LIKE ? ORDER BY num_int, num_suffix LIMIT 12", [code, n + "%"]).map(toRow);
      if (near.length) groups.push({ title: `${CODES[code].label} numbers starting ${n}`, rows: withLinks(near) });
    }
  }
  return { query: s, groups, isNumber: true, number: n };
}

const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Headings and search words for every section, read once so a keystroke only asks SQLite "which sections match".
let idx = null;
function index() {
  if (idx) return idx;
  idx = new Map();
  for (const r of q("SELECT id, code, num, heading, chapter, chapter_title, repealed, tags, coalesce(heading_hi, '') FROM sections")) {
    if (r[6] === 1) continue;
    const tags = (r[7] || "").split(",").map(t => t.trim()).filter(Boolean);
    idx.set(r[0], { id: r[0], code: r[1], num: r[2], heading: r[3], chapter: r[4], chapterTitle: r[5], rawTags: r[7] || "", tags,
      h: r[3].toLowerCase(), hh: r[8].split(" "), tw: tags.map(t => t.toLowerCase().split(" ")), n: numSort(r[2]) });
  }
  return idx;
}
/** The index a search needs: official Hindi is only in the larger one. */
export const finderFor = s => /[\u0900-\u097F]/.test(s) ? "find-hi" : "find";
let lastMatch = { m: null, ids: [] }; // shared by the two modes' searches for the same words
function matchIds(match, words) {
  const f = finders[finderFor(match)] || finders["find-hi"];
  if (!f) { // not here yet: headings, chapter names and search words answer straight away
    const ids = [];
    for (const r of index().values()) {
      const ws = r.all || (r.all = (r.h + " " + r.num + " " + r.chapterTitle + " " + r.rawTags + " " + r.hh.join(" ")).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu));
      if (words.every(w => ws.some(x => x.startsWith(w)))) ids.push(r.id);
    }
    return ids;
  }
  if (lastMatch.m !== match || lastMatch.f !== f) {
    let ids = [];
    try { ids = q("SELECT rowid FROM sections_fts WHERE sections_fts MATCH ?", [match], f).map(r => r[0]); } catch { }
    lastMatch = { m: match, f, ids };
  }
  return lastMatch.ids;
}

function wordSearch(s, limit) {
  const words = (s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(w => !STOP.has(w));
  if (!words.length) return { query: s, groups: [], isNumber: false, words };
  const match = words.map(w => w + "*").join(" ");
  const ql = s.toLowerCase(), joined = words.join(" "), res = words.map(w => new RegExp("\\b" + escRe(w)));
  const all = index(), byCode = {};
  for (const code of ORDER) byCode[code] = [];
  for (const id of matchIds(match, words)) {
    const r = all.get(id);
    if (!r || !byCode[r.code]) continue;
    let score = 0;
    words.forEach((w, i) => { if (res[i].test(r.h) || r.hh.some(p => p.startsWith(w))) score += 10; });
    if (r.h.startsWith(words[0])) score += 4;
    if (r.h.includes(ql)) score += 8;
    if (words.length > 1 && r.h.includes(joined)) score += 4;
    let t = r.tw.findIndex(ps => words.every(w => ps.some(p => p.startsWith(w))));
    const full = t >= 0;
    if (!full) t = r.tw.findIndex(ps => ps.some(p => words.some(w => p.startsWith(w))));
    if (t >= 0) score += full && r.code === "MVA" ? 22 : 15;
    if (r.code === "MVA" && mvSecs().has(r.num)) score += 6; // the section that fines it before the section that sets the duty
    score -= Math.floor(r.h.length / 40);
    byCode[r.code].push({ r, score, tagHit: t >= 0 ? r.tags[t] : null });
  }
  for (const code of ORDER) byCode[code].sort((a, b) => b.score - a.score || a.r.n - b.r.n);
  const best = code => byCode[code]?.[0]?.score ?? -99;
  const fams = [...NEW_CODES].sort((a, b) => Math.max(best(b), best(CODES[b].cp)) - Math.max(best(a), best(CODES[a].cp)));
  const shown = fams.flatMap(c => [c, CODES[c].cp]).filter(c => c && byCode[c].length)
    .map(code => ({ code, total: Math.min(60, byCode[code].length), top: byCode[code].slice(0, Math.min(60, limit)) }));
  const snips = snippets(match, shown.filter(g => ready.has(g.code)).flatMap(g => g.top.map(x => x.r.id)));
  const groups = shown.map(g => ({ code: g.code, title: groupTitle(g.code), total: g.total, rows: withLinks(g.top.map(({ r, tagHit }) => {
    let snippet = (snips.get(r.id) || "").replace(/\s+/g, " ").trim();
    if (!snippet.includes("\u0001") && tagHit) snippet = "Search word: \u0001" + tagHit + "\u0002";
    // MV snippets that came from the search-word list read as a jumble: show the one word that matched
    else if (r.code === "MVA" && tagHit && r.rawTags.includes(snippet.replace(/[\u0001\u0002…]/g, "").trim().slice(0, 24))) snippet = "Search word: \u0001" + tagHit + "\u0002";
    if (!snippet) snippet = "Found in the section text";
    return { code: r.code, num: r.num, heading: r.heading, chapter: r.chapter, chapterTitle: chapterCase(r.chapterTitle), snippet };
  })) }));
  return { query: s, groups, isNumber: false, words, partial: !ready.has(finderFor(match)) && !ready.has("find-hi") };
}
/** Matching text for just the rows on screen (this is the slow part of a search). */
function snippets(match, ids) {
  const f = finders[finderFor(match)] || finders["find-hi"];
  if (!ids.length || !f) return new Map();
  return new Map(q(`SELECT rowid, snippet(sections_fts, char(1), char(2), '…', -1, 14) FROM sections_fts WHERE sections_fts MATCH ? AND +rowid IN (${ids.join(",")})`, [match], f));
}

// ---------------- section text ----------------

const subRe = /^(?:\d{0,2}\[)?\((\d+)\)\s/;
const headRe = /^\[?\s*\d+[A-Z]*\.\s*(.*?)(\.\s*)?(—|––|–|-{1,2})\s*(\(\d+\)\s.*)$/;

function starts(lines) {
  const st = []; let next = 1;
  lines.forEach((l, i) => { const m = subRe.exec(l); if (m && +m[1] === next) { st.push([m[1], i]); next++; } });
  return st.length >= 2 ? st : [];
}

/** Section text split into paragraphs with the paragraph index where each sub-section starts. */
export function parse(sec) {
  const lines = sec.text.split("\n").map(l => l.trim()).filter(Boolean);
  if (lines.length) {
    const m = headRe.exec(lines[0]);
    if (m) lines[0] = m[4];
    else {
      const d = /(—|––|–)/.exec(lines[0]);
      if (d && d.index < sec.heading.length + sec.num.length + 12) {
        const rest = lines[0].slice(d.index + d[0].length).trim();
        if (rest) lines[0] = rest;
      }
    }
  }
  return { paragraphs: lines, subStarts: starts(lines) };
}

/** Hindi text is stored without the "N. heading—" opening line. */
export function parseHindi(text) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  return { paragraphs: lines, subStarts: starts(lines) };
}

export function subText(p, sub) {
  const i = p.subStarts.findIndex(s => s[0] === sub);
  if (i < 0) return null;
  const to = p.subStarts[i + 1]?.[1] ?? p.paragraphs.length;
  return p.paragraphs.slice(p.subStarts[i][1], to).join("\n");
}

// ---------------- Motor Vehicles Act: fines and states (website only) ----------------

let mvCache = null;
function mvLoad() {
  if (mvCache) return mvCache;
  const rows = q("SELECT data FROM mv_fines ORDER BY ord").map(r => JSON.parse(r[0]));
  const states = q("SELECT data FROM mv_states ORDER BY ord").map(r => JSON.parse(r[0]));
  const amend = q("SELECT num, state, text FROM mv_state_amend").map(r => ({ num: r[0], state: r[1], text: r[2] }));
  const src = JSON.parse(q("SELECT value FROM mv_meta WHERE key='source'")[0][0]);
  return (mvCache = { rows, states, amend, src });
}
/** Central fine rows for a section, in order: [{id, part, offence, first, repeat, licence, vehicle, jail, ...}] */
let secs = null;
const mvSecs = () => secs || (secs = new Set(mvLoad().rows.map(r => r.sec)));
export const mvFines = num => mvLoad().rows.filter(r => r.sec === num);
export const mvAllFines = () => mvLoad().rows;
export const mvStates = () => mvLoad().states;
export const mvState = code => mvLoad().states.find(s => s.code === code) || mvLoad().states[0];
export const mvSource = () => mvLoad().src;
/** State amendments India Code prints under a section, e.g. Rajasthan's to section 192. */
export const mvAmend = num => mvLoad().amend.filter(a => a.num === num);
