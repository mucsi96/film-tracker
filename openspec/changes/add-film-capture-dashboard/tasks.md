# Tasks

Testing follows the `testing` skill. Every behavior is
verified by e2e tests in `test/` against the Podman test pod (`podman kube play`): `ui` tests in
Playwright Test, and `api` tests in Vitest that call `http://localhost:8150/api`. State is reset
before every test, and each test arranges its data through the `db.ts` functions. Unit tests are written only for the complex utilities named below. There
are no component tests and no MSW.

## 1. Film list, end to end in CI

- [x] 1.1 Add `server/` from the delivery templates (Actix Web on Tokio per the `rust-actix-web` skill, `--version`, `/healthz` checking DB access and migrations), with a Diesel migration and the generated `src/schema.rs` for `films`, `genres`, `film_genres`, `actors`, `film_actors` and `film_sentences` (identity id, `start_ms`, `end_ms`, index on `(film_id, start_ms)`); verify `cargo fmt --check`, `cargo clippy -D warnings` and `cargo test` pass, and the image runs `--version`
- [x] 1.2 Add the Podman test pod, `scripts/pod_up.sh` / `pod_down.sh`, `scripts/install_dependencies.sh`, `rust-toolchain.toml`, `.nvmrc` and `test/` from the delivery templates (mock OIDC, PostgreSQL, Traefik, the server image, nginx for `client/dist`). In `test/`, set up the harness from the `testing` skill: `ui` and `api` projects run one file at a time, `openApp`, `tableData`, the `signIn`/`signOut` commands with a real token from the mock OIDC provider, a `resetState` command run before every test (truncate the `film_tracker` tables except Diesel's migration table, empty poster storage, reset the mocks), and a `createFilm` command that inserts a film with its genres and cast into the pod's PostgreSQL (published on a host port for the tests); verify `scripts/pod_up.sh` brings every container to healthy and `npm test` in `test/` runs
- [x] 1.3 Implement `GET /api/films?q=&genre=` and `GET /api/genres` with platform JWT validation (signature, issuer, audience, expiry, role `readFilms`), test-first with API tests against the pod: ordering, genres and cast in billing order per film, case-insensitive search over title, description and actor names, genre filter, genre list without genres no film has, combination of both, no sentence text in responses, request without a valid JWT rejected
- [x] 1.4 Add `client/` (React, Vite `base: './'`, TanStack Query, shadcn/ui themed from `design/shadcn-theme.css`) with the film list page: poster placeholder, title, year, genres, duration, cast, empty state, "no films match" state, search box and genre select kept in the URL; test-first with `ui` tests against the pod for each `film-catalog` UI scenario, comparing the list with `tableData`
- [x] 1.4a Move the `ui` tests from Vitest Browser Mode to Playwright Test (`playwright.config.ts`, a `fixtures.ts` that resets state and signs the browser context in, `page.goto` instead of the `openApp` iframe, no `--disable-web-security`, no browser commands), keep the `api` tests on Vitest in Node, and update the `testing` skill; verify `npm test` in `test/` passes against the pod
- [ ] 1.5 Add `.github/workflows/pipeline.yml` (check-server, build-server-image, build-client, test-e2e only; no publish or deploy yet; test-e2e runs `npm test` in `test/` and uploads `test/test-results` and `test/playwright-report`) and `.github/dependabot.yml`; verify the pipeline is green on the PR

## 2. Register Film Tracker on the platform (p07 PR)

- [ ] 2.1 In `p07`, add `film_tracker.tf` with the app hostname `film.<dns zone>`: Postgres schema `film_tracker`, `setup_app_base` with `db-url`/`db-username`/`db-password` and app secret `tmdb-api-key`, API registration with roles `readFilms` and `manageExtensionKeys` and workload identity `film-tracker-api-workload-identity`, web registration, static website storage, forward auth with `excluded_routes` for `POST /api/extension/films`; verify `terraform plan` shows only additions
- [ ] 2.2 In `p07`, add persistent volumes `film-tracker-app` and `film-tracker-backup` (`hostPath /data/film-tracker`, `Retain`), make sure the node folder is owned by 65532:65532, and add the `film_tracker` entry to `backup.tf` (`folderBackups /app/storage/film-tracker`, `excludeTables ["extension_keys"]`); verify `terraform plan` and that the folder exists with the right owner after apply
- [ ] 2.3 Store the TMDB API key in the Key Vault secret referenced by 2.1, apply p07, and verify the Film Tracker Key Vault contains `hostname`, `db-url`, `forward-auth-config`, `client-storage-config` and `tmdb-api-key`; tick this group in a Film Tracker PR that links the p07 PR

## 3. Deploy the film list to production

- [ ] 3.1 Add publish-server, publish-client and deploy jobs, `scripts/deploy.sh`, `scripts/pull_kubeconfig.sh` and `scripts/prepare-client.mjs` (+ its test) from the delivery templates, with the `rust-app` release mounting PVC `film-tracker-pvc` (volume `film-tracker-app`) at `/app/storage` and setting `STORAGE_DIRECTORY`; mount a writable storage volume in the test pod too; pin chart versions from the chart index; verify the pipeline deploys on merge
- [ ] 3.2 Make `/healthz` also fail when `STORAGE_DIRECTORY` is not writable; verify by starting the server container once with a read-only storage directory and seeing it stay unready, and verify the deployed pod is ready and the production SPA shows the empty film list after sign-in

## 4. Extension keys

- [ ] 4.1 Add the `extension_keys` migration and `GET/POST/DELETE /api/extension-keys` (role `manageExtensionKeys`, CSRF), storing only SHA-256 hashes; test-first with API tests against the pod: key shown once, empty name rejected, list shows name/created/last used, an extension key cannot call these endpoints
- [ ] 4.2 Add the extractor that authenticates extension endpoints by bearer key (identical rejection for missing, malformed, unknown and revoked keys, updates `last_used_at`) and a placeholder `POST /api/extension/films` that only authenticates; test-first with API tests against the pod for every `extension-auth` rejection scenario, `last_used_at` shown in the key list, and the `film-catalog` scenario "Request with an extension key is rejected"
- [ ] 4.3 Add the "Extension keys" page in the SPA (create with copy-once dialog, list, revoke with confirmation); test-first with browser e2e tests against the pod: create a key and see it once, use it against `POST /api/extension/films`, revoke it with confirmation, and see the revoked key rejected

## 5. Chart for internal Python services (k8s-helm-charts PR)

- [ ] 5.1 In `k8s-helm-charts`, add a `python-app` chart on the shared app library (non-root, read-only root filesystem, `/healthz` probes, like `rust-app`) whose HTTPRoute can be turned off, and publish it to the chart index; verify `helm template` with the route off renders no HTTPRoute, and tick this group in a Film Tracker PR that links the chart PR

## 6. German sentence splitting service

- [ ] 6.1 Add `nlp/` (Python, FastAPI, spaCy and `de_core_news_md` at pinned versions, model wheel installed at image build) with `sentences.split(nlp, cue_texts)` returning each sentence's text and first and last cue index, `POST /sentences` and `GET /healthz`. `sentences.split` is a complex utility: test it first with pytest unit tests against the real model for each `Subtitles are stored as sentences` rule, including abbreviations, ordinals and dates
- [ ] 6.2 Add the `nlp/` Dockerfile (slim Python base, non-root, read-only root filesystem, no runtime downloads), add it to the test pod, and add check-nlp, build-nlp-image and publish-nlp jobs to the pipeline; verify the image starts with a read-only root filesystem and the pod waits for its `/healthz`
- [ ] 6.3 Deploy it from `scripts/deploy.sh` as release `film-tracker-nlp` with the `python-app` chart (route off, memory requests and limits from measured usage, with a comment); verify the pod is ready in production and is not reachable from outside the cluster

## 7. Capture a film from the extension

- [ ] 7.1 Add the API's `nlp` client (`NLP_URL` required at startup, 30 s timeout) and the mapping from returned sentences to rows (`start_ms` of the first cue, `end_ms` of the last cue); verified through 7.2's API tests, which read the stored sentences back with a `db.ts` function
- [ ] 7.2 Implement `POST /api/extension/films` ingest (validation, upsert on `rtl_program_id`, genre upsert and `film_genres` replacement, sentence replacement, all in one transaction, 5 MB body limit, response with film id and sentence count); test-first with API tests against the pod for successful capture (film in the list, and its stored sentences read back with `getFilmSentences` from `db.ts`), invalid capture (a kind other than `film`, a missing year, no genre, a cue ending before it starts), NLP service unavailable (the test pauses the NLP container and resumes it in `finally`; nothing saved, checked with a `db.ts` function) and re-capture (genres and sentences replaced)
- [ ] 7.3 Add `extension/` (MV3) with the pure RTL+ parsers (player URL, kind of video as `film`, `series` or `unknown` from the JSON-LD type and the program page line, JSON-LD and ISO 8601 duration, program page year and genres with an error naming a missing year or genre, TTML to normalized cues, de-duplication and ordering, capture payload with `kind: "film"` and the ordered cues: `startMs`, `endMs` and `text`). These are complex utilities: test them first with Vitest unit tests (`jsdom` environment for `DOMParser`) against trimmed fixtures from real RTL+ pages, including a real series episode page to confirm the series markers (update the design's RTL+ context if they differ)
- [ ] 7.4 Add a mock RTL+ server to the test pod with `POST /reset` (a film player page, a series episode, a page whose kind cannot be told, program pages without a year and without a genre, a film with subtitles never turned on, and a non-player page) and the extension shell: options page (API address with optional host permission, key in `chrome.storage.local`), toolbar action running the collector in the `MAIN` world, in-page progress and result toast, and the POST from the service worker; test-first with Playwright e2e tests whose fixture loads the unpacked extension (`launchPersistentContext`), route `https://plus.rtl.de/**` to the mock, and check a successful capture appearing in the SPA list plus the "not a player page", "series episode is refused", "kind cannot be told", "program page has no year or genre", "subtitles never turned on", "not configured" and "key rejected" scenarios
- [ ] 7.5 Add `build-extension` and `publish-extension` (zip attached to the `extension-<N>` release) to the pipeline, with the e2e job loading the built extension; verify the zip loads with "Load unpacked"
- [ ] 7.6 Document installing and configuring the extension in `README.md`; verify by following the steps on Windows Chrome against production with a real film

## 8. Posters

- [ ] 8.1 Download the poster during ingest (HTTPS on `POSTER_HOST` only, `image/*` only, 10 MB cap, 10 s timeout), write via temp file and rename to `posters/<programId>-<hash>.<ext>`, delete the previous file after commit, keep the capture when the download fails, and report `posterSaved`; add poster responses to the mock RTL+ image host in the pod (an image, an HTML page, an unavailable path); test-first with API tests against the pod for a saved poster, wrong host, HTML response, unavailable host and re-capture (one poster file, latest image)
- [ ] 8.2 Serve `GET /api/films/{id}/poster` with immutable caching and return a versioned `posterUrl` in the film list; show posters in the SPA with the placeholder fallback; test-first with e2e tests against the pod: the poster is served with immutable caching, its URL changes after a re-capture with a new image, and the list shows the poster or the placeholder

## 9. Back up posters with the database (postgres-azure-backup PR)

- [ ] 9.1 In `postgres-azure-backup` `scripts/deploy.sh`, mount PVC `film-tracker-backup-pvc` (volume `film-tracker-backup`) at `/app/storage/film-tracker`; after deploy, verify that a new Film Tracker backup contains the database dump and the poster files, and tick this group in a Film Tracker PR that links that PR

## 10. Main cast from TMDB

- [ ] 10.1 Add a mock TMDB (search and credits) to the test pod with `POST /reset`, answering by title (a match, a match only for the part before " - ", no match, two films sharing an actor) and control endpoints that switch it to failing or to answering after the 10 s budget. Add a migration for `films.cast_lookup` (existing films get `pending`) and implement the TMDB lookup after ingest commit (query plan as a pure function, search with title, year and `de-DE`, fallback to the part before " - ", first 5 cast by billing order, actors upserted on TMDB person id and the film's `film_actors` replaced in one transaction, 10 s budget, outcome stored in `films.cast_lookup` (`pending` on save, then `found`, `not_found` or `failed`; `failed` keeps an earlier cast), `castLookup` in the capture response and in the film list, refuse to start without `tmdb-api-key` and `TMDB_BASE_URL`). The query plan is a complex utility: test it first with unit tests. Test the rest first with API tests against the pod for match, fallback match, no match, timeout, timeout on a re-capture keeping the earlier cast, a retry after a failure, an actor shared by two films and a re-capture with a changed cast
- [ ] 10.2 Show the lookup outcome: the extension's result toast says when no cast was found or the lookup failed, and a film list entry without a found cast says why, with "capture again to retry" for a failed or unfinished lookup; test-first with e2e tests against the pod that capture through the extension and check the toast and the SPA list for each `The lookup outcome is recorded and shown` scenario, including the cast shown for a matched film
- [ ] 10.3 Verify with a real capture in production that the cast appears

## Workflow follow-up

- Archive the change after all groups are merged and the production capture works.
