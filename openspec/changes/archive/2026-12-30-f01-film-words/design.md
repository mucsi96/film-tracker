# Design

## Context

See proposal.md for the motivation. A capture stores every counted word in `film_lemmas` under its lemma. The prompt in
`server/src/lemma-prompt.txt` maps each form of the articles, and of the pronouns and the number written like them, to
"der" or "ein". Every view of a film's words reads that table through three queries in `server/src/films/store.rs`:

| Query | Shown as |
| --- | --- |
| `LIST_SQL` (`list`) | known share on cards and details, sorts by known share, the extension's badges |
| `unknown_words` | downloaded unknown words |
| `recommended_words` | "Words to learn" |

## Goals / Non-Goals

**Goals:** one rule that covers new and already captured films, in one place in the code.

**Non-Goals:** telling articles from pronouns and numbers; changing what OpenAI is asked or what a capture stores.

## Decisions

### Leave articles out when the words are read, not when they are stored

`store.rs` gets one constant with the lemmas "der" and "ein", and the three queries filter `film_lemmas` by it: the two
Diesel queries with another `ne_all`, and the lateral join of `LIST_SQL` with a bound array, as it already does for the
known lemmas. In `LIST_SQL` the condition belongs in the join's `WHERE`, so both counts and the `ORDER BY` built on them
follow. The filter does not depend on the known lemmas, so an article is left out whether it is known or not.

Why: the same line covers films captured before and after the change, nothing stored is lost, and an e2e test can arrange
an "already captured" film with `createFilm`.

Alternatives:

- *Drop them at capture and delete the stored rows in a migration.* It needs two mechanisms, the deletion cannot be undone
  without sending the subtitles to OpenAI again, and the test pod migrates an empty database, so no test could cover films
  captured earlier.
- *Tell the model to skip articles.* It would change a tested prompt, depend on the model, and not help stored films.
- *A database view without articles.* A migration and a second table definition for a condition used three times.
- *Add "der" and "ein" to the known lemmas.* They would count as known, which the goal rules out.

### "Counted" at capture keeps its meaning

The `film-words` requirements about a capture say which lemmas it counts and stores, such as "nehmen", "der" and "schwert"
for "Nimm das Schwert!", and that the model decides this "without a word list". The roadmap expected these to change. With
the filter on reading they stay true as written, and so does the ignored Rust test of the real model that is based on them.
The new requirement says what is left out afterwards, and only the requirements about lists, counts and shares change.

### A film with only articles is a film without words

`word_count` is then 0, which `Film::from` already turns into "no lemmas". The card's existing message is kept; no real film
has only articles, so it gets no message of its own.

### Tests

By the `testing` skill, what the UI can show is tested there and not again through the API. The tests are named after the
scenarios.

| Scenario | Test |
| --- | --- |
| Articles are not among the words to learn | `test/tests/words-to-learn.ui.test.ts` |
| Articles are not in the downloaded unknown words | `test/tests/films.ui.test.ts`, "Film details offer the unknown words for download" |
| Known articles do not raise / Unknown articles do not lower the known share | `test/tests/films.ui.test.ts`, "known words" |
| Film stored with articles | same place; `createFilm` stores the lemmas as an earlier capture did, and `openaiRequests()` is empty |
| Only articles | same place |
| Sorting by known share ignores articles | `test/tests/films.ui.test.ts`, "by known share" |
| Badge on RTL+ ignores articles | `test/tests/film-badges.ui.test.ts` |
| Newly captured film | `test/tests/film-capture.api.test.ts`, "capture lemmas", with `setSentenceWords` giving "nehmen", "der", "schwert" |
| Articles do not take a place | `test/tests/recommended-words.api.test.ts`, beside "More than 50 unknown words" |

The other scenarios of the modified requirements are unchanged, and their existing tests must still pass unedited: none of
them stores "der" or "ein".

## Risks / Trade-offs

- [Pronouns and the number one disappear too] → Accepted by the owner in the goal.
- [Known percentages change on deployment] → Intended; the owner confirmed it in the goal.
- [A later query on `film_lemmas` forgets the filter] → All queries on the table are in `store.rs`, next to the constant,
  whose comment says that every read of a film's words leaves these out.

## Migration Plan

None: the change takes effect when the server is deployed, and rolling back the server restores the earlier numbers.
