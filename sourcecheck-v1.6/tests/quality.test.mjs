import assert from 'node:assert/strict';
import { assessMetadata, compareCrossrefMetadata, citationQaSummary } from '../research-quality.js';

const strong = { title: 'A useful study', authors: [{ display: 'R. Researcher' }], year: 2024, venue: 'Journal of Testing', doi: '10.1234/study', url: 'https://doi.org/10.1234/study', provider: 'OpenAlex', metadataRetrievedAt: 123, is_retracted: false };
const audit = assessMetadata(strong);
assert.equal(audit.score, 6);
assert.equal(audit.level, 'strong');
assert.deepEqual(audit.missing, []);
const partial = assessMetadata({ title: 'Only a title' });
assert.equal(partial.score, 1);
assert.ok(partial.missing.includes('Author details'));
assert.equal(partial.level, 'limited');

const crossref = { DOI: '10.1234/study', title: ['A useful study'], published: { 'date-parts': [[2024]] }, author: [{ given: 'R.', family: 'Researcher' }] };
const comparison = compareCrossrefMetadata(strong, crossref);
assert.equal(comparison.matches, true);
assert.equal(comparison.doiMatches, true);
assert.equal(comparison.titleExact, true);
const mismatch = compareCrossrefMetadata({ ...strong, title: 'Different title', year: 2020 }, crossref);
assert.equal(mismatch.matches, false);
assert.ok(mismatch.issues.length >= 2);
const summary = citationQaSummary([strong, { title: 'Incomplete', is_retracted: true }]);
assert.equal(summary.total, 2);
assert.equal(summary.strong, 1);
assert.equal(summary.needsAttention, 1);
console.log('Source-quality and Crossref metadata comparison tests passed');
