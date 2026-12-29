# Spec Delta

## ADDED Requirements

### Requirement: Spoken forms count as their dictionary form

A capture SHALL count each word as its dictionary form, chosen from its written form and the part of speech
the language processing gives it in its sentence. The lemma the language processing gives SHALL be kept when
the frequency list has it for that part of speech, unless it equals the written form or is far rarer than
another lemma the list gives for that form. A separable verb SHALL count as the whole verb when the list has
it, else as its main verb.

#### Scenario: Second person

- **GIVEN** the sentence "Hast du die Rosen im Wintergarten gegossen?"
- **WHEN** the film is captured
- **THEN** the counted words are "haben", "du", "der", "rose", "in", "wintergarten" and "gießen"

#### Scenario: Command

- **GIVEN** the sentence "Nimm das Schwert!"
- **WHEN** the film is captured
- **THEN** "nehmen" is counted and "nimm" is not

#### Scenario: Lemma that is a rare other word

- **GIVEN** the sentence "Weißt du das?", for which the language processing gives the lemma "weißen"
- **WHEN** the film is captured
- **THEN** "wissen" is counted and "weißen" is not

#### Scenario: Noun and verb written alike

- **GIVEN** the sentences "Das Spiel ist aus." and "Wir spielen."
- **WHEN** the film is captured
- **THEN** "spiel" and "spielen" are each counted once

#### Scenario: Separable verb in the second person

- **GIVEN** the sentence "Du siehst toll aus."
- **WHEN** the film is captured
- **THEN** "aussehen" is counted, and neither "aussiehst" nor "sehen" is

#### Scenario: Separable verb the list lacks

- **GIVEN** the sentence "Wir müssen los."
- **WHEN** the film is captured
- **THEN** "müssen" is counted and "losmüssen" is not

### Requirement: Films captured earlier have dictionary forms too

The stored lemmas of films captured before this change SHALL be counted again from their stored sentences by
the same rules as a new capture, without the owner capturing them again.

#### Scenario: Earlier film

- **GIVEN** a film stored with the lemma "hast" from the sentence "Hast du Zeit?"
- **WHEN** its lemmas have been counted again
- **THEN** they are "haben", "du" and "zeit"
- **AND** with "haben" and "du" known to Learn Language, its known share is 2 of 3 words

## MODIFIED Requirements

### Requirement: A contracted "es" is not counted

A word written with an attached "'s" or "’s" SHALL count as the word without it, and the contracted
"es" SHALL NOT be counted.

#### Scenario: Contracted verb

- **GIVEN** the sentence "Wie geht's?"
- **WHEN** the film is captured
- **THEN** the counted words are "wie" and "gehen"
- **AND** "es" is not counted

### Requirement: Only words on the frequency list are counted

A word SHALL count only when a German frequency list from film and TV subtitles (wordhoard v0.1.0, from
OpenSubtitles) has its lemma or, ignoring case, its written form. It SHALL count as a lemma of that list,
never as anything else. Words the list lacks are mostly names, compounds, dialect and typos.

#### Scenario: Listed lemma

- **GIVEN** the sentence "Das Königreich."
- **AND** "königreich" is a lemma on the list
- **WHEN** the film is captured
- **THEN** "königreich" is counted

#### Scenario: Wrong lemma, listed word form

- **GIVEN** the word "hast" gets the lemma "hast", which the list does not contain
- **AND** the list has "hast" among the forms of "haben"
- **WHEN** the film is captured
- **THEN** the word is counted, as the lemma "haben"

#### Scenario: Name the language processing did not recognize

- **GIVEN** the sentences "Hahnbert kommt." and "Wir gehen."
- **AND** neither "hahnbert" as lemma nor as word form is on the list
- **WHEN** the film is captured
- **THEN** the counted words are "kommen", "wir" and "gehen"

### Requirement: Frequency list is loaded when the API starts

When the API starts and finds the frequency list not stored, it SHALL download the pinned
wordhoard release, check that it is that release, and store each lemma with its parts of speech, word
forms and ranks before it answers any request. What is already stored SHALL stay unchanged.

#### Scenario: First start

- **GIVEN** no frequency list is stored
- **WHEN** the API starts
- **THEN** the list's 66,820 lemmas with their 135,690 word forms are stored before the API reports itself
  healthy

#### Scenario: Later start

- **GIVEN** the frequency list is already stored
- **WHEN** the API starts again
- **THEN** the stored list is left as it is
