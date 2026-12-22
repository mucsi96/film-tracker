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
  "Words" column after "Language level" until 3.7 replaces it. Verify with UI tests for "Downloading the word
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
- [x] 3.3 Learn Language word sources, in the `~/learn-language` repository and following its
  AGENTS.md and OpenSpec workflow. Add `GET /internal/word-sources` next to `/internal/known-lemmas`,
  returning `{"sourceGroups": [{"id", "name"}], "cardTypes": [...]}`: every source group sorted by
  name, and the `CardType` names in declaration order (see design.md). Verify with that repository's
  suite: a test shows that groups "Swiss German" (`swiss`) and "German" (`german`) come back as German
  then Swiss German with all four card types, and that `/api/internal/word-sources` answers 404. The
  pull request is opened in Learn Language. A Film Tracker pull request then only ticks this box and
  links it.
- [x] 3.4 Learn Language settings and the known word count in the list API. Add the required setting
  `LEARN_LANGUAGE_URL` (environment in both `config.rs` paths, like `NLP_URL`). A migration adds
  `film_tracker.learn_language_settings` (see design.md) and regenerates `schema.rs`. Add
  `GET` and `PUT /api/settings/learn-language` behind `ReadFilms`, with the defaults without a row and
  a 400 for an empty group id or a blank card type. Add a `LearnLanguage` client built like `Nlp`, which
  calls `GET {LEARN_LANGUAGE_URL}internal/known-lemmas` with one `groupId` per chosen group and the
  `cardType`, with a 2 s timeout, logs a failure with `warn!` and returns `None` for it. The list
  handler reads the settings, calls the client only when a group is chosen, then checks out the
  connection for the list and binds the lemmas as `$7::text[]` for `known_word_count`. The API returns
  `knownWordCount` (`null` when Learn Language failed, no group is chosen or the film has no lemmas).
  Add a `test/mock_learn_language` container (and its image to `scripts/pod_up.sh`, the CI pipeline and
  Dependabot) with control endpoints `/lemmas`, `/mode`, `/last-query` and `/reset`, and set only
  `LEARN_LANGUAGE_URL` on the server container. Add `test/learn-language.ts`, call its reset from
  `resetState`, and add `setLearnLanguageSettings` to `test/db.ts`. In `scripts/deploy.sh`, set
  `env.LEARN_LANGUAGE_URL=http://learn-language-server.learn-language.svc.cluster.local:8080/`. Verify
  with API tests: in a new `settings.api.test.ts`, the defaults, a saved choice read back, "Invalid
  settings are rejected" and the extension-key rejection; in `films.api.test.ts`, "Counts in the list
  response" (with `german` and `swiss` chosen, also checking that the mock received
  `groupId=german&groupId=swiss&cardType=VOCABULARY`), "Learn Language fails", "No source group
  chosen" (the mock received no request) and a film without lemmas carrying `null` counts.
- [x] 3.5 Profile menu and Settings page, without the Learn Language section yet. Add the avatar, the
  profile menu with the name and "Settings", and `/settings` with its settings navigation (see
  design.md), holding only "Extension keys" at `/settings/extension-keys` for now. `/settings` and
  `/extension-keys` replace the history entry with `/settings/extension-keys`. Drop "Extension keys"
  from the header navigation. Move `test/tests/extension-keys.ui.test.ts` to open the section through
  the profile menu and `/settings/extension-keys`. Verify with UI tests for "Avatar shows the
  initials", "Menu leads to Settings" (reaching the extension keys), "Extension keys in Settings" and
  "Earlier extension keys address". The existing extension key tests still pass.
- [x] 3.6 "Learn Language" settings section. Add `GET /api/learn-language/word-sources` behind
  `ReadFilms`, passing on Learn Language's body or answering 503, and serve it from the mock with its
  fixed groups. Add the section first in the settings navigation at `/settings/learn-language`, which
  `/settings` now opens, with the source group checkboxes and the card type select, saved on each change
  (see design.md). Verify with UI tests for "Opening Settings", "Choosing groups and a card type",
  "Nothing chosen yet", "Saving fails" (pausing the `db` container) and "Learn Language cannot be
  reached", and an API test that word sources with an extension key are rejected.
- [x] 3.7 "Known words" column: after "Language level", a `role="meter"` bar labelled "Known words"
  (theme tokens only), "<percent>% known" with `Math.floor`, and "<known> of <total> words" with
  thousands separators, above the 2.2 download link. Show "No words. Capture the film again to list its
  words." without lemmas, "Choose Learn Language source groups in Settings" (a link to
  `/settings/learn-language`) while no group is chosen, and "Known words unavailable" when
  `knownWordCount` is `null` for a film with lemmas and groups chosen. Verify with UI tests for "Part of
  the words known" (the meter's `aria-valuenow` is 62), "Percentage is rounded down", "Film without
  lemmas", "Learn Language not set up" and "Learn Language cannot be reached", arranging the settings
  with `setLearnLanguageSettings` and the known lemmas through the mock.

## Workflow follow-up

- Archive the change after the last step is merged.
