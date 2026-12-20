# Spec Delta

## ADDED Requirements

### Requirement: Film list shows each film's language level and scores

Each film list entry SHALL show the film's language level as its CEFR level, its 95% score and its 98%
score, written "<level> · 95% at <score> words · 98% at <score> words" with thousands separators. An
unscored film SHALL say that it is not scored and that capturing it again scores it.

#### Scenario: Scored film

- **GIVEN** a captured film whose 95% score is 3,179 and whose 98% score is 11,202
- **WHEN** the owner opens the web app
- **THEN** its entry shows the language level "B1 · 95% at 3,179 words · 98% at 11,202 words"

#### Scenario: Unscored film

- **GIVEN** a film captured before films were scored
- **WHEN** the owner opens the web app
- **THEN** its entry says "Not scored. Capture the film again to score it."

#### Scenario: Freshly captured film

- **WHEN** the owner captures a film with German subtitles and opens the web app
- **THEN** its entry shows a language level

## MODIFIED Requirements

### Requirement: Film list API returns the language level

The film list response SHALL give each film its 95% score, its 98% score and its CEFR level, which
follows the 95% score, each empty for an unscored film.

#### Scenario: Scores in the list response

- **GIVEN** a captured film whose 95% score is 3,900 and whose 98% score is 12,000
- **WHEN** the film list is requested
- **THEN** the film's entry carries the 95% score 3,900, the 98% score 12,000 and the level B1

## REMOVED Requirements

### Requirement: Film list shows each film's language level

**Reason**: The level now follows the 95% score, both scores are shown, and no score is beyond the word
list any more.
**Migration**: Replaced by "Film list shows each film's language level and scores".
