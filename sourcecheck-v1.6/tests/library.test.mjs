import assert from 'node:assert/strict';
import {
  parseBibTeX, parseRIS, mergeReferences, workFingerprint,
  exportBibTeXLibrary, exportRISLibrary, exportLibraryCSV, exportLibraryJSON, normalizeTags
} from '../reference-library.js';
import { formatCitationSmart, hasCslRuntime } from '../citation-engine.js';

const bib = String.raw`@article{smith2024evidence,
  title = {A {Nested} Title: Testing \& Evidence},
  author = {Jane Smith and De la Cruz, John Paul},
  journal = {Journal of Test Studies},
  year = {2024},
  volume = {12}, number = {3}, pages = {101--118},
  doi = {10.5555/test.2024},
  url = {https://example.org/paper}
}

@book{lee2021book, title={Research Methods}, author={Mina Lee}, publisher={Test Press}, year={2021}}`;
const bibItems = parseBibTeX(bib);
assert.equal(bibItems.length, 2);
assert.equal(bibItems[0].title, 'A Nested Title: Testing & Evidence');
assert.equal(bibItems[0].authors.length, 2);
assert.equal(bibItems[0].authors[0].family, 'Smith');
assert.equal(bibItems[0].authors[1].family, 'De la Cruz');
assert.equal(bibItems[0].venue, 'Journal of Test Studies');
assert.equal(bibItems[0].doi, '10.5555/test.2024');
assert.equal(bibItems[1].type, 'book');

const ris = `TY  - JOUR\nTI  - Sleep and digital media\nAU  - Santos, Ana\nAU  - John De la Cruz\nPY  - 2025\nJO  - Sleep Research\nVL  - 18\nIS  - 2\nSP  - 33\nEP  - 49\nDO  - 10.1234/sleep.2025\nUR  - https://example.org/sleep\nAB  - Abstract text\nER  - `;
const risItems = parseRIS(ris);
assert.equal(risItems.length, 1);
assert.equal(risItems[0].year, '2025');
assert.equal(risItems[0].authors.length, 2);
assert.equal(risItems[0].pages, '33-49');
assert.equal(risItems[0].type, 'journal-article');
assert.equal(risItems[0].abstract, 'Abstract text');

const imported = {title:'A paper', year:'2024', doi:'10.5555/a', authors:[{given:'Ada',family:'Lovelace',display:'Ada Lovelace'}]};
const merged = mergeReferences([], [imported, {...imported, id:'other'}]);
assert.equal(merged.items.length, 1, 'duplicate DOI records should merge');
assert.equal(merged.added, 1);
assert.equal(workFingerprint(imported), workFingerprint({...imported, doi:'https://doi.org/10.5555/a'}));
assert.deepEqual(normalizeTags('methods, #methods; survey\nfieldwork'), ['methods','survey','fieldwork']);
assert.match(exportBibTeXLibrary(bibItems), /@article\{/);
assert.match(exportRISLibrary(risItems), /TY  - JOUR/);
assert.match(exportLibraryCSV(bibItems), /"Title","Authors"/);
assert.match(exportLibraryJSON(bibItems, [], []), /"schemaVersion": 1/);

const fallback = await formatCitationSmart({title:'Example paper',year:2024,authors:[{given:'Ada',family:'Lovelace',display:'Ada Lovelace'}]}, 'apa');
assert.match(fallback, /Example paper/);
if (!hasCslRuntime()) assert.match(fallback, /Lovelace/);
console.log('Research library, import/export, and citation-engine adapter tests passed');
