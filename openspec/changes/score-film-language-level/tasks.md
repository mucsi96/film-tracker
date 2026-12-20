# Tasks

## 1. Lemmas from the NLP service

- [x] 1.1 Return each sentence's lemmas from `/sentences`. Add `nlp/lemmas.py`, which counts tokens of
  a sentence span by the rules in design.md: leave out PROPN, NUM, PUNCT, SYM, SPACE, X and tokens
  without a letter, rejoin a separable verb's `svp` particle onto its head's lemma, and lowercase.
  Add `lemmas: list[str]` to `SentenceOut`, filled from the same parse. Verify with new pytest cases in
  `nlp/tests/` for each spec example ("Wir gingen nach Hause.", "Er fängt gerade an.", "Anna kommt um 8
  Uhr!", a repeated sentence). The existing sentence tests and the e2e suite must pass unchanged,
  because the API ignores the new field.
- [x] 1.2 Return each counted word's written form from `/sentences`. Make `nlp/lemmas.py` give each
  counted token's lowercased text next to its lemma (the head verb's text for a rejoined separable
  verb), and add `forms: list[str]`, parallel to `lemmas`, to `SentenceOut`. Verify with pytest cases
  for "Hast du die Rosen im Wintergarten gegossen?" (forms "hast", "du", "die", "rosen", "im",
  "wintergarten", "gegossen") and "Er fängt gerade an." (forms "er", "fängt", "gerade"), and that
  `forms` and `lemmas` have the same length in every sentence. The existing tests and the e2e suite
  pass unchanged, because the API ignores the new field.

## 2. Language level in the film list

- [x] 2.1 Load the frequency list at API startup.
  - Add the migration for `word_frequencies` and update `schema.rs`.
  - In `main`, after the migrations and before binding, and only when the table is empty: download the
    pinned wordhoard v0.1.0 release zip, check its SHA-256, reduce `wordhoard-de.csv` to the best rank
    per lowercased lemma, check that the largest rank is `BEYOND_LIST` − 1, and insert the rows in
    batches with `ON CONFLICT DO NOTHING`. The list is not committed to the repo.
  - Credit wordhoard (CC BY-SA 4.0) in the README.
  - Make `resetState` in `test/db.ts` keep `word_frequencies`.
  - Verify with `cargo test` unit tests that a lemma with several parts of speech keeps its best rank
    (`anfangen` 472 over 6,041), that lemmas are lowercased, and that a malformed list or a release
    with another checksum is rejected. After `scripts/pod_up.sh` the table holds 66,820 rows with
    `anfangen` = 472 and `königreich` = 2,959, a restart leaves it unchanged, and the e2e suite stays
    green.
- [x] 2.2 Score films at capture.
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
- [x] 2.3 Rank a word by its written form when its lemma is not on the list.
  - Add the migration for `word_forms` and update `schema.rs`.
  - The loader builds the best rank per lowercased form from the `forms` column, rejects a malformed
    form entry, and when either table is empty inserts both with `ON CONFLICT DO NOTHING`.
  - Make `resetState` in `test/db.ts` keep `word_forms`.
  - Add `forms` to `nlp::Sentence`. In `language_level.rs`, add the pure `rank` (lemma, else form,
    else `BEYOND_LIST`), and rank the forms of words whose lemma is missing with one `word_forms`
    query.
  - Verify with `cargo test` unit tests for the spec's examples ("hast" → 8, "gedacht" → 77, "gehört"
    with lemma "gehören" → 170, neither listed → 69,878) and for forms parsing (best rank across lemmas,
    lowercased, malformed entry rejected). After `scripts/pod_up.sh` the table holds 135,690 rows with
    `hast` = 8. Emptying `word_forms` and restarting the API loads only the forms and leaves
    `word_frequencies` unchanged. After the e2e capture, "Der Wintergarten" scores 28,317 for both
    scores instead of 69,878. The e2e suite stays green.
- [ ] 2.4 Show the language level in the film list.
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
