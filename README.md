# SourceCheck — Academic Source Finder

A Chromium browser extension (Manifest V3) that helps you find scholarly
sources, verify their metadata, organize your research, and export traceable
literature-review reports — all without leaving the browser.

## Features

- **Keyword search** across the [OpenAlex](https://openalex.org) and
  [Crossref](https://crossref.org) APIs
- **Citation engine** with exportable, traceable citations
- **Research dashboard** and options page for organizing sources
- Context-menu integration and local storage

## Install (developer mode)

1. Open `chrome://extensions` in Chrome/Edge/Brave
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select the [`sourcecheck-v1.6/`](sourcecheck-v1.6) folder
4. Pin the extension and open its popup to start searching

## Repository layout

All extension code lives in [`sourcecheck-v1.6/`](sourcecheck-v1.6/):

| File | Purpose |
|---|---|
| `manifest.json` | Manifest V3 entry point |
| `background.js` | Service worker and context menus |
| `search.js` | OpenAlex / Crossref keyword search |
| `citation-engine.js`, `citations.js` | Citation formatting and export |
| `popup.*` / `options.*` / `dashboard.*` | Extension UI surfaces |
| `reference-library.js`, `research-quality.js` | Research organization helpers |

See the in-folder [README](sourcecheck-v1.6/README.md) and
[CHANGELOG](sourcecheck-v1.6/CHANGELOG.md) for version details.
