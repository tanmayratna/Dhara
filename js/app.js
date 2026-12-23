// Dhara web: search, read, browse, compare and save sections of six criminal law acts.
import * as D from "./db.js";
import { esc, hasDeva, renderText, diff, diffHtml } from "./reader.js";

const { CODES, ORDER, NEW_CODES, refLabel, numLabel } = D;
const $ = s => document.querySelector(s);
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
let lastList = "home";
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
  if (["browse", "saved", "results", "recent", "about", "glossary"].includes(h)) return { v: h };
  return { v: "home" };
}

// ---------------- pieces ----------------
const tag = (code, num, sub) => `<span class="tag t-${code}${CODES[code].isNew ? "" : " old"}">${esc(CODES[code].label)}${num ? " " + esc(num) : ""}${sub ? `(${esc(sub)})` : ""}</span>`;
const snip = s => esc(s).replace(/\u0001/g, "<b>").replace(/\u0002/g, "</b>");

function card(r) {
  const cap = r.snippet ? snip(r.snippet) : `Chapter ${esc(r.chapter)} · ${esc(r.chapterTitle)}`;
  return `<a class="card" href="${href.sec(r)}">
    <span class="row1">${tag(r.code, r.num, r.sub)}${r.link ? `<span class="lk">${esc(r.link)}</span>` : ""}</span>
    <span class="h">${esc(r.heading)}</span><span class="cap">${cap}</span></a>`;
}

function actTiles() {
  return NEW_CODES.map(n => `<section class="fam"><h3>${CODES[n].family}</h3>
    ${[n, CODES[n].cp].map(c => `<a class="act" href="${href.act(c)}"><span class="tile t-${c}${CODES[c].isNew ? "" : " old"}">${esc(CODES[c].label)}</span>
      <span><span class="h">${esc(CODES[c].title)}</span><span class="cap">${esc(CODES[c].since)} · ${D.sectionCount(c)} sections</span></span></a>`).join("")}</section>`).join("");
}

// ---------------- list pane views ----------------
function viewHome() {
  const rec = recent.slice(0, 8).map(r => { const s = D.section(r.code, r.num); return s ? card({ ...s, link: D.linkLabel(s.code, s.num) }) : ""; }).join("");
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
  const res = D.search(query);
  lastWords = res.words || [];
  const codesIn = [...new Set(res.groups.flatMap(g => g.rows.map(r => r.code)))];
  if (filter && !codesIn.includes(filter)) filter = null;
  const groups = filter ? res.groups.map(g => ({ ...g, rows: g.rows.filter(r => r.code === filter) })).filter(g => g.rows.length) : res.groups;
  const total = groups.reduce((a, g) => a + g.rows.length, 0);
  if (!res.groups.length) {
    return res.isNumber
      ? `<div class="empty"><h2>No section ${esc(res.number)} in the bundled acts</h2><p>${ORDER.map(c => `${CODES[c].label} ${D.sectionCount(c)}`).join(", ")} sections. Check the number, or try a word like theft, bail or FIR.</p></div>`
      : `<div class="empty"><h2>Nothing found for “${esc(query)}”</h2><p>Try fewer words, another spelling, or the section number. Search covers headings, the full text, and everyday words like dhokha, zamanat or हत्या.</p></div>`;
  }
  return `${codesIn.length > 1 ? `<div class="chips filt"><button class="chip${filter ? "" : " on"}" data-f="">All</button>${ORDER.filter(c => codesIn.includes(c)).map(c => `<button class="chip${filter === c ? " on" : ""}" data-f="${c}">${CODES[c].label}</button>`).join("")}</div>` : ""}
    <p class="meta">${total} ${total === 1 ? "match" : "matches"} for ${res.isNumber ? esc(res.number) + " · old and new numbers kept apart" : "“" + esc(query) + "”"}</p>
    ${groups.map(g => `<h2 class="lbl">${esc(g.title)}</h2><div class="cards">${g.rows.map(card).join("")}</div>`).join("")}`;
}

function viewBrowse() { return `<h1 class="t">Browse</h1>${actTiles()}<a class="act gl-link" href="#glossary"><span class="tile">Aa</span><span><span class="h">Legal words in plain English</span><span class="cap">${D.glossary().length} terms like cognizable, bail, charge-sheet</span></span></a>`; }

function viewGlossary() {
  const g = D.glossary();
  return `<h1 class="t">Legal words</h1><p class="meta">Plain meanings of words used in the acts. Simplified: where an act defines a word, that definition is the law.</p>
    <dl class="gloss">${g.map(x => `<div id="g-${esc(x.term.toLowerCase().replace(/\W+/g, "-"))}"><dt>${esc(x.term)}</dt><dd>${esc(x.meaning)}</dd></div>`).join("")}</dl>`;
}

function viewRecent() {
  const rows = recent.map(r => { const s = D.section(r.code, r.num); return s ? card({ ...s, link: D.linkLabel(s.code, s.num) }) : ""; }).join("");
  return `<h1 class="t">Recently viewed</h1><p class="meta">The last 30 sections you opened, in this browser.</p>
    ${rows ? `<div class="cards">${rows}</div>` : `<div class="empty"><p>Nothing yet. Sections you open show up here.</p></div>`}`;
}

function viewAbout() {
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
    <p class="meta">${c.isNew ? "Old" : "New"} ${esc(CODES[c.cp].label)} numbers shown under each</p>
    <div class="list">${rows.map(r => `<a class="li" href="${href.sec(r)}"><span class="no mono">${esc(r.num)}</span>
      <span><span class="h">${esc(r.heading)}</span>${r.link ? `<span class="cap">${esc(r.link)}</span>` : ""}</span></a>`).join("")}</div>`;
}

function viewSaved() {
  const rows = saved.map(r => { const s = D.section(r.code, r.num); return s ? card({ ...s, link: D.linkLabel(s.code, s.num) }) : ""; }).join("");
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
  return `<aside class="glance" data-rows='${esc(JSON.stringify(rows))}'>
    <div class="gh"><span>At a glance</span></div>
    ${rows.length > 1 ? `<div class="chips g">${rows.map((r, i) => `<button class="chip${i === k ? " on" : ""}" data-g="${i}">${esc(lbl(r, i))}</button>`).join("")}</div>` : ""}
    <div class="gb">${glanceBody(rows[k])}</div>
    <p class="src"><b>${crpc ? "CrPC" : "BNSS"}</b> ${crpc ? "From the First Schedule of the CrPC, 1973 · cross-checked with the BNSS" : "From the First Schedule of the BNSS, 2023 · check the official text"}</p>
  </aside>`;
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
  sheet.hidden = scrim.hidden = false;
}

function citation(r) { return `Section ${numLabel(r)}, ${CODES[r.code].title}`; }

function viewSection(ref) {
  const sec = D.section(ref.code, ref.num);
  if (!sec) return `<div class="empty"><h2>${esc(refLabel(ref))} is not in the bundled acts</h2></div>`;
  addRecent(sec);
  const c = CODES[sec.code], parsed = D.parse(sec);
  const hiParsed = sec.textHi ? D.parseHindi(sec.textHi) : null;
  const mode = hiParsed ? lang : "en";
  const earlier = c.isNew ? D.oldFor(sec.code, sec.num) : [];
  const olds = [...new Set(earlier.map(e => e.num))];
  const pick = earlier.find(e => e.sub === ref.sub) || earlier[0];
  const f = c.isNew ? null : D.fate(sec.code, sec.num);
  const cmp = pick ? href.cmp({ code: c.cp, num: pick.num }, { code: sec.code, num: sec.num, sub: pick.sub })
    : f?.kind === "replaced" ? href.cmp(sec, f.targets[0]) : null;
  const heading = mode === "hi" ? sec.headingHi || sec.heading : sec.heading;
  const chapT = mode === "hi" ? sec.chapterTitleHi || sec.chapterTitle : sec.chapterTitle;
  const chips = parsed.subStarts.length ? `<div class="chips subs">${parsed.subStarts.map(([s], i) => `<button class="chip${ref.sub === s ? " on" : ""}" data-sub="${esc(s)}">${i === 0 ? esc(sec.num) : ""}(${esc(s)})</button>`).join("")}</div>` : "";
  const textEn = `<div class="text">${glossify(renderText(parsed, lastWords, ref.sub))}</div>`;
  const textHi = hiParsed ? `<div class="text hi" lang="hi">${renderText(hiParsed, lastWords, ref.sub)}</div>` : "";
  const text = mode === "hi" ? textHi : mode === "both" ? textEn + `<h3 class="lbl">हिंदी</h3>` + textHi : textEn;
  const both = c.isNew && earlier.length
    ? `Section ${numLabel({ num: sec.num, sub: ref.sub })} ${c.label} (earlier Section${olds.length > 1 ? "s" : ""} ${olds.join(", ")} ${CODES[c.cp].label})`
    : f?.kind === "replaced" ? `Section ${sec.num} ${c.label} (now Section${f.targets.length > 1 ? "s" : ""} ${f.targets.map(numLabel).join(", ")} ${CODES[c.cp].label})` : null;
  const whole = citation(sec) + "\n\n" + `${sec.num}. ${sec.heading}.\n` + parsed.paragraphs.join("\n");
  readEl.dataset.copyWhole = whole;
  readEl.dataset.copyCite = citation({ ...sec, sub: ref.sub });
  readEl.dataset.copyBoth = both || "";
  readEl.dataset.copyClause = ref.sub ? citation({ ...sec, sub: ref.sub }) + "\n\n" + (D.subText(parsed, ref.sub) || "") : "";
  return `<div class="sticky"><a class="x" href="#${lastList}" aria-label="Back to the list">←</a><span class="pill mono" id="stk">${esc(refLabel({ code: sec.code, num: sec.num }))} · ${esc(sec.heading.length > 28 ? sec.heading.slice(0, 26) + "…" : sec.heading)}</span></div>
    <article class="sec">
      ${c.isNew ? "" : fateBanner(sec)}
      <p class="meta"${hasDeva(chapT) ? ' lang="hi"' : ""}>${esc(c.short)} · ${mode === "hi" ? "अध्याय" : "Chapter"} ${esc(sec.chapter)} · ${esc(chapT)}</p>
      <div class="hrow">${tag(sec.code, sec.num)}${hiParsed ? `<div class="seg" role="group" aria-label="Language">${[["en", "English"], ["hi", "हिंदी"], ["both", "दोनों"]].map(([k, l]) => `<button class="${mode === k ? "on" : ""}" data-lang="${k}">${l}</button>`).join("")}</div>` : ""}</div>
      <h1 class="sh"${hasDeva(heading) ? ' lang="hi"' : ""}>${esc(heading)}</h1>
      ${olds.length ? `<a class="earlier" href="${cmp}">Earlier <b class="c-${c.cp}">${esc(CODES[c.cp].label)} ${esc(olds.join(", "))}${earlier.every(e => e.official) ? "" : " ≈"}</b> ›</a><p class="srcl ok">${earlier.every(e => e.official) ? "✓ Official NCRB comparison table" : "≈ some links matched by wording; the rest are from the official table"}</p>` : ""}
      ${D.isNewSection(sec.code, sec.num) && !olds.length ? `<p class="srcl">New in ${esc(c.label)} · no earlier section</p>` : ""}
      ${simpleCard(sec, D.classification(sec.code, sec.num), ref.sub)}
      ${glance(sec.code, sec.num, D.classification(sec.code, sec.num), ref.sub)}
      ${chips}${text}
      <p class="foot">Official text from India Code. Not legal advice: check the gazette before relying on it in court.${mode !== "hi" ? ` <button type="button" class="lnk" data-act="gloss">${glossOn ? "Hide" : "Show"} word explanations</button>` : ""}</p>
    </article>
    <div class="bar">
      <button class="btn pri" data-act="copy">Copy</button>
      ${cmp ? `<a class="btn" href="${cmp}">Compare</a>` : ""}
      <span class="sp"></span>
      <button class="btn icon" data-act="save" aria-pressed="${isSaved(sec)}">${isSaved(sec) ? "Saved" : "Save"}</button>
      <button class="btn icon" data-act="link">Copy link</button>
    </div>
    <div class="menu" id="copymenu" hidden>
      <button data-copy="whole">Whole section with heading</button>
      ${ref.sub ? `<button data-copy="clause">Clause (${esc(ref.sub)}) only</button>` : ""}
      ${both ? `<button data-copy="both">Both citations<span>${esc(both)}</span></button>` : ""}
      <button data-copy="cite">Citation only</button>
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
  return `<div class="sticky"><a class="x" href="${href.sec(nw)}" aria-label="Back">←</a><span class="pill mono">Compare</span></div>
    <article class="sec cmp">
      <h1 class="sh">${esc(ol)} → ${esc(nl)}</h1>
      <div class="chips">${a.heading.toLowerCase() === b.heading.toLowerCase() ? `<span class="badge ok">Same heading</span>` : ""}${old.num !== nw.num ? `<span class="badge">New number</span>` : ""}${changed != null ? `<span class="badge${changed ? "" : " ok"}">${changed ? `${changed} word${changed === 1 ? "" : "s"} differ${changed === 1 ? "s" : ""}` : "Same wording"}</span>` : ""}</div>
      <div class="two">
        <section class="cc">${tag(old.code, old.num)} <span class="cap">${esc(CODES[old.code].since)}</span><p class="h">${esc(a.heading)}</p><div class="dt">${d ? diffHtml(d[0]) : esc(ta)}</div></section>
        <section class="cc">${tag(nw.code, nw.num, nw.sub)} <span class="cap">From 1 July 2024</span><p class="h">${esc(b.heading)}</p><div class="dt">${d ? diffHtml(d[1]) : esc(tb)}</div></section>
      </div>
      <p class="meta">${d ? `<del>Struck through</del>: removed · <ins>Underlined</ins>: added` : "Sections are long, so differences are not marked."}</p>
    </article>
    <div class="bar"><button class="btn pri" data-copy="both">Copy both citations</button><span class="sp"></span><a class="btn" href="${href.sec(nw)}">Open ${esc(nl)} →</a></div>`;
}

// ---------------- render ----------------
function render() {
  const r = route();
  const reading = r.v === "sec" || r.v === "cmp";
  if (!reading) lastList = r.v === "home" && query ? "results" : (location.hash.slice(1) || "home");
  document.body.classList.toggle("reading", reading);
  const lv = reading ? routeOf(lastList) : r;
  listEl.innerHTML = lv.v === "act" ? viewAct(lv.code) : lv.v === "ch" ? viewChapter(lv.code, lv.ch) : lv.v === "browse" ? viewBrowse()
    : lv.v === "saved" ? viewSaved() : lv.v === "recent" ? viewRecent() : lv.v === "about" ? viewAbout() : lv.v === "glossary" ? viewGlossary()
    : (lv.v === "results" || query) ? viewResults() : viewHome();
  document.body.classList.toggle("tab-search", !reading && (lv.v === "home" || lv.v === "results"));
  document.body.classList.toggle("empty-q", !query);
  closeDrawer();
  for (const a of document.querySelectorAll("nav a")) a.classList.toggle("on", a.getAttribute("href") === "#" + (lv.v === "results" ? "home" : lv.v) || (lv.v === "home" && a.getAttribute("href") === "#home") || ((lv.v === "act" || lv.v === "ch") && a.getAttribute("href") === "#browse"));
  if (reading) {
    readEl.innerHTML = r.v === "sec" ? viewSection(r.ref) : viewCompare(r.old, r.nw);
    readEl.scrollTop = 0; scrollTo(0, 0);
    if (r.v === "sec" && r.ref.sub) document.getElementById("sub-" + r.ref.sub)?.scrollIntoView({ block: "center" });
    document.title = (r.v === "sec" ? refLabel(r.ref) : refLabel(r.old) + " → " + refLabel(r.nw)) + " · Dhara";
  } else {
    readEl.innerHTML = `<div class="blank"><p>Pick a section to read it here.</p></div>`;
    document.title = "Dhara";
  }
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
  $("#savedCount").textContent = saved.length ? String(saved.length) : "";
  drawer.hidden = scrim.hidden = false;
  requestAnimationFrame(() => document.body.classList.add("drawer"));
  $("#menu").setAttribute("aria-expanded", "true");
}
function closeDrawer() {
  if (drawer.hidden) return;
  document.body.classList.remove("drawer");
  $("#menu").setAttribute("aria-expanded", "false");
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
  sheet.hidden = scrim.hidden = false;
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
sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("[data-close]")) { sheet.hidden = true; scrim.hidden = drawer.hidden; } });

// ---------------- keep the bottom search box above the on-screen keyboard ----------------
// Android: the viewport meta asks Chrome to shrink the page for the keyboard (interactive-widget).
// iPhone: Safari never does that, so lift the box by the height the keyboard covers.
{
  const vv = window.visualViewport, box = $("#search"), phone = matchMedia("(max-width: 979px)");
  const dock = () => {
    if (!vv || !phone.matches) { box.style.transform = ""; return; }
    const covered = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    box.style.transform = covered > 1 ? `translateY(${-covered}px)` : "";
    document.body.classList.toggle("kb", covered > 80);
  };
  vv?.addEventListener("resize", dock);
  vv?.addEventListener("scroll", dock);
  phone.addEventListener?.("change", dock);
  qEl.addEventListener("focus", () => setTimeout(dock, 300));
  qEl.addEventListener("blur", () => setTimeout(dock, 300));
}

// ---------------- events ----------------
let timer;
qEl.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    query = qEl.value; filter = null;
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

document.addEventListener("click", e => {
  const t = e.target.closest("button,a");
  if (!t) return;
  if (t.classList.contains("install")) { install(); return; }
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
    box.querySelectorAll("[data-g]").forEach(b => b.classList.toggle("on", b === t));
    box.querySelector(".gb").innerHTML = glanceBody(r);
    return;
  }
  if (t.dataset.act === "copy") { const m = $("#copymenu"); m.hidden = !m.hidden; return; }
  if (t.dataset.copy) {
    const k = t.dataset.copy, d = readEl.dataset;
    copy(k === "whole" ? d.copyWhole : k === "clause" ? d.copyClause : k === "both" ? d.copyBoth : d.copyCite, k === "both" ? "Copied both citations" : k === "cite" ? "Copied citation" : "Copied");
    const m = $("#copymenu"); if (m) m.hidden = true; return;
  }
  if (t.dataset.act === "save") { const r = route(); toggleSave(r.ref); toast(isSaved(r.ref) ? "Saved in this browser" : "Removed from saved"); render(); return; }
  if (t.dataset.act === "link") { copy(location.href, "Link copied"); return; }
});
addEventListener("hashchange", render);
document.addEventListener("toggle", e => { if (e.target.classList?.contains("simple")) { simpleOpen = e.target.open; store.set("simple", simpleOpen); } }, true);
addEventListener("keydown", e => {
  if (e.key === "/" && document.activeElement !== qEl) { e.preventDefault(); qEl.focus(); qEl.select(); }
  if (e.key === "Escape") { const m = $("#copymenu"); if (m && !m.hidden) m.hidden = true; closeDrawer(); sheet.hidden = true; }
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
  showInstall();
  render();
} catch (err) {
  prog.textContent = "Could not open the acts: " + err.message;
}
// offline support on real hosting; refused inside sandboxed viewers, which is fine
try { if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => { }); } catch { }
