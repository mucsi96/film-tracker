# Spec Delta

## Purpose

Adds the main cast to captured films, which RTL+ does not provide, by matching each film on TMDB.

## ADDED Requirements

### Requirement: Film is matched on TMDB

After a film is saved, the API SHALL search TMDB for a movie with the film's title in German, using
the release year when known. If that finds nothing and the title contains " - ", it SHALL search
again with the part before " - ". It SHALL take the first result.

#### Scenario: Match by title and year

- **GIVEN** a captured film "16 Blocks" from 2006
- **WHEN** the cast is looked up
- **THEN** the film is linked to the TMDB movie "16 Blocks" (2006)

#### Scenario: Match by shortened title

- **GIVEN** a captured film "The Royal Nanny - Ein königlicher Geheimauftrag" with no exact TMDB match
- **WHEN** the cast is looked up
- **THEN** TMDB is searched again for "The Royal Nanny" and the first result is linked

### Requirement: Main cast is stored

For a matched film the API SHALL store the TMDB id and the names of the first 5 cast members in
billing order.

#### Scenario: Cast shown in the list

- **GIVEN** "16 Blocks" was matched on TMDB
- **WHEN** the owner opens the film list
- **THEN** the entry shows up to 5 actors, starting with the top-billed one

### Requirement: Lookup problems do not lose the capture

When TMDB finds no match, or TMDB fails or times out, the film SHALL still be saved, without cast, and
a later re-capture SHALL retry the lookup.

#### Scenario: No match

- **GIVEN** TMDB has no movie for the title
- **WHEN** the film is captured
- **THEN** the film is saved and listed without cast

#### Scenario: TMDB unavailable

- **GIVEN** TMDB does not respond within 10 seconds
- **WHEN** the film is captured
- **THEN** the capture still succeeds and the film is listed without cast

### Requirement: TMDB credentials stay on the server

The TMDB API key SHALL be read from the platform secret store, SHALL never be sent to the browser or
the extension, and the API SHALL refuse to start without it.

#### Scenario: Missing key at startup

- **WHEN** the API starts without a TMDB API key configured
- **THEN** it exits with an error naming the missing setting
