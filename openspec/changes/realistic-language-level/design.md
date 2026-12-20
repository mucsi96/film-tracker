# Design

## Context

A capture sends the cue texts to the NLP service's `/sentences`. `nlp/sentences.py` cleans and joins the
cues, spaCy `de_core_news_md` splits them into sentences, and `nlp/lemmas.py` gives each sentence its
counted words as lemma and written form. The API ranks them in `server/src/language_level.rs`
(`score`, `rank`, `coverage`, `cefr_level`), stores `vocabulary_95` and `vocabulary_98` on the film, and
derives `cefrLevel` when listing films. `client/src/films/FilmsPage.tsx` formats the level.

The causes and their sizes come from re-running the three production films' stored sentences through
the NLP image and ranking the words against the production frequency list (see proposal.md, Why).

## Goals / Non-Goals

**Goals:**

- Count only words a viewer has to understand, and rank each by its most plausible frequency.
- Give a level that separates native films instead of putting them all at C1 to C2.

**Non-Goals:**

- Recognizing names that spaCy misses but the list contains ("pumuckl" ranks 21,182). wordhoard's own
  part-of-speech tags are too noisy to filter by ("Hallo" is PROPN there, "Pumuckl" NOUN), and such
  names are rare enough to sit mostly in the 98% tail.
- Splitting compounds. Compounds missing from the list are no longer counted, which is the simpler fix.
- Rescoring films without a capture. Lemmas are not stored, and the owner recaptures.
- Changing the CEFR band edges or the frequency list.

## Decisions

### Brackets are removed from the cue texts, before sentences are made

`sentences.split` removes `[…]` and `(…)` from each cue before the existing ellipsis and speaker-dash
handling. An opener without a closer removes the rest of its cue and, when the next cue has a closer,
the next cue's text up to it. The carry stops after one cue, so a stray "(" cannot swallow the film.
Cues left empty already give no sentence, because sentences without a letter or digit are dropped.

Removing them from the text, rather than only skipping them when counting, also keeps "[Musik]" out of
the stored sentences, where it is not German speech either. Skipping tokens inside brackets during
counting was rejected: a bracket spanning two cues ("[Hund winselt" / "bellt]") lands in two sentences,
and the stored text would keep them.

### A speaker dash needs no space after it

`_SPEAKER_DASH` becomes `(?:^|(?<=[.!?…])\s+)[-–]\s*`: a dash at the start of a cue, or after the end of a
sentence and a space, is a speaker dash whether a space follows or not. A hyphen inside a word
("Glitzer-Eichhörnchen") follows no sentence end, so it stays.

### Interjections and contractions in `lemmas.py`

- `INTJ` joins the parts of speech that do not count. spaCy maps TIGER's `ITJ` to it, but
  `de_core_news_md` tags most fillers as something else ("Äh" `VERB`, "hm" `X`, "Ähm" and "Hihi" `NOUN`,
  "Pst" `PROPN`). So a fixed set of words that are only ever interjections ("äh", "hm", "ui", "hihi",
  "aua", "hallo", …) does not count either, whatever its tag. The answer particles "ja" and "nein" are
  `PTKANT`, not `INTJ`, and still count; they are among the commonest words, so they barely change a
  score.
- A contracted "es" does not count; it is among the commonest words, so leaving it out barely changes a
  score. spaCy keeps "geht's" as one token with the lemma "geht's", and the suffix "'s" or "’s" is
  stripped from its lemma and form, so it counts as "geht". The stripped lemma "geht" is usually not on
  the list, so the word ranks by its form, through the next decision. spaCy splits "geht’s" (curly
  apostrophe) into "geht" and "’s", and an "’s" token has no letter once stripped, so it does not count.

### A word takes the better of its lemma's and its form's rank

`rank` returns `min(lemma rank, form rank)` over those the list has, or `None` when it has neither.
`score` now looks up the forms of all words, not only of those whose lemma is missing, still in one
query each for lemmas and forms.

spaCy gives some common words a rare junk lemma that wordhoard happens to list ("bin" 50,813 instead of
"sein" 2, "komm", "am", "dasein" for "ist"), and wordhoard lists some plurals as rare lemmas of
their own ("rosen" 30,764, while it is also a form of "rose" at 3,775). Plurals that spaCy does not
reduce to the singular and the list does not have as a lemma already rank as a form of the singular
("schneeflocken" as "schneeflocke"), so plurals need no rule of their own. The old rule let the lemma win, to rank "gehört" as
"gehören" (170) instead of "hören" (96). Taking the better rank errs towards the easier rank in such
ambiguous cases, a difference that rarely moves a coverage score, while it fixes the junk lemmas that
moved them by tens of thousands.

### Words missing from the list are not counted

Words that `rank` cannot rank are left out before `coverage`, so they are neither covered words nor in
the total. `BEYOND_LIST` and the loader's check that the list ends just above it go away; the pinned
checksum already guarantees the list. A film whose words are all unknown gets no score, as a film
without counted words does today.

What the list lacks is mostly names spaCy did not tag, compounds and dialect. Counting them as unknown
made the 98% score "beyond the list" for any film where they pass 2% of the words, which a children's
film with invented names and Bavarian dialect does. Leaving them out understates a film's difficulty
slightly, which is the better error for choosing a film to watch.

### The level follows the 95% score

`cefr_level` takes `vocabulary_95`, with the same band edges. The 95% coverage is the threshold the
research on film vocabulary (Webb & Rodgers 2009) uses for adequate comprehension, while 98% is the
ideal. The 98% score stays stored and shown, so the owner sees how much a film needs for full
comprehension. 90% was considered and rejected by the owner: it puts most films at A1 to A2 and no
longer separates them.

The film list shows `"<level> · 95% at <n> words · 98% at <m> words"`. The client's `BEYOND_LIST`
branch goes away.

### Old scores are cleared by a migration

A Diesel migration sets `vocabulary_95` and `vocabulary_98` to NULL on every film. Migrations run once
per database at startup, before the API is ready, which is exactly "when the API first starts with these
rules". It ships in the last step, after every counting and ranking change, so no film keeps a score by
partial rules. Its `down.sql` does nothing: the old scores cannot be restored.

Alternative: keep old scores until a recapture. They were computed by other rules, and their level
would now be read from a 95% score that also counted the wrong words, so the list would mix two scales.

## Risks / Trade-offs

- [Dropping unknown words also drops genuinely hard rare words] → Rare words that wordhoard lists are
  still counted; only words of no known frequency are dropped, and their number is small next to the
  film's words.
- [Text in parentheses that is speech, not a label] → German subtitles use parentheses for labels and
  descriptions. A lost clause only shortens a sentence.
- [The better-of rank picks an unrelated lemma's rank for an ambiguous form] → It only ever lowers a
  word's rank, and only for forms the list knows.
- [Every film loses its level until it is captured again] → There are three films, and the owner
  recaptures them after the last step ships.
- [spaCy tags an interjection differently than expected] → The pytest scenarios run the real model, so a
  tag that does not hold fails the test, and the task adapts the rule.

## Migration Plan

Ship the steps in order; each deploys on its own. After the last step deploys, the migration clears the
scores. The owner then captures "Christmas Love Letter - Ein Liebesbrief zu Weihnachten", "The Royal
Nanny - Ein königlicher Geheimauftrag" and "Pumuckl und das große Missverständnis" again. Rollback of
code is a normal redeploy; cleared scores come back only by recapturing.
