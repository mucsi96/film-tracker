# Design

## Context

- The repo has no application code yet. `DESIGN.md`, `design/shadcn-theme.css` and the skills are all
  there is. The `delivery` skill (PR #6) is the contract for CI, hosting and deployment. Its templates
  are copied, not rewritten.
- The platform is described in the `p07` repo. Film Tracker is not registered there: it has no
  database schema, Key Vault, namespace, workload identity, app registrations, forward auth or volumes.
  Everything the delivery skill reads from Key Vault (`db-url`, `hostname`, `forward-auth-config`, …)
  has to be created there first.
- Platform patterns used as references:
  - learn-language stores files under `STORAGE_DIRECTORY=/app/storage` on a PVC bound to a
    `hostPath` persistent volume.
  - p07 declares a second persistent volume on the same `hostPath` for the backup app and lists the
    folder in `backup.tf` under `folderBackups`.
  - postgres-azure-backup mounts that backup volume under `/app/storage/<app>`.
  - Key-authenticated endpoints bypass the platform sign-in through `excluded_routes` of the p07
    forward-auth module (learn-language) and authenticate in the backend (training-log-pro).
- What RTL+ exposes:
  - The player page address carries the program id (`-p_<id>`).
  - The player page has `schema.org/Movie` JSON-LD with `name`, `description`, `duration` (ISO 8601)
    and `image` (on `images-fio.rtlde.bedrock.tech`).
  - The public program page (`/<slug>-p_<id>`) shows `Film • <genre…> • <year> • <runtime>`.
  - Subtitles are TTML inside `textstream_<lang>=<n>-<startMs>.dash` segments, already parsed by the
    owner's existing script.
  - RTL+ has no cast data.

## Goals / Non-Goals

**Goals:**

- One deployable walking skeleton per the delivery skill: Rust API, static SPA, MV3 extension.
- All RTL+-specific knowledge lives in the extension. The API knows nothing about RTL+ pages, only
  the poster host it is allowed to download from.
- The database and the poster files are backed up together by the existing platform backup.

**Non-Goals:**

- Showing, searching or exporting subtitles in the web app (a later story).
- Series and episodes, other streaming services, other subtitle languages.
- Publishing the extension to the Chrome Web Store.
- Editing film metadata or fixing TMDB matches by hand.

## Decisions

### Repository layout and modules

`server/`, `client/`, `extension/`, `test/`, `scripts/` and `.github/` follow the delivery skill. Inside
each, code is grouped by feature:

- server: `films`, `extension_keys`, `posters`, `tmdb`
- client: `films`, `extension-keys`
- extension: `capture`, `options`

### API surface

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/films?q=&genre=` | platform JWT (role `readFilms`) | film list, metadata only, with `posterUrl` |
| `GET /api/genres` | platform JWT (`readFilms`) | distinct genres, sorted |
| `GET /api/films/{id}/poster?v=<hash>` | platform JWT (`readFilms`) | poster file, `Cache-Control: public, max-age=31536000, immutable` |
| `GET/POST/DELETE /api/extension-keys[/{id}]` | platform JWT (role `manageExtensionKeys`), CSRF | key management |
| `POST /api/extension/films` | extension key (bearer) | capture ingest |

- `POST /api/extension/films` is the only path in the forward-auth `excluded_routes`, with an exact
  path and POST only.
- CSRF checks are skipped only on that route. It carries no cookies, so cross-site request forgery
  does not apply.
- The extension sends from its service worker with a host permission for the API origin, so the API
  needs no CORS configuration. Alternative considered: sending from the page. That would need CORS on
  the API and would expose the key to RTL+ page scripts, so it was rejected.

### Data model (SeaORM migrations, schema `film_tracker`)

- `films`:
  - `id` uuid primary key
  - `rtl_program_id` bigint, unique
  - `rtl_url`, `title`, `description`
  - `year` int, nullable
  - `genres` text[]
  - `duration_seconds` int
  - `poster_path` text, nullable (relative to `STORAGE_DIRECTORY`)
  - `tmdb_id` int, nullable
  - `main_cast` text[]
  - `captured_at` timestamptz
- `subtitle_cues`:
  - `film_id` foreign key with `on delete cascade`
  - `position` int
  - `cue_id` text
  - `start_ms` int, `end_ms` int
  - `text` text
  - primary key `(film_id, position)`
  - Rows rather than one JSONB document, so the next story (working with subtitles) can query cues
    without a data migration. Writing about 1,000 rows per capture with one batched insert is cheap.
- `extension_keys`:
  - `id` uuid primary key
  - `name`
  - `key_hash` bytea, unique
  - `created_at`
  - `last_used_at`, nullable
  - Revoking a key deletes its row.
- Search: `ILIKE` on `title`, `description` and `array_to_string(main_cast)`. Genre filter:
  `genres @> array[$genre]`. No indexes, because a personal catalog stays in the hundreds of rows.
  An index can be added if a measurement ever shows a need.

### Extension keys

The key is 32 random bytes, base64url-encoded. The database stores SHA-256 of the key, and the key is
looked up by that hash.

Alternative considered: training-log-pro's AES-GCM with decrypt-and-compare. That needs an
encryption secret and scans every key on each request. A random 256-bit key does not need a slow or
salted hash.

`last_used_at` is updated on each successful capture.

### Capture flow

1. When the toolbar button is clicked, the service worker checks the tab URL against the player
   pattern. It then runs a collector function in the page's `MAIN` world with
   `chrome.scripting.executeScript`. The `MAIN` world is needed for `performance` resource entries
   and same-origin segment fetches. Permissions: `activeTab`, `scripting` and `storage`. The API
   origin is an optional host permission, requested when the options page is saved.
2. The collector:
   - reads the JSON-LD and the program id;
   - fetches the program page;
   - finds the `textstream_deu` base URL in the resource entries;
   - fetches the segments in 60-second steps up to the video duration;
   - returns plain data.
   Progress is shown with an in-page toast, like in the owner's script. The toast is attached to the
   fullscreen element when there is one.
3. The service worker POSTs the capture with the stored key and shows the result in the toast.

The parsing code is pure functions over strings or `Document` and holds the RTL+ knowledge:
- the player URL pattern;
- JSON-LD to metadata, including ISO 8601 durations;
- the program page line to year and genres;
- TTML to cues, including whitespace and line-break normalization;
- de-duplication and ordering of cues.

These functions are tested in Vitest Browser Mode against trimmed HTML and TTML fixtures taken from
real pages. Chrome API calls stay in a thin shell.

### Ingest on the API

The handler is one deep module, `films::capture`.

1. It validates the payload: the program id, title and at least one cue are present, and the poster
   URL is HTTPS on the configured host.
2. It downloads the poster before the transaction, with a 10 s timeout, a 10 MB cap and an
   `image/*` content-type check. The file is written to a temporary file in `posters/` and renamed
   to `posters/<programId>-<sha256 prefix>.<ext>`. The content hash in the name gives each poster
   version its own immutable URL. After the transaction commits, the old poster file is deleted.
3. In one transaction it upserts the film on `rtl_program_id` and replaces the cues.
4. It looks up the cast on TMDB after the commit, synchronously, with a 10 s budget, and updates
   `tmdb_id` and `main_cast`.

The request takes up to about 20 s, which is fine for a one-click personal tool.

The response reports the film id, the cue count, `posterSaved` and `castFound`.

Alternative considered: a background job queue for the poster and the cast. It adds state, retries
and moving parts for no user benefit at this scale, and a re-capture already retries both.

TMDB matching is a pure function from a film to a list of search queries, plus a thin HTTP client:
- query 1 is `GET /3/search/movie?query=<title>&year=<year>&language=de-DE`;
- query 2, only when the title contains " - ", uses the part before it;
- then `GET /3/movie/{id}/credits` and the first 5 cast members by `order`.

### Configuration

Values come from Key Vault in production and from environment variables in tests. The API refuses
to start if any is missing, as the delivery skill requires.

Settings:
- `db-url`, `db-username`, `db-password`
- `tmdb-api-key`
- `STORAGE_DIRECTORY`
- `POSTER_HOST` (`images-fio.rtlde.bedrock.tech` in production)
- `TMDB_BASE_URL`

`POSTER_HOST` and `TMDB_BASE_URL` let the end-to-end pod point at mocks. The image is the same in
every environment.

### Storage and backup

These follow learn-language, library and cooking exactly:

- p07 adds `kubernetes_persistent_volume_v1` `film-tracker-app` and `film-tracker-backup`, both
  `hostPath /data/film-tracker` with reclaim policy `Retain`.
- `deploy.sh` mounts the PVC `film-tracker-pvc` at `/app/storage`.
- `backup.tf` adds schema `film_tracker` with `folderBackups /app/storage/film-tracker`,
  `createPlainDump = true` and `excludeTables = ["extension_keys"]`. After a restore, keys are
  re-created.
- postgres-azure-backup mounts `film-tracker-backup` at `/app/storage/film-tracker`.

### End-to-end tests

The Podman test pod from the delivery skill also contains:
- a mock TMDB (search and credits);
- a mock RTL+ static server with the player page, the program page, TTML segments and a poster.

Playwright launches Chromium with the unpacked extension. Requests to `https://plus.rtl.de/**` are
routed to the mock with `context.route`. The test then clicks the action and checks the result in the
SPA.

### Work in other repositories

Tasks for `p07` and `postgres-azure-backup` are carried out as PRs in those repos. Their task group
here is ticked in a small Film Tracker PR that links the external PR. That keeps the
one-task-per-PR gate meaningful.

## Risks / Trade-offs

- [RTL+ changes its markup, JSON-LD or segment naming] → All RTL+ parsing is in the extension's pure
  parsers with fixture tests. A breakage shows up as a clear capture error, and the fix is an
  extension release with no API change.
- [The `hostPath` folder is root-owned, but the API runs as UID 65532 with a read-only root
  filesystem] → p07 must create `/data/film-tracker` owned by 65532:65532. Follow how the library and
  cooking folders are prepared. `fsGroup` does not apply to `hostPath`. The deploy task checks this
  with a write at startup: `/healthz` fails if the storage directory is not writable.
- [TMDB picks the wrong movie for generic German titles] → The year narrows the search. A wrong match
  only affects the cast, and the TMDB id is stored so a manual correction feature can be added later.
- [Subtitle segment URLs expire or need the session] → Segments are fetched in the page, inside the
  owner's own session, right after playback, the same way as the proven script.
- [Large capture payloads (about 1,500 cues, roughly 150 KB)] → Raise the JSON body limit for the
  ingest route to 5 MB.
- [Losing an extension key] → It is shown once. The owner revokes it and creates a new one.

## Migration Plan

The project is new, so there is no data to migrate.

1. Merge PR #6.
2. p07 apply.
3. Deploy the API and SPA through the pipeline.
4. Create a key in the SPA.
5. Install the extension from the release zip and configure it.
6. Merge the postgres-azure-backup PR.

Rollback: redeploy the previous image tags. Migrations are forward-only and additive.

## Open Questions

- Subdomain prefix for the app, for example `films.<dns zone>`. This is set only in
  `film_tracker.tf`, and nothing in this repo depends on its value.
