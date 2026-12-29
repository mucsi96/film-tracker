# Tasks

## 1. Shares for the extension

- [x] 1.1 `GET /api/extension/films` behind `ExtensionKeyHolder`, answering `programId`, `wordCount` and
  `knownWordCount` for every saved film (see design.md). `LIST_SQL` also selects `f.rtl_program_id`,
  skipped in the web app's JSON. Move the settings read and the Learn Language call out of `list` into a
  helper both handlers use. Add `programId` to `FilmFixture` in `test/db.ts`. Verify with API tests:
  "Counts for a saved film" (comparing the whole body, so no other field slips in), "Learn Language
  fails", and "No valid extension key" (missing, revoked and the owner's token, each 401). The existing
  film list tests still pass.
- [x] 1.2 Gateway exemption in the `p07` repository: add `GET` `/api/extension/films` to `excluded_routes`
  in `film_tracker.tf`, in its own pull request there, applied with the owner's go-ahead. This
  repository's pull request only ticks the box and links it. Verify in production, after 1.1 is deployed:
  the `GET` without a key answers the API's own 401 (`{"error":"Unauthorized"}`), and `GET /api/films`
  without a sign-in is still stopped by the gateway.

## 2. Badges on RTL+

- [x] 2.1 Badges on film images. Add `filmImages` to `extension/src/capture/rtl.ts`, test-first, with a unit
  test per shape in design.md's table, plus a text link block and a `/suche` link that give no image. Add
  the `badges.js` content script (build, manifest), the service worker's answer to its message, and the
  reconciling pass with its `MutationObserver`. Give the mock RTL+ start page its cards and controls and
  its program pages the large header, and let `signIn` leave the `GET` alone. Verify with UI tests in a
  new `test/tests/film-badges.ui.test.ts` for "Saved and unsaved films", "Card that links to the player",
  "Large film header", "Links without an image", "Part of the words known", "Learn Language cannot be
  reached", "Film without lemmas", "Cards loaded later", "Card reused for another film", "Moving inside
  RTL+", "Clicking the badge opens the film", "Extension not configured" and "Key rejected". Describe the
  badges in the README's extension section. The pull request asks the owner to check the signed-in start
  page, a "continue watching" card and a program page after installing the release.
- [x] 2.2 Badge after a capture: when a capture succeeds, the service worker messages the tab and
  `badges.js` requests the shares again. Verify with a UI test for "Back to the overview after a
  capture": open an unsaved film from the mock start page inside the app, capture it, go back, and see its
  badge.

## 3. Dictionary forms without a word list

- [x] 3.1 The NLP service gives dictionary forms: add HanTa, and the rules for lemmas and names from design.md in
  `nlp/lemmas.py`, test-first in `nlp/tests/test_lemmas.py`, with a test per rule and the names "Hahnbert", "Eder" and
  "Sherlock". Verify with capture API tests for every scenario of "Spoken forms count as their dictionary form", and
  update "Contracted verb" and "Wrong lemma, listed word form" to the new lemmas. The other capture tests still pass.
  Check the memory of the image against the limits in `scripts/deploy.sh`. Name HanTa and its license in the README.
- [x] 3.2 The server works without the word list: remove `frequency_list.rs`, its call at startup, `zip`, the written
  forms in the NLP answer, the two migrations and their lines in `drop_scores_and_ranks`, and the tables from
  `schema.rs` and `test/db.ts`. Remove the test "Wrong lemma, listed word form" and the README's paragraph on
  wordhoard. Verify that the capture tests pass on a new test pod, that its database has neither table, and that the
  server also starts on a database created by the version before.
- [x] 3.3 OpenAI key in the `p07` repository: `openai-api-key` in Film Tracker's `app_secrets` in `film_tracker.tf`, read
  from `film-tracker-openai-api-key` in the platform Key Vault like the TMDB key, in its own pull request there, applied
  with the owner's go-ahead. The owner creates the key at OpenAI and stores it first. This repository's pull request only
  ticks the box and links it. Verify that the app's Key Vault has the secret, without printing its value.
- [x] 3.4 The server gets the lemmas from GPT-6.2 Sol: `server/src/lemmas.rs` as in design.md, with `lemma-prompt.txt` copied
  unchanged next to it, `OPENAI_BASE_URL` and the key in `config.rs`, `scripts/deploy.sh` and the test pod, and the new error
  when words cannot be counted. The server no longer reads the NLP answer's `lemmas`. Unit tests first for the pure parts:
  batches with their numbers, and reading and checking an answer (missing, doubled and unknown numbers, an empty line,
  invisible characters). Add `test/mock_openai` and its helpers. Verify with capture API tests for "Words cannot be
  counted", "Incomplete answer is asked for again" and "Only sentences are sent", and for a film of more than 50
  sentences. The existing capture tests give the mock the words they expect. Move the scenarios that only test language
  into the ignored Rust test, together with those new in the `film-words` spec, and run it once against the real model. Time
  the calls once with long documentary sentences against the 20 s budget. Describe
  in the README what is sent to OpenAI, and how to run that test.
- [x] 3.5 The NLP service only splits sentences: remove `lemmas.py`, its tests, HanTa and the `lemmas` of the answer, and
  HanTa from the README. Measure the image's memory again and update the numbers and limits in `scripts/deploy.sh`. The
  sentence tests and the capture tests still pass.
- [x] 3.6 Change production through `~/p07/scripts/postgres_shell.sh`, after 3.4 is deployed and with the owner's go-ahead
  in that session: recount the saved films with GPT, then drop the tables, as in design.md. Try the SQL on the test pod
  first, with the film of "Earlier film". The pull request only ticks the box and gives the word count per film before
  and after, without subtitle text. Verify in production that no film has "hast", "bist", "nimm" or "bißchen" among its
  lemmas, that both tables are gone, and that a restarted API is healthy.

## 4. Words to learn

- [x] 4.1 `GET /api/recommended-words`: the query, and a helper for the settings check and the Learn Language call
  shared with `unknown_words`. Verify with API tests in a new `test/tests/recommended-words.api.test.ts` for
  "Occurrences are summed over the films", "Known words are left out", "Same number of occurrences", "More than 50
  unknown words", "No source group chosen", "Learn Language cannot be reached" and "Request with an extension key is
  rejected". The unknown words tests still pass.
- [ ] 4.2 "Words to learn" page at `/words-to-learn` with its link on the film list, and
  `useLearnLanguageStatus` moved to `settings/api.ts`. Verify with UI tests in a new
  `test/tests/words-to-learn.ui.test.ts` for "Opening the page", "A word was learned", "Learn Language not set
  up", "Learn Language does not answer", "Nothing to recommend" and "Phone", finding the table and its cells by
  role. Mention the page in the README's introduction.

## Workflow follow-up

- Archive the change after the last step is merged.
