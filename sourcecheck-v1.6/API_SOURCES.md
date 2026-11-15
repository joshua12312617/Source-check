# SourceCheck API/data sources

## OpenAlex
Primary scholarly search provider. SourceCheck uses work search plus metadata including citation counts, open-access information, and retraction status where available.

## Crossref
Fallback DOI/scholarly metadata provider when OpenAlex is unavailable or returns no matches. Crossref is not used for open-access-only searches because it does not reliably certify that filter. Crossref metadata may also carry retraction/update information.

## Reliability notes

The extension applies bounded request timeouts, one retry for transient errors, and a local cache. Metadata fields such as issue, volume, pages, publisher, and abstracts are provider-dependent and may be absent.

## Product caveat
Neither relevance ranking nor citation count proves that a source supports a user's claim. SourceCheck must remain explicit about this distinction in its UI and store listing.
