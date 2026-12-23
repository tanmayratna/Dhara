// Everyday Hindi for the punishment panel. Anything not recognised returns null, and the caller shows the English.

const unit = { year: "साल", month: "महीने", day: "दिन", hour: "घंटे" };
const kind = k => /rigorous/i.test(k || "") ? "सख्त " : /simple/i.test(k || "") ? "सादी " : "";
const REST = String.raw`(?: \\(the rest of the person's natural life\\)|,? which shall mean (?:imprisonment for )?the remainder of that person['‘’]s natural life)?`;
const MIN = "(?:for |of )?not less than";
const term = String.raw`(\\d+) (year|month|day|hour)s?`;
const RULES = [
  [`((?:rigorous |simple )?)imprisonment ${MIN} ${term},? but which may extend to imprisonment for life(${REST})`, (m, k, n, u, r) => `कम से कम ${n} ${unit[u.toLowerCase()]} की ${kind(k)}जेल, जो ${r ? "पूरी बची ज़िंदगी" : "उम्रकैद"} तक हो सकती है`],
  [`((?:rigorous |simple )?)imprisonment ${MIN} ${term},? (?:but )?which may extend to ${term}`, (m, k, n, u, n2, u2) => u.toLowerCase() === u2.toLowerCase() ? `${n} से ${n2} ${unit[u.toLowerCase()]} तक की ${kind(k)}जेल` : `${n} ${unit[u.toLowerCase()]} से ${n2} ${unit[u2.toLowerCase()]} तक की ${kind(k)}जेल`],
  [`((?:rigorous |simple )?)imprisonment ${MIN} ${term}`, (m, k, n, u) => `कम से कम ${n} ${unit[u.toLowerCase()]} की ${kind(k)}जेल`],
  [`imprisonment for life(${REST})`, (m, r) => r ? "पूरी बची ज़िंदगी की जेल" : "उम्रकैद"],
  [`((?:rigorous |simple )?)imprisonment for ${term}`, (m, k, n, u) => `${n} ${unit[u.toLowerCase()]} तक की ${kind(k)}जेल`],
  [String.raw`fine(?: of| which shall)? not (?:be )?less than ([\d,]+)( lakh)? rupees`, (m, n, l) => `कम से कम ₹${n}${l ? " लाख" : ""} जुर्माना`],
  [String.raw`fine,? of ([\d,]+)( lakh)? rupees`, (m, n, l) => `₹${n}${l ? " लाख" : ""} तक जुर्माना`],
  ["second or subsequent conviction:", () => "दोबारा दोषी पाए जाने पर:"],
  ["community service", () => "सामुदायिक सेवा"],
  ["with or without fine", () => "जुर्माना भी हो सकता है"],
  [String.raw`\b(?:with )?both\b`, () => "दोनों"],
  [String.raw`\b(?:with )?fine\b`, () => "जुर्माना"],
  [String.raw`\b(?:with )?death\b`, () => "फांसी"],
  [String.raw`\band\b`, () => "और"], [String.raw`\bor\b`, () => "या"],
].map(([r, f]) => [new RegExp(r.replaceAll("\\\\", "\\"), "gi"), f]);

// one-off wordings in the schedule
const ONE = {
  "Imprisonment for 2 years in addition to any term of imprisonment under any other section and fine": "2 साल तक की जेल और जुर्माना, किसी दूसरी धारा की सज़ा से अलग",
  "Imprisonment for 3 years in addition to other punishment which he is liable to and fine": "3 साल तक की जेल और जुर्माना, बाकी सज़ा से अलग",
  "Death, or imprisonment for life, or rigorous imprisonment for 10 years and 50,000 rupees": "फांसी, या उम्रकैद, या 10 साल तक की सख्त जेल और ₹50,000 तक जुर्माना",
  "Death or with imprisonment for life and fine": "फांसी, या उम्रकैद और जुर्माना",
  "Imprisonment for not less than 3 years but which may extend to imprisonment for 10 years and fine of not less than 1 lakh rupees": "3 से 10 साल तक की जेल और कम से कम ₹1 लाख जुर्माना",
  "Imprisonment for not less than 20 years but which may extend to remainder of that person's natural life, and fine": "कम से कम 20 साल की जेल, जो पूरी बची ज़िंदगी तक हो सकती है, और जुर्माना",
  "Imprisonment for 1 year, or with fine of 10,000 rupees, or both": "1 साल तक की जेल, या ₹10,000 तक जुर्माना, या दोनों",
  "Simple imprisonment for 24 hours, or fine of 1,000 rupees, or both or with community service": "24 घंटे तक की सादी जेल, या ₹1,000 तक जुर्माना, या दोनों, या सामुदायिक सेवा",
  "Imprisonment of 1 year which may extend to 5 years, and with fine": "1 से 5 साल तक की जेल और जुर्माना",
  "Punishment for kidnapping or abduction": "वही सज़ा जो अपहरण की है",
  "Imprisonment for 7 years and fine, and forfeiture of certain property": "7 साल तक की जेल और जुर्माना, और कुछ संपत्ति ज़ब्त",
  "Imprisonment for 1 year or fine, or both, or if treating only, fine only": "1 साल तक की जेल, या जुर्माना, या दोनों। सिर्फ़ खिलाने-पिलाने की रिश्वत हो तो केवल जुर्माना",
  "Simple imprisonment for 2 years, or fine, or both and confiscation of property, if purchased": "2 साल तक की सादी जेल, या जुर्माना, या दोनों। संपत्ति खरीदी हो तो ज़ब्त",
  "Imprisonment for 7 years and 10,000 rupees": "7 साल तक की जेल और ₹10,000 तक जुर्माना",
  "Imprisonment for 3 years and 5,000 rupees": "3 साल तक की जेल और ₹5,000 तक जुर्माना",
  "Imprisonment for life, or rigorous imprisonment for 10 years and 50,000 rupees": "उम्रकैद, या 10 साल तक की सख्त जेल और ₹50,000 तक जुर्माना",
  "The same as for the offence": "वही सज़ा जो उस अपराध की है", "Same as for the offence committed": "वही सज़ा जो किए गए अपराध की है",
  "The same as for giving false evidence": "वही सज़ा जो झूठी गवाही देने की है",
  "Punishment of original sentence, or if part of the punishment has been undergone, the residue": "मूल सज़ा, या कुछ सज़ा काट ली हो तो बची हुई सज़ा",
  "Punishment for forgery of such document": "वही सज़ा जो ऐसे कागज़ की जालसाज़ी की है",
  "Same as if he had made or counterfeited such seal, plate or other instrument": "वही सज़ा जो ऐसी मुहर या प्लेट बनाने की है",
  "Imprisonment for 2 years, in addition to the punishment under section 351(1)": "2 साल तक की जेल, धारा 351(1) की सज़ा से अलग",
  "Imprisonment for 2 years, in addition to imprisonment under any other section": "2 साल तक की जेल, किसी दूसरी धारा की जेल से अलग",
  "On first conviction, with imprisonment for 2 years, and with fine of 5,000 rupees, and, in the event of second or subsequent conviction, with imprisonment for 5 years, and with fine of 10,000 rupees": "पहली बार: 2 साल तक की जेल और ₹5,000 तक जुर्माना। दोबारा: 5 साल तक की जेल और ₹10,000 तक जुर्माना",
  "On first conviction, with imprisonment for 3 years, and with fine of 2,000 rupees, and in the event of second or subsequent conviction, with imprisonment for 7 years, and with fine of 5,000 rupees": "पहली बार: 3 साल तक की जेल और ₹2,000 तक जुर्माना। दोबारा: 7 साल तक की जेल और ₹5,000 तक जुर्माना",
};

export function punishmentHi(s) {
  if (ONE[s]) return ONE[s] + "।";
  if (/^Imprisonment for one-fourth/.test(s)) return "उस अपराध की सबसे लंबी जेल के चौथाई हिस्से तक की जेल, या जुर्माना, या दोनों।";
  let t = (s || "").replace(/\bone month\b/g, "1 month").replace(/\bseven years\b/g, "7 years").replace(/ to be paid to the victim/, "");
  const victim = / to be paid to the victim/.test(s) ? " (पीड़ित को मिलेगा)" : "";
  for (const [r, f] of RULES) t = t.replace(r, f);
  return /[a-z]/i.test(t) ? null : t.replace(/\. /g, "। ").replace(/\s+/g, " ").replace(/हो सकती है (और|या)/g, "हो सकती है, $1").trim() + victim + "।";
}
export function courtHi(s) {
  if (/^The Court in which the offence is committed/.test(s)) return "जिस अदालत में अपराध हुआ, वरना कोई भी मजिस्ट्रेट";
  if (/^(The )?Court by which/.test(s)) return "वही अदालत, जो मूल अपराध का मुकदमा सुनती है";
  const m = { "Court of Session": "सेशन कोर्ट", "Any Magistrate": "कोई भी मजिस्ट्रेट", "Magistrate of the first class": "प्रथम श्रेणी मजिस्ट्रेट" };
  const out = s.split(". ").map(x => m[x]);
  return out.every(Boolean) ? [...new Set(out)].join(", ") : null;
}
