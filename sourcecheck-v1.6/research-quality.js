const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const normalizedTitle = value => text(value).toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function assessMetadata(work = {}) {
  const authors = Array.isArray(work.authors) ? work.authors.length : Array.isArray(work.authorships) ? work.authorships.length : 0;
  const checks = [
    { key: 'title', label: 'Title', present: Boolean(text(work.title || work.display_name)) },
    { key: 'authors', label: 'Author details', present: authors > 0 },
    { key: 'year', label: 'Publication year', present: Boolean(text(work.year || work.publication_year || work.publication_date).match(/\d{4}/)) },
    { key: 'venue', label: 'Journal / publisher', present: Boolean(text(work.venue || work['container-title'] || work.publisher || work.host_venue?.display_name)) },
    { key: 'doi', label: 'DOI', present: Boolean(text(work.doi || work.DOI).match(/10\.\d{4,9}\//i)) },
    { key: 'url', label: 'Source link', present: Boolean(text(work.url || work.providerUrl || work.open_access?.oa_url).match(/^https?:\/\//i)) }
  ];
  const missing = checks.filter(item => !item.present).map(item => item.label);
  const score = checks.length - missing.length;
  const percent = Math.round(score / checks.length * 100);
  const level = percent >= 83 ? 'strong' : percent >= 67 ? 'partial' : 'limited';
  const checkedAt = Number(work.metadataRetrievedAt || work.retrievedAt || 0);
  return { checks, missing, score, total: checks.length, percent, level, checkedAt, provider: text(work.provider || work.metadataProvider || 'Unknown provider'), retracted: Boolean(work.is_retracted) };
}

export function compareCrossrefMetadata(work = {}, crossref = {}) {
  const sourceTitle = normalizedTitle(work.title || work.display_name);
  const crossTitle = normalizedTitle(Array.isArray(crossref.title) ? crossref.title[0] : crossref.title);
  const sourceDoi = text(work.doi || work.DOI).toLowerCase().replace(/^https?:\/\/doi\.org\//, '').replace(/^doi:\s*/i, '');
  const crossDoi = text(crossref.DOI).toLowerCase();
  const sourceYear = text(work.year || work.publication_year).match(/\d{4}/)?.[0] || '';
  const crossYear = text(crossref.published?.['date-parts']?.[0]?.[0] || crossref['published-print']?.['date-parts']?.[0]?.[0] || crossref['published-online']?.['date-parts']?.[0]?.[0] || crossref.issued?.['date-parts']?.[0]?.[0]);
  const titleExact = Boolean(sourceTitle && crossTitle && sourceTitle === crossTitle);
  const titleOverlap = sourceTitle && crossTitle ? (() => {
    const a = new Set(sourceTitle.split(' ')); const b = new Set(crossTitle.split(' '));
    const intersection = [...a].filter(x => b.has(x)).length;
    return intersection / Math.max(1, new Set([...a, ...b]).size);
  })() : 0;
  const doiMatches = Boolean(sourceDoi && crossDoi && sourceDoi === crossDoi);
  const yearMatches = !sourceYear || !crossYear || sourceYear === crossYear;
  const issues = [];
  if (!doiMatches) issues.push('DOI differs from Crossref metadata');
  if (!titleExact && titleOverlap < 0.8) issues.push('Title differs from Crossref metadata');
  if (!yearMatches) issues.push(`Year differs (SourceCheck: ${sourceYear}; Crossref: ${crossYear})`);
  return { matches: doiMatches && (titleExact || titleOverlap >= 0.8) && yearMatches, doiMatches, titleExact, titleOverlap: Number(titleOverlap.toFixed(2)), yearMatches, sourceYear, crossYear, crossrefTitle: Array.isArray(crossref.title) ? crossref.title[0] || '' : text(crossref.title), issues };
}

export function citationQaSummary(items = []) {
  const audits = items.map(assessMetadata);
  return {
    total: items.length,
    strong: audits.filter(x => x.level === 'strong').length,
    partial: audits.filter(x => x.level === 'partial').length,
    limited: audits.filter(x => x.level === 'limited').length,
    needsAttention: audits.filter(x => x.missing.length > 0 || x.retracted).length,
    audits
  };
}
