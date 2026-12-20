# Spec Delta

## ADDED Requirements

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
