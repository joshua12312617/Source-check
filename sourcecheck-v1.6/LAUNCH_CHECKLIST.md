# SourceCheck v1.6 launch checklist

## Required before submission
- [ ] On a fresh Chrome profile, complete the onboarding tour and replay it; confirm shortcuts work without stealing focus from text fields.
- [ ] Test light, dark, and system themes in the compact popup, full-page dashboard, and Settings. Confirm reduced-motion preference disables decorative animation.
- [ ] Test source-metadata completeness scoring with complete and incomplete references; verify the displayed provider record and retrieval timestamp are accurate.
- [ ] Verify Crossref DOI comparisons for a known DOI, a title/year mismatch fixture, nonexistent DOI, offline state, and request timeout. Do not treat a metadata match as validation of research quality.
- [ ] Test metadata retraction flags and open-access links against publisher/provider pages; ensure copy says absence of a flag is not proof of no retraction.
- [ ] Export a literature-review HTML report with sources, notes, evidence, project filtering, citation styles, and non-ASCII characters. Open it in a browser and print/save it as PDF.
- [ ] Test the library in cards and table views; toggle each visible column and confirm columns persist after restart.
- [ ] Save, apply, update, and delete search presets. Confirm query and search filters are restored correctly.
- [ ] Test optional Chrome Sync in two Chrome profiles. Confirm it syncs only preferences and saved search presets, and never source libraries, notes, projects, or evidence.
- [ ] Export an encrypted backup with a strong passphrase; restore to a test profile; verify wrong passphrase, corrupted file, and cancellation do not change existing local data.
- [ ] Run `npm install`, `npm run vendor:csl`, `npm test`, `npm run check`, and `npm run build:chrome`. Verify a real `citeproc-js` runtime is bundled.
- [ ] Review the included `citeproc` license terms and CSL styles' CC BY-SA 3.0 attribution before commercial distribution.
- [ ] Verify real CSL outputs for multiple source types, missing fields, accents, multiple authors, and all four styles against known references.
- [ ] Test OpenAlex empty results/outage, Crossref outage, timeouts, DOI search, right-click selected-text search, import/export compatibility with Zotero/Mendeley, and evidence add/edit/delete.
- [ ] Replace support/contact placeholders, host `privacy-policy.html` on HTTPS, complete Chrome Web Store privacy declarations, and capture screenshots of the popup and dashboard.

## Recommended post-launch
- [ ] Monitor provider policies and usage limits; add a controlled backend only if scale genuinely requires it.
- [ ] Keep regular encrypted backups and store passphrases separately from the backup files.
- [ ] Run dependency/license checks and regression tests when updating citeproc-js or CSL styles.
