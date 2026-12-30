# Spec Delta

## MODIFIED Requirements

### Requirement: Words to learn are ranked by occurrences across all films

The API SHALL recommend the 50 words the owner does not know that occur most often in the captured films,
each with its number of occurrences summed over all films, most frequent first. Words with the same
number SHALL be ordered by how many films contain them, most first, then alphabetically. With fewer than
50 unknown words, all of them SHALL be recommended. The articles that `film-words` leaves out SHALL NOT be
recommended or take one of the 50 places.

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

#### Scenario: Articles do not take a place

- **GIVEN** a film with "der" 300 times, "ein" 120 times and 50 other unknown words twice each
- **WHEN** the recommended words are requested
- **THEN** the 50 other words are recommended
