# Third-party citation style and engine notices

## Citation Style Language styles

This extension includes CSL styles from the Citation Style Language Styles project
(https://github.com/citation-style-language/styles), distributed under the
Creative Commons Attribution-ShareAlike 3.0 Unported license (CC BY-SA 3.0).
The individual style files retain their authors, source links, update dates, and
license declarations in their XML metadata.

Bundled styles:
- `styles/apa.csl` — American Psychological Association 7th edition.
- `styles/mla.csl` — Modern Language Association 9th edition.
- `styles/chicago-author-date.csl` — Chicago author-date.
- `styles/ieee.csl` — IEEE.

License text: https://creativecommons.org/licenses/by-sa/3.0/

## citeproc-js runtime (optional vendored build dependency)

The project integrates the `citeproc` npm package, which distributes citeproc-js, a JavaScript implementation
of the Citation Style Language. The npm metadata for version 2.4.63 lists CPAL-1.0
or AGPL-1.0; repository source headers may express the alternative AGPL terms
differently. Review the exact license file bundled by your installed package and
choose a license path compatible with your distribution before shipping a commercial
extension. `npm run vendor:csl` copies the runtime and its license notice when
available. The offline source package includes a placeholder rather than the runtime;
citations use the local draft formatter until that script succeeds.

Project reference: https://github.com/Juris-M/citeproc-js
