import assert from 'node:assert/strict';
import { searchSources, sanitizeQuery, normalizeDoi } from '../search.js';

const storage = {};
globalThis.chrome = {
  storage: { local: {
    async get(key) {
      if (Array.isArray(key)) return Object.fromEntries(key.map(k => [k, storage[k]]).filter(([, v]) => v !== undefined));
      if (typeof key === 'string') return { [key]: storage[key] };
      return { ...storage };
    },
    async set(values) { Object.assign(storage, values); }
  } }
};

function response(data, status = 200, statusText = 'OK') {
  return { ok: status >= 200 && status < 300, status, statusText, async json() { return data; } };
}
const originalFetch = globalThis.fetch;
try {
  assert.equal(sanitizeQuery('  a   research   topic  '), 'a research topic');
  assert.equal(normalizeDoi('https://doi.org/10.1234/test.'), '10.1234/test');
  assert.equal(normalizeDoi('not a doi'), '');

  let crossrefCalls = 0;
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes('api.openalex.org')) return response({ results: [] });
    if (value.includes('api.crossref.org')) {
      crossrefCalls++;
      return response({ message: { items: [{ DOI: '10.1234/fallback', title: ['A fallback article'], type: 'journal-article', author: [{ given: 'Alex', family: 'Reader' }], issued: { 'date-parts': [[2024]] } }] } });
    }
    throw new Error(`Unexpected URL ${value}`);
  };
  const fallback = await searchSources('unique zero results topic', { rows: 5 });
  assert.equal(fallback.items.length, 1);
  assert.match(fallback.provider, /Crossref fallback/);
  assert.equal(fallback.items[0].title, 'A fallback article');
  assert.equal(crossrefCalls, 1);

  // An OA-only search must not silently use Crossref, which cannot certify OA status.
  globalThis.fetch = async url => {
    assert.ok(String(url).includes('api.openalex.org'));
    return response({ results: [] });
  };
  const oaOnly = await searchSources('unique oa only topic', { oaOnly: true, rows: 5 });
  assert.equal(oaOnly.items.length, 0);
  assert.equal(oaOnly.provider, 'OpenAlex');

  // When OpenAlex fails, a normal search falls back to Crossref.
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes('api.openalex.org')) return response({ error: 'down' }, 503, 'Service Unavailable');
    if (value.includes('api.crossref.org')) return response({ message: { items: [{ DOI: '10.1234/outage', title: ['Recovered result'], type: 'journal-article' }] } });
    throw new Error(`Unexpected URL ${value}`);
  };
  const outage = await searchSources('unique outage recovery topic', { rows: 5 });
  assert.equal(outage.items[0].title, 'Recovered result');
  assert.match(outage.provider, /OpenAlex unavailable/);

  // OpenAlex metadata fields and abstract reconstruction are normalized for citation/preview use.
  globalThis.fetch = async url => {
    assert.ok(String(url).includes('api.openalex.org'));
    return response({ results: [{
      id: 'https://openalex.org/W123', doi: 'https://doi.org/10.1234/meta', display_name: 'Metadata article', publication_year: 2022,
      authorships: [{ author: { display_name: 'Jordan Test' } }],
      primary_location: { landing_page_url: 'https://publisher.example/article', source: { display_name: 'Testing Journal', host_organization_name: 'Test Press', issn_l: '1234-567X' } },
      biblio: { volume: '7', issue: '2', first_page: '10', last_page: '18' },
      abstract_inverted_index: { Sleep: [0], patterns: [1], matter: [2] },
      cited_by_count: 9, open_access: { is_oa: false }, is_retracted: false, type: 'article', type_crossref: 'journal-article'
    }] });
  };
  const metadata = await searchSources('unique metadata test topic', { rows: 5 });
  assert.equal(metadata.items[0].volume, '7');
  assert.equal(metadata.items[0].issue, '2');
  assert.equal(metadata.items[0].pages, '10–18');
  assert.equal(metadata.items[0].abstract, 'Sleep patterns matter');
  assert.equal(metadata.items[0].publisher, 'Test Press');

  // Retry one transient network error, then return the successful response.
  let attempts = 0;
  globalThis.fetch = async url => {
    assert.ok(String(url).includes('api.openalex.org'));
    attempts++;
    if (attempts === 1) throw new TypeError('Temporary network error');
    return response({ results: [{ id: 'https://openalex.org/Wretry', display_name: 'Retried result', publication_year: 2025, authorships: [], primary_location: {}, biblio: {}, cited_by_count: 0, open_access: {}, is_retracted: false, type: 'article' }] });
  };
  const retried = await searchSources('unique transient retry topic', { rows: 5 });
  assert.equal(retried.items[0].title, 'Retried result');
  assert.equal(attempts, 2);

  // Filters should still apply to exact-DOI searches.
  globalThis.fetch = async url => {
    const parsed = new URL(String(url));
    assert.ok(parsed.hostname === 'api.openalex.org');
    const filter = parsed.searchParams.get('filter') || '';
    assert.ok(filter.includes('doi:https://doi.org/10.1234/filter-doi'));
    assert.ok(filter.includes('open_access.is_oa:true'));
    assert.ok(filter.includes('from_publication_date:2020-01-01'));
    assert.ok(filter.includes('type:article'));
    return response({ results: [] });
  };
  const filteredDoi = await searchSources('10.1234/filter-doi', { oaOnly: true, fromYear: '2020', articlesOnly: true, rows: 5 });
  assert.equal(filteredDoi.items.length, 0);

  // A Crossref DOI lookup should normalize a DOI URL and return a single work.
  globalThis.fetch = async url => {
    const value = String(url);
    if (value.includes('api.openalex.org')) return response({ results: [] });
    if (value.includes('api.crossref.org/works/10.1234%2Fdoi-test')) {
      return response({ message: { DOI: '10.1234/doi-test', title: ['DOI match'], type: 'journal-article' } });
    }
    throw new Error(`Unexpected URL ${value}`);
  };
  const doi = await searchSources('https://doi.org/10.1234/doi-test.', { rows: 5 });
  assert.equal(doi.items.length, 1);
  assert.equal(doi.items[0].doi, '10.1234/doi-test');

  console.log('Search reliability tests passed');
} finally {
  globalThis.fetch = originalFetch;
}
