# Tasks

## 1. Lemmas from the NLP service

- [ ] 1.1 Return each sentence's lemmas from `/sentences`. Add `nlp/lemmas.py`, which counts tokens of
  a sentence span by the rules in design.md: leave out PROPN, NUM, PUNCT, SYM, SPACE, X and tokens
  without a letter, rejoin a separable verb's `svp` particle onto its head's lemma, and lowercase.
  Add `lemmas: list[str]` to `SentenceOut`, filled from the same parse. Verify with new pytest cases in
  `nlp/tests/` for each spec example ("Wir gingen nach Hause.", "Er fängt gerade an.", "Anna kommt um 8
  Uhr!", a repeated sentence). The existing sentence tests and the e2e suite must pass unchanged,
  because the API ignores the new field.

## 2. Language level in the film list

- [ ] 2.1 Load the frequency list at API startup.
  - Commit `server/data/word-frequencies.csv` (`lemma,rank`, best wordhoard v0.1.0 rank per lowercased
    lemma, 66,820 rows) and `server/data/NOTICE.md` with the CC BY-SA 4.0 attribution and the
    derivation.
  - Add the migration for `word_frequencies` and update `schema.rs`.
  - Load the embedded file in `main` after the migrations and before binding, only when the table is
    empty, in batches with `ON CONFLICT DO NOTHING`.
  - Make `resetState` in `test/db.ts` keep `word_frequencies`.
  - Verify with `cargo test` unit tests that the bundled file parses to 66,820 lemmas with
    `anfangen` = 472 and `königreich` = 2,959, and that `BEYOND_LIST` equals the largest rank + 1.
    After `scripts/pod_up.sh` the table holds 66,820 rows, and the e2e suite stays green.
- [ ] 2.2 Score films at capture.
  - Add the migration for the nullable `films.vocabulary_95` and `films.vocabulary_98`, with their
    check.
  - Add `lemmas` to `nlp::Sentence`.
  - In `server/src/language_level.rs`, add `coverage` (rank at ⌈p·n⌉ for 95% and 98%, `None` without
    tokens) and rank the capture's distinct lemmas with one `word_frequencies` query, using
    `BEYOND_LIST` for lemmas that are missing.
  - `store::save` writes both columns in the capture transaction, so a re-capture replaces them and an
    empty result clears them.
  - Verify with `cargo test` unit tests for the spec's worked example (95 × rank 1, 3 × 2,959,
    2 × 7,537 → 1 and 2,959), for more than 2% beyond the list (→ 69,878) and for no tokens (→ none).
    The e2e suite stays green.
- [ ] 2.3 Show the language level in the film list.
  - Add `cefr_level` with the band edges from design.md.
  - `LIST_SQL` and `Film` return `vocabulary95`, `vocabulary98` and `cefrLevel`.
  - The web app gets a "Language level" column after Duration. It shows "<level> · 98% at <n> words",
    "C2 · 98% beyond the word list", or "Not scored. Capture the film again to score it.".
  - `FilmFixture` gains optional `vocabulary95` and `vocabulary98`.
  - Verify with `cargo test` unit tests for `cefr_level` at 1,368/1,369, 2,610, 3,900 and 69,878, and
    with UI tests in `films.ui.test.ts` for a scored film (3,900 → "B1 · 98% at 3,900 words"), a film
    beyond the list and an unscored film. Add a case to `film-capture.ui.test.ts` showing that a freshly
    captured film shows a language level. Extend `films.api.test.ts` so the list response carries 1,450,
    3,900 and B1 for an arranged film.

## Workflow follow-up

- Archive the change after every step's pull request is merged.
- Verify that the archived `language-level` and `film-catalog` main specs read as intended.
