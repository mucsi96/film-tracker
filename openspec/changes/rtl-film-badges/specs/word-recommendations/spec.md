# Spec Delta

## Purpose

Tells the owner which German words to learn next: the ones they do not know yet that occur most often
across all captured films, so each word learned helps with as much film dialogue as possible.

## ADDED Requirements

### Requirement: Words to learn are ranked by occurrences across all films

The API SHALL recommend the 50 words the owner does not know that occur most often in the captured films,
each with its number of occurrences summed over all films, most frequent first. Words with the same
number SHALL be ordered by how many films contain them, most first, then alphabetically. With fewer than
50 unknown words, all of them SHALL be recommended.

#### Scenario: Occurrences are summed over the films

- **GIVEN** "Dune" has the lemmas "schwert" 5 times and "befehl" 4 times
- **AND** "Heidi" has the lemmas "befehl" 3 times and "abend" once
- **AND** none of them is known
- **WHEN** the recommended words are requested
- **THEN** they are "befehl" with 7, "schwert" with 5 and "abend" with 1, in this order

#### Scenario: Known words are left out

- **GIVEN** a film with the lemmas "gehen" 20 times and "königreich" twice, of which Learn Language knows
  "gehen"
- **WHEN** the recommended words are requested
- **THEN** only "königreich" is recommended

#### Scenario: Same number of occurrences

- **GIVEN** "schwert" occurs 4 times in one film, and "befehl" and "abend" twice in each of two films
- **WHEN** the recommended words are requested
- **THEN** they are ordered "abend", "befehl", "schwert"

#### Scenario: More than 50 unknown words

- **GIVEN** the films have 51 unknown words, one of which occurs less often than all others
- **WHEN** the recommended words are requested
- **THEN** the 50 others are recommended

### Requirement: Inflected forms count as their dictionary form

Stored lemmas that are really inflected forms SHALL be counted as the dictionary form the German frequency
list gives for them, and SHALL be known when that dictionary form is known. A lemma that is itself on the
list SHALL be treated as an inflected form only when the list ranks the other word at least 10 times
higher. A stored lemma that leads to no word on the list SHALL NOT be recommended.

#### Scenario: Form of a known word

- **GIVEN** a film with the lemma "hast" 40 times, and Learn Language knows "haben"
- **WHEN** the recommended words are requested
- **THEN** neither "hast" nor "haben" is recommended

#### Scenario: Forms are added up

- **GIVEN** a film with the lemmas "verschwinden" 3 times and "verschwinde" twice, neither known
- **WHEN** the recommended words are requested
- **THEN** "verschwinden" is recommended with 5 occurrences, and "verschwinde" is not

#### Scenario: Listed, but far rarer than the word it is a form of

- **GIVEN** a film with the lemma "komm" 30 times, and Learn Language knows "kommen"
- **WHEN** the recommended words are requested
- **THEN** "komm" is not recommended

#### Scenario: Word of its own that is also a form

- **GIVEN** a film with the lemma "spiel", which the list also has as a form of "spielen" at a similar rank
- **AND** Learn Language knows "spielen" but not "spiel"
- **WHEN** the recommended words are requested
- **THEN** "spiel" is recommended

#### Scenario: Lemma that is no word

- **GIVEN** a film with the lemma "losmüssen", which is neither a lemma nor a word form on the list
- **WHEN** the recommended words are requested
- **THEN** "losmüssen" is not recommended

### Requirement: Recommendations need known words

Words SHALL be recommended only against the known words of Learn Language. While no source group is chosen
in Settings, the request SHALL be rejected as a conflict and Learn Language SHALL NOT be asked. When Learn
Language cannot be reached, the request SHALL fail as unavailable.

#### Scenario: No source group chosen

- **GIVEN** no source group is chosen in Settings
- **WHEN** the recommended words are requested
- **THEN** the request is rejected as a conflict and Learn Language is not asked

#### Scenario: Learn Language cannot be reached

- **GIVEN** Learn Language answers with a server error
- **WHEN** the recommended words are requested
- **THEN** the request fails as unavailable

### Requirement: Recommendations require the owner's sign-in

Reading the recommended words SHALL require the platform sign-in. Extension keys SHALL NOT grant access to
them.

#### Scenario: Request with an extension key is rejected

- **WHEN** the recommended words are requested with only an extension key
- **THEN** the request is rejected as unauthorized

### Requirement: Words to learn page

The web app SHALL have a "Words to learn" page at its own address, reached by a link on the film list. It
SHALL show the recommended words in a table with each word's position, the word and its number of
occurrences across all films, with thousands separators.

#### Scenario: Opening the page

- **GIVEN** "befehl" occurs 1,234 times and "schwert" 5 times across the films, and neither is known
- **WHEN** the owner chooses "Words to learn" on the film list
- **THEN** a table lists 1, "befehl", "1,234" and then 2, "schwert", "5"
- **AND** a reload shows the same page

#### Scenario: A word was learned

- **GIVEN** the page has recommended "befehl"
- **WHEN** Learn Language knows "befehl" and the owner reloads the page
- **THEN** "befehl" is no longer listed

#### Scenario: Learn Language not set up

- **GIVEN** no Learn Language source group is chosen in Settings
- **WHEN** the owner opens the page
- **THEN** it says "Choose Learn Language source groups in Settings", linking to that section

#### Scenario: Learn Language does not answer

- **GIVEN** Learn Language does not answer
- **WHEN** the owner opens the page
- **THEN** it says that the words could not be loaded and that Learn Language may not be reachable

#### Scenario: Nothing to recommend

- **GIVEN** no film has an unknown word, or no film has been captured
- **WHEN** the owner opens the page
- **THEN** it says that there are no words to recommend

#### Scenario: Phone

- **WHEN** the owner opens the page with 50 words on a 375 px wide screen
- **THEN** every column is visible and the page does not scroll sideways
