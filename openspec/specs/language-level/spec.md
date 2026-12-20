# language-level Specification

## Purpose

Measures how hard a captured film's German is for a learner. The score is the number of most frequent
German words a viewer must know to understand 95% and 98% of the words spoken in its subtitles.

## Requirements

### Requirement: Words of the subtitles are counted as lemmas

Scoring SHALL count each word of the film's subtitle sentences once per occurrence, as its lowercase
dictionary form (lemma). Function words SHALL count. Proper nouns, numbers, punctuation, symbols and
tokens without a letter SHALL NOT count. A separable verb whose particle stands apart SHALL count once,
as the whole verb. Each counted word SHALL keep how it is written, in lowercase, for ranking a lemma
that is not on the frequency list.

#### Scenario: Inflected forms count as their lemma

- **GIVEN** the sentence "Wir gingen nach Hause."
- **WHEN** the film is scored
- **THEN** the counted words are "wir", "gehen", "nach" and "haus"

#### Scenario: Separable verb is rejoined

- **GIVEN** the sentence "Er fängt gerade an."
- **WHEN** the film is scored
- **THEN** the counted words are "er", "anfangen" and "gerade"
- **AND** neither "fangen" nor "an" is counted

#### Scenario: Names, numbers and punctuation do not count

- **GIVEN** the sentence "Anna kommt um 8 Uhr!"
- **WHEN** the film is scored
- **THEN** the counted words are "kommen", "um" and "uhr"

#### Scenario: Counted words keep how they are written

- **GIVEN** the sentence "Hast du die Rosen im Wintergarten gegossen?"
- **WHEN** the film is scored
- **THEN** the counted words are written "hast", "du", "die", "rosen", "im", "wintergarten" and
  "gegossen"

#### Scenario: Repeated words count every time

- **GIVEN** the sentences "Wir gehen." and "Wir gehen."
- **WHEN** the film is scored
- **THEN** "wir" and "gehen" are each counted twice

### Requirement: Interjections are not counted

Scoring SHALL NOT count interjections, such as fillers, exclamations and greetings, because they are
not vocabulary a viewer needs to follow the film.

#### Scenario: Fillers and exclamations

- **GIVEN** the sentence "Äh, hm, ich weiß nicht."
- **WHEN** the film is scored
- **THEN** the counted words are "ich", "wissen" and "nicht"

### Requirement: A contracted "es" is not counted

A word written with an attached "'s" or "’s" SHALL count as the word without it, and the contracted
"es" SHALL NOT be counted.

#### Scenario: Contracted verb

- **GIVEN** the sentence "Wie geht's?"
- **WHEN** the film is scored
- **THEN** the counted words are written "wie" and "geht"

### Requirement: Words are ranked by a German frequency list

Each counted lemma SHALL be ranked by a German lemma frequency list from film and TV subtitles
(wordhoard v0.1.0, from OpenSubtitles). Rank 1 is the most frequent lemma. A
lemma listed with several parts of speech SHALL take its best rank.

#### Scenario: Listed lemma

- **WHEN** "königreich" is ranked
- **THEN** its rank is 2,959

#### Scenario: Lemma with several parts of speech

- **GIVEN** the list ranks "anfangen" 472 as a verb and 6,041 as a noun
- **WHEN** "anfangen" is ranked
- **THEN** its rank is 472

### Requirement: A word ranks by the better of its lemma and its written form

A counted word SHALL take the best rank among its lemma, when the list has it, and the listed lemmas
that have the word, as written and ignoring case, among their word forms.

#### Scenario: Wrong lemma, listed word form

- **GIVEN** the word "hast" is counted with the lemma "hast", which the list does not contain
- **AND** the list has "hast" among the forms of "haben" (rank 8)
- **WHEN** the word is ranked
- **THEN** its rank is 8

#### Scenario: Rare wrong lemma, common word form

- **GIVEN** the word "bin" is counted with the lemma "bin", which the list ranks 50,813
- **AND** the list has "bin" among the forms of "sein" (rank 2)
- **WHEN** the word is ranked
- **THEN** its rank is 2

#### Scenario: Plural kept as its own lemma

- **GIVEN** the word "rosen" is counted with the lemma "rosen", which the list ranks 30,764
- **AND** the list has "rosen" among the forms of a lemma "rose" ranked 3,775
- **WHEN** the word is ranked
- **THEN** its rank is 3,775, as a form of the singular

#### Scenario: Word form of several lemmas

- **GIVEN** the word "gedacht" is counted with the lemma "gedacht", which the list does not contain
- **AND** the list has "gedacht" among the forms of "denken" (rank 77) and of "gedenken" (rank 5,147)
- **WHEN** the word is ranked
- **THEN** its rank is 77

#### Scenario: Lemma better than the word form

- **GIVEN** the word "rosen" is counted with the lemma "rose" (rank 1,465)
- **AND** the list has "rosen" among the forms of a lemma "rose" ranked 3,775
- **WHEN** the word is ranked
- **THEN** its rank is 1,465

### Requirement: Words missing from the frequency list are not counted

A word whose lemma and written form are both missing from the list SHALL NOT be counted. Such words
are mostly names, compounds, dialect and typos, which the list cannot rank.

#### Scenario: Name the language processing did not recognize

- **GIVEN** the sentences "Hahnbert kommt." and "Wir gehen."
- **AND** neither "hahnbert" as lemma nor as word form is on the list
- **WHEN** the film is scored
- **THEN** the counted words are "kommen", "wir" and "gehen"

#### Scenario: Only unknown words

- **GIVEN** a capture whose words are all missing from the list
- **WHEN** the capture is saved
- **THEN** the film is saved without a score

### Requirement: Frequency list is loaded when the API starts

When the API starts and finds the frequency list's lemmas or its word forms not stored, it SHALL
download the pinned wordhoard release, check that it is that release, and store what is missing before
it answers any request. What is already stored SHALL stay unchanged.

#### Scenario: First start

- **GIVEN** no frequency list is stored
- **WHEN** the API starts
- **THEN** the list's 66,820 lemmas and 135,690 word forms are stored before the API reports itself
  healthy

#### Scenario: Start with lemmas stored but no word forms

- **GIVEN** the lemmas are stored but the word forms are not, as after a start from before word forms
  were stored
- **WHEN** the API starts
- **THEN** the 135,690 word forms are stored before the API reports itself healthy
- **AND** the stored lemmas are left as they are

#### Scenario: Later start

- **GIVEN** the frequency list is already stored
- **WHEN** the API starts again
- **THEN** the stored list is left as it is

### Requirement: Film is scored by 95% and 98% lexical coverage

A film's score SHALL be two numbers: the smallest rank N such that the counted words of rank N or better
make up at least 95% of all counted words, and the same for 98%.

#### Scenario: Coverage of a small film

- **GIVEN** a film whose counted words are "ich" 95 times (rank 1), "königreich" 3 times (rank 2,959)
  and "verborgen" twice (rank 7,537)
- **WHEN** the film is scored
- **THEN** its 95% score is 1 and its 98% score is 2,959

#### Scenario: Too many words beyond the list

- **GIVEN** a film whose counted words are "ich" 95 times (rank 1), "königreich" 3 times (rank 2,959)
  and "verborgen" twice (rank 7,537)
- **AND** its subtitles also hold 10 words missing from the list, more than 2% of all its words
- **WHEN** the film is scored
- **THEN** its 95% score is 1 and its 98% score is 2,959

### Requirement: Film is scored when it is captured

A capture SHALL score the film from the sentences it stores and save the score with them. A re-capture
SHALL replace the score. A capture with no counted words SHALL save the film without a score. Films
captured before scoring existed SHALL stay unscored until they are captured again.

#### Scenario: Capture scores the film

- **WHEN** the owner captures a film with German subtitles
- **THEN** the film is saved with its 95% and 98% scores

#### Scenario: Re-capture replaces the score

- **GIVEN** a captured film with a score
- **WHEN** the film is captured again with other subtitles
- **THEN** its score is computed from the new subtitles only

#### Scenario: Nothing to count

- **GIVEN** a capture whose subtitles hold only names and numbers
- **WHEN** the capture is saved
- **THEN** the film is saved without a score

#### Scenario: Film captured before scoring existed

- **GIVEN** a film captured before films were scored
- **WHEN** the API starts with scoring
- **THEN** the film has no score

### Requirement: CEFR level is derived from the 95% score

A scored film's CEFR level SHALL follow from its 95% score using the list's frequency bands: up to
1,368 is A1, up to 2,610 is A2, up to 4,623 is B1, up to 9,244 is B2, up to 18,488 is C1, and anything
above is C2.

#### Scenario: Score inside a band

- **GIVEN** a film whose 95% score is 3,900 and whose 98% score is 12,000
- **WHEN** its level is derived
- **THEN** its level is B1

#### Scenario: Score on a band's upper edge

- **GIVEN** a film whose 95% score is 2,610
- **WHEN** its level is derived
- **THEN** its level is A2

#### Scenario: Score above the last band

- **GIVEN** a film whose 95% score is 20,000
- **WHEN** its level is derived
- **THEN** its level is C2

### Requirement: Scores by earlier rules are cleared

When the API first starts with these scoring rules, it SHALL clear every stored score, so a film keeps
no score computed by earlier rules. The film's other data SHALL stay unchanged.

#### Scenario: Film scored by the earlier rules

- **GIVEN** a film scored before these rules
- **WHEN** the API starts with these rules
- **THEN** the film has no score
- **AND** its sentences, genres, cast and poster are unchanged

#### Scenario: Capture after the change

- **GIVEN** a film whose score was cleared
- **WHEN** the owner captures it again
- **THEN** it is scored by these rules
