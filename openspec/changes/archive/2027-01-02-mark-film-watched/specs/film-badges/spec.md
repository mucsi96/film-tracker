# Spec Delta

## ADDED Requirements

### Requirement: Watched films carry a watched badge on RTL+

Wherever a saved film has its badge on RTL+ and the film is watched, a second badge saying "Watched" SHALL
be shown directly before it, on the same line. Assistive technology SHALL be told that the film is watched
together with its share. A film that is not watched SHALL get no "Watched" badge. A change made in the web
app SHALL show the next time the RTL+ page is loaded.

#### Scenario: Watched film with a known share

- **GIVEN** a saved film that is watched, with 62% of its words known
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its image shows "Watched" and then "62%"

#### Scenario: Watched film without a share

- **GIVEN** a saved film that is watched and has no stored lemmas
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its image shows "Watched" and then "Saved"

#### Scenario: Film that is not watched

- **GIVEN** a saved film that is not watched, with 62% of its words known
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its image shows only "62%"

#### Scenario: Marked in the web app since the page was loaded

- **GIVEN** an RTL+ page shows a saved film that is not watched
- **WHEN** the owner marks it as watched in the web app and reloads the RTL+ page
- **THEN** its image shows "Watched" before its share

## MODIFIED Requirements

### Requirement: API gives the extension the saved films' shares

The API SHALL give a caller with an extension key, for every saved film, its RTL+ program id, its number
of distinct stored lemmas, how many of them are known and whether the film is watched, and no other data. The counts SHALL be empty
in the same cases as in the film list, and Learn Language failing SHALL NOT fail the request. A request
without a valid extension key SHALL be rejected as unauthorized. The articles that `film-words` leaves out
SHALL be in neither count.

#### Scenario: Counts for a saved film

- **GIVEN** a film with program id 277130 and 4 distinct lemmas, of which Learn Language knows 3
- **WHEN** the shares are requested with an extension key
- **THEN** the only entry has the program id 277130, the word count 4 and the known word count 3
- **AND** it says that the film is not watched
- **AND** it has no title, description or other film data

#### Scenario: Watched film

- **GIVEN** a film that was marked as watched
- **WHEN** the shares are requested with an extension key
- **THEN** its entry says that the film is watched, without the date

#### Scenario: Learn Language fails

- **GIVEN** Learn Language answers with a server error
- **WHEN** the shares are requested with an extension key
- **THEN** each film with lemmas has its word count and an empty known word count

#### Scenario: No valid extension key

- **WHEN** the shares are requested without a key, with a revoked key, or with only the owner's sign-in
- **THEN** each request is rejected as unauthorized
