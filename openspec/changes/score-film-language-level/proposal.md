# Proposal

## Why

Film Tracker stores every captured film's German subtitles as sentences, so they can be used to judge
how hard a film is for a German learner. Nothing uses them yet. The owner wants to pick films that
match their level, so each film needs a language level score, computed during capture and shown in
the film list.

## What Changes

- Captures score each film with **lexical coverage**, the measure used in research on films' vocabulary
  demands (Webb & Rodgers 2009). A score is the number of most frequent German lemmas a viewer must know
  to understand 95% and 98% of the film's running words.
- The NLP service also returns the lemmas of each sentence from the parse it already does. It counts
  every content and function word, rejoins separable verbs ("fängt … an" -> "anfangen"), and leaves out
  proper nouns, numbers and punctuation. It also returns how each counted word is written.
- The API ranks words with a German lemma frequency list from wordhoard (OpenSubtitles frequencies,
  CC BY-SA 4.0). It is not committed to the repo. When the API starts and its tables are empty, it
  downloads the pinned release and stores the list's lemmas and word forms in the database.
- When spaCy gives a lemma the list lacks ("hast" for "haben"), the word is ranked by its written form
  among the list's word forms, so a lemmatizer error does not count as a word beyond the list.
- Films get two new columns, `vocabulary_95` and `vocabulary_98`. A capture or re-capture sets them in the
  same transaction as its sentences.
- The film list API returns both numbers and a CEFR level derived from `vocabulary_98` using wordhoard's
  frequency bands. The web app shows them as a "Language level" column, for example
  "B1 · 98% at 3,900 words".
- Films captured before this change stay unscored. The list says so, and capturing the film again
  scores it. There is no backfill.
- Speaking rate (words per minute) is not part of this change. It may follow later as a separate score.

## Capabilities

### New Capabilities

- `language-level`: How a film's language level is measured. Covers which words of the subtitles count
  and as which lemma, the frequency list and when it is loaded, the 95%/98% coverage scores, the
  CEFR bands, and when a film is scored.

### Modified Capabilities

- `film-catalog`: The film list shows each film's language level, or says that the film is not scored
  yet.

## Impact

- **NLP service** (`nlp/`): the `/sentences` response gains each sentence's lemmas and their written
  forms. This is additive, so the API from before this change still accepts the response.
- **API** (`server/`): migrations add the `word_frequencies` and `word_forms` tables and two nullable
  columns on `films`. Startup downloads and stores the list when a table is empty. Capture scores the
  film. The list response gains `vocabulary95`, `vocabulary98` and `cefrLevel`.
- **Web app** (`client/`): a new column in the film table.
- **Tests** (`test/`): `resetState` keeps the reference word list and word forms, and `createFilm` can arrange scores.
  There are UI tests for the column and for a capture.
- **Licensing**: the list is CC BY-SA 4.0, so the README credits it.
- **Runtime dependency**: the API's first start against an empty database needs GitHub's release
  download. Later starts use the stored list. The API gains the `zip` crate to read the release.
