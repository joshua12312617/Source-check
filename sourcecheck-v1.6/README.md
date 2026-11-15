# SourceCheck v1.6 — visual refresh & research workspace

SourceCheck is a local-first Chrome Manifest V3 extension for scholarly source discovery, reference organization, and human-reviewed evidence tracking.

## Interface and onboarding
- Keeps the compact popup for quick actions and adds a roomy full-page dashboard opened through “Open workspace”.
- Dashboard gives Search a two-column layout and places Library and Evidence controls beside their main records.
- Larger type, spacing, form controls, source cards, dialog layouts, and responsive fallbacks for narrower windows.
- First-run three-step tour for source discovery, research-library organization, and evidence assessment; replay it from the `Tour` button or footer link.
- One-click example searches and next-step actions when Search, Library, or Evidence is empty.
- Clearer loading, retry, and empty-result messages.
- Updated Settings screen with appearance options, optional Chrome Sync for preferences/search presets, and passphrase-encrypted portable backup.
- New premium visual system with animated gradient ambience, interactive hover states, high-contrast dark mode, and reduced-motion support.

## Features

### Source discovery
- OpenAlex scholarly search with relevance, citation-count, and newest ranking.
- Crossref fallback when OpenAlex fails or returns no matches, except for open-access-only searches.
- Context-menu search for text the user explicitly selects on a webpage.
- DOI lookup, publication-year and publication-type filters, open-access signals, citation counts, provider retraction warnings, and available abstract previews.
- Metadata completeness scoring, provider provenance, retrieval timestamps, and optional DOI/title/year comparison against Crossref. These are signals, not guarantees of research validity.
- Request timeouts, a bounded retry for transient network/server errors, and a short-lived local cache.

### Citation engine
- Bundled CSL style XML for APA 7, MLA 9, Chicago author-date, and IEEE.
- `citation-engine.js` adapter uses `citeproc-js` when the runtime is present. It converts SourceCheck metadata to CSL-JSON and formats references using the selected CSL style.
- The source archive includes a placeholder `vendor/citeproc.js` because the build environment that produced this archive had no npm registry connectivity. Until the real runtime has been vendored, the app intentionally falls back to the metadata-aware draft formatter. Do not advertise the prebuilt archive as having full CSL runtime formatting until `vendor/citeproc.js` is replaced.

To bundle the actual processor:

```bash
npm install
npm run vendor:csl
npm test
```

The bundling script wraps the `citeproc` npm package's CommonJS file in a local browser script that exposes `globalThis.CSL.Engine`. No remote JavaScript or CDN is used by the extension at runtime. Review the bundled processor's license before distribution; the `citeproc` package is dual-licensed (CPAL-1.0 or AGPL-1.0 according to its npm metadata), and official CSL styles include their own CC BY-SA 3.0 attribution/license metadata. See `LICENSES-CSL.md`.

### Research library
- Local project folders for research topics/thesis chapters.
- Per-source tags and personal notes.
- Project filtering, duplicate detection, saved-source organization, and local data controls.
- Import from BibTeX (`.bib`), RIS (`.ris`), pasted text, or SourceCheck JSON backups.
- Full-library export to BibTeX, RIS, CSV, or JSON backup (including projects and evidence records for JSON).
- Card/table view with configurable columns and saved search presets.

### Evidence explorer
- Create an evidence matrix linked to a claim/research question and source.
- Manual classification as supports, contradicts, mixed/nuanced, or insufficient information.
- Store a relevant passage or finding, page/section/table locator, research notes, and a DOI/source URL.
- Edit, delete, copy, filter, and export the matrix to CSV or JSON.
- No automated or AI judgment is presented as a factual assessment. The researcher assigns the classification and supplies the passage; restricted full text is not fetched or bypassed.
- Export a print-ready literature-review HTML report with quality checks, a source inventory, evidence matrix, and formatted reference list. Open it in a browser and print to PDF.

## Tests

With Node.js 18 or newer, run:

```bash
npm test
npm run check
```

Tests cover citation/export functions, search retry/fallback and filter behavior, BibTeX/RIS parsing, duplicate merging, tags, library export, citation-engine fallback, and key UI/onboarding controls. They do not replace interactive Chrome testing against live APIs.

## Build and install the extension

From the project folder containing `package.json`, run:

```bash
npm install
npm run vendor:csl
npm test
npm run check
npm run build:chrome
```

The build script vendors the installed `citeproc` package and outputs `dist/sourcecheck/` plus `dist/sourcecheck-v1.6-chrome-upload.zip`. In Chrome, open `chrome://extensions`, enable Developer mode, then select **Load unpacked** and choose `dist/sourcecheck/`. If you already have a working local `node_modules` and CSL runtime, the v1.6 visual update archive can be overlaid onto your existing project without replacing `vendor/citeproc.js`; then rerun the vendor/build commands above.

The first-run three-step tour is stored in Chrome local storage. Users can replay it any time from the popup or dashboard's `Tour` or `How it works` link. Open the full-size workspace using `Open workspace` in the extension popup.

## Important limitations / release checklist

- Citation output depends on completeness and correctness of metadata. Even CSL output should be checked against publisher metadata and any institution-specific requirements.
- Bibliographic imports support common BibTeX and RIS fields; unsupported fields and macros may not be perfectly preserved by parse-and-export. Keep your original file as a backup.
- Evidence classifications and passage contents are user-entered. SourceCheck does not prove that an entire paper supports a claim or bypass paywalls.
- Complete an interactive Chrome smoke test with real OpenAlex/Crossref responses, import/export files from Zotero/Mendeley, a known retracted DOI, and evidence add/edit/delete before store submission.
- Replace placeholder support/contact details and host the privacy policy at a public HTTPS URL before publishing.

## Privacy

Saved sources, folders, tags, notes, and evidence matrix entries remain in Chrome local storage by default. Optional Chrome Sync covers only preferences and saved search presets (which contain their query text and filters); it does not sync the library or evidence records. Encrypted backups are client-side and require the passphrase for restore. Search queries and DOI-verification requests are sent to scholarly metadata providers as described in `PRIVACY_POLICY.md` and `privacy-policy.html`.
