# Proposal

## Why

Every captured film shows C2, so the level cannot help the owner, an A2 learner, choose a film. The
production films score 98% at 49,960 and 55,288 words, and "beyond the word list". Running their
stored sentences through the scoring showed two causes:

- Words that are not vocabulary push the score up. A speaker dash written without a space ("-Ich",
  "-was", about 300 words) is counted as part of the word. Sound descriptions and speaker labels
  ("[Musik]", "(Eder)") count as words. Interjections ("ui", "uiuiui", "hihi") count. Contractions
  ("geht's", "gibt's") match nothing. Names spaCy does not tag as names, compounds and dialect are
  ranked beyond the list. Wrong spaCy lemmas get rare ranks: "komm" 52,709, "bin" 50,813, "am" 68,828.
- The level follows the 98% score. Even with every unknown word dropped, the three films need 11,202,
  18,825 and 21,182 words for 98%, that is C1 to C2. Covering the rarest 2% of a native film's words
  needs a native-sized vocabulary, so no film would ever be easier than C1. At 95%, the research
  threshold for adequate comprehension, they need 3,179, 6,429 and 10,082 words: B1, B2 and C1.

## What Changes

- Sound descriptions and speaker labels in square brackets or parentheses are removed from the
  subtitles before they become sentences, also when they run over a cue boundary. A cue that holds only
  such a description gives no sentence.
- A speaker dash directly followed by a word ("-Guten Morgen.") is removed like one followed by a space.
- Interjections are not counted. A word with an attached "'s" ("geht's") counts as the word without it.
- A counted word takes the better of its lemma's rank and its written form's rank, so a wrong rare
  lemma no longer outweighs a common written form. Before, the lemma's rank always won when the list had
  the lemma.
- **BREAKING** Words whose lemma and written form are both missing from the frequency list (names
  spaCy missed, compounds, dialect, typos) are not counted, instead of ranking at 69,878. No score is
  "beyond the word list" any more.
- **BREAKING** The CEFR level follows the 95% score instead of the 98% score, with the same bands.
- The film list shows both scores: "B1 · 95% at 3,179 words · 98% at 11,202 words".
- **BREAKING** Scores computed by the old rules are cleared once when the change ships, so those films
  show "Not scored. Capture the film again to score it." until they are captured again. Their lemmas
  are not stored, so they cannot be scored again without a capture.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `language-level`: interjections and contractions are counted differently, a word ranks by the better
  of its lemma and written form, words missing from the list are not counted, the level follows the 95%
  score, and scores by the old rules are cleared.
- `film-capture`: bracketed sound descriptions and speaker labels are removed from the stored
  sentences, and speaker dashes are removed also without a following space.
- `film-catalog`: the film list shows the level with both scores, and no score is beyond the word list.

## Impact

- `nlp/`: `sentences.py` (brackets, speaker dash), `lemmas.py` (interjections, contractions) and their
  pytest tests.
- `server/`: `language_level.rs` (ranking, coverage without unknown words, level from the 95% score),
  `films/store.rs` (comments), a migration clearing the stored scores.
- `client/`: `FilmsPage.tsx` (the level text), `films/api.ts` (doc comment).
- `test/`: `films.ui.test.ts`, `films.api.test.ts`, `film-capture.ui.test.ts` (level text).
- API: `cefrLevel` keeps its shape but follows `vocabulary95`. No new fields.
