import assert from 'node:assert/strict';
import { formatCitation, toBibtex, toRis, normalizeDoi } from '../citations.js';

const article = {
  title: 'A test paper about research & data', year: 2025,
  venue: 'Journal of Tests', volume: '12', issue: '3', pages: '101–118',
  doi: 'https://doi.org/10.1234/test.', type: 'article', type_crossref: 'journal-article',
  authorships: [
    { author: { display_name: 'Jane Smith' } },
    { author: { display_name: 'John De la Cruz' } }
  ]
};

assert.equal(normalizeDoi('https://doi.org/10.1234/test.'), '10.1234/test');
assert.equal(normalizeDoi('doi:10.5555/example)'), '10.5555/example');
assert.match(formatCitation(article, 'apa'), /Smith, J\./);
assert.match(formatCitation(article, 'apa'), /De la Cruz, J\./);
assert.match(formatCitation(article, 'apa'), /12\(3\)/);
assert.match(formatCitation(article, 'apa'), /101–118/);
assert.match(formatCitation(article, 'apa'), /https:\/\/doi\.org\/10\.1234\/test/);
assert.match(formatCitation(article, 'mla'), /Smith, Jane/);
assert.match(formatCitation(article, 'chicago'), /Journal of Tests/);
assert.match(formatCitation(article, 'ieee'), /doi: 10\.1234\/test/);

const book = {
  title: 'A book: research & methods', year: 2022, type: 'book', type_crossref: 'book',
  publisher: 'Example Press', doi: '10.5555/book',
  authors: [{ given: 'Ana Maria', family: 'Santos', display: 'Ana Maria Santos' }]
};
const bookBib = toBibtex(book);
assert.match(bookBib, /^@book\{/);
assert.match(bookBib, /publisher = \{Example Press\}/);
assert.match(bookBib, /research \\& methods/);
assert.match(toRis(book), /TY  - BOOK/);

const chapter = {
  title: 'Chapter title', year: 2024, type: 'book-chapter', type_crossref: 'book-chapter',
  venue: 'Handbook of Testing', publisher: 'Example Press', pages: '22-31',
  authors: [{ given: 'Jane', family: 'Smith', display: 'Jane Smith' }],
  editors: [{ given: 'Alex', family: 'Jones', display: 'Alex Jones' }]
};
assert.match(toBibtex(chapter), /^@incollection\{/);
assert.match(toBibtex(chapter), /booktitle = \{Handbook of Testing\}/);
assert.match(toRis(chapter), /TY  - CHAP/);
assert.match(toRis(chapter), /SP  - 22\nEP  - 31/);

const conference = { title: 'Conf paper', type: 'proceedings-article', venue: 'Proceedings X', year: 2023 };
assert.match(toBibtex(conference), /^@inproceedings\{/);
assert.match(toRis(conference), /TY  - CPAPER/);

const report = { title: 'Report title', type: 'report', publisher: 'Research Office', year: 2021 };
assert.match(toBibtex(report), /^@techreport\{/);
assert.match(toRis(report), /TY  - RPRT/);

const sparse = { title: 'Unknown source' };
assert.match(formatCitation(sparse, 'apa'), /Unknown author/);
assert.doesNotMatch(formatCitation(sparse, 'apa'), /\. \./);
assert.match(formatCitation({ title: 'Title', type: 'journal-article', year: 2024, doi: '10.1234/a' }, 'apa'), /Title\. https:\/\/doi\.org\/10\.1234\/a/);
assert.match(toBibtex(sparse), /title = \{Unknown source\}/);
assert.match(toRis(sparse), /TY  - GEN/);
console.log('Citation and export tests passed');
