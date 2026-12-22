# Tasks

## 1. Open films on RTL+

- [x] 1.1 Poster and title link to the RTL+ detail page. Add a pure `detail_url` in
  `films/store.rs` (see design.md), with `cargo test`s for a player URL, a URL that is already a
  detail page, and one without a `-p_<id>` segment. The list response gets `rtlUrl`, the detail URL
  derived from `f.rtl_url`, and the client `Film` type gets it too. The poster, the "No poster"
  placeholder and the title are `<a target="_blank" rel="noopener noreferrer">` links to it, each with
  a visually hidden "(opens RTL+ in a new tab)". The `test/db.ts` fixture stores a real player URL
  shape (`.../<slug>-p_<id>/video/<slug>-c_<id>`). Verify with UI tests in
  `test/tests/films.ui.test.ts` for "Clicking the title", "Clicking the poster" and "Film without a
  poster": the popup's URL is the detail page, not the player page (fulfilled with `context.route`, so
  no test reaches the real RTL+), and the list page stays open. The existing list tests still pass.

## 2. Store and download a film's words

- [x] 2.1 Store lemmas on capture: a migration adds `film_tracker.film_lemmas` (see design.md) and
  regenerates `schema.rs`. `language_level::score` also returns the counted lemmas with their
  occurrences (only words whose lemma or form is ranked), tested with `cargo test` next to the
  `ranked_coverage` tests. `store::save` replaces the film's rows in its transaction. A
  `GET /api/films/{id}/words.csv` handler behind `ReadFilms` answers `text/csv; charset=utf-8`,
  `lemma,occurrences` rows `ORDER BY lemma COLLATE "und-x-icu"`, written with the `csv` crate, as an
  attachment named after the title (RFC 6266 `filename*`, ASCII fallback `words.csv`), and 404 for an
  unknown film. Extend `FilmFixture` in `test/db.ts` with `lemmas?: Record<string, number>`. Verify
  with API tests: in `film-capture.api.test.ts`, "Lemmas and occurrences are stored", "Words that are
  not scored are not stored" and "Re-capture replaces the lemmas", each capturing through the pod's NLP
  and reading the CSV; in `films.api.test.ts`, "Sorted word list" (with "ähnlich" between "abend" and
  "zeit"), "Film without lemmas", "Unknown film" and the extension-key rejection.
- [x] 2.2 "Download words" link: `wordCount` (distinct lemmas, `null` when none) in the list response
  and the `Film` type. Each entry with lemmas shows a "Download words" `<a>` (Hugeicons
  `Download04Icon`, no `download` attribute, see design.md) to `/api/films/{id}/words.csv`, in a
  "Words" column after "Language level" until 3.4 replaces it. Verify with UI tests for "Downloading the word
  list", where Playwright's `download` event has the suggested filename "Dune.csv" and the CSV content,
  and for "No lemmas, no download".
- [x] 2.3 Backfill production: after 2.1 is deployed, and with the owner's go-ahead in that session,
  run the throwaway backfill from design.md. It connects as `film_tracker` through
  `~/p07/scripts/postgres_shell.sh`'s port forward and to the NLP service through
  `kubectl port-forward`. It fills `film_lemmas` for every film without rows, using the capture's
  counting rule, and commits no script. Verify with a SQL check that every film with sentences now has
  `film_lemmas` rows, and by downloading the CSV of one backfilled film from production. The pull
  request only ticks this box and gives the number of films backfilled.

## 3. Known-words share from Learn Language

- [x] 3.1 Simplify the `spring_app` chart (breaking), in the `~/k8s-helm-charts` repository and
  following its conventions. Remove `basePath`: the route always matches `PathPrefix /api`, and
  `SERVER_SERVLET_CONTEXT_PATH` is no longer set. Remove the actuator port: `springActuatorPort`, the
  `actuator` container and Service ports, and `SPRING_ACTUATOR_PORT`. Point the probes at
  `/actuator/health/liveness` and `/actuator/health/readiness` on the `http` port. Update the README
  with a migration section and release it as a breaking version. Verify with `helm template` that the
  Service and container have only port 8080, that the HTTPRoute matches `/api`, and that the probes
  use port 8080. The pull request is opened in k8s-helm-charts. A Film Tracker pull request then only
  ticks this box and links it.
- [x] 3.2 Learn Language internal endpoint, in the `~/learn-language` repository and following its
  AGENTS.md and OpenSpec workflow. Drop `server.servlet.context-path` and `management.server.port`,
  remove `basePath` from `scripts/deploy.sh`, deploy with the 3.1 chart version, and prefix the
  controller package with `/api` through `addPathPrefix`. Move the security matchers and `MutationOriginFilter` paths under `/api`. Add
  `GET /internal/known-lemmas` outside that package, with required `groupId` (repeatable) and
  `cardType` parameters, returning `{"lemmas": [...]}`: the distinct `ContentTextService.matchingKeys`
  of every `known_words.word` and of the `data->>'word'` of every card of that type in a source of
  those groups, whatever its readiness, and 400 without them. Verify with that repository's suite: the existing end-to-end
  tests pass unchanged, which shows the public URLs still work, and the pod becomes ready on the
  new probes after deploying. A test shows that a known word "gehen"
  and the group's vocabulary cards "das Haus" (draft) and "(sich) freuen" give "gehen", "haus",
  "(sich) freuen", "sich freuen" and "freuen", that cards outside the groups or of another type add
  nothing, that a missing parameter answers 400, and that `/api/internal/known-lemmas` answers 404. The pull request is
  opened in Learn Language. A Film Tracker pull request then only ticks this box and links it.
- [x] 3.3 Known word count in the list API: add the required settings `LEARN_LANGUAGE_URL`,
  `LEARN_LANGUAGE_SOURCE_GROUPS` (comma-separated group ids, none empty) and `LEARN_LANGUAGE_CARD_TYPE`
  (environment and Key Vault paths in `config.rs`, see design.md). Add a `LearnLanguage` client built
  like `Nlp`, which calls `GET {LEARN_LANGUAGE_URL}internal/known-lemmas` with one `groupId` per group
  and the `cardType`, with a 2 s timeout, logs a failure with `warn!` and
  returns `None` for it. The list handler calls it before checking out a connection and binds the
  lemmas as `$7::text[]` for `known_word_count` (see design.md). The API returns `knownWordCount`
  (`null` when Learn Language failed or the film has no lemmas). Add a `test/mock_learn_language`
  container to `test/test-pod.yaml` and `scripts/pod_up.sh`, with control endpoints `/lemmas`, `/mode`,
  `/last-query` and `/reset`, and set `LEARN_LANGUAGE_SOURCE_GROUPS=german,swiss` and
  `LEARN_LANGUAGE_CARD_TYPE=VOCABULARY` on the server container. Add `test/learn-language.ts`, and call its reset from `resetState`. In
  `scripts/deploy.sh`, set
  `env.LEARN_LANGUAGE_URL=http://learn-language-server.learn-language.svc.cluster.local:8080/`,
  `env.LEARN_LANGUAGE_SOURCE_GROUPS=german` and `env.LEARN_LANGUAGE_CARD_TYPE=VOCABULARY`. Verify
  with API tests in `films.api.test.ts` for "Counts in the list response" (which also checks that the
  mock received `groupId=german&groupId=swiss&cardType=VOCABULARY`) and "Learn Language fails",
  and for a film without lemmas carrying `null` counts.
- [ ] 3.4 "Known words" column: after "Language level", a `role="meter"` bar labelled "Known words"
  (theme tokens only), "<percent>% known" with `Math.floor`, and "<known> of <total> words" with
  thousands separators, above the 2.2 download link. Show "No words. Capture the film again to list its
  words." without lemmas, and "Known words unavailable" when `knownWordCount` is `null` for a film with
  lemmas. Verify with UI tests for "Part of the words known" (the meter's `aria-valuenow` is 62),
  "Percentage is rounded down", "Film without lemmas" and "Learn Language cannot be reached", arranging
  the known lemmas through the mock.

## Workflow follow-up

- Archive the change after the last step is merged.
