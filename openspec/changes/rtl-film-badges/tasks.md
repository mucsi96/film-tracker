# Tasks

## 1. Shares for the extension

- [ ] 1.1 `GET /api/extension/films` behind `ExtensionKeyHolder`, answering `programId`, `wordCount` and
  `knownWordCount` for every saved film (see design.md). `LIST_SQL` also selects `f.rtl_program_id`,
  skipped in the web app's JSON. Move the settings read and the Learn Language call out of `list` into a
  helper both handlers use. Add `programId` to `FilmFixture` in `test/db.ts`. Verify with API tests:
  "Counts for a saved film" (comparing the whole body, so no other field slips in), "Learn Language
  fails", and "No valid extension key" (missing, revoked and the owner's token, each 401). The existing
  film list tests still pass.
- [ ] 1.2 Gateway exemption in the `p07` repository: add `GET` `/api/extension/films` to `excluded_routes`
  in `film_tracker.tf`, in its own pull request there, applied with the owner's go-ahead. This
  repository's pull request only ticks the box and links it. Verify in production, after 1.1 is deployed:
  the `GET` without a key answers the API's own 401 (`{"error":"Unauthorized"}`), and `GET /api/films`
  without a sign-in is still stopped by the gateway.

## 2. Badges on RTL+

- [ ] 2.1 Badges on film images. Add `filmImages` to `extension/src/capture/rtl.ts`, test-first, with a unit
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
- [ ] 2.2 Badge after a capture: when a capture succeeds, the service worker messages the tab and
  `badges.js` requests the shares again. Verify with a UI test for "Back to the overview after a
  capture": open an unsaved film from the mock start page inside the app, capture it, go back, and see its
  badge.

## 3. Dictionary forms

- [ ] 3.1 Captures store dictionary forms. The NLP service returns each word's part of speech and separated particle
  (its unit tests cover both). A migration adds `word_list`, and the startup load fills it. Add the function that
  picks the dictionary form, test-first, with a unit test per step of the rule in design.md and for the particle
  with and without a listed joined verb. `resetState` in `test/db.ts` keeps `word_list`. Verify with capture API
  tests for every scenario of "Spoken forms count as their dictionary form" and for the changed "Contracted verb"
  and "Wrong lemma, listed word form". The other capture tests still pass. Update the README's paragraph on
  the word list.
- [ ] 3.2 Recount saved films in production: after 3.1 is deployed, and with the owner's go-ahead in that session,
  run the throwaway program from design.md, first without writing. Try it on the test pod before, with the film of
  "Earlier film". The pull request only ticks the box and gives, per film, the word count and known share before and
  after, without subtitle text. Verify in production that no film has "hast", "bist" or "nimm" among its lemmas.
- [ ] 3.3 Drop `word_frequencies` and `word_forms` with a migration and remove what still names them. Verify that the
  capture tests pass and that the API starts on an empty database and on one from 3.1.

## 4. Words to learn

- [ ] 4.1 `GET /api/recommended-words`: the query, and a helper for the settings check and the Learn Language call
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
