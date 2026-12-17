# Tasks

## 1. Film list, end to end in CI

- [ ] 1.1 Add `server/` from the delivery templates (Actix Web on Tokio per the `rust-actix-web` skill, `--version`, `/healthz` checking DB access and migrations), with a Diesel migration and the generated `src/schema.rs` for `films`, `genres`, `film_genres`, `actors`, `film_actors` and `film_sentences` (identity id, `start_ms`, `end_ms`, index on `(film_id, start_ms)`); verify `cargo fmt --check`, `cargo clippy -D warnings` and `cargo test` pass
- [ ] 1.2 Implement `GET /api/films?q=&genre=` and `GET /api/genres` with platform JWT validation (signature, issuer, audience, expiry, role `readFilms`), test-first against a real PostgreSQL: ordering, genres and cast in billing order per film, case-insensitive search over title, description and actor names, genre filter, genre list without genres no film has, combination of both, no sentence text in responses, request without a valid JWT rejected
- [ ] 1.3 Add `client/` (React, Vite `base: './'`, TanStack Query, shadcn/ui themed from `design/shadcn-theme.css`) with the film list page: poster placeholder, title, year, genres, duration, cast, empty state, "no films match" state, search box and genre select kept in the URL; verify with Vitest Browser Mode tests for each `film-catalog` scenario
- [ ] 1.4 Add the Podman test pod, `scripts/pod_up.sh` / `pod_down.sh`, `scripts/install_dependencies.sh`, `rust-toolchain.toml`, `.nvmrc` and `test/` from the delivery templates (mock OIDC, PostgreSQL, Traefik, nginx for `client/dist`); write an e2e test that inserts two films and checks the list, search and genre filter in the browser; verify `npm test` in `test/` passes locally
- [ ] 1.5 Add `.github/workflows/pipeline.yml` (check-server, build-server-image, build-client, test-e2e only; no publish or deploy yet) and `.github/dependabot.yml`; verify the pipeline is green on the PR

## 2. Register Film Tracker on the platform (p07 PR)

- [ ] 2.1 In `p07`, add `film_tracker.tf` modelled on `learn_language.tf`, with the app hostname `film.<dns zone>`: Postgres schema `film_tracker`, `setup_app_base` with `db-url`/`db-username`/`db-password` and app secret `tmdb-api-key`, API registration with roles `readFilms` and `manageExtensionKeys` and workload identity `film-tracker-api-workload-identity`, web registration, static website storage, forward auth with `excluded_routes` for `POST /api/extension/films`; verify `terraform plan` shows only additions
- [ ] 2.2 In `p07`, add persistent volumes `film-tracker-app` and `film-tracker-backup` (`hostPath /data/film-tracker`, `Retain`), make sure the node folder is owned by 65532:65532 the same way the library and cooking folders are prepared, and add the `film_tracker` entry to `backup.tf` (`folderBackups /app/storage/film-tracker`, `excludeTables ["extension_keys"]`); verify `terraform plan` and that the folder exists with the right owner after apply
- [ ] 2.3 Store the TMDB API key in the Key Vault secret referenced by 2.1, apply p07, and verify the Film Tracker Key Vault contains `hostname`, `db-url`, `forward-auth-config`, `client-storage-config` and `tmdb-api-key`; tick this group in a Film Tracker PR that links the p07 PR

## 3. Deploy the film list to production

- [ ] 3.1 Add publish-server, publish-client and deploy jobs, `scripts/deploy.sh`, `scripts/pull_kubeconfig.sh` and `scripts/prepare-client.mjs` (+ test) from the delivery templates, with the `rust-app` release mounting PVC `film-tracker-pvc` (volume `film-tracker-app`) at `/app/storage` and setting `STORAGE_DIRECTORY`; pin chart versions from the chart index; verify the pipeline deploys on merge
- [ ] 3.2 Make `/healthz` also fail when `STORAGE_DIRECTORY` is not writable, with a test; verify the deployed pod is ready and the production SPA shows the empty film list after sign-in

## 4. Extension keys

- [ ] 4.1 Add the `extension_keys` migration and `GET/POST/DELETE /api/extension-keys` (role `manageExtensionKeys`, CSRF), storing only SHA-256 hashes; verify with API tests: key shown once, empty name rejected, list shows name/created/last used, extension key cannot call these endpoints
- [ ] 4.2 Add the extractor that authenticates extension endpoints by bearer key (identical rejection for missing, malformed, unknown and revoked keys, updates `last_used_at`) and a placeholder `POST /api/extension/films` that only authenticates; verify with API tests for every `extension-auth` rejection scenario
- [ ] 4.3 Add the "Extension keys" page in the SPA (create with copy-once dialog, list, revoke with confirmation); verify with Vitest Browser Mode tests and an e2e test creating, using and revoking a key

## 5. Chart for internal Python services (k8s-helm-charts PR)

- [ ] 5.1 In `k8s-helm-charts`, add a `python-app` chart on the shared app library (non-root, read-only root filesystem, `/healthz` probes, like `rust-app`) whose HTTPRoute can be turned off, and publish it to the chart index; verify `helm template` with the route off renders no HTTPRoute, and tick this group in a Film Tracker PR that links the chart PR

## 6. German sentence splitting service

- [ ] 6.1 Add `nlp/` (Python, FastAPI, spaCy and `de_core_news_md` at pinned versions, model wheel installed at image build) with `sentences.split(nlp, cue_texts)` returning each sentence's text and first and last cue index, `POST /sentences` and `GET /healthz`; verify with pytest against the real model for each `Subtitles are stored as sentences` scenario, including abbreviations, ordinals and dates
- [ ] 6.2 Add the `nlp/` Dockerfile (slim Python base, non-root, read-only root filesystem, no runtime downloads), add it to the test pod, and add check-nlp, build-nlp-image and publish-nlp jobs to the pipeline; verify the image starts with a read-only root filesystem and answers `/healthz`
- [ ] 6.3 Deploy it from `scripts/deploy.sh` as release `film-tracker-nlp` with the `python-app` chart (route off, memory requests and limits from measured usage, with a comment); verify the pod is ready in production and is not reachable from outside the cluster

## 7. Capture a film from the extension

- [ ] 7.1 Add the API's `nlp` client (`NLP_URL` required at startup, 30 s timeout) and the pure mapping from returned sentences to rows (`start_ms` of the first cue, `end_ms` of the last cue); verify with unit tests for the mapping and an API test against the NLP service in the test pod
- [ ] 7.2 Implement `POST /api/extension/films` ingest (validation, upsert on `rtl_program_id`, genre upsert and `film_genres` replacement, sentence replacement, all in one transaction, 5 MB body limit, response with film id and sentence count); verify with API tests for successful capture, invalid capture (including a kind other than `film`, a missing year, no genre and a cue ending before it starts), NLP service unavailable (nothing saved) and re-capture (genres and sentences replaced)
- [ ] 7.3 Add `extension/` (MV3) with the pure RTL+ parsers (player URL, kind of video as `film`, `series` or `unknown` from the JSON-LD type and the program page line, JSON-LD and ISO 8601 duration, program page year and genres with an error naming a missing year or genre, TTML to normalized cues, de-duplication and ordering, capture payload with `kind: "film"` and the ordered cues: `startMs`, `endMs` and `text`); verify with Vitest Browser Mode tests against trimmed fixtures from real RTL+ pages, including a real series episode page to confirm the series markers (update the design's RTL+ context if they differ)
- [ ] 7.4 Add the extension shell: options page (API address with optional host permission, key in `chrome.storage.local`), toolbar action running the collector in the `MAIN` world, in-page progress and result toast, and the POST from the service worker; verify the "not a player page", "series episode is refused", "kind cannot be told", "program page has no year or genre", "subtitles never turned on", "not configured" and "key rejected" scenarios with tests
- [ ] 7.5 Add a mock RTL+ server to the test pod and an e2e test that loads the unpacked extension in Chromium, captures the mock film and sees it in the SPA list; add `build-extension` and `publish-extension` (zip attached to the `extension-<N>` release) to the pipeline; verify the zip loads with "Load unpacked"
- [ ] 7.6 Document installing and configuring the extension in `README.md`; verify by following the steps on Windows Chrome against production with a real film

## 8. Posters

- [ ] 8.1 Download the poster during ingest (HTTPS on `POSTER_HOST` only, `image/*` only, 10 MB cap, 10 s timeout), write via temp file and rename to `posters/<programId>-<hash>.<ext>`, delete the previous file after commit, keep the capture when the download fails, and report `posterSaved`; verify with API tests using a mock image host, including wrong host, HTML response, unavailable host and re-capture
- [ ] 8.2 Serve `GET /api/films/{id}/poster` with immutable caching and return a versioned `posterUrl` in the film list; show posters in the SPA with the placeholder fallback; verify with API, component and e2e tests

## 9. Back up posters with the database (postgres-azure-backup PR)

- [ ] 9.1 In `postgres-azure-backup` `scripts/deploy.sh`, mount PVC `film-tracker-backup-pvc` (volume `film-tracker-backup`) at `/app/storage/film-tracker`; after deploy, verify that a new Film Tracker backup contains the database dump and the poster files, and tick this group in a Film Tracker PR that links that PR

## 10. Main cast from TMDB

- [ ] 10.1 Add a migration for `films.cast_lookup` (existing films get `pending`) and implement the TMDB lookup after ingest commit (query plan as a pure function, search with title, year and `de-DE`, fallback to the part before " - ", first 5 cast by billing order, actors upserted on TMDB person id and the film's `film_actors` replaced in one transaction, 10 s budget, outcome stored in `films.cast_lookup` (`pending` on save, then `found`, `not_found` or `failed`; `failed` keeps an earlier cast), `castLookup` in the capture response and in the film list, refuse to start without `tmdb-api-key` and `TMDB_BASE_URL`); verify with unit tests for the query plan and API tests against the mock TMDB for match, fallback match, no match, timeout, timeout on a re-capture keeping the earlier cast, a retry after a failure, an actor shared by two films and a re-capture with a changed cast
- [ ] 10.2 Show the lookup outcome: the extension's result toast says when no cast was found or the lookup failed, and a film list entry without a found cast says why, with "capture again to retry" for a failed or unfinished lookup; verify with Vitest Browser Mode tests for each `The lookup outcome is recorded and shown` scenario
- [ ] 10.3 Add the mock TMDB to the test pod and extend the capture e2e test to see the cast in the SPA, and the "no cast found" message for a title the mock does not know; verify with a real capture in production that the cast appears

## Workflow follow-up

- Archive the change after all groups are merged and the production capture works.
