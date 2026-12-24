# film-words Specification

## Purpose

Keeps the lemmas of each film's subtitles with their number of occurrences, so the owner can download
them to check the extraction and see how many of them they already know in Learn Language.

## Requirements

### Requirement: Word list requires the owner's sign-in

Downloading a film's unknown words SHALL require the platform sign-in. Extension keys SHALL NOT grant
access to them.

#### Scenario: Request with an extension key is rejected

- **WHEN** a film's unknown words are requested with only an extension key
- **THEN** the request is rejected as unauthorized

### Requirement: Known words come from Learn Language

A lemma SHALL count as known when Learn Language lists it among its known words or has a card for it
of the card type chosen in Settings in one of the source groups chosen there, whatever the card's
state. A card's word SHALL match without its article, and a reflexive verb SHALL match with and
without "sich". Learn Language SHALL be asked only inside the cluster. While no source group is
chosen, no known words SHALL be counted and Learn Language SHALL NOT be asked.

#### Scenario: Known word

- **GIVEN** Learn Language lists "gehen" among its known words
- **WHEN** a film with the lemma "gehen" is listed
- **THEN** "gehen" counts as known

#### Scenario: Card in any state

- **GIVEN** the source group "German" and the card type "Vocabulary" are chosen in Settings
- **AND** Learn Language has a vocabulary card "das Haus" in the group "German" that is still a draft
- **WHEN** a film with the lemma "haus" is listed
- **THEN** "haus" counts as known

#### Scenario: Reflexive verb card

- **GIVEN** Learn Language has a vocabulary card "(sich) freuen"
- **WHEN** a film with the lemma "freuen" is listed
- **THEN** "freuen" counts as known

#### Scenario: Cards outside the chosen groups or type

- **GIVEN** the source group "German" and the card type "Vocabulary" are chosen in Settings
- **AND** Learn Language has a vocabulary card "der Befehl" in a source of no group and a grammar card in
  the group "German"
- **WHEN** a film is listed
- **THEN** neither card makes a lemma known

#### Scenario: No source group chosen

- **GIVEN** no source group is chosen in Settings
- **WHEN** a film is listed
- **THEN** Learn Language is not asked and no known words are counted

### Requirement: Known share counts distinct lemmas

A film's known share SHALL be the number of its distinct stored lemmas that are known, out of the
number of its distinct stored lemmas, however often each occurs.

#### Scenario: Frequent and rare words weigh the same

- **GIVEN** a film whose lemmas are "ich" 300 times, "gehen" 20 times, "königreich" once and "verborgen"
  once
- **AND** only "ich" and "gehen" are known
- **WHEN** its known share is computed
- **THEN** 2 of its 4 words are known

### Requirement: A capture stores the film's counted lemmas

A capture SHALL store each lemma it counts for the film, with the number of times it is counted. Only
counted words SHALL be stored, so names and words missing from the frequency list are left out. A
re-capture SHALL replace the stored lemmas. A capture with no counted words SHALL store none.

#### Scenario: Lemmas and occurrences are stored

- **GIVEN** a capture whose sentences are "Wir gingen nach Hause." and "Wir gehen."
- **WHEN** the capture is saved
- **THEN** the film's lemmas are "gehen" 2 times, "haus" once, "nach" once and "wir" 2 times

#### Scenario: Words that are not counted are not stored

- **GIVEN** a capture whose sentences are "Hahnbert kommt." and "Anna kommt um 8 Uhr!"
- **AND** "hahnbert" is neither a lemma nor a word form on the frequency list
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
as the whole verb.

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

#### Scenario: Repeated words count every time

- **GIVEN** the sentences "Wir gehen." and "Wir gehen."
- **WHEN** the film is captured
- **THEN** "wir" and "gehen" are each counted twice

### Requirement: Interjections are not counted

A capture SHALL NOT count interjections, such as fillers, exclamations and greetings, because they are
not vocabulary a viewer needs to follow the film.

#### Scenario: Fillers and exclamations

- **GIVEN** the sentence "Äh, hm, ich weiß nicht."
- **WHEN** the film is captured
- **THEN** the counted words are "ich", "wissen" and "nicht"

### Requirement: A contracted "es" is not counted

A word written with an attached "'s" or "’s" SHALL count as the word without it, and the contracted
"es" SHALL NOT be counted.

#### Scenario: Contracted verb

- **GIVEN** the sentence "Wie geht's?"
- **WHEN** the film is captured
- **THEN** the counted words are "wie" and "geht"
- **AND** "es" is not counted

### Requirement: Only words on the frequency list are counted

A word SHALL count only when its lemma is a lemma on a German frequency list from film and TV subtitles
(wordhoard v0.1.0, from OpenSubtitles), or when the word, as written and ignoring case, is a word form
of a lemma on that list. Words the list lacks are mostly names, compounds, dialect and typos.

#### Scenario: Listed lemma

- **GIVEN** the sentence "Das Königreich."
- **AND** "königreich" is a lemma on the list
- **WHEN** the film is captured
- **THEN** "königreich" is counted

#### Scenario: Wrong lemma, listed word form

- **GIVEN** the word "hast" gets the lemma "hast", which the list does not contain
- **AND** the list has "hast" among the forms of "haben"
- **WHEN** the film is captured
- **THEN** the word is counted, as the lemma "hast"

#### Scenario: Name the language processing did not recognize

- **GIVEN** the sentences "Hahnbert kommt." and "Wir gehen."
- **AND** neither "hahnbert" as lemma nor as word form is on the list
- **WHEN** the film is captured
- **THEN** the counted words are "kommen", "wir" and "gehen"

### Requirement: Frequency list is loaded when the API starts

When the API starts and finds the frequency list's lemmas or its word forms not stored, it SHALL
download the pinned wordhoard release, check that it is that release, and store what is missing before
it answers any request. What is already stored SHALL stay unchanged.

#### Scenario: First start

- **GIVEN** no frequency list is stored
- **WHEN** the API starts
- **THEN** the list's 66,820 lemmas and 135,690 word forms are stored before the API reports itself
  healthy

#### Scenario: Later start

- **GIVEN** the frequency list is already stored
- **WHEN** the API starts again
- **THEN** the stored list is left as it is

### Requirement: Unknown words download as CSV

The owner SHALL be able to download the stored lemmas of a film that Learn Language does not know, as a
UTF-8 CSV file named "<title> - unknown words.csv". The header SHALL be `lemma,occurrences`, followed by
one row per unknown lemma with its number of occurrences, sorted alphabetically by lemma, with umlauts
sorted next to their base letter.

#### Scenario: Sorted unknown words

- **GIVEN** a film whose lemmas are "zeit" 3 times, "ähnlich" once, "abend" 5 times and "gehen" twice
- **AND** only "gehen" is known
- **WHEN** the owner downloads its unknown words
- **THEN** the file reads "lemma,occurrences", "abend,5", "ähnlich,1" and "zeit,3", one per line

#### Scenario: Every word known

- **GIVEN** a film all of whose lemmas are known
- **WHEN** its unknown words are requested
- **THEN** the file holds only the header line

#### Scenario: Film without lemmas

- **GIVEN** a film with no stored lemmas
- **WHEN** its unknown words are requested
- **THEN** the file holds only the header line

#### Scenario: Unknown film

- **WHEN** the unknown words of a film that does not exist are requested
- **THEN** the request is answered "not found"

### Requirement: Unknown words need known words

Unknown words SHALL be listed only against the known words of Learn Language. While no source group is
chosen in Settings, the request SHALL be rejected as a conflict. When Learn Language cannot be reached,
the request SHALL fail as unavailable. Neither SHALL return a file.

#### Scenario: No source group chosen

- **GIVEN** no source group is chosen in Settings
- **WHEN** a film's unknown words are requested
- **THEN** the request is rejected as a conflict and Learn Language is not asked

#### Scenario: Learn Language cannot be reached

- **GIVEN** Learn Language answers with a server error
- **WHEN** a film's unknown words are requested
- **THEN** the request fails as unavailable
