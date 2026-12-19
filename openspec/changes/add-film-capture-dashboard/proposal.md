# Proposal

## Why

I learn German by watching films on my RTL+ subscription. I want to keep each film's metadata and
German subtitles in my own database, so I can browse what I have watched and, in a later story, find
out from the words of its subtitles how hard a film is for my German. RTL+ has no export.
Subtitles and the player page are only reachable inside my own signed-in browser session, so capture
has to happen in my browser while a film plays. Film Tracker has no code yet, so this first story
also brings up the API, the web app, the extension and their hosting.

## What Changes

- New Rust API (`server/`): Axum on Tokio, PostgreSQL through Diesel, deployed to the platform Kubernetes cluster as
  the delivery skill describes, with a persistent volume for poster files.
- New React web app (`client/`): a film list dashboard with search and genre filter (metadata only, no
  subtitles), plus a page to create and revoke extension keys.
- New Chrome MV3 extension (`extension/`), loaded unpacked from a zip attached to each release. When
  triggered on an RTL+ player page it collects the film metadata, the poster image and all German subtitle
  cues, and sends them to the API with an extension key.
- New German language service (`nlp/`, Python with spaCy and its German model), reachable only inside
  the cluster. It splits subtitles into sentences without breaking at abbreviations like "Dr." or
  "z. B.". A later story uses it to turn words into their base forms, including separable verbs.
- The API saves the film, turns its subtitles into German sentences with their timings and stores them, stores the
  poster on the local file system, and looks up the main cast on TMDB. Genres, actors and sentences
  are stored in their own tables.
- Platform work outside this repo:
  - `p07`: register Film Tracker (database schema, Key Vault and secrets including the TMDB API key,
    app registrations, forward auth with an excluded route for the extension endpoint, persistent
    volumes, backup entry for the database and the poster folder).
  - `postgres-azure-backup`: mount the Film Tracker backup volume so backups include the posters.
  - `k8s-helm-charts`: a `python-app` chart whose public route can be turned off, for the language
    service.
- Scope: RTL+ only, German subtitles only, films only (no series).

## Capabilities

### New Capabilities

- `film-catalog`: browsing stored films in the web app: list, text search, genre filter and poster
  display. Subtitles are not shown.
- `extension-auth`: creating, listing and revoking extension keys in the web app, and authenticating
  extension requests with them.
- `film-capture`: capturing a playing RTL+ film from the browser extension (metadata, poster image, German
  subtitles) and saving it through the API with the subtitles as sentences, including re-capture of
  the same film.
- `poster-storage`: storing the posters the extension sends on the local file system, serving them, and including them in
  backups together with the database.
- `cast-lookup`: finding the film on TMDB and storing its main cast.

### Modified Capabilities

None. There are no existing specs.

## Impact

- New code: `server/` (Rust, Axum, Tokio, Tower, Diesel, Serde), `client/` (React, Vite, TanStack Query, shadcn/ui),
  `extension/` (Chrome MV3), `test/` (end-to-end), plus `.github/` and `scripts/` from the delivery
  skill templates.
- New external dependencies: RTL+ pages and subtitle segments (read in the browser only), the RTL+ image
  host (poster fetched in the browser) and the TMDB API (needs a free API key).
- New code also includes `nlp/` (Python, FastAPI, spaCy with `de_core_news_md`).
- Other repositories: `p07` (infrastructure as code), `postgres-azure-backup` (backup volume mount) and
  `k8s-helm-charts` (`python-app` chart).
- Before work starts, the pull request that switches the server skills to Actix Web + Diesel
  (`rust-actix-web`, `rust-diesel`, `rust-serde`) and adds the `testing` skill needs to be merged.
