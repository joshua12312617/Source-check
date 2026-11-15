import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  path.join(root, 'node_modules', 'citeproc', 'citeproc.js'),
  path.join(root, 'node_modules', 'citeproc', 'citeproc_commonjs.js'),
  path.join(root, 'node_modules', 'citeproc', 'dist', 'citeproc.js')
];
const source = candidates.find(file => fs.existsSync(file));
if (!source) {
  console.error('citeproc runtime not found. Run `npm install` first, then `npm run vendor:csl`.');
  process.exit(1);
}
const raw = fs.readFileSync(source, 'utf8');
const output = path.join(root, 'vendor', 'citeproc.js');
fs.mkdirSync(path.dirname(output), { recursive: true });
// The npm distribution exposes CommonJS; wrap it in a private module scope and
// publish only the CSL API as a local script global for the extension page.
const wrapper = `/* Local citeproc-js runtime copied from npm package citeproc. See LICENSES-CSL.md and the package license. */\n(function () {\n  var module = { exports: {} };\n  var exports = module.exports;\n  ${raw}\n  var api = module.exports && (module.exports.default || module.exports.CSL || module.exports);\n  if (!api || typeof api.Engine !== "function") throw new Error("citeproc-js runtime did not expose CSL.Engine");\n  globalThis.CSL = api;\n})();\n`;
fs.writeFileSync(output, wrapper, 'utf8');
const packageRoot = path.dirname(source);
for (const filename of ['LICENSE', 'LICENSE.md', 'COPYING']) {
  const input = path.join(packageRoot, filename);
  if (fs.existsSync(input)) {
    fs.copyFileSync(input, path.join(root, 'vendor', 'CITEPROC-' + filename.replaceAll('.', '-')));
    break;
  }
}
console.log(`Vendored CSL processor from ${path.relative(root, source)} to vendor/citeproc.js`);
console.log('The actual extension must be reloaded after this script completes.');
