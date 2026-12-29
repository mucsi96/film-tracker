# Spec Delta

## ADDED Requirements

### Requirement: Spoken forms count as their dictionary form

A capture SHALL count second persons, commands, contractions and past forms as their dictionary form, and SHALL
tell apart a noun and a verb that are written alike by their use in the sentence.

#### Scenario: Second person

- **GIVEN** the sentence "Hast du die Rosen im Wintergarten gegossen?"
- **WHEN** the film is captured
- **THEN** the counted words are "haben", "du", "der", "rose", "in", "wintergarten" and "gießen"

#### Scenario: Command

- **GIVEN** the sentence "Nimm das Schwert!"
- **WHEN** the film is captured
- **THEN** the counted words are "nehmen", "der" and "schwert"

#### Scenario: Noun and verb written alike

- **GIVEN** the sentences "Nach der Heirat ging sie." and "Willst du mich heiraten?"
- **WHEN** the film is captured
- **THEN** "heirat" and "heiraten" are each counted once

#### Scenario: Separable verb in the second person

- **GIVEN** the sentence "Du siehst toll aus."
- **WHEN** the film is captured
- **THEN** the counted words are "du", "aussehen" and "toll"

#### Scenario: Current spelling

- **GIVEN** the sentence "Ein bisschen Stress."
- **WHEN** the film is captured
- **THEN** the counted words are "ein", "bisschen" and "stress"

#### Scenario: Adjective with an ending

- **GIVEN** the sentence "Das ist das schönste Haus."
- **WHEN** the film is captured
- **THEN** the counted words are "der" 2 times, "sein", "schön" and "haus"

### Requirement: Pronouns count as their nominative

A personal pronoun in any case, also when it is used reflexively, SHALL count as its nominative. "sich" SHALL count as
"sich". The articles, demonstratives and relative pronouns "der", "die" and "das" SHALL count as "der" in every form.

#### Scenario: Dative pronoun

- **GIVEN** the sentence "Er hilft mir."
- **WHEN** the film is captured
- **THEN** the counted words are "er", "helfen" and "ich"

### Requirement: Only sentences are sent to language processing outside the cluster

To count the words, the API SHALL send only the film's subtitle sentences to OpenAI, with the instruction not to store
them. It SHALL NOT send the film's title, its address or any data of the owner.

#### Scenario: Only sentences are sent

- **WHEN** a film is captured
- **THEN** each request to OpenAI has at most 50 of its sentences and asks not to store them
- **AND** no request has the film's title

### Requirement: Films captured earlier have dictionary forms too

The stored lemmas of films captured before this change SHALL be counted again from their stored sentences by
the same rules as a new capture, without the owner capturing them again.

#### Scenario: Earlier film

- **GIVEN** a film stored with the lemma "hast" from the sentence "Hast du Zeit?"
- **WHEN** its lemmas have been counted again
- **THEN** they are "haben", "du" and "zeit"
- **AND** with "haben" and "du" known to Learn Language, its known share is 2 of 3 words

## MODIFIED Requirements

### Requirement: A capture stores the film's counted lemmas

A capture SHALL store each lemma it counts for the film, with the number of times it is counted. Only
counted words SHALL be stored, so names are left out. A
re-capture SHALL replace the stored lemmas. A capture with no counted words SHALL store none.

#### Scenario: Lemmas and occurrences are stored

- **GIVEN** a capture whose sentences are "Wir gingen nach Hause." and "Wir gehen."
- **WHEN** the capture is saved
- **THEN** the film's lemmas are "gehen" 2 times, "haus" once, "nach" once and "wir" 2 times

#### Scenario: Words that are not counted are not stored

- **GIVEN** a capture whose sentences are "Hahnbert kommt." and "Anna kommt um 8 Uhr!"
- **AND** "Hahnbert" is a name
- **WHEN** the capture is saved
- **THEN** the film's lemmas are "kommen" 2 times, "uhr" once and "um" once

#### Scenario: Re-capture replaces the lemmas

- **GIVEN** a captured film whose lemmas include "königreich"
- **WHEN** the film is captured again with subtitles that do not contain it
- **THEN** its lemmas are those of the new subtitles only

### Requirement: Words of the subtitles are counted as lemmas

A capture SHALL count each word of the film's subtitle sentences once per occurrence, as its lowercase
dictionary form (lemma). Function words SHALL count. Proper nouns, numbers, punctuation, symbols and
tokens without a letter SHALL NOT count. A separable verb whose particle stands apart SHALL count once,
as the whole verb. Whether
a word counts, and as which lemma, SHALL be decided by a language model, without a word list. The occurrences SHALL be
counted by the API, not by the model.

#### Scenario: Inflected forms count as their lemma

- **GIVEN** the sentence "Wir gingen nach Hause."
- **WHEN** the film is captured
- **THEN** the counted words are "wir", "gehen", "nach" and "haus"

#### Scenario: Separable verb is rejoined

- **GIVEN** the sentence "Er fängt gerade an."
- **WHEN** the film is captured
- **THEN** the counted words are "er", "anfangen" and "gerade"
- **AND** neither "fangen" nor "an" is counted

#### Scenario: Names, numbers and punctuation do not count

- **GIVEN** the sentence "Anna kommt um 8 Uhr!"
- **WHEN** the film is captured
- **THEN** the counted words are "kommen", "um" and "uhr"

#### Scenario: Name like an ordinary word

- **GIVEN** the sentence "Frau Winter ist krank."
- **WHEN** the film is captured
- **THEN** the counted words are "frau", "sein" and "krank"

#### Scenario: Repeated words count every time

- **GIVEN** the sentences "Wir gehen." and "Wir gehen."
- **WHEN** the film is captured
- **THEN** "wir" and "gehen" are each counted twice

### Requirement: Interjections are not counted

A capture SHALL NOT count pure interjections, such as fillers, exclamations and "hallo", because they are not
vocabulary a viewer needs to follow the film. Words with a meaning of their own, such as "danke", "bitte", "ja", "nein"
and "okay", SHALL count, also when they stand alone.

#### Scenario: Fillers and exclamations

- **GIVEN** the sentence "Äh, hm, ich weiß nicht."
- **WHEN** the film is captured
- **THEN** the counted words are "ich", "wissen" and "nicht"

#### Scenario: Short answer

- **GIVEN** the sentence "Danke, ja."
- **WHEN** the film is captured
- **THEN** the counted words are "danke" and "ja"

### Requirement: A contracted "es" is not counted

A word written with an attached "'s" or "’s" SHALL count as the word without it, and the contracted
"es" SHALL NOT be counted.

#### Scenario: Contracted verb

- **GIVEN** the sentence "Wie geht's?"
- **WHEN** the film is captured
- **THEN** the counted words are "wie" and "gehen"
- **AND** "es" is not counted

## REMOVED Requirements

### Requirement: Only words on the frequency list are counted

**Reason**: The language model gives dictionary forms and recognizes names well enough without a third-party word list.

**Migration**: Saved films are counted again once. Real words the list lacked, mostly compounds, then count too.

### Requirement: Frequency list is loaded when the API starts

**Reason**: No frequency list is used any more.

**Migration**: `word_frequencies` and `word_forms` are dropped in production through p07's PostgreSQL script.
