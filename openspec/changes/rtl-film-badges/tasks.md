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

## 3. Words to learn

- [ ] 3.1 `GET /api/recommended-words`. A migration empties `word_forms` and adds `lemma text NOT NULL`, and
  `frequency_list::parse` gives each form its lemma by the rule in design.md. Unit tests, test-first: a form
  of one lemma, a form of several, a listed lemma ranked close to the other ("spiel"), and one ranked at
  least 10 times lower ("komm"). Add the query, and a helper for the settings check and the Learn Language
  call shared with `unknown_words`. Verify with API tests in a new `test/tests/recommended-words.api.test.ts`
  for "Occurrences are summed over the films", "Known words are left out", "Same number of occurrences",
  "More than 50 unknown words", every scenario of "Inflected forms count as their dictionary form", "No source
  group chosen", "Learn Language cannot be reached" and "Request with an extension key is rejected". The
  capture and unknown words tests still pass. Update the README's paragraph on the word list, which still
  says that ranks are stored.
- [ ] 3.2 "Words to learn" page at `/words-to-learn` with its link on the film list, and
  `useLearnLanguageStatus` moved to `settings/api.ts`. Verify with UI tests in a new
  `test/tests/words-to-learn.ui.test.ts` for "Opening the page", "A word was learned", "Learn Language not set
  up", "Learn Language does not answer", "Nothing to recommend" and "Phone", finding the table and its cells by
  role. Mention the page in the README's introduction.

## Workflow follow-up

- Archive the change after the last step is merged.
