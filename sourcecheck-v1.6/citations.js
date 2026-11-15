function clean(value) { return (value == null ? "" : String(value)).replace(/\s+/g, " ").trim(); }

export function normalizeDoi(value) {
  let doi = clean(value)
    .replace(/^doi\s*:\s*/i, "")
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  doi = doi.replace(/[.,;:!?]+$/, "");
  while (doi.endsWith(")") && (doi.match(/\(/g) || []).length < (doi.match(/\)/g) || []).length) doi = doi.slice(0, -1);
  while (doi.endsWith("]") && (doi.match(/\[/g) || []).length < (doi.match(/\]/g) || []).length) doi = doi.slice(0, -1);
  return /^10\.\d{4,9}\/\S+$/i.test(doi) ? doi : "";
}
function doiUrl(value) { const doi = normalizeDoi(value); return doi ? `https://doi.org/${doi.split("/").map(encodeURIComponent).join("/")}` : ""; }
function validYear(work) {
  const candidates = [work.year, work.publication_year, work.publication_date?.slice?.(0, 4)];
  return candidates.map(clean).find(year => /^\d{4}$/.test(year)) || "";
}
function workYear(work) { return validYear(work) || "n.d."; }
function splitDisplayName(display) {
  const value = clean(display);
  if (!value) return { given: "", family: "", display: "" };
  if (value.includes(",")) {
    const [family, ...given] = value.split(",");
    return { given: clean(given.join(",")), family: clean(family), display: value };
  }
  const suffixes = new Set(["jr.", "jr", "sr.", "sr", "ii", "iii", "iv"]);
  const tokens = value.split(/\s+/);
  let end = tokens.length;
  if (end > 1 && suffixes.has(tokens[end - 1].toLowerCase())) end--;
  let start = end - 1;
  const particles = new Set(["de", "del", "da", "das", "do", "dos", "van", "von", "der", "den", "la", "le", "du", "des", "di", "della", "st.", "st", "bin", "ibn", "al"]);
  while (start > 0 && particles.has(tokens[start - 1].toLowerCase())) start--;
  const family = tokens.slice(start).join(" ");
  const given = tokens.slice(0, start).join(" ");
  return { given, family, display: value };
}
function normalizeAuthor(author) {
  const display = clean(author?.display || author?.display_name || [author?.given, author?.family].filter(Boolean).join(" "));
  let given = clean(author?.given || author?.givenName || author?.given_name);
  let family = clean(author?.family || author?.familyName || author?.family_name);
  if ((!given || !family) && display) {
    const parsed = splitDisplayName(display);
    given ||= parsed.given;
    family ||= parsed.family;
  }
  return { given, family, display: display || [given, family].filter(Boolean).join(" ") };
}
function authorsFromWork(work) {
  if (Array.isArray(work.authors)) return work.authors.map(normalizeAuthor).filter(a => a.display || a.family || a.given);
  return (work.authorships || []).map(a => normalizeAuthor({
    given: a.author?.given || "",
    family: a.author?.family || "",
    display: a.author?.display_name || a.raw_author_name || ""
  })).filter(a => a.display || a.family || a.given);
}
function editorsFromWork(work) {
  return (Array.isArray(work.editors) ? work.editors : []).map(normalizeAuthor).filter(a => a.display || a.family || a.given);
}
function initials(given = "") {
  return clean(given).split(/\s+/).filter(Boolean).map(part =>
    part.split("-").filter(Boolean).map(section => `${section[0]?.toUpperCase() || ""}.`).join("-")
  ).join(" ");
}
function apaName(author) {
  if (author.family) return `${author.family}${author.given ? `, ${initials(author.given)}` : ""}`;
  return author.display;
}
function fullName(author) {
  return clean(author.display || [author.given, author.family].filter(Boolean).join(" "));
}
function invertedName(author) {
  return author.family ? `${author.family}${author.given ? `, ${author.given}` : ""}` : fullName(author);
}
function ieeeName(author) {
  if (author.family) return `${initials(author.given)}${author.given ? " " : ""}${author.family}`;
  const parsed = splitDisplayName(author.display);
  return parsed.family ? `${initials(parsed.given)}${parsed.given ? " " : ""}${parsed.family}` : author.display;
}
function authorList(authors, style) {
  if (!authors.length) return "Unknown author";
  if (style === "apa") {
    const names = authors.map(apaName);
    if (names.length <= 20) {
      if (names.length === 1) return names[0];
      return `${names.slice(0, -1).join(", ")}, & ${names.at(-1)}`;
    }
    return `${names.slice(0, 19).join(", ")}, … ${names.at(-1)}`;
  }
  if (style === "mla") {
    if (authors.length === 1) return `${invertedName(authors[0])}`;
    if (authors.length === 2) return `${invertedName(authors[0])}, and ${fullName(authors[1])}`;
    return `${invertedName(authors[0])}, et al.`;
  }
  if (style === "chicago") {
    if (authors.length === 1) return invertedName(authors[0]);
    if (authors.length === 2) return `${invertedName(authors[0])} and ${fullName(authors[1])}`;
    if (authors.length <= 10) return `${invertedName(authors[0])}, ${authors.slice(1, -1).map(fullName).join(", ")}, and ${fullName(authors.at(-1))}`;
    return `${invertedName(authors[0])}, ${authors.slice(1, 6).map(fullName).join(", ")}, et al.`;
  }
  if (style === "ieee") {
    if (authors.length <= 6) {
      if (authors.length === 1) return ieeeName(authors[0]);
      return authors.length === 2 ? `${ieeeName(authors[0])} and ${ieeeName(authors[1])}` : `${authors.slice(0, -1).map(ieeeName).join(", ")}, and ${ieeeName(authors.at(-1))}`;
    }
    return `${ieeeName(authors[0])} et al.`;
  }
  return authors.map(fullName).join(", ");
}
function typeOf(work) {
  return clean(work.type_crossref || work.type).toLowerCase().replace(/_/g, "-");
}
function kindOf(work) {
  const type = typeOf(work);
  if (type.includes("book-chapter") || type === "bookchapter" || type === "chapter") return "chapter";
  if (type.includes("proceedings-article") || type.includes("conference-paper") || type === "paper-conference") return "conference";
  if (type === "book" || type === "monograph" || type === "reference-book") return "book";
  if (type === "dissertation" || type === "thesis") return "thesis";
  if (type === "report" || type === "report-series" || type === "techreport") return "report";
  if (type === "dataset") return "dataset";
  if (type === "posted-content" || type === "preprint" || type === "posted-content") return "preprint";
  if (type.includes("journal-article") || type === "article" || type === "journal article") return "article";
  return "other";
}
function pagesOf(work) { return clean(work.pages || work.page || work.article_number || ""); }
function venueOf(work) { return clean(work.venue || work.primary_location?.source?.display_name || work.host_venue?.display_name || work["container-title"] || ""); }
function publisherOf(work) { return clean(work.publisher || ""); }
function editorText(work) {
  const editors = editorsFromWork(work);
  if (!editors.length) return "";
  return `${editors.map(fullName).join(", ")} (${editors.length === 1 ? "Ed." : "Eds."})`;
}
function volumeIssue(work) {
  const volume = clean(work.volume), issue = clean(work.issue);
  if (volume && issue) return `${volume}(${issue})`;
  return volume || (issue ? `(${issue})` : "");
}
function styleDoi(work) { return doiUrl(work.doi || work.DOI); }

export function formatCitation(work, style = "apa") {
  const authors = authorsFromWork(work);
  const year = workYear(work);
  const title = clean(work.title || work.display_name || "Untitled");
  const venue = venueOf(work);
  const publisher = publisherOf(work);
  const volume = clean(work.volume);
  const issue = clean(work.issue);
  const pages = pagesOf(work);
  const doi = styleDoi(work);
  const kind = kindOf(work);
  const a = authorList(authors, style);

  if (style === "mla") {
    if (kind === "book") return `${a}. ${title}.${publisher ? ` ${publisher},` : ""} ${year}.${doi ? ` ${doi}.` : ""}`.replace(/\s+/g, " ").trim();
    const tail = [venue, volume && `vol. ${volume}`, issue && `no. ${issue}`, year, pages && `pp. ${pages}`, kind !== "article" ? publisher : ""].filter(Boolean).join(", ");
    return `${a}. “${title}.”${tail ? ` ${tail}.` : ""}${doi ? ` ${doi}.` : ""}`.replace(/\s+/g, " ").trim();
  }
  if (style === "chicago") {
    if (kind === "book") return `${a}. ${title}.${publisher ? ` ${publisher},` : ""} ${year}.${doi ? ` ${doi}.` : ""}`.replace(/\s+/g, " ").trim();
    const vi = [volume, issue && `no. ${issue}`].filter(Boolean).join(", ");
    return `${a}. “${title}.” ${venue}${vi ? ` ${vi}` : ""} (${year})${pages ? `: ${pages}` : ""}.${publisher && kind !== "article" ? ` ${publisher}.` : ""}${doi ? ` ${doi}.` : ""}`.replace(/\s+/g, " ").trim();
  }
  if (style === "ieee") {
    if (kind === "book") return `${a}, ${title}. ${publisher ? `${publisher}, ` : ""}${year}.${doi ? ` doi: ${normalizeDoi(work.doi || work.DOI)}.` : ""}`.replace(/\s+/g, " ").trim();
    const details = [venue, volume && `vol. ${volume}`, issue && `no. ${issue}`, pages && `pp. ${pages}`, year].filter(Boolean);
    return `${a}, “${title},” ${details.join(", ")}.${doi ? ` doi: ${normalizeDoi(work.doi || work.DOI)}.` : ""}`.replace(/\s+/g, " ").trim();
  }

  // APA-style draft formatting. The output preserves available source metadata; always verify it against the publisher record.
  if (kind === "book") return `${a} (${year}). ${title}.${publisher ? ` ${publisher}.` : ""}${doi ? ` ${doi}` : ""}`.replace(/\s+/g, " ").trim();
  if (kind === "chapter" || kind === "conference") {
    const editor = editorText(work);
    const container = venue ? `In ${editor ? `${editor}, ` : ""}${venue}` : "";
    const pageText = pages ? ` (pp. ${pages})` : "";
    const tail = [container ? `${container}${pageText}.` : "", publisher ? `${publisher}.` : ""].filter(Boolean).join(" ");
    return `${a} (${year}). ${title}.${tail ? ` ${tail}` : ""}${doi ? ` ${doi}` : ""}`.replace(/\s+/g, " ").trim();
  }
  if (kind === "thesis") return `${a} (${year}). ${title} [Thesis].${publisher ? ` ${publisher}.` : ""}${doi ? ` ${doi}` : ""}`.replace(/\s+/g, " ").trim();
  const vi = volumeIssue(work);
  const pageText = pages ? (work.article_number && pages === clean(work.article_number) ? `Article ${pages}` : pages) : "";
  const sourceInfo = [venue, vi, pageText].filter(Boolean).join(", ");
  const sourceSentence = sourceInfo ? ` ${sourceInfo}.` : "";
  const publisherSentence = publisher && kind !== "article" ? ` ${publisher}.` : "";
  return `${a} (${year}). ${title}.${sourceSentence}${publisherSentence}${doi ? ` ${doi}` : ""}`.replace(/\s+/g, " ").trim();
}

function bibEscape(value) {
  return clean(value)
    .replace(/\\/g, "\\textbackslashTOKEN")
    .replace(/([{}])/g, "\\$1")
    .replace(/([%$#&_])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/\\textbackslashTOKEN/g, "\\textbackslash{}");
}
function bibType(work) {
  const kind = kindOf(work);
  if (kind === "article") return "article";
  if (kind === "book") return "book";
  if (kind === "chapter") return "incollection";
  if (kind === "conference") return "inproceedings";
  if (kind === "thesis") return "phdthesis";
  if (kind === "report") return "techreport";
  return "misc";
}
function bibAuthor(author) {
  return author.family ? `${author.family}${author.given ? `, ${author.given}` : ""}` : fullName(author);
}
function safeWebUrl(value) {
  try {
    const url = new URL(clean(value));
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}

export function toBibtex(work) {
  const authors = authorsFromWork(work);
  const editors = editorsFromWork(work);
  const yearRaw = validYear(work);
  const title = clean(work.title || work.display_name || "Untitled");
  const venue = venueOf(work);
  const doi = normalizeDoi(work.doi || work.DOI);
  const kind = kindOf(work);
  const firstAuthor = authors[0];
  const nameBase = firstAuthor?.family || firstAuthor?.display || "source";
  const year = clean(yearRaw);
  const titleSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 12);
  const key = `${nameBase.replace(/[^a-z0-9]/gi, "") || "source"}${year || "nd"}${titleSlug}`;
  const fields = [];
  const add = (name, value, preEscaped = false) => {
    if (clean(value)) fields.push([name, preEscaped ? value : bibEscape(value)]);
  };
  if (authors.length) add("author", authors.map(bibAuthor).map(bibEscape).join(" and "), true);
  if (editors.length) add("editor", editors.map(bibAuthor).map(bibEscape).join(" and "), true);
  add("title", title);
  if (kind === "article") add("journal", venue);
  else if (kind === "chapter" || kind === "conference") add("booktitle", venue);
  else if (venue && kind !== "book") add("howpublished", venue);
  add("publisher", work.publisher);
  add("year", year);
  add("volume", work.volume);
  add("number", work.issue);
  add("pages", work.pages || work.page);
  add("edition", work.edition);
  add(kind === "thesis" ? "school" : "institution", work.institution);
  add("isbn", work.isbn);
  add("issn", work.issn);
  add("doi", doi);
  add("url", doi ? doiUrl(doi) : safeWebUrl(work.url));
  if (work.article_number) add("note", `Article number: ${work.article_number}`);
  if (!fields.length) add("title", title);
  return `@${bibType(work)}{${key},\n${fields.map(([name, value]) => `  ${name} = {${value}}`).join(",\n")}\n}`;
}

function risType(work) {
  const kind = kindOf(work);
  if (kind === "article") return "JOUR";
  if (kind === "book") return "BOOK";
  if (kind === "chapter") return "CHAP";
  if (kind === "conference") return "CPAPER";
  if (kind === "thesis") return "THES";
  if (kind === "report") return "RPRT";
  if (kind === "dataset") return "DATA";
  if (kind === "preprint") return "PREPRINT";
  return "GEN";
}
function risLine(lines, tag, value) { if (clean(value)) lines.push(`${tag}  - ${clean(value)}`); }

export function toRis(work) {
  const lines = [`TY  - ${risType(work)}`];
  const authors = authorsFromWork(work);
  const editors = editorsFromWork(work);
  for (const author of authors) risLine(lines, "AU", fullName(author));
  for (const editor of editors) risLine(lines, "ED", fullName(editor));
  risLine(lines, "TI", work.title || work.display_name || "Untitled");
  const venue = venueOf(work);
  if (kindOf(work) === "article") risLine(lines, "JO", venue);
  else risLine(lines, "T2", venue);
  risLine(lines, "PB", work.publisher);
  risLine(lines, "PY", validYear(work));
  risLine(lines, "DA", work.publication_date);
  risLine(lines, "VL", work.volume);
  risLine(lines, "IS", work.issue);
  let firstPage = clean(work.first_page);
  let lastPage = clean(work.last_page);
  if (!firstPage && (work.pages || work.page)) {
    const match = clean(work.pages || work.page).match(/^(.+?)[–-](.+)$/);
    if (match) { firstPage = match[1].trim(); lastPage ||= match[2].trim(); }
    else firstPage = clean(work.pages || work.page);
  }
  risLine(lines, "SP", firstPage);
  risLine(lines, "EP", lastPage);
  risLine(lines, "AN", work.article_number);
  risLine(lines, "SN", work.issn || work.isbn);
  risLine(lines, "DO", normalizeDoi(work.doi || work.DOI));
  risLine(lines, "UR", doiUrl(work.doi || work.DOI) || safeWebUrl(work.url));
  risLine(lines, "AB", work.abstract);
  risLine(lines, "N1", work.topic ? `Topic: ${work.topic}` : "");
  lines.push("ER  - ");
  return lines.join("\n");
}
