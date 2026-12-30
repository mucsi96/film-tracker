# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
