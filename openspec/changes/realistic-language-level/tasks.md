# Tasks

## 1. Clean subtitle text before it becomes sentences

- [x] 1.1 In `nlp/sentences.py`, remove `[…]` and `(…)` from each cue, carrying an unclosed bracket into
  the next cue only, before the ellipsis and speaker-dash handling. Add the film-capture scenarios
  "Description before speech", "Speaker label", "Description over two cues" and "Cue with only a
  description" to `nlp/tests/test_sentences.py`, and verify `pytest` passes in `nlp/`.
- [x] 1.2 In `nlp/sentences.py`, let `_SPEAKER_DASH` match a dash without a following space. Add the
  scenarios "Speaker dashes without a space" and "Hyphen inside a word" to `test_sentences.py`, and verify
  `pytest` passes, including the existing "Dialogue cue with speaker dashes" test.

## 2. Count only words a viewer needs

- [x] 2.1 In `nlp/lemmas.py`, stop counting `INTJ` tokens and a fixed set of interjections whatever
  their tag, and count a token ending in "'s" or "’s" as the token without it. Update the module docstring, add the language-level scenarios
  "Fillers and exclamations" and "Contracted verb" to `nlp/tests/test_lemmas.py`, and verify `pytest`
  passes.

## 3. Rank words and derive the level realistically

- [x] 3.1 In `server/src/language_level.rs`, make `rank` return the better of the lemma's and the form's
  rank, or `None` when the list has neither, look up the forms of all words in `score`, and leave
  unranked words out of `coverage`. Remove `BEYOND_LIST` and the loader's check on it. Replace the ranking
  unit tests with the language-level scenarios ("Wrong lemma, listed word form", "Rare wrong lemma, common
  word form", "Plural kept as its own lemma", "Word form of several lemmas", "Lemma better than the word
  form", "Name the language processing did not recognize", "Too many words beyond the list"), and
  verify `cargo test` and the e2e suite against the test pod pass.
- [x] 3.2 Derive the CEFR level from `vocabulary_95` (`cefr_level` and its caller in `films/store.rs`,
  with its unit tests moved to the 95% scenarios), and show "<level> · 95% at <n> words · 98% at <m>
  words" in `client/src/films/FilmsPage.tsx`, removing the client's `BEYOND_LIST` branch and updating the
  `films/api.ts` doc comment. Update `test/tests/films.ui.test.ts` (drop the beyond-the-list test),
  `films.api.test.ts` (3,900 / 12,000 → B1) and the level pattern in `film-capture.ui.test.ts`, and verify
  `cargo test` and the e2e suite pass.
- [ ] 3.3 Add a Diesel migration that sets `vocabulary_95` and `vocabulary_98` to NULL on every film, with
  a `down.sql` that does nothing, and verify that the API starts in the test pod and the e2e suite passes.

## Workflow follow-up

- After 3.3 deploys, the owner captures the three production films again and checks their levels.
- Archive the change after the project's review requirements are satisfied.
