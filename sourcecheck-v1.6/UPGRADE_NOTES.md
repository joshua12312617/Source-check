# SourceCheck v1.6 upgrade notes

## v1.6 — immersive visual refresh

This update is appearance-focused: it adds a layered background glow, more refined surfaces and typography, higher-feedback controls, animated result cards, a stronger search landing state, and a redesigned settings header. Dark mode and reduced-motion support are retained. It does not change the research data model or API behavior.

### Apply the visual update

1. Back up the current project folder.
2. Extract the v1.6 update ZIP directly into the folder containing `package.json` and `manifest.json`. Allow the included files to overwrite older versions. The update ZIP excludes `vendor/citeproc.js` and `node_modules` to preserve an already-working CSL runtime.
3. Run `npm test`, `npm run check`, and `npm run build:chrome`.
4. Reload the unpacked `dist/sourcecheck` folder in `chrome://extensions`.

---

# SourceCheck v1.5 upgrade notes

## v1.5 — Research quality, productivity, privacy, and visual polish

### Research quality and citations
- Added metadata completeness scoring for title, author, year, venue, DOI, and source link, including a clear list of missing fields.
- Added manual Crossref comparison for DOI-bearing records. The comparison reports differences in DOI, title, and publication year; it does not independently establish article quality or retraction status.
- Added citation QA indicators and source provenance details to records and the literature-review report.
- Literature-review reports are generated locally as printable HTML and include a source inventory, metadata QA, provenance/source links, research notes, an evidence matrix, and references.

### Productivity
- Added saved search presets with query and search filters, plus apply/delete actions. Presets can optionally be synchronized through Chrome Sync.
- Added library table view and configurable visible columns.
- Added keyboard shortcuts: Alt+1/2/3 for Search/Library/Evidence; `/` to focus search when not typing in a form field; Ctrl/Command+Enter for the existing primary action where supported.
- Added system/light/dark theme support and a persistent theme toggle.

### Privacy and backup
- Research items, project folders, evidence entries, and notes remain in Chrome local storage by default.
- Opt-in Chrome Sync stores only preferences and saved search presets, not research-library or evidence data.
- Added user-controlled encrypted backups using PBKDF2-SHA-256 key derivation and AES-256-GCM. The passphrase is not stored by SourceCheck. Keep the backup file and passphrase separately.
- Restoring a backup replaces the supported SourceCheck local data keys after user confirmation. Users should export a backup before restore.

### Interface and visual effects
- Added ambient gradient/surface styling, more consistent spacing, responsive table/card layouts, improved focus/hover states, transitions, dark mode, and reduced-motion support.
- Kept the compact popup and full-page dashboard.

## Installation/update
1. Back up the existing SourceCheck project.
2. Apply the v1.5 update ZIP over the folder containing `package.json` and `manifest.json`. The update ZIP excludes `vendor/citeproc.js` and `node_modules` to preserve an already-working CSL bundle.
3. Run `npm install`, `npm run vendor:csl`, `npm test`, `npm run check`, and `npm run build:chrome`.
4. Load or reload `dist/sourcecheck` from `chrome://extensions`.

## Validation limits
- Automated tests, JS syntax checks, HTML parsing, CSS parsing, and archive-integrity checks pass in the build environment.
- A real CSL runtime is not bundled in these downloaded artifacts because the working runtime exists on the user's own PC and the build environment cannot fetch npm packages. The update overlay deliberately excludes the runtime so it is not overwritten. Run the vendor/build steps locally.
- No interactive end-to-end Chrome session with live APIs was available here. Manually verify searches, theme toggling, preset persistence, library view/columns, Crossref checks, report printing, and backup/restore before publishing.
- Crossref comparisons and metadata completeness are transparent checks, not proof of article quality. Retraction warnings should only be trusted when supported by an explicit provider signal and verified against the linked source.
