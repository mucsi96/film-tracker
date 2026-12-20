# film-catalog Specification

## Purpose

Lets the signed-in owner browse the captured films in the web app as a searchable, filterable list of
metadata, without exposing subtitles.

## Requirements

### Requirement: Film list shows captured films

The web app SHALL show every captured film as a list entry with its poster, title, year, genres,
duration, description and main cast, ordered by most recently captured first.

#### Scenario: Films are listed

- **GIVEN** two films have been captured, "Dune" before "16 Blocks"
- **WHEN** the owner opens the web app
- **THEN** both films are listed, "16 Blocks" first
- **AND** each entry shows its title, year, genres, duration and poster

#### Scenario: No films yet

- **GIVEN** no film has been captured
- **WHEN** the owner opens the web app
- **THEN** an empty state explains that films are added with the browser extension

### Requirement: Posters are large enough to recognize

The film list SHALL show each film's poster 192 px wide, keeping the poster's 1200 × 630 aspect ratio,
so that the owner can see what is on it. The placeholder for a film without a poster SHALL take the
same size.

#### Scenario: Poster is shown at the larger size

- **GIVEN** a captured film with a poster
- **WHEN** the owner opens the web app
- **THEN** the film's poster is shown 192 px wide and about 101 px high

#### Scenario: Placeholder matches the poster size

- **GIVEN** a captured film without a poster
- **WHEN** the owner opens the web app
- **THEN** the "No poster" placeholder is shown 192 px wide and about 101 px high

### Requirement: Film list never exposes subtitles

The film list and the API that serves it SHALL NOT include subtitle sentences.

#### Scenario: Subtitles are absent from the list response

- **GIVEN** a captured film with 900 subtitle sentences
- **WHEN** the film list is requested
- **THEN** the response contains the film's metadata and no subtitle text

### Requirement: Search by text

The owner SHALL be able to narrow the list with a search text that matches, case-insensitively, a
substring of the title, the name of one of its actors or the description.

#### Scenario: Search by title

- **GIVEN** captured films "The Royal Nanny - Ein königlicher Geheimauftrag" and "Dune"
- **WHEN** the owner searches for "royal"
- **THEN** only "The Royal Nanny - Ein königlicher Geheimauftrag" is listed

#### Scenario: Search by actor

- **GIVEN** "16 Blocks" has cast member "Bruce Willis"
- **WHEN** the owner searches for "willis"
- **THEN** "16 Blocks" is listed

#### Scenario: No match

- **WHEN** the owner searches for text that matches no film
- **THEN** the list shows a "no films match" state and a way to clear the search

### Requirement: Filter by genre

The owner SHALL be able to filter the list by one genre, chosen from the genres of the captured
films. The filter combines with the search text.

#### Scenario: Genre options come from captured films

- **GIVEN** captured films have the genres "Action", "Science Fiction" and "Romantik"
- **WHEN** the owner opens the genre filter
- **THEN** exactly those three genres are offered, sorted alphabetically

#### Scenario: Genre no film has any more

- **GIVEN** "Dune" was captured with the genre "Abenteuer" and no other film has it
- **WHEN** "Dune" is captured again without "Abenteuer"
- **THEN** "Abenteuer" is no longer offered in the genre filter

#### Scenario: Filter and search combine

- **GIVEN** "Dune" (Science Fiction, Action) and "16 Blocks" (Action)
- **WHEN** the owner selects "Action" and searches for "dune"
- **THEN** only "Dune" is listed

### Requirement: Search and filter survive a reload

The current search text and genre SHALL be kept in the page URL so that a reload or a shared link
shows the same filtered list.

#### Scenario: Reload keeps the filter

- **GIVEN** the owner has selected the genre "Action"
- **WHEN** the owner reloads the page
- **THEN** the genre "Action" is still selected and the list is still filtered

### Requirement: Catalog requires the owner's sign-in

Reading the film list and posters SHALL require the platform sign-in. Extension keys SHALL NOT grant
read access to the catalog.

#### Scenario: Request with an extension key is rejected

- **WHEN** the film list is requested with only an extension key
- **THEN** the request is rejected as unauthorized

### Requirement: Film list shows each film's language level

Each film list entry SHALL show the film's language level as its CEFR level and its 98% score, written
"<level> · 98% at <score> words" with a thousands separator. When the 98% score is beyond the frequency
list it SHALL read "C2 · 98% beyond the word list". An unscored film SHALL say that it is not scored and
that capturing it again scores it.

#### Scenario: Scored film

- **GIVEN** a captured film whose 98% score is 3,900
- **WHEN** the owner opens the web app
- **THEN** its entry shows the language level "B1 · 98% at 3,900 words"

#### Scenario: Score beyond the word list

- **GIVEN** a captured film whose 98% score is 69,878
- **WHEN** the owner opens the web app
- **THEN** its entry shows the language level "C2 · 98% beyond the word list"

#### Scenario: Unscored film

- **GIVEN** a film captured before films were scored
- **WHEN** the owner opens the web app
- **THEN** its entry says "Not scored. Capture the film again to score it."

#### Scenario: Freshly captured film

- **WHEN** the owner captures a film with German subtitles and opens the web app
- **THEN** its entry shows a language level

### Requirement: Film list API returns the language level

The film list response SHALL give each film its 95% score, its 98% score and its CEFR level, each empty
for an unscored film.

#### Scenario: Scores in the list response

- **GIVEN** a captured film whose 95% score is 1,450 and whose 98% score is 3,900
- **WHEN** the film list is requested
- **THEN** the film's entry carries the 95% score 1,450, the 98% score 3,900 and the level B1
