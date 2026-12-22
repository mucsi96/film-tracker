# film-words Specification

## Purpose

Keeps the lemmas of each film's subtitles with their number of occurrences, so the owner can download
them to check the extraction and see how many of them they already know in Learn Language.

## Requirements

### Requirement: A capture stores the film's lemmas

A capture SHALL store each lemma that scoring counts for the film, with the number of times it is
counted. Only words that are scored SHALL be stored, so names and words missing from the frequency list
are left out. A re-capture SHALL replace the stored lemmas. A capture with no counted words SHALL store
none.

#### Scenario: Lemmas and occurrences are stored

- **GIVEN** a capture whose sentences are "Wir gingen nach Hause." and "Wir gehen."
- **WHEN** the capture is saved
- **THEN** the film's lemmas are "gehen" 2 times, "haus" once, "nach" once and "wir" 2 times

#### Scenario: Words that are not scored are not stored

- **GIVEN** a capture whose sentences are "Hahnbert kommt." and "Anna kommt um 8 Uhr!"
- **AND** "hahnbert" is neither a lemma nor a word form on the frequency list
- **WHEN** the capture is saved
- **THEN** the film's lemmas are "kommen" 2 times, "uhr" once and "um" once

#### Scenario: Re-capture replaces the lemmas

- **GIVEN** a captured film whose lemmas include "königreich"
- **WHEN** the film is captured again with subtitles that do not contain it
- **THEN** its lemmas are those of the new subtitles only

### Requirement: Word list downloads as CSV

The owner SHALL be able to download a film's lemmas as a UTF-8 CSV file named after the film. The
header SHALL be `lemma,occurrences`, followed by one row per lemma with its number of occurrences,
sorted alphabetically by lemma, with umlauts sorted next to their base letter.

#### Scenario: Sorted word list

- **GIVEN** a film whose lemmas are "zeit" 3 times, "ähnlich" once and "abend" 5 times
- **WHEN** the owner downloads its word list
- **THEN** the file reads "lemma,occurrences", "abend,5", "ähnlich,1" and "zeit,3", one per line

#### Scenario: Film without lemmas

- **GIVEN** a film with no stored lemmas
- **WHEN** its word list is requested
- **THEN** the file holds only the header line

#### Scenario: Unknown film

- **WHEN** the word list of a film that does not exist is requested
- **THEN** the request is answered "not found"

### Requirement: Word list requires the owner's sign-in

Downloading a word list SHALL require the platform sign-in. Extension keys SHALL NOT grant access to
it.

#### Scenario: Request with an extension key is rejected

- **WHEN** a film's word list is requested with only an extension key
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
