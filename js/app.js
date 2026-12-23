// Dhara web: search, read, browse, compare and save sections of six criminal law acts,
// and (in its own mode) the Motor Vehicles Act with fines by state.
import * as D from "./db.js?v=9";
import { esc, hasDeva, renderText, diff, diffHtml } from "./reader.js?v=9";

const { CODES, refLabel, numLabel } = D;
const $ = s => document.querySelector(s);
const phone = matchMedia("(max-width: 979px)");
const listEl = $("#list"), readEl = $("#read"), qEl = $("#q");

// ---------------- small stores (this browser only) ----------------
const store = {
  get(k, d) { try { const v = localStorage.getItem("dhara." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("dhara." + k, JSON.stringify(v)); } catch { } },
};
let saved = store.get("saved", []);      // [{code,num,sub,t}]
let recent = store.get("recent", []);    // [{code,num,t}]
let lang = store.get("lang", "en");      // en | hi | both
let simpleOpen = store.get("simple", true); // "In simple words" card open
let glossOn = store.get("gloss", true);     // tap-to-explain legal words
let query = "";
let mode = store.get("mode", "crim");     // crim | mv: which acts the site shows
let mvSt = store.get("mvState", "IN");   // state/UT whose fine amounts are shown; IN = central Act
D.setMode(mode);
const inMode = r => D.ORDER.includes(r.code);
let lastList = "home";
let showAll = false;                      // every match, not just the first ten per act
let lastWords = [];

const isSaved = r => saved.some(s => s.code === r.code && s.num === r.num);
function toggleSave(r) {
  saved = isSaved(r) ? saved.filter(s => !(s.code === r.code && s.num === r.num)) : [{ code: r.code, num: r.num, t: Date.now() }, ...saved];
  store.set("saved", saved);
}
function addRecent(r) {
  recent = [{ code: r.code, num: r.num, t: Date.now() }, ...recent.filter(x => !(x.code === r.code && x.num === r.num))].slice(0, 30);
  store.set("recent", recent);
}

// ---------------- routes (plain #names only) ----------------
const slug = s => String(s).toLowerCase();
export const href = {
  sec: r => `#s-${slug(r.code)}-${slug(r.num)}` + (r.sub ? `-${r.sub}` : ""),
  cmp: (o, n) => `#cmp-${slug(o.code)}-${slug(o.num)}-${slug(n.code)}-${slug(n.num)}` + (n.sub ? `-${n.sub}` : ""),
  act: c => `#act-${slug(c)}`,
  ch: (c, ch) => `#ch-${slug(c)}-${slug(ch)}`,
};
function route(h = location.hash.slice(1)) {
  let m;
  if ((m = /^s-([a-z]+)-(\w+?)(?:-(\d+))?$/.exec(h)) && CODES[m[1].toUpperCase()]) return { v: "sec", ref: { code: m[1].toUpperCase(), num: m[2].toUpperCase(), sub: m[3] || null } };
  if ((m = /^cmp-([a-z]+)-(\w+?)-([a-z]+)-(\w+?)(?:-(\d+))?$/.exec(h))) return { v: "cmp", old: { code: m[1].toUpperCase(), num: m[2].toUpperCase() }, nw: { code: m[3].toUpperCase(), num: m[4].toUpperCase(), sub: m[5] || null } };
  if ((m = /^act-([a-z]+)$/.exec(h)) && CODES[m[1].toUpperCase()]) return { v: "act", code: m[1].toUpperCase() };
  if ((m = /^ch-([a-z]+)-([a-z]+)$/.exec(h)) && CODES[m[1].toUpperCase()]) return { v: "ch", code: m[1].toUpperCase(), ch: m[2].toUpperCase() };
  if (["browse", "saved", "results", "recent", "about", "glossary", "fines"].includes(h)) return { v: h };
  return { v: "home" };
}

// ---------------- pieces ----------------
const tag = (code, num, sub) => `<span class="tag t-${code}${CODES[code].isNew ? "" : " old"}">${esc(CODES[code].label)}${num ? " " + esc(num) : ""}${sub ? `(${esc(sub)})` : ""}</span>`;
const snip = s => esc(s).replace(/\u0001/g, "<b>").replace(/\u0002/g, "</b>");

function card(r) {
  if (r.code === "MVA" && !r.link) r = { ...r, link: fineSummary(r.num) };
  const cap = r.snippet ? snip(r.snippet) : `Chapter ${esc(r.chapter)} · ${esc(r.chapterTitle)}`;
  return `<a class="card" href="${href.sec(r)}">
    <span class="row1">${tag(r.code, r.num, r.sub)}${r.link ? `<span class="lk">${esc(r.link)}</span>` : ""}</span>
    <span class="h">${esc(r.heading)}</span><span class="cap">${cap}</span></a>`;
}

function actTiles() {
  if (mode === "mv") return `<section class="fam"><h2>Motor vehicles</h2>
    <a class="act" href="${href.act("MVA")}"><span class="tile t-MVA">MV</span><span><span class="h">${esc(CODES.MVA.title)}</span><span class="cap">${esc(CODES.MVA.since)} · ${D.sectionCount("MVA")} sections</span></span></a>
    <a class="act" href="#fines"><span class="tile t-MVA">₹</span><span><span class="h">Fine chart</span><span class="cap">${D.mvAllFines().length} offences · first and repeat · ${esc(stName())}</span></span></a></section>`;
  return D.NEW_CODES.map(n => `<section class="fam"><h2>${CODES[n].family}</h2>
    ${[n, CODES[n].cp].map(c => `<a class="act" href="${href.act(c)}"><span class="tile t-${c}${CODES[c].isNew ? "" : " old"}">${esc(CODES[c].label)}</span>
      <span><span class="h">${esc(CODES[c].title)}</span><span class="cap">${esc(CODES[c].since)} · ${D.sectionCount(c)} sections</span></span></a>`).join("")}</section>`).join("");
}

// ---------------- list pane views ----------------
function viewHome() {
  if (mode === "mv") return viewHomeMv();
  const rec = recent.filter(inMode).slice(0, 8).map(r => { const s = D.section(r.code, r.num); return s ? card({ ...s, link: D.linkLabel(s.code, s.num) }) : ""; }).join("");
  return `<div class="hero">
      <h1>Six criminal law acts, searchable on any device</h1>
      <p>BNS, BNSS and BSA with the IPC, CrPC and Evidence Act they replaced. Type a number like 302 or CrPC 438, or a word like cheating, bail or FIR. Old sections show their new number.</p>
      <div class="chips">${["302", "CrPC 438", "bail", "65B evidence", "dhokha", "हत्या"].map(t => `<button class="chip" data-q="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      ${canInstall() ? `<button class="btn pri install inl">Install Dhara as an app</button>` : ""}
    </div>
    ${rec ? `<h2 class="lbl">Recent</h2><div class="cards">${rec}</div>` : ""}
    <h2 class="lbl">Browse the acts</h2>${actTiles()}`;
}

let filter = null;
function viewResults() {
  if (!query.trim()) return viewHome();
  const res = D.search(query, filter || showAll ? 60 : 10);
  lastWords = res.words || [];
  const codesIn = [...new Set(res.groups.flatMap(g => g.rows.map(r => r.code)))];
  if (filter && !codesIn.includes(filter)) filter = null;
  const groups = filter ? res.groups.map(g => ({ ...g, rows: g.rows.filter(r => r.code === filter) })).filter(g => g.rows.length) : res.groups;
  const total = groups.reduce((a, g) => a + g.total, 0);
  const cross = crossResults(res);
  if (!res.groups.length) {
    if (cross) return crossBlock(cross, true);
    return res.isNumber
      ? `<div class="empty"><h1>No section ${esc(res.number)} in the bundled acts</h1><p>${D.ORDER.map(c => `${CODES[c].label} ${D.sectionCount(c)}`).join(", ")} sections. Check the number, or try a word like theft, bail or FIR.</p></div>`
      : `<div class="empty"><h1>Nothing found for “${esc(query)}”</h1><p>Try fewer words, another spelling, or the section number. Search covers headings, the full text, and everyday words like ${mode === "mv" ? "helmet, bina licence or शराब" : "dhokha, zamanat or हत्या"}.</p>${otherModeHint()}</div>`;
  }
  return `${codesIn.length > 1 ? `<div class="chips filt" role="group" aria-label="Filter by act"><button type="button" class="chip${filter ? "" : " on"}" aria-pressed="${!filter}" data-f="">All</button>${D.ORDER.filter(c => codesIn.includes(c)).map(c => `<button type="button" class="chip${filter === c ? " on" : ""}" aria-pressed="${filter === c}" data-f="${c}">${CODES[c].label}</button>`).join("")}</div>` : ""}
    <h1 class="meta">${total} ${total === 1 ? "match" : "matches"} for ${res.isNumber ? esc(res.number) + " · old and new numbers kept apart" : "“" + esc(query) + "”"}</h1>
    ${groups.map(g => `<h2 class="lbl">${esc(g.title)}</h2><div class="cards">${g.rows.map(card).join("")}</div>${g.total > g.rows.length ? `<button type="button" class="btn more" ${codesIn.length > 1 ? `data-f="${g.code}"` : `data-act="all"`}>Show all ${g.total} in ${CODES[g.code].label}</button>` : ""}`).join("")}
    ${cross && !res.isNumber ? crossBlock(cross, false) : ""}`;
}

function viewBrowse() { if (mode === "mv") return `<h1 class="t">Browse</h1>${actTiles()}`; return `<h1 class="t">Browse</h1>${actTiles()}<a class="act gl-link" href="#glossary"><span class="tile">Aa</span><span><span class="h">Legal words in plain English</span><span class="cap">${D.glossary().length} terms like cognizable, bail, charge-sheet</span></span></a>`; }

function viewGlossary() {
  const g = D.glossary();
  return `<h1 class="t">Legal words</h1><p class="meta">Plain meanings of words used in the acts. Simplified: where an act defines a word, that definition is the law.</p>
    <dl class="gloss">${g.map(x => `<div id="g-${esc(x.term.toLowerCase().replace(/\W+/g, "-"))}"><dt>${esc(x.term)}</dt><dd>${esc(x.meaning)}</dd></div>`).join("")}</dl>`;
}

function viewRecent() {
  const rows = recent.filter(inMode).map(r => { const s = D.section(r.code, r.num); return s ? card({ ...s, link: D.linkLabel(s.code, s.num) }) : ""; }).join("");
  return `<h1 class="t">Recently viewed</h1><p class="meta">The last 30 sections you opened, in this browser.</p>
    ${rows ? `<div class="cards">${rows}</div>` : `<div class="empty"><p>Nothing yet. Sections you open show up here.</p></div>`}`;
}

function viewAbout() {
  if (mode === "mv") return viewAboutMv();
  return `<h1 class="t">About the source</h1>
  <div class="about">
    <p>Section text is taken from the official PDFs on India Code of the Bharatiya Nyaya Sanhita, 2023, the Bharatiya Nagarik Suraksha Sanhita, 2023 and the Bharatiya Sakshya Adhiniyam, 2023, and of the Indian Penal Code, 1860, the Code of Criminal Procedure, 1973 and the Indian Evidence Act, 1872 as they stood when replaced. State amendments are left out.</p>
    <p>Old-to-new section links (IPC to BNS, CrPC to BNSS, Evidence Act to BSA) come from NCRB's official comparison tables. Where the IPC table has no row, a link found by comparing the wording is used and marked "Matched by wording".</p>
    <p>Hindi text: BNS from the official Hindi PDF on India Code; IPC from a Hindi edition on a government (S3WaaS) site. Both were read by text recognition, so check against the gazette before quoting. BNSS, CrPC, BSA and the Evidence Act are in English only for now.</p>
    <p>Punishment, bail and court panels come from the First Schedule of the BNSS, 2023 for BNS sections, and from the First Schedule of the CrPC, 1973 for IPC sections. An IPC panel is shown only where it agrees with the BNSS entry for the linked BNS section, so some IPC sections have none.</p>
    <p><b>Not legal advice.</b> This site helps you find and read bare-act text. It may contain errors from converting the PDFs. Always check the section against the official text before relying on it in court.</p>
    <p class="meta">Saved sections and recent views stay in this browser only.</p>
  </div>`;
}

function viewAct(code) {
  const c = CODES[code], chs = D.chapters(code);
  return `<a class="back" href="#browse">← All acts</a>
    <h1 class="t">${esc(c.title)}</h1>
    <p class="meta">${esc(c.actNo)} · ${chs.length} chapters · ${chs.reduce((a, x) => a + x.count, 0)} sections · ${esc(c.since.toLowerCase())}</p>
    <div class="list">${chs.map(ch => `<a class="li" href="${href.ch(code, ch.chapter)}"><span class="no">${esc(ch.chapter)}</span>
      <span><span class="h">${esc(ch.title)}</span><span class="cap">${ch.first === ch.last ? "Section " + esc(ch.first) : `Sections ${esc(ch.first)}–${esc(ch.last)}`}</span></span></a>`).join("")}</div>`;
}

function viewChapter(code, chapter) {
  const c = CODES[code], ch = D.chapters(code).find(x => x.chapter === chapter);
  const rows = D.chapterSections(code, chapter);
  return `<a class="back" href="${href.act(code)}">← ${esc(c.label)} chapters</a>
    <p class="meta">${esc(c.short)} · Chapter ${esc(chapter)}</p><h1 class="t">${esc(ch?.title || "")}</h1>
    ${c.cp ? `<p class="meta">${c.isNew ? "Old" : "New"} ${esc(CODES[c.cp].label)} numbers shown under each</p>` : c.mv ? `<p class="meta">Fine for ${esc(stName())} shown under each</p>` : ""}
    <div class="list">${rows.map(r => `<a class="li" href="${href.sec(r)}"><span class="no mono">${esc(r.num)}</span>
      <span><span class="h">${esc(r.heading)}</span>${(r.link || (c.mv && fineSummary(r.num))) ? `<span class="cap">${esc(r.link || fineSummary(r.num))}</span>` : ""}</span></a>`).join("")}</div>`;
}

function viewSaved() {
  const rows = saved.filter(inMode).map(r => { const s = D.section(r.code, r.num); return s ? card({ ...s, link: D.linkLabel(s.code, s.num) }) : ""; }).join("");
  return `<h1 class="t">Saved sections</h1><p class="meta">Kept in this browser only. Clearing site data removes them.</p>
    ${rows ? `<div class="cards">${rows}</div>` : `<div class="empty"><p>Nothing saved yet. Open a section and press Save.</p></div>`}`;
}

// ---------------- reader pane ----------------
const glanceBody = r => `${r.offence ? `<p class="off">${esc(r.offence)}</p>` : ""}
    <p class="k">Punishment</p><p class="pun">${esc(r.punishment)}</p>
    <div class="facts"><div><p class="k"><i class="dot ${r.bailable ? "ok" : "no"}"></i>Bail</p><p class="${r.bailable ? "ok" : "no"}">${r.bailable ? "Bailable" : "Non-bailable"}</p></div>
      <div><p class="k">Arrest</p><p>${r.cognizable ? "Cognizable" : "Non-cognizable"}</p></div>
      <div><p class="k">Trial</p><p>${esc(r.court)}</p></div></div>`;

function glance(code, num, rows, sub) {
  if (!rows.length) return "";
  let k = rows.findIndex(r => r.sub === sub); if (k < 0) k = 0;
  const lbl = (r, i) => ((i === 0 ? num : "") + (r.sub ? `(${r.sub})` : "") + (r.clause ? `(${r.clause})` : "")) || String(i + 1);
  const crpc = code === "IPC";
  return `<section class="glance" aria-label="At a glance" data-rows='${esc(JSON.stringify(rows))}'>
    <div class="gh"><h2>At a glance</h2></div>
    ${rows.length > 1 ? `<div class="chips g" role="group" aria-label="Part of the section">${rows.map((r, i) => `<button type="button" class="chip${i === k ? " on" : ""}" aria-pressed="${i === k}" data-g="${i}">${esc(lbl(r, i))}</button>`).join("")}</div>` : ""}
    <div class="gb">${glanceBody(rows[k])}</div>
    <p class="src"><b>${crpc ? "CrPC" : "BNSS"}</b> ${crpc ? "From the First Schedule of the CrPC, 1973 · cross-checked with the BNSS" : "From the First Schedule of the BNSS, 2023 · check the official text"}</p>
  </section>`;
}

function fateBanner(sec) {
  const f = D.fate(sec.code, sec.num), now = CODES[CODES[sec.code].cp], old = `${CODES[sec.code].label} ${sec.num}`;
  const src = o => `<p class="srcl ${o ? "ok" : ""}">${o ? "✓ Official NCRB comparison table" : "Matched by wording · not in the official table"}</p>`;
  if (f.kind === "replaced") {
    const note = sec.code === "CRPC" ? `For cases from 1 July 2024. Appeals, trials, inquiries and investigations pending on that date go on under ${old} (BNSS 531).`
      : sec.code === "IEA" ? `For proceedings from 1 July 2024. Proceedings begun before that date may still cite ${old}.`
        : `For offences on or after 1 July 2024. Offences before that date still go under ${old}.`;
    const uniq = [...new Map(f.targets.map(t => [t.num, t])).values()];
    return `<div class="fate"><p class="fh">Replaced by ${esc(now.label)} ${f.targets.map(numLabel).map(esc).join(", ")}</p><p>${esc(note)}</p>${src(f.official)}
      <div class="btns">${uniq.map(t => `<a class="pill" href="${href.sec(f.targets.filter(x => x.num === t.num).length > 1 ? { ...t, sub: null } : t)}">Open ${esc(now.label)} ${esc(f.targets.filter(x => x.num === t.num).length > 1 ? t.num : numLabel(t))} →</a>`).join("")}</div></div>`;
  }
  if (f.kind === "none") return `<div class="fate"><p class="fh">No equivalent in ${esc(now.label)}</p><p>Not carried into ${esc(now.short)}. ${sec.code === "IPC" ? "Offences" : "Cases"} before 1 July 2024 still go under ${esc(old)}.</p>${src(f.official)}</div>`;
  return sec.repealed ? "" : `<div class="fate quiet"><p>No ${esc(now.label)} match found in the bundled table. Check the official comparison table.</p></div>`;
}

// ---------------- plain language (website only) ----------------
function plainFacts(r, code) {
  if (!r) return [];
  const out = [];
  out.push(r.bailable ? ["y", "Bail is a right. Police or the court must release the person on bail."]
    : ["n", "Bail is not a right. The court decides whether to give bail."]);
  out.push(r.cognizable ? ["", "Police can register an FIR and arrest without a warrant."]
    : ["", "Police cannot arrest without a warrant, and need a magistrate's order to investigate."]);
  const c = r.court || "", ses = /session/i.test(c), mag = /magistrate/i.test(c);
  if (ses && !mag) out.push(["", "Tried by the Sessions Court, the main criminal court of the district."]);
  else if (mag && !ses) out.push(["", "Tried by a Magistrate's court."]);
  if (code === "IPC") out.push(["", "From the CrPC schedule, for offences before 1 July 2024."]);
  return out;
}

function simpleCard(sec, rows, sub) {
  const c = CODES[sec.code];
  let s = D.simple(sec.code, sec.num), from = null;
  if (!s && !c.isNew) {
    const f = D.fate(sec.code, sec.num);
    if (f.kind === "replaced") for (const n of [...new Set(f.targets.map(t => t.num))]) {
      const x = D.simple(c.cp, n); if (x) { s = x; from = { code: c.cp, num: n }; break; }
    }
  }
  const row = rows.find(r => r.sub === sub) || rows[0];
  const facts = plainFacts(row, sec.code);
  if (!s && !facts.length) return "";
  const lbl = row && rows.length > 1 ? ` <span class="for">for ${esc(sec.num + (row.sub ? `(${row.sub})` : "") + (row.clause ? `(${row.clause})` : ""))}</span>` : "";
  return `<details class="simple"${simpleOpen ? " open" : ""}>
    <summary><span class="st">In simple words</span><span class="sl">Simplified · not the law</span></summary>
    <div class="sb">
      ${from ? `<p class="from">Explained from <a href="${href.sec(from)}">${esc(CODES[from.code].label)} ${esc(from.num)}</a>, which replaced this section. ${from.code === "BNS" ? "Wording and punishment may differ." : "Wording may differ."}</p>` : ""}
      ${s ? `<p class="mean">${esc(s.meaning)}</p>` : ""}
      ${s?.example ? `<p class="ex"><b>Example</b> ${esc(s.example)}</p>` : ""}
      ${s?.points?.length ? `<ul class="pts">${s.points.map(p => `<li>${esc(p)}</li>`).join("")}</ul>` : ""}
      ${s?.punish && !from ? `<p class="pn"><b>Punishment</b> ${esc(s.punish)}</p>` : ""}
      ${facts.length ? `<div class="pf"><p class="k">What it means in practice${lbl}</p><ul>${facts.map(([k, t]) => `<li class="b${k}">${esc(t)}</li>`).join("")}</ul></div>` : ""}
      <p class="sn">Read the official text below before relying on this. <a href="#glossary">Legal words</a></p>
    </div>
  </details>`;
}

// Wrap the first use of each glossary word in the English text, so a tap explains it.
let glossRe = null, glossIdx = null;
function glossify(html) {
  if (!glossOn) return html;
  if (!glossRe) {
    const g = D.glossary(); glossIdx = new Map();
    const forms = [];
    g.forEach((x, i) => [x.term, ...x.also].forEach(f => { forms.push(f); glossIdx.set(f.toLowerCase(), i); }));
    forms.sort((a, b) => b.length - a.length);
    glossRe = new RegExp(`\\b(${forms.map(f => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[ -]/g, "[ -]")).join("|")})\\b`, "gi");
  }
  const used = new Set();
  return html.split(/(<[^>]+>)/).map(part => {
    if (part.startsWith("<")) return part;
    return part.replace(glossRe, (m, _g, off, str) => {
      if (/^charge$/i.test(m) && /\bin $/i.test(str.slice(Math.max(0, off - 3), off))) return m; // "in charge of" is not a charge
      const i = glossIdx.get(m.toLowerCase()) ?? glossIdx.get(m.toLowerCase().replace(/[ -]/g, " ")) ?? glossIdx.get(m.toLowerCase().replace(/ /g, "-"));
      if (i == null || used.has(i)) return m;
      if (m === "fir" || m === "Fir") return m; // FIR only in capitals
      used.add(i);
      return `<button type="button" class="gl" data-gl="${i}">${m}</button>`;
    });
  }).join("");
}

function glossSheet(i) {
  const x = D.glossary()[i]; if (!x) return;
  sheet.innerHTML = `<div class="sh-in"><p class="k">Legal word · simplified</p><h2 id="sheetT">${esc(x.term)}</h2>
    <p class="gm">${esc(x.meaning)}</p>
    <p class="meta">Where the act defines this word, that definition is the law.</p>
    <div class="btns"><button class="btn pri" data-close>Got it</button><a class="btn" href="#glossary" data-close>All legal words</a></div></div>`;
  openSheet();
}

const FIND = `<button type="button" class="x m find" data-act="find" aria-label="Search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button>`;
function citation(r) { return `Section ${numLabel(r)}, ${CODES[r.code].title}`; }

function viewSection(ref) {
  const sec = D.section(ref.code, ref.num);
  if (!sec) return `<div class="empty"><h2>${esc(refLabel(ref))} is not in the bundled acts</h2></div>`;
  addRecent(sec);
  const c = CODES[sec.code], parsed = D.parse(sec);
  const hiParsed = sec.textHi ? D.parseHindi(sec.textHi) : null;
  const mode = hiParsed ? lang : "en";
  const earlier = c.isNew && c.cp ? D.oldFor(sec.code, sec.num) : [];
  const olds = [...new Set(earlier.map(e => e.num))];
  const pick = earlier.find(e => e.sub === ref.sub) || earlier[0];
  const f = c.isNew ? null : D.fate(sec.code, sec.num);
  const cmp = pick ? href.cmp({ code: c.cp, num: pick.num }, { code: sec.code, num: sec.num, sub: pick.sub })
    : f?.kind === "replaced" ? href.cmp(sec, f.targets[0]) : null;
  const heading = mode === "hi" ? sec.headingHi || sec.heading : sec.heading;
  const chapT = mode === "hi" ? sec.chapterTitleHi || sec.chapterTitle : sec.chapterTitle;
  const chips = parsed.subStarts.length ? `<div class="chips subs" role="group" aria-label="Go to sub-section">${parsed.subStarts.map(([s], i) => `<button type="button" class="chip${ref.sub === s ? " on" : ""}" aria-pressed="${ref.sub === s}" data-sub="${esc(s)}">${i === 0 ? esc(sec.num) : ""}(${esc(s)})</button>`).join("")}</div>` : "";
  const textEn = `<div class="text">${glossify(renderText(parsed, lastWords, ref.sub))}</div>`;
  const textHi = hiParsed ? `<div class="text hi" lang="hi">${renderText(hiParsed, lastWords, ref.sub)}</div>` : "";
  const text = mode === "hi" ? textHi : mode === "both" ? textEn + `<h2 class="lbl" lang="hi">हिंदी</h2>` + textHi : textEn;
  const both = c.isNew && earlier.length
    ? `Section ${numLabel({ num: sec.num, sub: ref.sub })} ${c.label} (earlier Section${olds.length > 1 ? "s" : ""} ${olds.join(", ")} ${CODES[c.cp].label})`
    : f?.kind === "replaced" ? `Section ${sec.num} ${c.label} (now Section${f.targets.length > 1 ? "s" : ""} ${f.targets.map(numLabel).join(", ")} ${CODES[c.cp].label})` : null;
  const whole = citation(sec) + "\n\n" + `${sec.num}. ${sec.heading}.\n` + parsed.paragraphs.join("\n");
  readEl.dataset.copyWhole = whole;
  readEl.dataset.copyCite = citation({ ...sec, sub: ref.sub });
  readEl.dataset.copyBoth = both || "";
  readEl.dataset.copyClause = ref.sub ? citation({ ...sec, sub: ref.sub }) + "\n\n" + (D.subText(parsed, ref.sub) || "") : "";
  return `<div class="sticky"><a class="x" href="#${lastList}" aria-label="Back to the list">←</a><span class="pill mono" id="stk">${esc(refLabel({ code: sec.code, num: sec.num }))} · ${esc(sec.heading.length > 28 ? sec.heading.slice(0, 26) + "…" : sec.heading)}</span>${FIND}</div>
    <article class="sec">
      ${c.isNew ? "" : fateBanner(sec)}${c.mv ? stateBanner(sec) : ""}
      <p class="meta"${hasDeva(chapT) ? ' lang="hi"' : ""}>${esc(c.short)} · ${mode === "hi" ? "अध्याय" : "Chapter"} ${esc(sec.chapter)} · ${esc(chapT)}</p>
      <div class="hrow">${tag(sec.code, sec.num)}${hiParsed ? `<div class="seg" role="group" aria-label="Language">${[["en", "English"], ["hi", "हिंदी"], ["both", "दोनों"]].map(([k, l]) => `<button type="button" class="${mode === k ? "on" : ""}" aria-pressed="${mode === k}"${k === "en" ? "" : ' lang="hi"'} data-lang="${k}">${l}</button>`).join("")}</div>` : ""}</div>
      <h1 class="sh" tabindex="-1"${hasDeva(heading) ? ' lang="hi"' : ""}>${esc(heading)}</h1>
      ${olds.length ? `<a class="earlier" href="${cmp}">Earlier <b class="c-${c.cp}">${esc(CODES[c.cp].label)} ${esc(olds.join(", "))}${earlier.every(e => e.official) ? "" : " ≈"}</b> ›</a><p class="srcl ok">${earlier.every(e => e.official) ? "✓ Official NCRB comparison table" : "≈ some links matched by wording; the rest are from the official table"}</p>` : ""}
      ${D.isNewSection(sec.code, sec.num) && !olds.length ? `<p class="srcl">New in ${esc(c.label)} · no earlier section</p>` : ""}
      ${c.mv ? finePanel(sec) : simpleCard(sec, D.classification(sec.code, sec.num), ref.sub) + glance(sec.code, sec.num, D.classification(sec.code, sec.num), ref.sub)}
      ${chips}${text}${c.mv ? amendNote(sec) : ""}
      <p class="foot">Official text from India Code${c.mv ? ", as on 15 August 2026" : ""}. Not legal advice: check the gazette before relying on it in court.${mode !== "hi" ? ` <button type="button" class="lnk" data-act="gloss">${glossOn ? "Hide" : "Show"} word explanations</button>` : ""}</p>
    </article>
    <div class="bar">
      <button type="button" class="btn pri" data-act="copy" aria-expanded="false" aria-controls="copymenu">Copy</button>
      ${cmp ? `<a class="btn" href="${cmp}">Compare</a>` : ""}
      <span class="sp"></span>
      <button class="btn icon" data-act="save" aria-pressed="${isSaved(sec)}">${isSaved(sec) ? "Saved" : "Save"}</button>
      <button class="btn icon" data-act="link">Copy link</button>
      <div class="menu" id="copymenu" hidden>
      <button data-copy="whole">Whole section with heading</button>
      ${ref.sub ? `<button data-copy="clause">Clause (${esc(ref.sub)}) only</button>` : ""}
      ${both ? `<button data-copy="both">Both citations<span>${esc(both)}</span></button>` : ""}
      <button data-copy="cite">Citation only</button>
    </div>
    </div>`;
}

function viewCompare(old, nw) {
  const a = D.section(old.code, old.num), b = D.section(nw.code, nw.num);
  if (!a || !b) return `<div class="empty"><h2>Section not found</h2></div>`;
  const ta = D.parse(a).paragraphs.join("\n");
  const pb = D.parse(b);
  const tb = nw.sub ? (D.subText(pb, nw.sub) || "").replace(/^\(\d+\)\s*/, "") : pb.paragraphs.join("\n");
  const d = diff(ta, tb);
  const changed = d ? d[0].filter(t => t[1]).length + d[1].filter(t => t[1]).length : null;
  const ol = refLabel(old), nl = refLabel(nw);
  readEl.dataset.copyBoth = `Section ${numLabel(nw)} ${CODES[nw.code].label} (earlier Section ${old.num} ${CODES[old.code].label})`;
  return `<div class="sticky"><a class="x" href="${href.sec(nw)}" aria-label="Back">←</a><span class="pill mono">Compare</span>${FIND}</div>
    <article class="sec cmp">
      <h1 class="sh" tabindex="-1">${esc(ol)} → ${esc(nl)}</h1>
      <div class="chips">${a.heading.toLowerCase() === b.heading.toLowerCase() ? `<span class="badge ok">Same heading</span>` : ""}${old.num !== nw.num ? `<span class="badge">New number</span>` : ""}${changed != null ? `<span class="badge${changed ? "" : " ok"}">${changed ? `${changed} word${changed === 1 ? "" : "s"} differ${changed === 1 ? "s" : ""}` : "Same wording"}</span>` : ""}</div>
      <div class="two">
        <section class="cc">${tag(old.code, old.num)} <span class="cap">${esc(CODES[old.code].since)}</span><p class="h">${esc(a.heading)}</p><div class="dt">${d ? diffHtml(d[0]) : esc(ta)}</div></section>
        <section class="cc">${tag(nw.code, nw.num, nw.sub)} <span class="cap">From 1 July 2024</span><p class="h">${esc(b.heading)}</p><div class="dt">${d ? diffHtml(d[1]) : esc(tb)}</div></section>
      </div>
      <p class="meta">${d ? `<del>Struck through</del>: removed · <ins>Underlined</ins>: added` : "Sections are long, so differences are not marked."}</p>
    </article>
    <div class="bar"><button class="btn pri" data-copy="both">Copy both citations</button><span class="sp"></span><a class="btn" href="${href.sec(nw)}">Open ${esc(nl)} →</a></div>`;
}


// ---------------- Motor Vehicles Act mode ----------------
const MV_CHIPS = ["194D", "over speeding", "helmet", "bina licence", "drunk driving", "no insurance", "red light", "शराब"];
// sections that set a duty, and the section that fines breaking it
const DUTY = { "3": "181", "4": "181", "5": "180", "39": "192", "56": "192", "66": "192A", "112": "183", "113": "194", "114": "194", "115": "194",
  "118": "177A", "128": "194C", "129": "194D", "132": "187", "133": "187", "134": "187", "146": "196", "41": "192B", "62A": "182B", "93": "193" };

function setMode(m, go) {
  mode = m; D.setMode(m); store.set("mode", m);
  document.body.classList.toggle("mv", m === "mv");
  qEl.placeholder = m === "mv" ? (phone.matches ? "Search 194D, helmet, शराब" : "Search 194D, helmet, bina licence or शराब") : (phone.matches ? "Search 302, bail, cheating" : "Search 302, CrPC 438, bail or cheating");
  $(".short").innerHTML = m === "mv" ? `<a href="#act-mva">Browse MV Act</a><a href="#fines">Fine chart</a><button type="button" data-act="state">${esc(stShort())}</button><a href="#recent">Recent</a>`
    : `<a href="#act-bns">Browse BNS</a><a href="#act-bnss">Browse BNSS</a><a href="#act-bsa">Browse BSA</a><a href="#recent">Recent</a>`;
  $("#dsub").textContent = m === "mv" ? "Works offline · Motor Vehicles Act" : "Works offline · 6 criminal law acts";
  for (const b of document.querySelectorAll("[data-mode]")) { b.classList.toggle("on", b.dataset.mode === m); b.setAttribute("aria-pressed", String(b.dataset.mode === m)); }
  if (go) {
    query = ""; qEl.value = ""; filter = null;
    try { sessionStorage.setItem("dhara.q", ""); } catch { }
    if (location.hash && location.hash !== "#home") location.hash = "home"; else render();
  }
}

const stName = () => D.mvState(mvSt).name;
const srcDate = st => /^\d{4}-\d\d-\d\d$/.test(st.source.date) ? fmtDate(st.source.date) : "date not printed";
const stShort = () => mvSt === "IN" ? "Central Act" : D.mvState(mvSt).name;

/** What the chosen state says for one central fine row. */
function stateRow(row) {
  const st = D.mvState(mvSt);
  if (st.status === "central") return { st, kind: "central" };
  if (st.status !== "verified") return { st, kind: "unverified" };
  const x = st.rows[row.id];
  if (!x) return { st, kind: "missing" };
  const same = x.first === row.first && x.repeat === row.repeat;
  return { st, kind: same ? "same" : "differs", x };
}
const yearOf = s => +((/\b(19|20)\d\d\b/.exec(s || "") || [0])[0]);
const olderThan2026 = st => st.source && (yearOf(st.source.date) < 2026 || /^2026-0([1-7]|8-0|8-1[0-4])/.test(st.source.date));

function fineSummary(num) {
  const rows = D.mvFines(num);
  if (!rows.length) return DUTY[num] ? `Fine under section ${DUTY[num]}` : null;
  const r = rows[0], s = stateRow(r);
  const amt = s.kind === "differs" ? s.x.first : r.first;
  const short = amt.length > 46 ? amt.slice(0, 44) + "…" : amt;
  return (rows.length > 1 ? `${rows.length} offences · ` : "") + short + (s.kind === "differs" ? ` · ${s.st.name}` : "");
}

function stateNote(row) {
  const s = stateRow(row), st = s.st, nm = esc(st.name);
  const srcLink = st.source ? `<a href="${esc(st.source.url)}" target="_blank" rel="noopener">${esc(st.source.kind)}</a>` : "";
  const old = row.c26 && olderThan2026(st) ? `<p class="old">The Act's amount for this offence changed on 15 August 2026. ${nm}'s source is older, so it may still show the earlier amount.</p>` : "";
  if (s.kind === "central") return "";
  if (s.kind === "unverified") return `<div class="stn un"><p class="sh2">${nm}: not verified</p><p>No official ${nm} notification could be checked, so these are the central Act's amounts. ${nm} may charge a different compounding amount.</p>${st.lead ? `<p class="lead">${esc(st.lead)}</p>` : ""}</div>`;
  if (s.kind === "missing") return `<div class="stn"><p class="sh2">${nm}: not in its compounding list</p><p>${nm}'s ${srcLink} does not list this offence, so it is not settled on the spot: the court decides, within the Act's amounts above.</p></div>`;
  if (s.kind === "same") return `<div class="stn ok"><p class="sh2">✓ ${nm}: same as the central Act</p><p>From ${srcLink}.</p>${old}</div>`;
  return `<div class="stn diff"><p class="sh2">${nm} differs from the central Act</p>
    <div class="facts two"><div><p class="k">First offence in ${nm}</p><p>${esc(s.x.first)}</p></div><div><p class="k">Repeat in ${nm}</p><p>${esc(s.x.repeat)}</p></div></div>
    ${s.x.note ? `<p class="lead">${esc(s.x.note)}</p>` : ""}
    <p>Compounding amount: what ${nm} lets you pay to settle without going to court. From ${srcLink}.</p>${old}</div>`;
}

function fineBody(r) {
  return `<p class="off">${esc(r.offence)}${r.part ? ` <span class="mono">${esc(r.part)}</span>` : ""}</p>${r.hi ? `<p class="hi" lang="hi">${esc(r.hi)}</p>` : ""}
    <div class="facts two"><div><p class="k">First offence</p><p class="pun">${esc(r.first)}</p></div><div><p class="k">Repeat offence</p><p class="pun">${esc(r.repeat)}</p></div></div>
    <div class="facts two"><div><p class="k"><i class="dot ${r.licence ? "no" : "ok"}"></i>Licence</p><p>${esc(r.licence || "Not held for this offence")}</p></div>
      <div><p class="k"><i class="dot ${r.vehicle ? "no" : "ok"}"></i>Vehicle</p><p>${esc(r.vehicle || "Not held for this offence")}</p></div></div>
    <p class="jl"><b>Jail</b> ${esc(r.jail || "No")}${r.compound ? " · <b>Compoundable</b> under section 200" : ""}</p>
    ${r.note ? `<p class="lead">${esc(r.note)}</p>` : ""}
    ${stateNote(r)}`;
}

function finePanel(sec) {
  const rows = D.mvFines(sec.num), src = D.mvSource();
  const st = D.mvState(mvSt);
  const picker = `<button type="button" class="stbtn" data-act="state" aria-label="Choose state: ${esc(stShort())}">${esc(stShort())}<span aria-hidden="true">▾</span></button>`;
  if (!rows.length) {
    const to = DUTY[sec.num];
    return to ? `<section class="glance fine" id="fine" aria-label="Fine" tabindex="-1"><div class="gh"><h2>Fine</h2>${picker}</div><p class="off">Breaking this section is fined under section ${esc(to)}.</p><div class="btns"><a class="pill" href="${href.sec({ code: "MVA", num: to })}">Open MV ${esc(to)} →</a></div></section>` : "";
  }
  return `<section class="glance fine" id="fine" aria-label="Fine" tabindex="-1">
    <div class="gh"><h2>Fine</h2>${picker}</div>
    ${rows.length > 1 ? `<div class="chips g" role="group" aria-label="Part of the section">${rows.map((r, i) => `<button type="button" class="chip${i ? "" : " on"}" aria-pressed="${!i}" data-fr="${i}">${esc(r.part || r.sec)}</button>`).join("")}</div>` : ""}
    ${rows.map((r, i) => `<div class="fr"${i ? " hidden" : ""}>${fineBody(r)}</div>`).join("")}
    <p class="src"><b>MV Act</b> Central amounts from ${esc(src.title)} (${esc(src.publisher)}) · checked ${esc(fmtDate(src.checked))}${st.status === "verified" ? ` · ${esc(st.name)} checked ${esc(fmtDate(st.checked))}` : ""}</p>
  </section>`;
}

function stateBanner(sec) {
  const rows = D.mvFines(sec.num);
  if (!rows.length || mvSt === "IN") return "";
  const kinds = rows.map(r => stateRow(r).kind), nm = esc(stName());
  if (kinds.includes("differs")) return `<button type="button" class="stb diff" data-act="tofine">${nm}'s amount differs from the central Act ↓</button>`;
  if (kinds[0] === "unverified") return `<button type="button" class="stb un" data-act="tofine">${nm} not verified · central amounts shown ↓</button>`;
  return "";
}

function amendNote(sec) {
  const a = D.mvAmend(sec.num);
  if (!a.length) return "";
  return `<details class="amend"${a.some(x => D.mvState(mvSt).name === x.state) ? " open" : ""}><summary>State amendment${a.length > 1 ? "s" : ""} printed by India Code: ${esc([...new Set(a.map(x => x.state))].join(", "))}</summary>
    ${a.map(x => `<div class="am"><p class="k">${esc(x.state)}</p><p>${esc(x.text)}</p></div>`).join("")}
    <p class="meta">Applies only in that state. Check whether a later central amendment replaced the words it changes.</p></details>`;
}

const fmtDate = d => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : d; };

function stateSheet() {
  const all = D.mvStates(), ver = all.filter(s => s.status === "verified");
  const item = s => `<button type="button" class="sti${s.code === mvSt ? " on" : ""}" aria-pressed="${s.code === mvSt}" data-st="${s.code}"><span>${esc(s.name)}</span><span class="cap">${s.status === "central" ? "Amounts in the Act itself" : s.status === "verified" ? "✓ Verified · " + esc(srcDate(s)) : "Not verified · central amounts shown"}</span></button>`;
  sheet.innerHTML = `<div class="sh-in st-sheet"><h2 id="sheetT">Show fines for</h2>
    <p class="meta">States can notify their own compounding amounts. Only ${ver.length} could be checked against an official source.</p>
    <div class="stl">${item(all[0])}<p class="k">Verified</p>${ver.map(item).join("")}<p class="k">All states</p>${all.filter(s => s.kind === "state").map(item).join("")}<p class="k">Union territories</p>${all.filter(s => s.kind === "ut").map(item).join("")}</div>
    <button class="btn" data-close>Close</button></div>`;
  openSheet();
  sheet.querySelector(".sti.on")?.scrollIntoView({ block: "center" });
}

function viewHomeMv() {
  const rec = recent.filter(inMode).slice(0, 8).map(r => { const s = D.section(r.code, r.num); return s ? card(s) : ""; }).join("");
  const st = D.mvState(mvSt);
  return `<div class="hero">
      <h1>Motor Vehicles Act, searchable on any device</h1>
      <p>Traffic fines, licences, registration and insurance. Type a section like 194D, or words like over speeding, helmet or bina licence. Each section shows the fine for a first and a repeat offence.</p>
      <div class="chips">${MV_CHIPS.map(t => `<button type="button" class="chip"${hasDeva(t) ? ' lang="hi"' : ""} data-q="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      <button type="button" class="stcard" data-act="state"><span class="k">Fines shown for</span><span class="h">${esc(st.name)}</span><span class="cap">${st.status === "central" ? "Central Act amounts. Change to see a state's amounts." : st.status === "verified" ? "✓ Checked against " + esc(st.source.kind.toLowerCase()) : "Not verified: central amounts shown"}</span><span class="chg">Change</span></button>
    </div>
    ${rec ? `<h2 class="lbl">Recent</h2><div class="cards">${rec}</div>` : ""}
    <h2 class="lbl">Browse</h2>${actTiles()}`;
}

function viewFines() {
  const st = D.mvState(mvSt);
  const rows = D.mvAllFines();
  return `<a class="back" href="#browse">← Browse</a><h1 class="t">Fine chart</h1>
    <p class="meta">Motor Vehicles Act as on 15 August 2026. ${st.status === "verified" ? `Amounts in bold differ in ${esc(st.name)}.` : st.status === "unverified" ? `${esc(st.name)} is not verified: central amounts shown.` : ""}</p>
    <button type="button" class="stcard sm" data-act="state"><span class="k">Fines shown for</span><span class="h">${esc(st.name)}</span><span class="chg">Change</span></button>
    <div class="list">${rows.map(r => { const s = stateRow(r), d = s.kind === "differs";
      return `<a class="li fl" href="${href.sec({ code: "MVA", num: r.sec })}"><span class="no mono">${esc(r.part || r.sec)}</span>
      <span><span class="h">${esc(r.offence)}</span><span class="cap">${d ? `<b>${esc(s.x.first)}</b>` : esc(r.first)}${(d ? s.x.repeat !== s.x.first : r.repeat !== r.first) ? ` · repeat ${d ? `<b>${esc(s.x.repeat)}</b>` : esc(r.repeat)}` : ""}${r.licence ? " · licence held" : ""}${s.kind === "missing" ? ` · not in ${esc(st.name)}'s list` : ""}</span></span></a>`; }).join("")}</div>`;
}

function viewAboutMv() {
  const src = D.mvSource(), ver = D.mvStates().filter(s => s.status === "verified");
  return `<h1 class="t">About the source</h1>
  <div class="about">
    <p>Section text is the Motor Vehicles Act, 1988 (59 of 1988) from the official India Code PDF, as amended up to 15 August 2026, including the Motor Vehicles (Amendment) Act, 2019 and the Jan Vishwas (Amendment of Provisions) Acts of 2023 and 2026. State amendments that India Code prints under a section are shown separately below that section.</p>
    <p>Fine panels are read from the same text: the amount for a first and a repeat offence, any jail term, and whether the licence or the vehicle can be held (sections 19, 206, 207 and the penalty section itself). Checked ${esc(fmtDate(src.checked))}. Section 199B lets the Centre raise fines by up to 10% a year by notification; no such notification is applied here.</p>
    <p>States can notify compounding amounts under section 200: what you pay to settle an offence without going to court. Amounts were checked against an official source for ${ver.map(s => `${esc(s.name)} (${esc(s.source.kind.toLowerCase())}, ${esc(srcDate(s))})`).join("; ")}. Every other state and union territory is marked not verified and shows the central Act's amounts.</p>
    <p>Several state sources are older than 15 August 2026, when the Jan Vishwas Act changed some amounts (for example sections 177, 194F and 196). Such rows are flagged.</p>
    <p><b>Not legal advice.</b> Check the official text and your state's current notification before relying on an amount.</p>
  </div>`;
}

// The other mode's matches for the same query: shown as a suggestion, never a jump.
function crossResults(res) {
  if (query.trim().length < 2) return null;
  const other = mode === "mv" ? "crim" : "mv";
  let o;
  try { o = D.searchIn(other, query, 3); } catch { return null; }
  const gs = o.groups.filter(g => !/^Old sections|is now$/.test(g.title)), rows = gs.flatMap(g => g.rows);
  if (!rows.length) return null;
  const seen = new Set();
  return { other, rows: rows.filter(r => !seen.has(r.code + r.num) && seen.add(r.code + r.num)), total: gs.reduce((a, g) => a + g.total, 0) };
}
function crossBlock(c, empty) {
  const name = c.other === "mv" ? "Motor Vehicles Act" : "BNS and the criminal law acts";
  const top = c.rows.slice(0, empty ? 3 : 2);
  return `<section class="cross${empty ? " big" : ""}">
    <${empty ? "h1" : "h2"} class="lbl">${empty ? `Not in ${mode === "mv" ? "the Motor Vehicles Act" : "the criminal law acts"}. Found in ${name}` : `Also in ${name}`}</${empty ? "h1" : "h2"}>
    <div class="cards">${top.map(card).join("")}</div>
    ${c.total > top.length ? `<button type="button" class="btn" data-mode="${c.other}" data-keepq="1">See all ${c.total} in ${c.other === "mv" ? "Motor Vehicles" : "criminal law"} →</button>` : ""}
  </section>`;
}

function otherModeHint() {
  const other = mode === "mv" ? "crim" : "mv";
  return `<p><button type="button" class="btn" data-mode="${other}">${other === "mv" ? "Search the Motor Vehicles Act instead" : "Search BNS, IPC and the other criminal law acts instead"}</button></p>`;
}

// ---------------- render ----------------
let listKey = null, readKey = null;
const listPos = new Map(); // where each list was scrolled, for coming back from a section
const seen = el => el.offsetParent !== null || el.getClientRects().length > 0;
function render() {
  const act = document.activeElement, inPane = act && act !== qEl && (listEl.contains(act) || readEl.contains(act));
  const again = inPane && Object.entries(act.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join("");
  const paneSel = inPane && (listEl.contains(act) ? "#list " : "#read ");
  if (listKey != null && seen(listEl)) listPos.set(listKey, listEl.scrollTop);
  const r = route();
  const rc = r.ref?.code || r.code || r.nw?.code;
  if (rc && D.modeOf(rc) !== mode) setMode(D.modeOf(rc), false);
  const reading = r.v === "sec" || r.v === "cmp";
  if (!reading) lastList = r.v === "home" && query ? "results" : (location.hash.slice(1) || "home");
  document.body.classList.toggle("reading", reading);
  const lv = reading ? routeOf(lastList) : r;
  listEl.innerHTML = lv.v === "act" ? viewAct(lv.code) : lv.v === "ch" ? viewChapter(lv.code, lv.ch) : lv.v === "browse" ? viewBrowse()
    : lv.v === "fines" ? viewFines() : lv.v === "saved" ? viewSaved() : lv.v === "recent" ? viewRecent() : lv.v === "about" ? viewAbout() : lv.v === "glossary" ? viewGlossary()
    : (lv.v === "results" || query) ? viewResults() : viewHome();
  document.body.classList.toggle("tab-search", !reading && (lv.v === "home" || lv.v === "results"));
  document.body.classList.toggle("empty-q", !query);
  closeDrawer();
  for (const a of document.querySelectorAll("nav a")) a.classList.toggle("on", a.getAttribute("href") === "#" + (lv.v === "results" ? "home" : lv.v) || (lv.v === "home" && a.getAttribute("href") === "#home") || ((lv.v === "act" || lv.v === "ch") && a.getAttribute("href") === "#browse"));
  for (const a of document.querySelectorAll("nav a")) a.classList.contains("on") ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  if (reading) {
    readEl.innerHTML = r.v === "sec" ? viewSection(r.ref) : viewCompare(r.old, r.nw);
    // Save, language and similar buttons redraw the same section: stay where the reader was
    const key = JSON.stringify([r.v, r.ref || [r.old, r.nw]]);
    if (key !== readKey) { readEl.scrollTop = 0; scrollTo(0, 0); }
    const fresh = key !== readKey; readKey = key;
    if (fresh && r.v === "sec" && r.ref.sub) document.getElementById("sub-" + r.ref.sub)?.scrollIntoView({ block: "center" });
    document.title = (r.v === "sec" ? (r.ref.code === "MVA" ? "MV Act " + numLabel(r.ref) : refLabel(r.ref)) : refLabel(r.old) + " → " + refLabel(r.nw)) + " · Dhara";
  } else {
    readKey = null;
    if (phone.matches) scrollTo(0, 0);
    readEl.innerHTML = `<div class="blank"><p>Pick a section to read it here.</p></div>`;
    document.title = mode === "mv" ? "Motor Vehicles Act · Dhara" : "Dhara";
  }
  const key = [mode, lastList, query, filter].join("|");
  if (seen(listEl)) { if (key !== listKey) listEl.scrollTop = listPos.get(key) || 0; listKey = key; }
  if (again) { const el = $(paneSel + again); if (el && seen(el)) el.focus({ preventScroll: true }); }
  const h = !reading && $("#list h1");
  if (h && query && document.activeElement === qEl) say(h.textContent); 
}
/** Tell screen readers how many matches there are, once typing pauses. */
function say(t) { clearTimeout(say.t); say.t = setTimeout(() => { $("#say").textContent = t; }, 700); }
/** After following a link: put focus on the section's heading, or back on the card it was opened from. */
let from = null;
function navigate() {
  const was = from; from = location.hash;
  render();
  if (document.activeElement === qEl) return;
  const el = document.body.classList.contains("reading") ? $("#read h1") : was && listEl.querySelector(`a[href="${CSS.escape(was)}"]`) || $("#list h1");
  if (!el) return;
  if (!el.matches("a")) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}
const routeOf = name => route(name);

function toast(t) {
  const el = $("#toast"); el.textContent = t; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 1800);
}
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done || "Copied"); }
  catch { toast("Copy was blocked by the browser"); }
}

// ---------------- drawer ----------------
const drawer = $("#drawer"), scrim = $("#scrim");
function openDrawer() {
  const n = saved.filter(inMode).length;
  $("#savedCount").textContent = n ? String(n) : "";
  drawer.hidden = scrim.hidden = false;
  requestAnimationFrame(() => document.body.classList.add("drawer"));
  $("#menu").setAttribute("aria-expanded", "true");
  behind(true); drawer.focus({ preventScroll: true });
}
function closeDrawer() {
  if (drawer.hidden) return;
  document.body.classList.remove("drawer");
  $("#menu").setAttribute("aria-expanded", "false");
  behind(false);
  if (drawer.contains(document.activeElement)) $("#menu").focus({ preventScroll: true });
  setTimeout(() => { drawer.hidden = scrim.hidden = true; }, 200);
}
$("#menu").addEventListener("click", openDrawer);
scrim.addEventListener("click", closeDrawer);

// ---------------- install as an app ----------------
let installEvt = null;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function canInstall() { return !standalone() && (installEvt != null || isIOS()); }
function showInstall() { for (const b of document.querySelectorAll(".install")) b.hidden = !canInstall(); }
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; showInstall(); if (!document.body.classList.contains("loading")) render(); });
addEventListener("appinstalled", () => { installEvt = null; showInstall(); toast("Dhara is on your home screen"); render(); });
const sheet = $("#sheet");
function iosSheet() {
  sheet.innerHTML = `<div class="sh-in"><h2 id="sheetT">Install Dhara on your iPhone</h2>
    <ol><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>
    <p class="meta">Dhara then opens full screen from its own icon and works offline.</p>
    <button class="btn pri" data-close>Done</button></div>`;
  openSheet();
}
async function install() {
  closeDrawer();
  if (installEvt) {
    installEvt.prompt();
    const { outcome } = await installEvt.userChoice;
    if (outcome === "accepted") installEvt = null;
    showInstall(); render();
  } else if (isIOS()) iosSheet();
}
sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("[data-close]")) closeSheet(); });
// While a sheet or the menu is open the page behind it is inert, so focus and screen readers stay inside; closing returns focus.
let opener = null;
const behind = on => { for (const el of document.querySelectorAll("body > header, body > main, #dock")) el.inert = on; };
function openSheet() {
  opener = document.activeElement;
  sheet.hidden = scrim.hidden = false; behind(true);
  const h = $("#sheetT"); h.tabIndex = -1; h.focus({ preventScroll: true });
}
function closeSheet() {
  if (sheet.hidden) return;
  sheet.hidden = true; scrim.hidden = drawer.hidden; behind(false);
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}

// ---------------- light / dark (light unless the reader picks dark) ----------------
function setTheme(t) {
  document.documentElement.dataset.theme = t; store.set("theme", t);
  document.querySelector('meta[name="theme-color"]').content = t === "dark" ? "#000000" : "#ffffff";
  for (const b of document.querySelectorAll("[data-act=theme]")) {
    if (b.getAttribute("role") === "switch") b.setAttribute("aria-checked", String(t === "dark"));
    else b.setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
  }
}
setTheme(store.get("theme", "light") === "dark" ? "dark" : "light");

// ---------------- phone footer and the on-screen keyboard ----------------
// On phones the search box is the last row of a full-height column (see style.css), so nothing can scroll behind it.
// Android shrinks the page for the keyboard by itself (interactive-widget). iPhone does not, so while the box has
// focus the column is given the height that is really visible. Negative offsets (pulling the page past its top) are ignored.
{
  const vv = window.visualViewport, root = document.documentElement, box = $("#search"), home = $("header .modes");
  const place = () => { phone.matches ? $("#dock").append(box) : home.before(box); setMode(mode, false); fit(); };
  const fit = () => {
    const full = Math.max(innerHeight, root.clientHeight);
    const kb = !!vv && phone.matches && document.activeElement === qEl && vv.scale < 1.02 && full - vv.height > 80;
    document.body.classList.toggle("kb", kb);
    if (kb) { root.style.setProperty("--vh", Math.round(vv.height) + "px"); root.style.setProperty("--vt", Math.max(0, Math.round(vv.offsetTop)) + "px"); }
    else { root.style.removeProperty("--vh"); root.style.removeProperty("--vt"); }
  };
  phone.addEventListener("change", place);
  vv?.addEventListener("resize", fit);
  vv?.addEventListener("scroll", fit);
  qEl.addEventListener("focus", () => setTimeout(fit, 300));
  qEl.addEventListener("blur", () => setTimeout(fit, 60));
  // scrolling the results puts the keyboard away, as in native apps
  listEl.addEventListener("touchmove", () => { if (document.activeElement === qEl) qEl.blur(); }, { passive: true });
  queueMicrotask(() => { if (phone.matches) $("#dock").append(box); });
}

// ---------------- events ----------------
let timer;
qEl.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    query = qEl.value; filter = null; showAll = false; listPos.clear();
    try { sessionStorage.setItem("dhara.q", query); } catch { }
    if (document.body.classList.contains("reading") && innerWidth < 980) { lastList = "results"; history.pushState(null, "", "#results"); }
    else if (location.hash && !/^#(home|results)?$/.test(location.hash) && !document.body.classList.contains("reading")) history.replaceState(null, "", "#results");
    lastList = query ? "results" : "home";
    render();
  }, 120);
});
$("#search").addEventListener("submit", e => {
  e.preventDefault();
  const n = D.parseNumber(qEl.value);
  // "BNS 318(4)" with a code: jump straight to the section
  if (n && n.code && D.section(n.code, n.num)) location.hash = href.sec(n).slice(1);
  qEl.blur();
});
$("#clear").addEventListener("click", () => { qEl.value = ""; query = ""; lastList = "home"; history.replaceState(null, "", "#home"); render(); qEl.focus(); });

const press = (all, t) => all.forEach(b => { b.classList.toggle("on", b === t); b.setAttribute("aria-pressed", String(b === t)); });
function copyMenu(open) {
  const m = $("#copymenu"); if (!m || m.hidden === !open) return;
  m.hidden = !open; $("[data-act=copy]").setAttribute("aria-expanded", String(open));
  if (open) m.querySelector("button").focus({ preventScroll: true }); else if (m.contains(document.activeElement) || document.activeElement === document.body) $("[data-act=copy]").focus({ preventScroll: true });
}
document.addEventListener("click", e => {
  if (!e.target.closest("#copymenu,[data-act=copy]")) copyMenu(false);
  const t = e.target.closest("button,a");
  if (!t) return;
  if (t.classList.contains("install")) { install(); return; }
  if (t.dataset.mode) { closeDrawer(); if (t.dataset.mode !== mode) { if (t.dataset.keepq) { setMode(t.dataset.mode, false); filter = null; lastList = "results"; history.replaceState(null, "", "#results"); render(); } else setMode(t.dataset.mode, true); } else if (/^#(s|act|ch|cmp)-/.test(location.hash)) location.hash = "home"; return; }
  if (t.dataset.act === "find") {
    // focus inside the tap itself, or iPhone will not open the keyboard
    history.pushState(null, "", query ? "#results" : "#home"); from = location.hash; render(); qEl.focus(); qEl.select(); return;
  }
  if (t.dataset.act === "skip") { const el = document.body.classList.contains("reading") ? $("#read h1") : $("#list h1"); if (el) { el.tabIndex = -1; el.focus(); } return; }
  if (t.dataset.act === "tofine") { const el = $("#fine"); el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); return; }
  if (t.dataset.act === "all") { showAll = true; render(); return; }
  if (t.dataset.act === "state") { stateSheet(); return; }
  if (t.dataset.act === "theme") { setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); return; }
  if (t.dataset.st) { mvSt = t.dataset.st; store.set("mvState", mvSt); closeSheet(); $(".short [data-act=state]")?.replaceChildren(stShort()); render(); toast(`Fines for ${stName()}`); return; }
  if (t.dataset.fr != null) {
    const box = t.closest(".fine"); press(box.querySelectorAll("[data-fr]"), t);
    box.querySelectorAll(".fr").forEach((el, i) => el.hidden = i !== +t.dataset.fr); return;
  }
  if (t.dataset.gl != null) { glossSheet(+t.dataset.gl); return; }
  if (t.dataset.act === "gloss") { glossOn = !glossOn; store.set("gloss", glossOn); render(); return; }
  if (t.dataset.q != null) { qEl.value = t.dataset.q; query = t.dataset.q; filter = null; lastList = "results"; history.replaceState(null, "", "#results"); render(); return; }
  if (t.dataset.f != null) { filter = t.dataset.f || null; render(); return; }
  if (t.dataset.lang) { lang = t.dataset.lang; store.set("lang", lang); render(); return; }
  if (t.dataset.sub) {
    const r = route(); if (r.v !== "sec") return;
    const sub = r.ref.sub === t.dataset.sub ? null : t.dataset.sub;
    history.replaceState(null, "", href.sec({ ...r.ref, sub })); render(); return;
  }
  if (t.dataset.g != null) {
    const box = t.closest(".glance"), rows = JSON.parse(box.dataset.rows), r = rows[+t.dataset.g];
    press(box.querySelectorAll("[data-g]"), t);
    box.querySelector(".gb").innerHTML = glanceBody(r);
    return;
  }
  if (t.dataset.act === "copy") { copyMenu($("#copymenu").hidden); return; }
  if (t.dataset.copy) {
    const k = t.dataset.copy, d = readEl.dataset;
    copy(k === "whole" ? d.copyWhole : k === "clause" ? d.copyClause : k === "both" ? d.copyBoth : d.copyCite, k === "both" ? "Copied both citations" : k === "cite" ? "Copied citation" : "Copied");
    copyMenu(false); return;
  }
  if (t.dataset.act === "save") { const r = route(); toggleSave(r.ref); toast(isSaved(r.ref) ? "Saved in this browser" : "Removed from saved"); render(); return; }
  if (t.dataset.act === "link") { copy(location.href, "Link copied"); return; }
});
addEventListener("hashchange", navigate);
from = location.hash;
document.addEventListener("toggle", e => { if (e.target.classList?.contains("simple")) { simpleOpen = e.target.open; store.set("simple", simpleOpen); } }, true);
addEventListener("keydown", e => {
  if (e.key === "/" && document.activeElement !== qEl && sheet.hidden && drawer.hidden && seen(qEl)) { e.preventDefault(); qEl.focus(); qEl.select(); }
  if (e.key === "Escape") { copyMenu(false); closeDrawer(); closeSheet(); }
});
const followClause = () => {
  // sticky pill follows the clause being read
  const stk = $("#stk"); if (!stk) return;
  const r = route(); if (r.v !== "sec") return;
  const top = Math.max(readEl.getBoundingClientRect().top, 0) + 80;
  let cur = null;
  for (const p of readEl.querySelectorAll(".text [data-sub]")) { if (p.getBoundingClientRect().top < top) cur = p.dataset.sub; else break; }
  const base = refLabel({ code: r.ref.code, num: r.ref.num });
  stk.textContent = cur ? `${base}(${cur})` : stk.dataset.base || (stk.dataset.base = stk.textContent);
  if (!cur && stk.dataset.base) stk.textContent = stk.dataset.base;
};
// the reader pane scrolls on wide screens; on phones the whole page does
readEl.addEventListener("scroll", followClause, { passive: true });
addEventListener("scroll", followClause, { passive: true });

// ---------------- start ----------------
const prog = $("#prog");
try {
  await D.open((got, total) => {
    if (got < 0) { prog.textContent = "Opening…"; return; }
    prog.textContent = `Loading the acts · ${(got / 1e6).toFixed(1)} of ${(total / 1e6).toFixed(1)} MB`;
    $("#bar i").style.width = Math.min(100, got / total * 100) + "%";
  });
  try { query = sessionStorage.getItem("dhara.q") || ""; } catch { }
  qEl.value = query;
  document.body.classList.remove("loading");
  setMode(mode, false);
  showInstall();
  render();
  setTimeout(() => { D.searchIn("mv", "helmet", 3); D.searchIn("crim", "bail", 10); }, 200); // warm up, so the first letter typed is quick too
} catch (err) {
  prog.textContent = "Could not open the acts: " + err.message;
}
// offline support on real hosting; refused inside sandboxed viewers, which is fine
try { if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => { }); } catch { }
