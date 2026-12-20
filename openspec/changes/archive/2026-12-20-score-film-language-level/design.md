# Design

## Context

A capture goes extension → API → NLP service → database. The API sends the cue texts to the NLP
service's `/sentences`. There, spaCy `de_core_news_md` parses them and splits them into sentences
(`nlp/sentences.py`). The API then stores the sentences, the film and its genres in one transaction
(`server/src/films/capture.rs`, `store.rs`). The NLP call has a 30 s timeout. The test pod runs the real
NLP service, so end-to-end tests go through spaCy.

`resetState` in `test/db.ts` truncates every `film_tracker` table except Diesel's migration table before
each test.

The motivation is in the proposal. The behavior is in `specs/language-level` and
`specs/film-catalog`.

## Goals / Non-Goals

**Goals:**

- Score a film during the capture request, without extra network calls or a second spaCy parse.
- Keep the scoring logic small enough to unit-test as a pure function.
- Make the numbers traceable to a pinned, attributed dataset.

**Non-Goals:**

- Backfilling films captured before this change. They are re-scored by capturing them again.
- Storing per-film lemmas, or re-scoring without a capture.
- Speaking rate, sentence length or any other difficulty signal.
- Splitting compounds, or fixes for missing lemmas other than the word-form fallback below.
- Updating the frequency list in place. A new list version needs its own change (see Migration Plan).

## Decisions

### Lexical coverage instead of an average rank

Word frequencies follow Zipf's law. A weighted mean rank is pulled around by a few rare words and
misspellings, while frequent function words dominate the weights, so films would barely differ.
Coverage (the rank at which known words reach 95% or 98% of the tokens) leaves out the rarest 2–5% by
design. It is the measure used in research on films' vocabulary demands (Webb & Rodgers 2009), and it
reads as a vocabulary size. A mean log frequency was considered too. It is more robust than a mean rank,
but the number means little to a learner.

### Lemmas come from the existing `/sentences` parse

`/sentences` already runs the full spaCy pipeline. Each `SentenceOut` gains `lemmas: list[str]`, taken
from the same `Doc` span. Alternatives considered:

- A separate `/lemmas` endpoint would parse everything a second time, about doubling the NLP time
  within the 30 s budget.
- An LLM per sentence, as in `mucsi96/transcript`, means thousands of paid calls and minutes of work, so
  scoring could not happen during capture.

The counting rules live in `nlp/lemmas.py`, unit-tested with pytest:

- Skip tokens whose `pos_` is PROPN, NUM, PUNCT, SYM, SPACE or X, and tokens without a letter.
- Skip a token whose `dep_` is `svp`, the separated particle of a separable verb. Its head verb's lemma
  becomes particle + lemma, so "fängt … an" gives `anfangen`.
- Lowercase every lemma. wordhoard's lemmas are lowercase too.

Each `SentenceOut` also gains `forms: list[str]`, parallel to `lemmas`: the lowercased text of each
counted token. For a rejoined separable verb it is the head verb's text ("fängt"). Lists of equal length
keep the field additive. Objects per word (`{lemma, form}`) would change the shape of `lemmas`, which
the API already reads.

### Word forms rank a lemma the list lacks

spaCy `de_core_news_md` sometimes gives a lemma that is not a dictionary form: "Hast du …?" gives
`hast`, and "Wintergarten" gives `wintergart`. Such a lemma ranks `BEYOND_LIST`. In a short film, one
such word sets both scores to 69,878, and in a real film these errors add to the 2% tail.

wordhoard's `forms` column lists each lemma's word forms with a tag (`hast:pres.2sg;hatte:surface`).
Mapping every lowercased form to the best rank of a lemma that lists it gives 135,690 forms, which cover
`hast` (8, haben) and `wintergarten` (28,317). A counted word ranks:

1. by its lemma, when the lemma is on the list, because spaCy chose it from the sentence's context;
2. otherwise by its written form, when the form is on the list;
3. otherwise `BEYOND_LIST`.

The lemma comes first: "gehört" as `gehören` (170) must not become `hören` (96). A form shared by
several lemmas takes the best rank, the same rule as for lemmas with several parts of speech.
Alternatives considered:

- A bigger spaCy model (`de_core_news_lg`, about 500 MB more image) is unproven to fix these lemmas,
  and the transformer model would not fit the 30 s capture budget.
- Falling back to the lowercased text as a lemma fixes "Wintergarten" but not "hast".

### wordhoard as the frequency list, downloaded on first start

wordhoard v0.1.0 ranks lemmas from OpenSubtitles frequencies (the same kind of language as our
subtitles), lemmatized with spaCy, and is CC BY-SA 4.0. SUBTLEX-DE ranks word forms rather than lemmas.
DeReWo and DAFlex are non-commercial and based on written text or textbooks.

The list is not committed to the repo. The API downloads the release asset
`wordhoard-csv-v0.1.0.zip` (7 MB, five languages) and checks it against a pinned SHA-256, so every
start stores the same ranks. It reads `wordhoard-de.csv` from the zip (69,877 rows, one per lemma and
part of speech) and reduces it to 66,820 rows: one per lowercased lemma, keeping its best
`frequency_rank`. From the same rows it builds the 135,690 word forms, one per lowercased form with the
best rank of the lemmas listing it.

- Ranks are kept as wordhoard numbers them, not renumbered, so wordhoard's CEFR bands apply to them
  unchanged.
- The README credits wordhoard and its CC BY-SA 4.0 license.
- The release has no German-only asset, so the `zip` crate (deflate only) reads it.
- The download happens only when a table is empty, so only the first start against a database (and the
  first start after word forms were added) needs GitHub. If it fails, the API does not start, and
  Kubernetes or the test pod restarts it.

Bundling the reduced file (about 1 MB) in the repo was rejected: the owner does not want the dataset in
the source.

### Loaded into `word_frequencies` and `word_forms` at startup when empty

A migration creates `word_frequencies (lemma text PRIMARY KEY, rank integer NOT NULL CHECK (rank > 0))`.
A later migration creates `word_forms (form text PRIMARY KEY, rank integer NOT NULL CHECK (rank > 0))`.
After `db::migrate` and before the listener binds, `main` loads the list: if either table has no rows,
it downloads and reduces the list as above and inserts both in batches within one transaction.

- `ON CONFLICT DO NOTHING` makes two replicas starting together harmless, and leaves a table that was
  already stored unchanged. A database loaded before `word_forms` existed thus gets only the forms.
- The forms column is the eighth field. The file has no quoted fields; a form entry without a single
  `:` or with an empty form makes the list malformed.
- `/healthz` only answers after the load, as it already does after migrations.
- A table, rather than an in-memory map, lets the scoring query and later SQL use the ranks directly.

### Scoring in a pure function, used by capture

A new module, `server/src/language_level.rs`, has four parts:

- `fn coverage(ranks: impl Iterator<Item = i32>) -> Option<Coverage>`. It takes one rank per counted
  token and returns `{ vocabulary_95, vocabulary_98 }`, or `None` when there are no tokens. It sorts the
  ranks and picks the rank at position ⌈p·n⌉. It is unit-tested with `cargo test`, including the spec's
  worked example.
- `const BEYOND_LIST: i32 = 69_878`. This is the rank of a word whose lemma and form are not on the
  list. The loader refuses a list whose largest rank + 1 differs.
- `fn rank(word, lemma_ranks, form_ranks) -> i32`, pure: the lemma's rank, else the form's, else
  `BEYOND_LIST`. It is unit-tested with the spec's examples.
- `fn cefr_level(vocabulary_98: i32) -> Cefr`. It holds the band edges 1,368 / 2,610 / 4,623 / 9,244 /
  18,488 from wordhoard's frequency calibration, and is unit-tested at the band edges.

The capture handler collects the counted words (lemma and form) from the NLP response. Before the
transaction, it ranks the distinct lemmas with one query (`SELECT lemma, rank FROM word_frequencies
WHERE lemma = ANY($1)`) and the distinct forms of the words whose lemma was not found with a second
(`SELECT form, rank FROM word_forms WHERE form = ANY($1)`). It then computes the coverage and passes it to `store::save`, which writes it with the film in
the same transaction. A re-capture overwrites both columns, and an empty result sets them to NULL.

### Storage and API shape

A migration adds `vocabulary_95 integer NULL` and `vocabulary_98 integer NULL` to `films`, with a check
that both are null or both are set with `1 <= vocabulary_95 <= vocabulary_98`. Existing rows stay NULL,
which means unscored.

`LIST_SQL` selects both columns. `Film` serializes `vocabulary95`, `vocabulary98` and `cefrLevel`
(`"A1"`…`"C2"` or null). The CEFR level is derived on the server, so the dataset's band edges live next
to the dataset. The client only formats it:

- `"B1 · 98% at 3,900 words"`, with `toLocaleString("en-US")`
- `"C2 · 98% beyond the word list"` when `vocabulary98` is 69,878
- the not-scored note, styled like the cast lookup notes

The text sits in a new "Language level" column after Duration.

### Test support

`resetState` also leaves out `word_frequencies` and `word_forms`, which are reference data like the
migration table.
Otherwise the first reset would empty it, and the running API only reloads it at startup.

`FilmFixture` gains optional `vocabulary95` and `vocabulary98` (unscored when omitted). UI tests can then
arrange exact scores, while the capture test checks only that a level appears. The precise numbers
depend on the spaCy model and are covered by unit tests.

## Risks / Trade-offs

- [Words missing from the list, such as compounds ("Thronfolgerin"), may exceed 2% of a film's tokens
  and push many films to 69,878 / C2] → The word-form fallback covers spaCy lemmas that differ from
  wordhoard's when the written form is listed. The 95% score is stored and returned too. Check the first
  real captures. If misses are still common, a follow-up change can split compounds or show the 95%
  score.
- [The fallback can pick a wrong lemma's rank for an ambiguous form] → It applies only when spaCy's
  lemma is not on the list, and takes the best rank, so it errs towards an easier score for that one
  word instead of 69,878.
- [spaCy tagging errors, such as the imperative "Komm" tagged ADV with lemma "komm"] → They are a small
  share of tokens and fall in the rare tail that coverage ignores.
- [wordhoard's CEFR estimate is a calibration proxy, not an official placement] → The UI shows the
  word count next to the level, and the label is presented as a guide.
- [A lemma listed with several parts of speech leaves gaps in the rank sequence, so a rank slightly
  overstates the vocabulary size] → This is accepted. The bands come from the same ranks, so the level
  is consistent.
- [The CC BY-SA ShareAlike terms apply to the list] → It is not part of the source, and the README
  credits it. The code license is unaffected.
- [The first start against an empty database depends on GitHub] → Later starts never download. A
  failed download stops startup, and the API is restarted until it succeeds.
- [Startup does a one-time insert of 66,820 lemmas and 135,690 forms] → Batched in one transaction, it
  takes a few seconds and happens only when a table is empty.

## Migration Plan

1. Deploy the NLP service first. The added `lemmas` and `forms` fields are ignored by an API that does
   not read them.
2. Deploy the API. Its migrations add `word_frequencies`, `word_forms` and the two `films` columns, and
   the first start loads what is missing. Films captured earlier stay unscored and the list says so.
   Films scored before the word-form fallback keep their scores until they are captured again.
3. Rollback: the migrations are forward-only, but the new columns are nullable and the tables are
   separate, so an older API image keeps working against the migrated schema.
4. A future list version: a migration empties `word_frequencies` and `word_forms`, and the pinned URL
   and checksum point at the new release. The next start downloads it. Films keep the scores they were captured with until they are recaptured.
