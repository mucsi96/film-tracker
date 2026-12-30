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
number of its distinct stored lemmas, however often each occurs. Lemmas left out as articles SHALL count in
neither number.

#### Scenario: Frequent and rare words weigh the same

- **GIVEN** a film whose lemmas are "ich" 300 times, "gehen" 20 times, "königreich" once and "verborgen"
  once
- **AND** only "ich" and "gehen" are known
- **WHEN** its known share is computed
- **THEN** 2 of its 4 words are known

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

### Requirement: Articles are left out of a film's words

The lemmas "der" and "ein" SHALL be left out wherever a film's words are listed or counted, as neither known nor
unknown, whether Learn Language knows them or not. This SHALL hold for every form that counts as one of them, also where
it is a pronoun or a number. All other words SHALL still count. There SHALL be nothing to set up.

#### Scenario: Articles are not among the words to learn

- **GIVEN** a source group is chosen in Settings and Learn Language knows none of the film's words
- **AND** a film has the lemmas "der" 300 times, "ein" 120 times, "kein" 9 times, "dieser" 7 times and "mein" 5 times
- **WHEN** the owner opens "Words to learn"
- **THEN** the table lists 1, "kein", "9", then 2, "dieser", "7" and then 3, "mein", "5", and nothing else

#### Scenario: Articles are not in the downloaded unknown words

- **GIVEN** "Dune" has the lemmas "der" 300 times, "ein" 120 times, "kein" 9 times and "schwert" twice
- **AND** Learn Language knows none of them
- **WHEN** the owner downloads its unknown words
- **THEN** the file reads "lemma,occurrences", "kein,9" and "schwert,2", one per line

#### Scenario: Known articles do not raise the known share

- **GIVEN** a film with the lemmas "der", "ein", "gehen" and "schwert"
- **AND** Learn Language knows "der", "ein" and "gehen"
- **WHEN** the owner opens the web app
- **THEN** the film's card shows "50% known" and "1 of 2 words"

#### Scenario: Unknown articles do not lower the known share

- **GIVEN** a film with the lemmas "der", "ein", "gehen" and "schwert"
- **AND** Learn Language knows only "gehen"
- **WHEN** the owner opens the web app
- **THEN** the film's card shows "50% known" and "1 of 2 words"

#### Scenario: Sorting by known share ignores articles

- **GIVEN** "Dune" with the lemmas "der", "ein", "gehen" and "schwert", and "Heidi", captured before it, with the
  lemmas "abend", "befehl" and "zeit"
- **AND** Learn Language knows "der", "ein", "gehen", "abend" and "befehl"
- **WHEN** the owner chooses the sort "Most known"
- **THEN** "Heidi" with "66% known" is listed before "Dune" with "50% known"

#### Scenario: Badge on RTL+ ignores articles

- **GIVEN** a saved film with the lemmas "der", "ein", "gehen" and "schwert"
- **AND** Learn Language knows "der", "ein" and "gehen"
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its badge shows "50%"

#### Scenario: Newly captured film

- **GIVEN** a capture whose only sentence is "Nimm das Schwert!", in which "das" counts as "der"
- **AND** Learn Language knows none of its words
- **WHEN** the film is captured and its unknown words are downloaded
- **THEN** the file reads "lemma,occurrences", "nehmen,1" and "schwert,1", one per line

### Requirement: Films captured earlier leave out articles too

Articles SHALL be left out of the words of films captured before this change, without capturing them again and without
sending their subtitles to OpenAI again.

#### Scenario: Film stored with articles

- **GIVEN** a film that was stored earlier with the lemmas "der" 300 times, "gehen" 20 times and "schwert" twice
- **AND** Learn Language knows only "gehen"
- **WHEN** the owner opens the web app, without capturing the film again
- **THEN** the film's card shows "50% known" and "1 of 2 words"
- **AND** nothing is sent to OpenAI

### Requirement: Film with only articles has no words

A film whose only stored lemmas are left out as articles SHALL be shown as a film without lemmas everywhere.

#### Scenario: Only articles

- **GIVEN** a film with only the lemmas "der" 3 times and "ein" once
- **WHEN** the owner opens the web app
- **THEN** its card says "No words. Capture the film again to list its words."

### Requirement: Unknown words download as CSV

The owner SHALL be able to download the stored lemmas of a film that Learn Language does not know, as a
UTF-8 CSV file named "<title> - unknown words.csv". The header SHALL be `lemma,occurrences`, followed by
one row per unknown lemma with its number of occurrences, sorted alphabetically by lemma, with umlauts
sorted next to their base letter. Lemmas left out as articles SHALL NOT be listed.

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
