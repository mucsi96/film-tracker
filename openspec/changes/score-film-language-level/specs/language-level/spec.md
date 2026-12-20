# Spec Delta

## Purpose

Measures how hard a captured film's German is for a learner. The score is the number of most frequent
German words a viewer must know to understand 95% and 98% of the words spoken in its subtitles.

## ADDED Requirements

### Requirement: Words of the subtitles are counted as lemmas

Scoring SHALL count each word of the film's subtitle sentences once per occurrence, as its lowercase
dictionary form (lemma). Function words SHALL count. Proper nouns, numbers, punctuation, symbols and
tokens without a letter SHALL NOT count. A separable verb whose particle stands apart SHALL count once,
as the whole verb.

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

#### Scenario: Repeated words count every time

- **GIVEN** the sentences "Wir gehen." and "Wir gehen."
- **WHEN** the film is scored
- **THEN** "wir" and "gehen" are each counted twice

### Requirement: Words are ranked by a German frequency list

Each counted lemma SHALL be ranked by a German lemma frequency list from film and TV subtitles
(wordhoard v0.1.0, from OpenSubtitles). Rank 1 is the most frequent lemma. A
lemma listed with several parts of speech SHALL take its best rank. A lemma that is not on the list
SHALL rank below every listed lemma.

#### Scenario: Listed lemma

- **WHEN** "königreich" is ranked
- **THEN** its rank is 2,959

#### Scenario: Lemma with several parts of speech

- **GIVEN** the list ranks "anfangen" 472 as a verb and 6,041 as a noun
- **WHEN** "anfangen" is ranked
- **THEN** its rank is 472

#### Scenario: Lemma not on the list

- **WHEN** a lemma the list does not contain is ranked
- **THEN** it ranks below the list's last lemma, at 69,878

### Requirement: Frequency list is loaded when the API starts

When the API starts and finds no frequency list stored, it SHALL download the pinned wordhoard release,
check that it is that release, and store its list before it answers any request. When a list is already stored, it SHALL keep that list unchanged.

#### Scenario: First start

- **GIVEN** no frequency list is stored
- **WHEN** the API starts
- **THEN** the list's 66,820 lemmas are stored before the API reports itself healthy

#### Scenario: Later start

- **GIVEN** the frequency list is already stored
- **WHEN** the API starts again
- **THEN** the stored list is left as it is

### Requirement: Film is scored by 95% and 98% lexical coverage

A film's score SHALL be two numbers: the smallest rank N such that the counted words of rank N or better
make up at least 95% of all counted words, and the same for 98%. When that share needs words that are
not on the list, the number SHALL be 69,878.

#### Scenario: Coverage of a small film

- **GIVEN** a film whose counted words are "ich" 95 times (rank 1), "königreich" 3 times (rank 2,959)
  and "verborgen" twice (rank 7,537)
- **WHEN** the film is scored
- **THEN** its 95% score is 1 and its 98% score is 2,959

#### Scenario: Too many words beyond the list

- **GIVEN** a film where more than 2% of the counted words are not on the list
- **WHEN** the film is scored
- **THEN** its 98% score is 69,878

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

### Requirement: CEFR level is derived from the 98% score

A scored film's CEFR level SHALL follow from its 98% score using the list's frequency bands: up to
1,368 is A1, up to 2,610 is A2, up to 4,623 is B1, up to 9,244 is B2, up to 18,488 is C1, and anything
above is C2.

#### Scenario: Score inside a band

- **GIVEN** a film whose 98% score is 3,900
- **WHEN** its level is derived
- **THEN** its level is B1

#### Scenario: Score on a band's upper edge

- **GIVEN** a film whose 98% score is 2,610
- **WHEN** its level is derived
- **THEN** its level is A2

#### Scenario: Score beyond the list

- **GIVEN** a film whose 98% score is 69,878
- **WHEN** its level is derived
- **THEN** its level is C2
