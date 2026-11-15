# Chrome Web Store listing — SourceCheck v1.6

## Name
SourceCheck - Academic Source Finder

## Short description
Discover scholarly sources, check metadata quality, organize references, and trace evidence in literature reviews.

## Detailed description
SourceCheck helps students, researchers, writers, and fact-checkers move from a topic or claim to candidate scholarly literature, organize their references, and track how each paper relates to a research question. Use the compact popup for quick searches or open the full-page research workspace for longer sessions.

### Source discovery and quality checks
- Scholarly search through OpenAlex with Crossref fallback.
- Author, venue, year, volume, issue, pages, DOI, citation count, open-access, and retraction metadata when supplied by providers.
- Metadata completeness indicators, provider provenance, retrieval timestamps, and optional DOI/title/year comparison with Crossref.
- Abstract previews and provider/publisher links when available.

### Research library
- Local project folders, tags, notes, and configurable card/table views.
- Saved search presets and imports from BibTeX, RIS, or SourceCheck JSON backups.
- Exports to BibTeX, RIS, CSV, and JSON; print-ready literature-review report with references and an evidence matrix.

### Evidence explorer
- Record a claim/research question, a source link or DOI, a relevant passage, and a page/section locator.
- Manually classify a source as supporting, contradicting, mixed/nuanced, or providing insufficient information.
- Export evidence to CSV/JSON and include it in literature-review reports.

### Privacy and portability
- Saved papers, project folders, tags, notes, and evidence stay in local browser storage by default.
- Optional Chrome Sync is limited to preferences and saved search presets; presets include the search text you choose to save.
- Client-side encrypted backups can transfer your local research data using a passphrase. The extension does not store the passphrase or upload the backup to a SourceCheck server.
- Search queries and DOI verification requests are sent to scholarly metadata providers as needed.

SourceCheck is a discovery and organization tool, not an automatic proof engine. Metadata completeness is not a guarantee of correctness, retraction signals can be incomplete, and evidence classifications are researcher-entered. Users should verify sources and citations before submission. SourceCheck does not bypass paywalls or automatically retrieve restricted full text.

## Suggested category
Productivity / Education (choose the closest available Web Store category)

## Support URL
REPLACE BEFORE PUBLISHING

## Privacy policy URL
REPLACE BEFORE PUBLISHING

**Release note:** Run `npm install`, `npm run vendor:csl`, `npm test`, `npm run check`, and `npm run build:chrome`; then complete interactive Chrome validation. Do not submit a package containing the placeholder CSL processor.
