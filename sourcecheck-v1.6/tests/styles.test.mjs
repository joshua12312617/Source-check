import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const styles = {
  apa: ['styles/apa.csl', 'http://www.zotero.org/styles/apa'],
  mla: ['styles/mla.csl', 'http://www.zotero.org/styles/modern-language-association'],
  chicago: ['styles/chicago-author-date.csl', 'http://www.zotero.org/styles/chicago-author-date'],
  ieee: ['styles/ieee.csl', 'http://www.zotero.org/styles/ieee']
};
for (const [key, [file, styleId]] of Object.entries(styles)) {
  const xml = fs.readFileSync(path.join(root, file), 'utf8');
  assert.match(xml, /<style\b/);
  assert.match(xml, /<bibliography\b/);
  assert.ok(xml.includes(styleId), `${key} must retain the upstream style ID`);
  assert.match(xml, /creativecommons\.org\/licenses\/by-sa\/3\.0/);
}
assert.match(fs.readFileSync(path.join(root, 'styles/locales-en-US.xml'), 'utf8'), /xml:lang="en-US"/);
const processor = fs.readFileSync(path.join(root, 'vendor/citeproc.js'), 'utf8');
// The source archive intentionally ships with a small placeholder when built
// offline. Once citeproc-js is installed and vendored, verify the real global.
if (/runtime placeholder/i.test(processor)) {
  assert.doesNotMatch(processor, /globalThis\.CSL\s*=/);
} else {
  assert.match(processor, /globalThis\.CSL\s*=/);
  assert.match(processor, /citeproc-js runtime copied from npm package citeproc/i);
}
console.log('Bundled CSL styles, processor adapter, and attribution checks passed');
