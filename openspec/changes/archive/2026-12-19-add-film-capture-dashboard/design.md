# Design

## Context

- The repo has no application code yet. `DESIGN.md`, `design/shadcn-theme.css` and the skills are all
  there is. The `delivery` skill is the contract for CI, hosting and deployment. Its templates
  are copied, not rewritten.
- The platform is described in the `p07` repo. Film Tracker is not registered there: it has no
  database schema, Key Vault, namespace, workload identity, app registrations, forward auth or volumes.
  Everything the delivery skill reads from Key Vault (`db-url`, `hostname`, `forward-auth-config`, …)
  has to be created there first.
- Platform patterns used as references:
  - Apps store files under `STORAGE_DIRECTORY=/app/storage` on a PVC bound to a
    `hostPath` persistent volume.
  - p07 declares a second persistent volume on the same `hostPath` for the backup app and lists the
    folder in `backup.tf` under `folderBackups`.
  - postgres-azure-backup mounts that backup volume under `/app/storage/<app>`.
  - Key-authenticated endpoints bypass the platform sign-in through `excluded_routes` of the p07
    forward-auth module and authenticate in the backend.
- What the capture needs from RTL+:
  - The player page address carries the program id (`-p_<id>`).
  - The player page has JSON-LD for the video: `Movie` for a film and `TVEpisode` for a series
    episode, with `name`, `description`, `duration` (`PT#H#M#S`) and `image` (on
    `images-fio.rtlde.bedrock.tech`).
  - The JSON-LD `image` is the clip's image, a still from the film, not the program's key art (the
    image with the title that RTL+ shows as the player page background and in its teasers). The
    program page's `<meta property="og:image">` is the key art at 1200 × 630, the same size. The
    image host serves only signed addresses (a `hash` parameter; without it, 403), so the poster
    address has to be one RTL+ put in a page; it cannot be built from an image id. That rules out
    the key art's portrait (2:3) version, which no page carries a signed address for.
  - Only the program page RTL+ sends without a session has the key art as `og:image`. To a
    signed-in visitor its `og:image` is the RTL+ logo, and the embedded state has the key art's id
    (`seo.image`) but no signed address for it. The collector therefore fetches the program page
    without credentials; that page embeds the same state, with the program line.
  - The `og:image` address asks for `format=auto`. A plain `fetch` from the player page gets an
    `image/jpeg` of about 150 KB: the image host answers it with CORS, so the page can read the
    image.
  - The program page (`/<slug>-p_<id>`) shows `<kind> • <genre…> • <year> • <runtime>` under its
    `h1`, where the kind is `Film` for a film. The app renders that line in the browser from the
    state the server embeds in a script (`root.__dehydratedState`, a JSON `__reduxState`). To a
    signed-in visitor the server sends no HTML for the line at all. In that state, the first item of
    `layout.layouts.main.program[<id>].blocks[0].content.items` holds `highlight`
    (`Film • Romantik`) and `extraDetails` (`2026 • 1 Std. 23 Min.`).
  - The player streams the film with DASH. When the film starts, it loads a manifest (`….mpd`, on the
    RTL+ video CDN) with a single period. Its German subtitle track is an `AdaptationSet` with
    `contentType="text"` and `lang="deu"` (`stpp.ttml.im1t`), whose `SegmentTemplate`
    (`…-$RepresentationID$-$Time$.dash`, representation `textstream_deu=1000`) has a
    `SegmentTimeline` of one-minute segments. Each segment is TTML inside binary data.
  - The page records at most 250 resource entries (the browser default), and ads fill them during
    playback, so a subtitle segment loaded later may not be listed. The manifest is among the first
    entries.
  - RTL+ has no cast data.

## Goals / Non-Goals

**Goals:**

- Store each film's German subtitles as sentences, in a shape a later story can use to extract the
  film's words and rate how hard the film is for a German learner. That is the purpose of the app.
- One deployable walking skeleton per the delivery skill: Rust API, static SPA, MV3 extension.
- All RTL+-specific knowledge lives in the extension. The API knows nothing about RTL+: the extension
  also fetches the poster and sends the image with the capture.
- The database and the poster files are backed up together by the existing platform backup.

**Non-Goals:**

- Showing, searching or exporting subtitles in the web app (a later story).
- Extracting words from the sentences or rating a film's difficulty for language learners (a later
  story built on `film_sentences`).
- Series and episodes, other streaming services, other subtitle languages.
- Publishing the extension to the Chrome Web Store.
- Editing film metadata or fixing TMDB matches by hand.

## Decisions

### Repository layout and modules

`server/`, `client/`, `extension/`, `test/`, `scripts/` and `.github/` follow the delivery skill.
`nlp/` is a small Python service for German language processing (see "Subtitles to sentences"). Inside
each, code is grouped by feature:

- server: `films`, `extension_keys`, `posters`, `tmdb`, `nlp` (the client for the NLP service)
- nlp: `sentences`
- client: `films`, `extension-keys`
- extension: `capture`, `options`

### API surface

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/films?q=&genre=` | platform JWT (role `readFilms`) | film list, metadata only, with `posterUrl` |
| `GET /api/genres` | platform JWT (`readFilms`) | genres linked to at least one film, sorted |
| `GET /api/films/{id}/poster?v=<hash>` | platform JWT (`readFilms`) | poster file, `Cache-Control: public, max-age=31536000, immutable` |
| `GET/POST/DELETE /api/extension-keys[/{id}]` | platform JWT (role `manageExtensionKeys`), CSRF (Fetch Metadata) | key management |
| `POST /api/extension/films` | extension key (bearer) | capture ingest |

- `POST /api/extension/films` is the only path in the forward-auth `excluded_routes`, with an exact
  path and POST only.
- CSRF is checked on every `/api` route from the browser's Fetch Metadata (`tower-sec-fetch`): a
  request another origin sends is rejected, with no token or cookie for the SPA to handle. The
  check is skipped only on that route (allowed by exact path). It carries no cookies, so cross-site
  request forgery does not apply.
- The extension sends from its service worker with a host permission for the API origin, so the API
  needs no CORS configuration. Alternative considered: sending from the page. That would need CORS on
  the API and would expose the key to RTL+ page scripts, so it was rejected.

### Data model (Diesel migrations, schema `film_tracker`)

- `films`:
  - `id` uuid primary key
  - `rtl_program_id` bigint, unique
  - `rtl_url`, `title`, `description`
  - `year` int, not null
  - `duration_seconds` int
  - `poster_path` text, nullable (relative to `STORAGE_DIRECTORY`)
  - `tmdb_id` int, nullable
  - `cast_lookup` text, not null, default `pending`, check in (`pending`, `found`, `not_found`,
    `failed`): the outcome of the latest TMDB lookup.
    - `pending`: the film was saved but the lookup has not finished (for example, the API restarted
      in between).
    - `found`: TMDB matched the film and its cast is stored.
    - `not_found`: TMDB has no movie for the title, even after the retry with the shorter title.
    - `failed`: TMDB returned an error or did not answer within 10 s.
    A text column with a check constraint rather than a PostgreSQL enum, so a new value needs no
    `ALTER TYPE`.
  - `captured_at` timestamptz
- `genres`:
  - `id` uuid primary key
  - `name` text, unique
- `film_genres`:
  - `film_id` foreign key to `films` with `on delete cascade`
  - `genre_id` foreign key to `genres`
  - `position` smallint, the order RTL+ shows the genres in
  - primary key `(film_id, genre_id)`
  - Alternative considered: a `genres` text[] column on `films`. A table gives each genre one spelling
    and one row to rename, so it was chosen like the cast.
- `actors`:
  - `id` uuid primary key
  - `tmdb_person_id` int, unique
  - `name` text
  - An actor who plays in several films is one row. The TMDB person id is the natural key, because
    names are not unique.
- `film_actors` (the main cast of a film):
  - `film_id` foreign key to `films` with `on delete cascade`
  - `actor_id` foreign key to `actors`
  - `billing_order` smallint, 0 for the top-billed actor
  - primary key `(film_id, billing_order)`, unique `(film_id, actor_id)`
  - Alternative considered: a `main_cast` text[] column on `films`. It repeats names across films and
    cannot tell two actors with the same name apart, so it was rejected.
- `film_sentences`:
  - `id` bigint generated as identity, primary key
  - `film_id` foreign key with `on delete cascade`
  - `start_ms` int, the start of the first cue the sentence comes from
  - `end_ms` int, the end of the last cue the sentence comes from
  - `text` text
  - index `(film_id, start_ms)`, for reading a film's sentences in order and for replacing them
  - A film's sentences are ordered by `(start_ms, id)`. Two sentences from the same cue share a
    `start_ms`; they are inserted in film order, so `id` keeps their order.
  - The German subtitles are stored as sentences, not as subtitle cues. A later story extracts the
    words of each film from these sentences to rate how hard the film is for a language learner.
    A cue is a display unit: it often holds half a sentence, or the ends and starts of two. A
    sentence is the unit that later word extraction and examples need. The timings let a later
    feature point to the moment in the film where a sentence is spoken. Cue ids are not stored.
  - Rows rather than one JSONB document, so the later story can query sentences without a data
    migration. Writing about 1,000 rows per capture with one batched insert is cheap.
- `extension_keys`:
  - `id` uuid primary key
  - `name`
  - `key_hash` bytea, unique
  - `created_at`
  - `last_used_at`, nullable
  - Revoking a key deletes its row.
- The film list reads the genres and the cast with sub-selects, for example
  `array(select a.name from film_actors fa join actors a … order by fa.billing_order)`, so one query
  returns each film with its genre and actor names.
- Search: `ILIKE` on `title` and `description`, or an `exists` over the film's actors with `ILIKE` on
  `actors.name`. Genre filter: an `exists` over the film's genres with `genres.name = $genre`.
  `GET /api/genres` lists only genres linked to a film, so a genre left behind by a re-capture is not
  offered. No indexes beyond the keys, because a personal catalog stays in the hundreds of rows. An
  index can be added if a measurement ever shows a need.

### Extension keys

The key is 32 random bytes, base64url-encoded. The database stores SHA-256 of the key, and the key is
looked up by that hash.

Alternative considered: AES-GCM with decrypt-and-compare. That needs an
encryption secret and scans every key on each request. A random 256-bit key does not need a slow or
salted hash.

`last_used_at` is updated on each successful capture.

### Capture flow

1. When the toolbar button is clicked, the service worker checks the tab URL against the player
   pattern. It then runs a collector function in the page's `MAIN` world with
   `chrome.scripting.executeScript`. The `MAIN` world is needed for `performance` resource entries
   and for fetching the manifest and segments as the player does. Permissions: `activeTab`, `scripting` and `storage`. The API
   origin is an optional host permission, requested when the options page is saved.
2. The collector:
   - reads the JSON-LD and the program id;
   - fetches the program page without credentials (see Context);
   - finds the stream manifest (`.mpd`) in the resource entries, the latest one;
   - fetches it and lists the German subtitle track's segments from its segment template and
     timeline, resolved against the manifest's final address;
   - fetches those segments;
   - fetches the poster from the program page's `og:image` address (the program's key art, see
     Context) and keeps it only when it is a JPEG of at
     most 1 MB, which the API takes. A poster that cannot be fetched or is not such an image is left
     out, and the film is captured without it;
   - returns plain data.
   Progress is shown with an in-page toast, like in the owner's script. The toast is attached to the
   fullscreen element when there is one.
3. The service worker POSTs the capture with the stored key and shows the result in the toast.

The parsing code is pure functions over strings or `Document` and holds the RTL+ knowledge:
- the player URL pattern;
- the kind of video: `film`, `series` or `unknown`. It is `film` only when the JSON-LD `@type` is
  `Movie` and the program page line starts with `Film`, and `series` when the JSON-LD `@type` is
  `TVEpisode`. Anything else, including the two sources disagreeing, is `unknown`. The kind is decided before any subtitle
  segment is fetched, so a series capture fails at once;
- JSON-LD to metadata, including the duration, and the program page's `og:image` to the poster
  address;
- the program page line, read from the page's embedded state, to year and genres. A page without a
  year or without a genre is a capture error that names the missing value, because the catalog's
  genre filter and the TMDB match rely on both;
- the manifest address among the resource entries, and the manifest to the German subtitle segment
  addresses. A stream without a German text track is a capture error, and so is a page that has not
  loaded a manifest yet;
- TTML to cues, including whitespace and line-break normalization;
- de-duplication and ordering of cues.

The capture sends the subtitles as the ordered list of cues, each with `startMs`, `endMs` and `text`.
Segments overlap at their edges, so a cue with the same times and text is kept once. It sends the
poster as `poster: { contentType: "image/jpeg", data: <base64> }`, not its address.

These functions are tested with Vitest unit tests (`jsdom` environment, for `DOMParser`) against
synthetic pages and segments written in the test, with a made-up film and only the parts the
parsers read. No RTL+ content is committed. Chrome API calls stay
in a thin shell.

### Films and series

Films and series episodes are told apart in the extension, because only the RTL+ pages say which is
which. Series need different handling later: an episode belongs to a season and a series, the poster
and cast belong to the series, and the TMDB lookup goes through TV search. For now only films are
handled:
- the extension stops a series or unknown capture with an error and sends nothing;
- the capture payload carries `kind: "film"`, and the API rejects any other kind, so the contract
  already names the kind when series are added.

The database has no kind column yet. Every stored row is a film, and the series story will add its
own tables (series, season, episode) rather than a flag on `films`.

### Ingest on the API

The handler is one deep module, `films::capture`.

1. It validates the payload: the `kind` is `film`, the program id, title, year, at least one genre and at least one cue
   with non-empty text are present, every cue has `startMs <= endMs`, and a poster, when present, is a JPEG
   (`image/jpeg`, starting with the JPEG signature) of at most 1 MB. It
   turns the cues into sentences through the NLP service (see below). If the NLP service fails or
   does not answer within 30 s, the capture fails with a clear error and nothing is saved, because
   a film without its sentences is of no use; the owner captures again.
2. It writes the poster before the transaction to a temporary file in `posters/`, then renames it
   to `posters/<programId>-<sha256 prefix>.jpg`. The content hash in the name gives each poster
   version its own immutable URL. After the transaction commits, the old poster file is deleted. A
   capture without a poster keeps the stored one. If the file cannot be written, the capture is
   saved without a new poster.
   Only JPEG is accepted because it is all RTL+ serves today, and posters are served from the app's
   own origin. A type is added when RTL+ starts serving it.
3. In one transaction it upserts the film on `rtl_program_id` with `cast_lookup = pending`, upserts
   its genres on `name`, and replaces its `film_genres` rows and its sentences.
4. It looks up the cast on TMDB after the commit, synchronously, with a 10 s budget, and records the
   outcome in `cast_lookup`:
   - `found`: in one transaction it updates `tmdb_id`, upserts the actors on `tmdb_person_id`
     (taking the latest name) and replaces the film's `film_actors` rows. Actors left without films
     are kept; they are a few rows and may come back in a later capture.
   - `not_found`: it clears `tmdb_id` and the film's `film_actors` rows, because TMDB no longer
     matches the film.
   - `failed`: it leaves `tmdb_id` and the cast from an earlier capture as they are, because a
     TMDB outage says nothing about the film. The error is logged with the film id.

The request takes up to about 25 s, which is fine for a one-click personal tool.

The response reports the film id, the sentence count, `posterSaved` and `castLookup` (`found`,
`notFound` or `failed`). The film list also returns `castLookup` for each film, so the web app can
say why a film has no cast.

Alternative considered: a background job queue for the poster and the cast. It adds state, retries
and moving parts for no user benefit at this scale, and a re-capture already retries both.

TMDB matching is two pure functions, the search titles and the choice among the results, plus a thin
HTTP client:
- search 1 is `GET /3/search/movie?query=<title>&language=de-DE`, without `year`;
- search 2, only when search 1 picks no movie and the title contains " - ", uses the part before it;
- from each search's results the choice takes the movie whose `title` (German) or `original_title`
  equals the searched title, compared in lower case with punctuation and spacing ignored, and
  released nearest the film's year (TMDB's order breaks a tie). Without such a movie it takes the
  first result, only when its `release_date` year is at most one year from the film's year. A result
  without a release date is never taken by year;
- then `GET /3/movie/{id}/credits` and the first 5 cast members by `order`, each with its person `id`
  and `name`.

The year is not a search filter. TMDB's `year` keeps only movies with a release in that year, and
RTL+ often gives a different year (the German TV premiere, or a year off): in a check of 36 RTL+
films, the year filter missed 2 films and matched 1 wrong one ("Jumper", 2007 on RTL+, 2008 on TMDB,
matched an unrelated 2007 film), and the choice above matched all 36.

### Subtitles to sentences

Splitting on `.`, `!` and `?` alone cuts "Dr. Müller", "z. B." or "am 3. Mai" into two sentences.
German abbreviations, ordinals and dates need a trained model, so sentence splitting uses spaCy with
its German pipeline `de_core_news_md`. Its parser decides the sentence boundaries, and its tokenizer
knows German abbreviations.

spaCy runs in its own service, `nlp/`, because it is a Python library:
- Python with FastAPI, spaCy and `de_core_news_md`, at pinned versions. The model is installed into
  the image at build time from its release wheel, so the service never downloads anything at runtime.
- There is no official spaCy Docker image: Explosion's own `spacy-services` repository is archived,
  and the community images are on old spaCy versions. The image is built in this repo from a
  `python:<version>-slim` base, runs as a non-root user with a read-only root filesystem, like the API.
- `POST /sentences` takes the ordered cue texts and returns the sentences, each with its text and the
  index of its first and last cue. `GET /healthz` reports healthy once the model is loaded.
- It is only reachable inside the cluster, from the API. It has no route, no sign-in and no database.
  `deploy.sh` deploys it as release `film-tracker-nlp` with the `python-app` chart (see Risks), and
  the API reaches it through that release's Service.

The splitting is a function `sentences.split(nlp, cue_texts)`:
1. Cue texts are joined with a space, remembering where each cue starts in the joined text, so a
   sentence can run across cues.
2. Before parsing, an ellipsis that ends a cue and one that starts the next cue (`…`/`...`) are
   removed, because they mean the sentence continues. A speaker dash (`- ` or `– `) at the start of a
   cue, or after `.`, `!`, `?` or `…`, is replaced by a sentence break, because a new speaker starts a
   new sentence.
3. spaCy splits the text into sentences. Each sentence's first and last character are mapped back to
   cue indexes.
4. Whitespace is collapsed and sentences without letters or digits are dropped.

It is tested with pytest against the real model, with real German subtitle lines, one test per rule
and per abbreviation case.

The API's `nlp` module is a thin HTTP client. `films::capture` turns each returned sentence into a
row: `start_ms` from its first cue, `end_ms` from its last cue.

Alternatives considered:
- Rules in Rust, by hand or with LanguageTool's SRX rules (the `srx` crate). They need no extra
  service but handle abbreviations only from a fixed list, and the `srx` crate is no longer updated.
- SaT (`wtpsplit`), a transformer model that splits sentences. It is more accurate on text without
  punctuation, which subtitles rarely are, but the model is much larger and only splits sentences.
- spaCy is the one tool that also gives what the later word-extraction story needs: each word's
  lemma, its part of speech and the separable verb particles (`svp`), so "ruft … an" can become
  "anrufen". That story adds an endpoint to the same service.

### Configuration

Values come from Key Vault in production and from environment variables in tests. The API refuses
to start if any is missing, as the delivery skill requires.

Settings:
- `db-url`, `db-username`, `db-password`
- `tmdb-api-key`
- `STORAGE_DIRECTORY`
- `TMDB_BASE_URL`
- `NLP_URL` (the in-cluster address of the NLP service)

`TMDB_BASE_URL` lets the end-to-end pod point at a mock. The image is the same in
every environment.

### Hostname

The app is served at `film.<dns zone>`. p07's `film_tracker.tf` sets it. Nothing in this repo depends on the value: deployment
reads `hostname` from Key Vault.

### Storage and backup

- p07 adds `kubernetes_persistent_volume_v1` `film-tracker-app` and `film-tracker-backup`, both
  `hostPath /data/film-tracker` with reclaim policy `Retain`.
- `deploy.sh` mounts the PVC `film-tracker-pvc` at `/app/storage`.
- `backup.tf` adds schema `film_tracker` with `folderBackups /app/storage/film-tracker`,
  `createPlainDump = true` and `excludeTables = ["extension_keys"]`. After a restore, keys are
  re-created.
- postgres-azure-backup mounts `film-tracker-backup` at `/app/storage/film-tracker`.

### Testing

Testing follows the `testing` skill. Every behavior is
verified by e2e tests in `test/` against the Podman test pod, which `podman kube play` starts
(`scripts/pod_up.sh`). Unit tests exist only for the complex utilities: the RTL+ parsers (Vitest),
`sentences.split` (pytest) and the TMDB query plan (`cargo test`). There are no component tests and no
MSW.

Besides what the delivery skill puts in it (Traefik, PostgreSQL, the server image, mock OIDC and
nginx for `client/dist`), the test pod contains:
- the real NLP service image, since it is ours and deterministic;
- a mock TMDB (search and credits) that answers by title: a match, a fallback match, no match, and
  two films sharing an actor. Control endpoints switch it to failing or to answering after the
  budget;
- a mock RTL+ static server with player and program pages for each capture scenario, the program
  line in embedded state as RTL+ sends it to a signed-in visitor, a DASH manifest the player page
  loads when its film "starts", TTML segments,
  and posters on the image host (a JPEG, an HTML page, an unavailable one), all synthetic like the
  parser tests' pages (no content copied from RTL+). The extension tests route the image host to
  it too. A control endpoint changes a film between captures, for the re-capture tests.

Each mock has `POST /reset`. PostgreSQL and the mocks' control ports are published on the host for the
test helpers. Traefik on `:8150` stays the only entry point to the app.

The suite in `test/` has two kinds of tests, run one at a time:
- `ui` tests in Playwright Test (Chromium). They open the app as a real top-level page with
  `page.goto` and drive it with role-based locators and web-first assertions. Extension tests use a
  fixture that launches Chromium with `launchPersistentContext` and `--load-extension`, and route
  `https://plus.rtl.de/**` to the mock with `context.route`. Each test clicks the action and checks
  the result in the toast and in the SPA;
- `api` tests in Vitest in Node, which call `http://localhost:8150/api` with `fetch` and a token from
  the mock OIDC provider, or an extension key.

Before every test, `resetState` truncates the `film_tracker` tables (except Diesel's migration table),
empties poster storage and resets the mocks (a Playwright auto fixture, and a Vitest `beforeEach`).
For `ui` tests, `signIn` then stands in for the gateway with a real mock JWT on the browser context.
Tests arrange data with `db.ts` functions such as `createFilm` and act through the UI or the API.
They assert through the UI first, and with `db.ts` functions for outcomes that are stored but not
shown, such as sentences. The test for an unavailable NLP service pauses the NLP container
and resumes it in `finally`.

### Work in other repositories

Tasks for `p07`, `k8s-helm-charts` and `postgres-azure-backup` are carried out as PRs in those repos. Their task group
here is ticked in a small Film Tracker PR that links the external PR. That keeps the
one-task-per-PR gate meaningful.

## Risks / Trade-offs

- [RTL+ changes its markup, JSON-LD, embedded state or manifest] → All RTL+ parsing is in the extension's pure
  parsers with unit tests on synthetic pages. A breakage shows up as a clear capture error, and the fix is an
  extension release with no API change.
- [The `hostPath` folder is root-owned, but the API runs as UID 65532 with a read-only root
  filesystem] → p07 must create `/data/film-tracker` owned by 65532:65532. `fsGroup` does not apply to `hostPath`. The deploy task checks this
  with a write at startup: `/healthz` fails if the storage directory is not writable.
- [TMDB picks the wrong movie for generic German titles] → An equal title is preferred, nearest in
  year, and a result with another title is taken only from a year at most one apart. A film missing
  from TMDB but sharing its title with an older movie still gets that movie's cast. A wrong match
  only affects the cast, and the TMDB id is stored so a manual correction feature can be added later.
- [Subtitle segment URLs expire or need the session] → Segments are fetched in the page, inside the
  owner's own session, right after playback, the same way as the proven script.
- [Large capture payloads (about 1,500 cue texts, roughly 100 KB, and a poster of about 200 KB in
  base64)] → Raise the JSON body limit for the ingest route to 5 MB. A poster of the 1 MB maximum
  is about 1.4 MB in base64, which still fits.
- [spaCy splits a sentence wrongly, for example in short, colloquial subtitle lines] → Its German
  parser scores about 95% F1 on sentence boundaries. A wrong split keeps the same words, so the later
  difficulty rating is barely affected. A re-capture re-splits the film after a model upgrade.
- [The NLP service needs much more memory than the API (spaCy and the model take a few hundred MB)]
  → The model is loaded once at startup; memory requests and limits are set from measured usage, as
  the delivery skill requires.
- [No platform chart for an internal Python service: the existing app charts always create a public
  route] → A `k8s-helm-charts` PR adds a `python-app` chart on the shared app library, whose route can
  be turned off.
- [Losing an extension key] → It is shown once. The owner revokes it and creates a new one.

## Migration Plan

The project is new, so there is no data to migrate.

1. Merge the skills PR (#10).
2. p07 apply.
3. Deploy the NLP service, the API and the SPA through the pipeline.
4. Create a key in the SPA.
5. Install the extension from the release zip and configure it.
6. Merge the postgres-azure-backup PR.

Rollback: redeploy the previous image tags. Migrations are forward-only and additive.

## Open Questions

None.
