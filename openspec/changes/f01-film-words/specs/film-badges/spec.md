# Spec Delta

## MODIFIED Requirements

### Requirement: API gives the extension the saved films' shares

The API SHALL give a caller with an extension key, for every saved film, its RTL+ program id, its number
of distinct stored lemmas and how many of them are known, and no other data. The counts SHALL be empty
in the same cases as in the film list, and Learn Language failing SHALL NOT fail the request. A request
without a valid extension key SHALL be rejected as unauthorized. The articles that `film-words` leaves out
SHALL be in neither count.

#### Scenario: Counts for a saved film

- **GIVEN** a film with program id 277130 and 4 distinct lemmas, of which Learn Language knows 3
- **WHEN** the shares are requested with an extension key
- **THEN** the only entry has the program id 277130, the word count 4 and the known word count 3
- **AND** it has no title, description or other film data

#### Scenario: Learn Language fails

- **GIVEN** Learn Language answers with a server error
- **WHEN** the shares are requested with an extension key
- **THEN** each film with lemmas has its word count and an empty known word count

#### Scenario: No valid extension key

- **WHEN** the shares are requested without a key, with a revoked key, or with only the owner's sign-in
- **THEN** each request is rejected as unauthorized
