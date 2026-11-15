import { formatCitation, normalizeDoi } from "./citations.js";

const STYLE_FILES = {
  apa: "styles/apa.csl",
  mla: "styles/mla.csl",
  chicago: "styles/chicago-author-date.csl",
  ieee: "styles/ieee.csl"
};
const styleXmlCache = new Map();
const outputCache = new Map();
const itemCache = new Map();
const STYLE_URLS = {
  apa: "https://apastyle.apa.org/style-grammar-guidelines/references/examples",
  mla: "https://style.mla.org/",
  chicago: "https://www.chicagomanualofstyle.org/tools_citationguide.html",
  ieee: "https://journals.ieeeauthorcenter.ieee.org/your-role-in-article-production/ieee-editorial-style-manual/"
};

export function hasCslRuntime() {
  return typeof globalThis.CSL?.Engine === "function";
}

function extensionUrl(path) {
  try {
    if (globalThis.chrome?.runtime?.getURL) return chrome.runtime.getURL(path);
  } catch { /* use relative URL in browser tests */ }
  return new URL(path, import.meta.url).href;
}

async function loadText(path) {
  const res = await fetch(extensionUrl(path));
  if (!res.ok) throw new Error(`Could not load local CSL resource: ${path}`);
  return res.text();
}

function toCslType(work) {
  const type = String(work.type_crossref || work.type || "").toLowerCase().replaceAll("_", "-");
  if (type.includes("book-chapter") || type === "chapter" || type === "bookchapter") return "chapter";
  if (type.includes("proceedings") || type.includes("conference")) return "paper-conference";
  if (type === "book" || type === "monograph" || type === "reference-book") return "book";
  if (type.includes("thesis") || type === "dissertation") return "thesis";
  if (type.includes("report")) return "report";
  if (type === "dataset") return "dataset";
  if (type === "webpage" || type === "website") return "webpage";
  if (type === "preprint" || type === "posted-content") return "article";
  return "article-journal";
}

function person(person) {
  const given = String(person?.given || person?.given_name || person?.givenName || "").trim();
  const family = String(person?.family || person?.family_name || person?.familyName || "").trim();
  if (given || family) return { ...(family ? { family } : {}), ...(given ? { given } : {}) };
  const display = String(person?.display || person?.display_name || "").trim();
  if (!display) return null;
  if (display.includes(",")) {
    const [familyPart, ...givenParts] = display.split(",");
    return { family: familyPart.trim(), given: givenParts.join(",").trim() };
  }
  const words = display.split(/\s+/);
  return words.length > 1 ? { given: words.slice(0, -1).join(" "), family: words.at(-1) } : { literal: display };
}

function toCslItem(work, id) {
  const year = String(work.year || work.publication_year || work.publication_date?.slice?.(0, 4) || "");
  const authors = Array.isArray(work.authors)
    ? work.authors.map(person).filter(Boolean)
    : (work.authorships || []).map(a => person({ display: a.author?.display_name || a.raw_author_name })).filter(Boolean);
  const editors = (work.editors || []).map(person).filter(Boolean);
  const item = {
    id,
    type: toCslType(work),
    title: String(work.title || work.display_name || "Untitled"),
    ...(authors.length ? { author: authors } : {}),
    ...(editors.length ? { editor: editors } : {}),
    ...(year ? { issued: { "date-parts": [[Number(year)]] } } : {}),
    ...(work.venue || work.primary_location?.source?.display_name || work.host_venue?.display_name || work["container-title"] ? { "container-title": String(work.venue || work.primary_location?.source?.display_name || work.host_venue?.display_name || work["container-title"]) } : {}),
    ...(work.publisher ? { publisher: String(work.publisher) } : {}),
    ...(work.volume ? { volume: String(work.volume) } : {}),
    ...(work.issue || work.number ? { issue: String(work.issue || work.number) } : {}),
    ...(work.pages || work.page || work.article_number ? { page: String(work.pages || work.page || work.article_number) } : {}),
    ...(normalizeDoi(work.DOI || work.doi) ? { DOI: normalizeDoi(work.DOI || work.doi) } : {}),
    ...(work.url ? { URL: String(work.url) } : {}),
    ...(work.ISBN || work.isbn ? { ISBN: String(work.ISBN || work.isbn) } : {}),
    ...(work.ISSN || work.issn ? { ISSN: String(work.ISSN || work.issn) } : {}),
    ...(work.abstract ? { abstract: String(work.abstract) } : {}),
    ...(work.edition ? { edition: String(work.edition) } : {}),
    ...(work.institution || work.school ? { publisher: String(work.institution || work.school) } : {})
  };
  return item;
}

function cleanOutput(html) {
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  }
  return String(html).replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

async function renderWithCsl(work, styleKey) {
  if (!hasCslRuntime()) return null;
  const stylePath = STYLE_FILES[styleKey] || STYLE_FILES.apa;
  if (!styleXmlCache.has(stylePath)) {
    styleXmlCache.set(stylePath, loadText(stylePath));
  }
  const styleXml = await styleXmlCache.get(stylePath);
  const localeXml = await loadText("styles/locales-en-US.xml");
  const id = `sourcecheck-${String(work.doi || work.id || work.title || work.display_name || crypto.randomUUID())}`;
  const item = toCslItem(work, id);
  itemCache.set(id, item);
  const sys = {
    retrieveLocale: lang => (String(lang || "en-US").toLowerCase().startsWith("en") ? localeXml : localeXml),
    retrieveItem: requestedId => itemCache.get(requestedId),
    variableWrapper: (params, prePunct, str) => str,
    debug: message => console.warn("citeproc-js:", message),
    getAbbreviation: () => undefined
  };
  const engine = new globalThis.CSL.Engine(sys, styleXml, "en-US");
  engine.updateItems([id]);
  const result = engine.makeBibliography();
  if (!result || !Array.isArray(result[1]) || !result[1].length) return null;
  return String(result[1][0]).trim();
}

function citationCacheKey(work, style) {
  const authors = Array.isArray(work.authors) ? work.authors.map(p => p.display || p.family || p.name || "").join(";") : (work.authorships || []).map(a => a.author?.display_name || "").join(";");
  return `${style}:${String(work.doi || work.DOI || work.id || work.title || work.display_name || "item")}:${String(work.year || work.publication_year || "")}:${authors}`;
}

function safeCslMarkup(html) {
  if (typeof DOMParser === "undefined") return cleanOutput(html).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const doc = new DOMParser().parseFromString(String(html), "text/html");
  const allow = new Set(["I", "EM", "B", "STRONG", "SPAN", "DIV", "P", "A"]);
  const escapeText = text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const walk = node => {
    if (node.nodeType === 3) return escapeText(node.nodeValue || "");
    if (node.nodeType !== 1) return "";
    const children = [...node.childNodes].map(walk).join("");
    if (!allow.has(node.tagName)) return children;
    const tag = node.tagName.toLowerCase();
    if (tag === "a") {
      const href = node.getAttribute("href") || "";
      try { const u = new URL(href); if (["http:", "https:"].includes(u.protocol)) return `<a href="${escapeText(u.href)}" target="_blank" rel="noopener noreferrer">${children}</a>`; } catch { /* render the label only */ }
      return children;
    }
    return `<${tag}>${children}</${tag}>`;
  };
  return [...doc.body.childNodes].map(walk).join("");
}

export async function formatCitationPresentation(work, styleKey = "apa") {
  const style = STYLE_FILES[styleKey] ? styleKey : "apa";
  const key = citationCacheKey(work, style);
  let raw = outputCache.get(key);
  if (raw === undefined) {
    try {
      raw = await renderWithCsl(work, style);
      if (raw) outputCache.set(key, raw);
    } catch (error) {
      console.warn("CSL rendering failed; using draft citation formatter.", error);
      raw = null;
    }
  }
  if (raw) return { text: cleanOutput(raw), html: safeCslMarkup(raw), csl: true };
  const text = formatCitation(work, style);
  return { text, html: text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"), csl: false };
}

export async function formatCitationSmart(work, styleKey = "apa") {
  return (await formatCitationPresentation(work, styleKey)).text;
}

export function styleReference(styleKey) {
  return STYLE_URLS[styleKey] || STYLE_URLS.apa;
}

export function clearCitationEngineCache() {
  styleXmlCache.clear();
  outputCache.clear();
  itemCache.clear();
}
