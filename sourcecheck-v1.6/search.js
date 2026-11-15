const CACHE_TTL = 30 * 60 * 1000;
const MAX_CACHE = 20;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 2;

function text(v) { return v == null ? "" : String(v); }
export function sanitizeQuery(raw) {
  const input = text(raw).trim();
  const doi = normalizeDoi(input) || detectDoi(input);
  if (doi) return doi;
  return input.replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
}

export function normalizeDoi(value) {
  let doi = text(value).trim()
    .replace(/^\s*doi\s*:\s*/i, "")
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .trim();
  doi = doi.replace(/[.,;:!?]+$/, "");
  while (doi.endsWith(")") && (doi.match(/\(/g) || []).length < (doi.match(/\)/g) || []).length) doi = doi.slice(0, -1);
  while (doi.endsWith("]") && (doi.match(/\[/g) || []).length < (doi.match(/\]/g) || []).length) doi = doi.slice(0, -1);
  return /^10\.\d{4,9}\/\S+$/i.test(doi) ? doi : "";
}
function detectDoi(query) {
  const match = text(query).match(/10\.\d{4,9}\/[^\s"'<>]+/i);
  return match ? normalizeDoi(match[0]) : "";
}
function doiUrl(doi) {
  const normalized = normalizeDoi(doi);
  return normalized ? `https://doi.org/${normalized}` : "";
}

function stripHtml(value) {
  return text(value)
    .replace(/<\s*br\s*\/?\s*>/gi, " ")
    .replace(/<\/(?:p|div|li)\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ").trim();
}

function reconstructAbstract(index) {
  if (!index || typeof index !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (Number.isInteger(position) && position >= 0 && position < 10000) words[position] = word;
    }
  }
  return words.filter(word => typeof word === "string").join(" ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

async function cacheGet(key) {
  const { sourcecheckCache = {} } = await chrome.storage.local.get("sourcecheckCache");
  const entry = sourcecheckCache[key];
  if (!entry || Date.now() - entry.time > CACHE_TTL) return null;
  return entry.value ?? null;
}
async function cacheSet(key, value) {
  const { sourcecheckCache = {} } = await chrome.storage.local.get("sourcecheckCache");
  sourcecheckCache[key] = { time: Date.now(), value };
  const entries = Object.entries(sourcecheckCache)
    .filter(([, entry]) => entry && Number.isFinite(entry.time))
    .sort((a, b) => b[1].time - a[1].time)
    .slice(0, MAX_CACHE);
  await chrome.storage.local.set({ sourcecheckCache: Object.fromEntries(entries) });
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function requestJson(url, provider) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) {
        const error = new Error(`${provider} request failed (${response.status}${response.statusText ? ` ${response.statusText}` : ""}).`);
        error.status = response.status;
        if (attempt < MAX_ATTEMPTS && (response.status === 408 || response.status === 429 || response.status >= 500)) {
          lastError = error;
          await sleep(250 * attempt);
          continue;
        }
        throw error;
      }
      return await response.json();
    } catch (error) {
      const timedOut = error?.name === "AbortError";
      lastError = timedOut ? new Error(`${provider} request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds.`) : error;
      const retryable = timedOut || error?.name === "TypeError";
      if (attempt < MAX_ATTEMPTS && retryable) {
        await sleep(250 * attempt);
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timeoutId);
    }
  }
  throw lastError || new Error(`${provider} request failed.`);
}

function pageRange(first, last) {
  const start = text(first).trim();
  const end = text(last).trim();
  if (start && end && start !== end) return `${start}–${end}`;
  return start || end;
}
function crossrefYear(w) {
  return w.published?.["date-parts"]?.[0]?.[0]
    || w["published-print"]?.["date-parts"]?.[0]?.[0]
    || w["published-online"]?.["date-parts"]?.[0]?.[0]
    || w.issued?.["date-parts"]?.[0]?.[0]
    || w.created?.["date-parts"]?.[0]?.[0]
    || "n.d.";
}
function fromOpenAlex(w) {
  const source = w.primary_location?.source || {};
  const biblio = w.biblio || {};
  const doi = normalizeDoi(w.doi);
  return {
    provider: "OpenAlex",
    providerUrl: w.id || "",
    metadataRetrievedAt: Date.now(),
    id: w.id || doiUrl(doi) || `${w.display_name || w.title || "unknown"}-${w.publication_year || "nd"}`,
    title: w.display_name || w.title || "Untitled",
    authors: (w.authorships || []).map(a => ({
      display: a.author?.display_name || a.raw_author_name || "",
      orcid: a.author?.orcid || ""
    })).filter(a => a.display),
    authorships: w.authorships || [],
    year: w.publication_year || (w.publication_date ? w.publication_date.slice(0, 4) : "n.d."),
    publication_date: w.publication_date || "",
    venue: source.display_name || "",
    publisher: source.host_organization_name || "",
    volume: biblio.volume || "",
    issue: biblio.issue || "",
    pages: pageRange(biblio.first_page, biblio.last_page),
    first_page: biblio.first_page || "",
    last_page: biblio.last_page || "",
    article_number: biblio.article_number || "",
    issn: source.issn_l || (source.issn || []).join(", "),
    doi,
    cited_by_count: Number(w.cited_by_count || 0),
    open_access: w.open_access || {},
    is_retracted: Boolean(w.is_retracted),
    type: w.type || "",
    type_crossref: w.type_crossref || "",
    url: source.landing_page_url || doiUrl(doi) || w.id || "",
    topic: w.primary_topic?.display_name || "",
    abstract: reconstructAbstract(w.abstract_inverted_index)
  };
}
function fromCrossref(w) {
  const authors = (w.author || []).map(a => ({
    given: a.given || "",
    family: a.family || "",
    display: [a.given, a.family].filter(Boolean).join(" "),
    orcid: a.ORCID || ""
  }));
  const editors = (w.editor || []).map(a => ({
    given: a.given || "", family: a.family || "",
    display: [a.given, a.family].filter(Boolean).join(" ")
  }));
  const doi = normalizeDoi(w.DOI);
  const retracted = (w["update-to"] || []).some(u => String(u.type || "").toLowerCase().includes("retraction"));
  const page = w.page || "";
  const pages = pageRange(w["first-page"], w["last-page"]) || page;
  const isbn = Array.isArray(w.ISBN) ? w.ISBN.join(", ") : text(w.ISBN);
  const issn = Array.isArray(w.ISSN) ? w.ISSN.join(", ") : text(w.ISSN);
  const abstract = stripHtml(w.abstract || "");
  return {
    provider: "Crossref",
    providerUrl: doi ? `https://search.crossref.org/works/${encodeURIComponent(doi)}` : "https://search.crossref.org/",
    metadataRetrievedAt: Date.now(),
    id: w.URL || doiUrl(doi) || `${w.title?.[0] || "unknown"}-${crossrefYear(w)}`,
    title: w.title?.[0] || "Untitled",
    authors,
    editors,
    year: crossrefYear(w),
    publication_date: w.published?.["date-parts"]?.[0]?.join("-") || "",
    venue: w["container-title"]?.[0] || "",
    publisher: w.publisher || "",
    volume: w.volume || "",
    issue: w.issue || "",
    pages,
    first_page: w["first-page"] || (page.includes("-") ? page.split(/[-–]/)[0].trim() : page),
    last_page: w["last-page"] || (page.includes("-") || page.includes("–") ? page.split(/[-–]/).slice(1).join("-").trim() : ""),
    article_number: w["article-number"] || "",
    isbn,
    issn,
    edition: w.edition_number || "",
    institution: w.institution?.[0]?.name || "",
    archive: w.archive || "",
    doi,
    cited_by_count: Number(w["is-referenced-by-count"] || 0),
    open_access: {},
    is_retracted: retracted,
    type: w.type || "",
    type_crossref: w.type || "",
    url: w.URL || doiUrl(doi),
    abstract
  };
}
function dedupeWorks(items) {
  const seen = new Set();
  return items.filter(item => {
    const doi = normalizeDoi(item.doi);
    const key = doi ? `doi:${doi.toLowerCase()}` : `title:${text(item.title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}|${item.year || ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function openAlexSearch(query, opts) {
  const doi = detectDoi(query);
  const p = new URLSearchParams();
  const filters = [];
  if (doi) filters.push(`doi:${doiUrl(doi)}`);
  else p.set("search", query);
  if (opts.fromYear) filters.push(`from_publication_date:${opts.fromYear}-01-01`);
  if (opts.oaOnly) filters.push("open_access.is_oa:true");
  if (opts.articlesOnly) filters.push("type:article");
  if (filters.length) p.set("filter", filters.join(","));
  if (!doi && opts.sort === "citations") p.set("sort", "cited_by_count:desc");
  if (!doi && opts.sort === "newest") p.set("sort", "publication_date:desc");
  p.set("per_page", String(opts.rows || 10));
  p.set("select", "id,doi,display_name,authorships,publication_year,publication_date,primary_location,biblio,cited_by_count,open_access,is_retracted,type,type_crossref,primary_topic,abstract_inverted_index");
  const data = await requestJson(`https://api.openalex.org/works?${p}`, "OpenAlex");
  return dedupeWorks((data.results || []).map(fromOpenAlex));
}

async function crossrefSearch(query, opts) {
  if (opts.oaOnly) throw new Error("Crossref cannot reliably apply the open-access-only filter. Try again when OpenAlex is available or turn off that filter.");
  const doi = detectDoi(query);
  let url;
  if (doi) url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
  else {
    const p = new URLSearchParams({ "query.bibliographic": query, rows: String(opts.rows || 10) });
    const filters = [];
    if (opts.fromYear) filters.push(`from-pub-date:${opts.fromYear}-01-01`);
    if (opts.articlesOnly) filters.push("type:journal-article");
    if (filters.length) p.set("filter", filters.join(","));
    url = `https://api.crossref.org/works?${p}`;
  }
  const data = await requestJson(url, "Crossref");
  const message = data.message || {};
  let rows = (doi ? (message.DOI ? [message] : []) : (message.items || [])).map(fromCrossref);
  if (doi && opts.fromYear) rows = rows.filter(item => /^\d{4}$/.test(String(item.year)) && Number(item.year) >= Number(opts.fromYear));
  if (doi && opts.articlesOnly) rows = rows.filter(item => String(item.type_crossref || item.type).toLowerCase() === "journal-article");
  if (opts.sort === "citations") rows.sort((a, b) => b.cited_by_count - a.cited_by_count);
  if (opts.sort === "newest") rows.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  return dedupeWorks(rows);
}

function cacheEnvelope(items, provider, extras = {}) {
  return { items, provider, ...extras };
}

export async function searchSources(raw, opts = {}) {
  const query = sanitizeQuery(raw);
  if (query.length < 4) throw new Error("Enter a DOI, a claim, or several research keywords.");
  const normalizedOptions = {
    fromYear: text(opts.fromYear).trim(),
    oaOnly: Boolean(opts.oaOnly),
    articlesOnly: Boolean(opts.articlesOnly),
    sort: opts.sort || "relevance",
    rows: Math.min(20, Math.max(1, Number(opts.rows) || 10))
  };
  if (normalizedOptions.fromYear && (!/^\d{4}$/.test(normalizedOptions.fromYear) || Number(normalizedOptions.fromYear) < 1800 || Number(normalizedOptions.fromYear) > 2100)) {
    throw new Error("Enter a valid starting year between 1800 and 2100.");
  }
  const key = JSON.stringify([query.toLowerCase(), normalizedOptions.fromYear, normalizedOptions.oaOnly, normalizedOptions.articlesOnly, normalizedOptions.sort, normalizedOptions.rows]);
  const cached = await cacheGet(key);
  if (cached) {
    // Backward-compatible with the v1 cache format, which stored only the result array.
    if (Array.isArray(cached)) return { items: cached, provider: cached[0]?.provider || "OpenAlex", cached: true };
    return { ...cached, cached: true };
  }

  try {
    const items = await openAlexSearch(query, normalizedOptions);
    if (items.length || normalizedOptions.oaOnly) {
      const result = cacheEnvelope(items, "OpenAlex");
      await cacheSet(key, result);
      return { ...result, cached: false };
    }
    // An empty successful response is not enough: try Crossref unless OA status is required.
    try {
      const fallbackItems = await crossrefSearch(query, normalizedOptions);
      const result = cacheEnvelope(fallbackItems, fallbackItems.length ? "Crossref fallback (OpenAlex returned no results)" : "OpenAlex + Crossref (no matches)", {
        fallbackReason: "OpenAlex returned no results."
      });
      await cacheSet(key, result);
      return { ...result, cached: false };
    } catch (crossrefError) {
      const result = cacheEnvelope([], "OpenAlex (no matches)", {
        fallbackReason: `OpenAlex returned no results; Crossref fallback failed: ${crossrefError.message}`
      });
      await cacheSet(key, result);
      return { ...result, cached: false };
    }
  } catch (openAlexError) {
    if (normalizedOptions.oaOnly) {
      throw new Error(`OpenAlex could not verify open-access status: ${openAlexError.message}`);
    }
    try {
      const items = await crossrefSearch(query, normalizedOptions);
      const result = cacheEnvelope(items, "Crossref fallback (OpenAlex unavailable)", { fallbackReason: openAlexError.message });
      await cacheSet(key, result);
      return { ...result, cached: false };
    } catch (crossrefError) {
      throw new Error(`Source search failed. OpenAlex: ${openAlexError.message} Crossref: ${crossrefError.message}`);
    }
  }
}
