import { normalizeDoi, toBibtex, toRis } from "./citations.js";

const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
const fold = value => clean(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function authorDisplayName(author) {
  if (!author) return "";
  return clean(author.display || [author.given, author.family].filter(Boolean).join(" ") || author.name || "");
}

export function workFingerprint(work) {
  const doi = normalizeDoi(work?.doi || work?.DOI);
  if (doi) return `doi:${doi.toLowerCase()}`;
  const title = fold(work?.title || work?.display_name);
  if (!title || title === "untitled reference" || title === "untitled source") return `id:${clean(work?.id)}`;
  const year = clean(work?.year || work?.publication_year);
  const authors = Array.isArray(work?.authors)
    ? work.authors.map(authorDisplayName)
    : (work?.authorships || []).map(x => x.author?.display_name || x.raw_author_name || "");
  return `title:${title}|year:${year}|author:${fold(authors[0] || "")}`;
}

export function mergeReferences(existing = [], incoming = []) {
  const result = [...existing];
  const seen = new Map();
  result.forEach((item, i) => seen.set(workFingerprint(item), i));
  let added = 0;
  for (const raw of incoming) {
    const item = normalizeImportedReference(raw);
    const fingerprint = workFingerprint(item);
    if (seen.has(fingerprint)) {
      const index = seen.get(fingerprint);
      result[index] = { ...item, ...result[index], ...pickExistingMetadata(result[index]) };
      continue;
    }
    item.savedAt ||= Date.now();
    result.push(item);
    seen.set(fingerprint, result.length - 1);
    added++;
  }
  return { items: result, added, total: incoming.length };
}

function pickExistingMetadata(item) {
  return {
    ...(item.projectId ? { projectId: item.projectId } : {}),
    ...(Array.isArray(item.tags) ? { tags: item.tags } : {}),
    ...(item.note ? { note: item.note } : {}),
    ...(item.savedAt ? { savedAt: item.savedAt } : {})
  };
}

export function normalizeImportedReference(raw = {}) {
  const doi = normalizeDoi(raw.doi || raw.DOI);
  const title = clean(raw.title || raw.display_name || "Untitled reference");
  const id = clean(raw.id) || (doi ? `https://doi.org/${doi}` : `sourcecheck-import:${hashText(`${title}:${raw.year || raw.publication_year || ""}`)}`);
  const authors = Array.isArray(raw.authors) ? raw.authors.map(a => {
    if (typeof a === "string") return parsePerson(a);
    const display = clean(a.display || [a.given, a.family].filter(Boolean).join(" "));
    return { ...a, display };
  }) : (raw.author ? splitAuthors(raw.author) : undefined);
  return {
    ...raw,
    id,
    title,
    ...(doi ? { doi } : {}),
    ...(authors?.length ? { authors } : {}),
    year: clean(raw.year || raw.publication_year),
    venue: clean(raw.venue || raw.journal || raw.journaltitle || raw["container-title"] || raw.booktitle || raw.series || ""),
    publisher: clean(raw.publisher || raw.organization || raw.institution || raw.school || ""),
    volume: clean(raw.volume || ""),
    issue: clean(raw.issue || raw.number || ""),
    pages: clean(raw.pages || raw.page || ""),
    url: safeHttpUrl(raw.url || raw.URL || (doi ? `https://doi.org/${doi}` : "")),
    type: clean(raw.type || raw.type_crossref || "other"),
    imported: true,
    importedAt: Date.now(),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    note: clean(raw.note || ""),
    projectId: clean(raw.projectId || "")
  };
}

function hashText(value) {
  let h = 2166136261;
  for (const ch of String(value)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function safeHttpUrl(value) {
  try { const u = new URL(clean(value)); return ["https:", "http:"].includes(u.protocol) ? u.href : ""; }
  catch { return ""; }
}

function parsePerson(value) {
  const name = clean(value);
  if (name.includes(",")) {
    const [family, ...given] = name.split(",");
    return { family: clean(family), given: clean(given.join(",")), display: name };
  }
  const tokens = name.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return { given: "", family: name, display: name };
  const particles = new Set(["de", "del", "da", "das", "do", "dos", "van", "von", "der", "den", "la", "le", "du", "des", "di", "della", "st.", "st", "bin", "ibn", "al"]);
  const suffixes = new Set(["jr.", "jr", "sr.", "sr", "ii", "iii", "iv"]);
  let end = tokens.length;
  if (end > 1 && suffixes.has(tokens[end - 1].toLowerCase())) end--;
  let start = end - 1;
  while (start > 0 && particles.has(tokens[start - 1].toLowerCase())) start--;
  return { given: tokens.slice(0, start).join(" "), family: tokens.slice(start).join(" "), display: name };
}

function splitAuthors(value) {
  return clean(value).split(/\s+and\s+/i).map(parsePerson).filter(a => a.display);
}

function decodeLatex(value) {
  const combining = { "'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", '"': "\u0308", "=": "\u0304", ".": "\u0307", u: "\u0306", v: "\u030c", H: "\u030b", c: "\u0327", d: "\u0323", k: "\u0328", r: "\u030a" };
  const specials = { ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", o: "ø", O: "Ø", ss: "ß", l: "ł", L: "Ł", dh: "ð", DH: "Ð", th: "þ", TH: "Þ", ij: "ĳ", IJ: "Ĳ" };
  let out = String(value ?? "");
  out = out.replace(/\\(['`^~"=.uvHcdkro])\s*\{?([A-Za-z])\}?/g, (_, mark, letter) => (letter + combining[mark]).normalize("NFC"));
  out = out.replace(/\\([A-Za-z]{1,2})\s*\{?\}?/g, (whole, macro) => Object.hasOwn(specials, macro) ? specials[macro] : whole);
  out = out.replace(/\\i\b/g, "ı").replace(/\\j\b/g, "ȷ");
  return out
    .replace(/\\&/g, "&").replace(/\\%/g, "%").replace(/\\_/g, "_")
    .replace(/\\#/g, "#").replace(/\\\$/g, "$").replace(/\\textbackslash\{\}/g, "\\")
    .replace(/\\textasciitilde\{\}/g, "~").replace(/\\textasciicircum\{\}/g, "^")
    .replace(/\\([{}])/g, "$1").replace(/[{}]/g, "")
    .replace(/\\[a-zA-Z]+\b/g, "")
    .replace(/\s+/g, " ").trim();
}

function splitTopLevel(text, separator = ",") {
  const parts = [];
  let start = 0, braceDepth = 0, quote = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\") { escaped = true; continue; }
    if (ch === '"' && braceDepth === 0) quote = !quote;
    if (!quote && ch === "{") braceDepth++;
    else if (!quote && ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (!quote && braceDepth === 0 && ch === separator) { parts.push(text.slice(start, i)); start = i + 1; }
  }
  parts.push(text.slice(start));
  return parts;
}

function stripBibValue(value) {
  let v = clean(value);
  // Remove common BibTeX concatenation markers without trying to evaluate @string macros.
  v = splitTopLevel(v, "#").map(part => {
    const p = clean(part);
    if ((p.startsWith("{") && p.endsWith("}")) || (p.startsWith('"') && p.endsWith('"'))) return p.slice(1, -1);
    return p;
  }).join(" ");
  return decodeLatex(v.replace(/\s+/g, " "));
}

function parseBibEntryFields(body) {
  const firstComma = splitTopLevel(body, ",");
  const fieldsSource = body.slice(firstComma[0].length + 1);
  const fields = {};
  for (const chunk of splitTopLevel(fieldsSource, ",")) {
    const match = chunk.match(/^\s*([a-zA-Z][\w:-]*)\s*=\s*([\s\S]*)$/);
    if (match) fields[match[1].toLowerCase()] = stripBibValue(match[2]);
  }
  return fields;
}

export function parseBibTeX(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const records = [];
  const entryPattern = /@([a-zA-Z]+)\s*([\{(])/g;
  let match;
  while ((match = entryPattern.exec(source))) {
    const kind = match[1].toLowerCase();
    const open = match[2];
    const close = open === "{" ? "}" : ")";
    const start = entryPattern.lastIndex;
    let depth = 1, quote = false, escaped = false, end = -1;
    for (let i = start; i < source.length; i++) {
      const ch = source[i];
      if (escaped) { escaped = false; continue; }
      if (ch === "\\") { escaped = true; continue; }
      if (ch === '"' && open === "{") quote = !quote;
      if (!quote && ch === open) depth++;
      else if (!quote && ch === close) { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) break;
    entryPattern.lastIndex = end + 1;
    if (["comment", "preamble", "string"].includes(kind)) continue;
    const body = source.slice(start, end).trim();
    const fields = parseBibEntryFields(body);
    const typeMap = { article: "journal-article", book: "book", inbook: "chapter", incollection: "book-chapter", inproceedings: "proceedings-article", conference: "proceedings-article", phdthesis: "thesis", mastersthesis: "thesis", techreport: "report", report: "report", manual: "report", misc: "other", online: "webpage", unpublished: "manuscript", dataset: "dataset" };
    const item = {
      title: fields.title || "Untitled reference",
      authors: fields.author ? splitAuthors(fields.author) : [],
      year: fields.year || "",
      venue: fields.journal || fields.journaltitle || fields.booktitle || fields.series || "",
      publisher: fields.publisher || fields.organization || fields.institution || fields.school || "",
      volume: fields.volume || "", issue: fields.number || fields.issue || "", pages: fields.pages || fields.page || "",
      doi: normalizeDoi(fields.doi || ""), url: safeHttpUrl(fields.url || ""),
      isbn: fields.isbn || "", issn: fields.issn || "", edition: fields.edition || "",
      institution: fields.institution || fields.school || "", editors: fields.editor ? splitAuthors(fields.editor) : [],
      type: typeMap[kind] || kind, abstract: fields.abstract || "", note: fields.note || "", bibtexKey: body.split(",", 1)[0].trim()
    };
    records.push(normalizeImportedReference(item));
  }
  return records;
}

const RIS_TYPE_MAP = { JOUR: "journal-article", JFULL: "journal", BOOK: "book", CHAP: "book-chapter", CPAPER: "proceedings-article", CONF: "conference", THES: "thesis", RPRT: "report", DATA: "dataset", ELEC: "webpage", WEB: "webpage", PREPRINT: "preprint", GEN: "other", MGZN: "magazine-article", NEWS: "newspaper-article" };

export function parseRIS(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const groups = [];
  let current = {};
  let lastTag = "";
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9]{2})\s{2}-\s?(.*)$/);
    if (!match) {
      if (/^\s+\S/.test(line) && lastTag && current[lastTag]?.length) current[lastTag][current[lastTag].length - 1] += ` ${line.trim()}`;
      continue;
    }
    const [, tag, value] = match;
    if (tag === "TY" && Object.keys(current).length) { groups.push(current); current = {}; }
    if (tag === "ER") { groups.push(current); current = {}; lastTag = ""; continue; }
    (current[tag] ||= []).push(value.trim());
    lastTag = tag;
  }
  if (Object.keys(current).length) groups.push(current);
  return groups.filter(g => g.TI?.length || g.T1?.length).map(g => {
    const title = g.TI?.[0] || g.T1?.[0] || "Untitled reference";
    const authorLines = [...(g.AU || []), ...(g.A1 || [])];
    const authors = authorLines.map(parsePerson);
    const doi = normalizeDoi(g.DO?.[0] || g.M3?.[0] || "");
    const item = {
      title, authors, year: (g.PY?.[0] || g.Y1?.[0] || "").slice(0, 4),
      venue: g.JO?.[0] || g.JF?.[0] || g.T2?.[0] || g.TA?.[0] || "",
      publisher: g.PB?.[0] || g.CY?.[0] || "", volume: g.VL?.[0] || "", issue: g.IS?.[0] || "",
      pages: g.SP?.[0] ? `${g.SP[0]}${g.EP?.[0] ? `-${g.EP[0]}` : ""}` : "",
      doi, url: safeHttpUrl(g.UR?.[0] || (doi ? `https://doi.org/${doi}` : "")),
      isbn: g.SN?.find(x => /isbn/i.test(x)) || "", issn: g.SN?.find(x => /issn/i.test(x)) || "",
      abstract: g.AB?.join(" ") || "", note: g.N1?.join(" ") || "", editors: (g.ED || []).map(parsePerson),
      type: RIS_TYPE_MAP[g.TY?.[0]?.toUpperCase() || "GEN"] || "other"
    };
    return normalizeImportedReference(item);
  });
}

export function exportBibTeXLibrary(items) {
  return items.map(toBibtex).join("\n\n");
}
export function exportRISLibrary(items) {
  return items.map(toRis).join("\n\n");
}
export function exportLibraryJSON(items, projects = [], evidence = []) {
  return JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), sources: items, projects, evidence }, null, 2);
}
export function exportLibraryCSV(items, projectMap = new Map()) {
  const rows = [["Title", "Authors", "Year", "Venue", "DOI", "URL", "Project", "Tags", "Notes"]];
  for (const w of items) {
    const authors = Array.isArray(w.authors) ? w.authors.map(authorDisplayName).join("; ") : (w.authorships || []).map(a => a.author?.display_name).filter(Boolean).join("; ");
    rows.push([w.title, authors, w.year || w.publication_year, w.venue, w.doi, w.url, projectMap.get(w.projectId) || "", (w.tags || []).join("; "), w.note || ""]);
  }
  const cell = value => { let v = String(value ?? ""); if (/^[\t\r\n ]*[=+\-@]/.test(v)) v = `'${v}`; return `"${v.replaceAll('"', '""')}"`; };
  return `\uFEFF${rows.map(row => row.map(cell).join(",")).join("\r\n")}`;
}

export function normalizeTags(textOrArray) {
  const raw = Array.isArray(textOrArray) ? textOrArray : String(textOrArray ?? "").split(/[;,\n]/);
  const seen = new Set();
  return raw.map(x => clean(x).replace(/^#/, "")).filter(Boolean).filter(x => {
    const key = x.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0, 40);
}
