# SourceCheck — Academic Source Finder

Find papers through [OpenAlex](https://openalex.org/) and [Crossref](https://www.crossref.org/), save references and connect passages to research claims. SourceCheck is a Manifest V3 extension for Chromium browsers.

## Install locally

[Download the repository](https://github.com/joshua12312617/Source-check/archive/refs/heads/main.zip) and extract it, or clone it. Choose a folder to load based on the citation formatting you need.

| Use case | Folder to load | Citation formatting |
| --- | --- | --- |
| Try search, library and evidence tools | [sourcecheck-v1.6/](sourcecheck-v1.6/) | Draft formatter. The checked-in [citeproc file](sourcecheck-v1.6/vendor/citeproc.js) is a placeholder. |
| Use the bundled CSL processor | `sourcecheck-v1.6/dist/sourcecheck/` | Build first using the steps below. Includes APA 7, MLA 9, Chicago author-date and IEEE styles. |

1. Open `chrome://extensions` in Chrome, `edge://extensions` in Edge or `brave://extensions` in Brave.
2. Enable **Developer mode** and choose **Load unpacked**.
3. Select the folder from the table that contains `manifest.json`. If the browser cannot find the manifest, check that you selected the extension folder inside the repository.
4. Pin SourceCheck and choose **Open workspace** in its popup.

## From a search to a piece of evidence

![SourceCheck’s full research workspace with the example topic “Campus route planning” in Search and tabs for Library and Evidence](docs/workspace.png)

1. In **Search**, try `Campus route planning` or paste a DOI. Select **Find sources** or press `Ctrl+Enter`.
2. Expand **Source reliability & citation QA** on a result. Check the metadata provider, missing fields and retraction signals. For records with a DOI, use **Verify DOI via Crossref** to compare the title and year.
3. Choose **Save**, then open **Library** to organize the reference. Select **Record evidence** to attach a claim, a passage and its location in the paper.
4. Open **Evidence** to review your entries. Export the matrix as CSV or JSON, or create an HTML literature review.

The researcher decides how a passage relates to a claim. Check citations against the original publication before submitting your work.

## Build with the CSL processor

From the repository root, use Node.js 18 or newer and npm. Packaging requires `zip` on macOS/Linux or PowerShell on Windows.

```sh
cd sourcecheck-v1.6
npm install
npm run build:chrome
npm test
npm run check
```

The build copies the installed `citeproc` runtime into `vendor/citeproc.js`, assembles `dist/sourcecheck/` and creates `dist/sourcecheck-v1.6-chrome-upload.zip`. Load the unpacked directory for local testing. In **Source reliability & citation QA**, check **CSL formatting** to see which formatter is active.

### If you still see the draft formatter

Check which folder you loaded. The built extension lives in `dist/sourcecheck/`, one level below `dist/`. After rebuilding, click **Reload** on the extension card in your browser's extensions page and reopen the workspace.

Loading a different folder can create a separate extension with its own storage. Export a JSON backup from the original installation before switching. Check the restored library before removing the old installation.

## Data and privacy

Search queries and DOI lookups go to external metadata providers. Saved references, notes and evidence stay in local browser storage by default. Optional Chrome Sync covers preferences and saved search presets, including query text. Export a backup before removing the extension.

See the [privacy policy](sourcecheck-v1.6/PRIVACY_POLICY.md), [provider notes](sourcecheck-v1.6/API_SOURCES.md) and [CSL licenses](sourcecheck-v1.6/LICENSES-CSL.md).

## Developer guide

The [extension README](sourcecheck-v1.6/README.md) covers imports, exports, testing and release checks. Start with [manifest.json](sourcecheck-v1.6/manifest.json) for permissions, [search.js](sourcecheck-v1.6/search.js) for provider fallback and [citation-engine.js](sourcecheck-v1.6/citation-engine.js) for formatting. See the [changelog](sourcecheck-v1.6/CHANGELOG.md) for version history.
