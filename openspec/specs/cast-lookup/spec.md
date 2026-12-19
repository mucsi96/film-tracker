# cast-lookup Specification

## Purpose

Adds the main cast to captured films, which RTL+ does not provide, by matching each film on TMDB.

## Requirements

### Requirement: Film is matched on TMDB

After a film is saved, the API SHALL search TMDB movies by the film's German title, not limited to a
year. It SHALL pick the result whose German or original title equals the title, ignoring case and
punctuation, released nearest the film's year; else the first result, only if released at most a
year from the film's year. If none is picked and the title contains " - ", it SHALL search again
with the part before " - ".

#### Scenario: Match by title and year

- **GIVEN** a captured film "16 Blocks" from 2006
- **WHEN** the cast is looked up
- **THEN** the film is linked to the TMDB movie "16 Blocks" (2006)

#### Scenario: Same title, nearest year

- **GIVEN** a captured film "Karate Kid" from 2010, and TMDB movies "Karate Kid" from 1984 and 2010
- **WHEN** the cast is looked up
- **THEN** the film is linked to the TMDB movie "Karate Kid" (2010)

#### Scenario: RTL+ and TMDB disagree on the year

- **GIVEN** a captured film "Traumfrauen" from 2018, which TMDB lists as "Traumfrauen" from 2015
- **WHEN** the cast is looked up
- **THEN** the film is linked to the TMDB movie "Traumfrauen" (2015)

#### Scenario: First result with another title from a close year

- **GIVEN** a captured film "Wach auf, es ist Weihnachten!" from 2022, and TMDB's first result for
  that title is "Angelo! - Wach auf, es ist Weihnachten!" from 2021
- **WHEN** the cast is looked up
- **THEN** the film is linked to that TMDB movie

#### Scenario: First result with another title from a distant year

- **GIVEN** a captured film "Nachtzug" from 2021, and TMDB's only result for that title is
  "Der Nachtzug nach Lissabon" from 2013
- **WHEN** the cast is looked up
- **THEN** the film is not linked to a TMDB movie

#### Scenario: Match by shortened title

- **GIVEN** a captured film "The Royal Nanny - Ein königlicher Geheimauftrag" from 2022, and no TMDB
  movie with that title
- **WHEN** the cast is looked up
- **THEN** TMDB is searched again for "The Royal Nanny" and the TMDB movie "The Royal Nanny" (2022)
  is linked

### Requirement: Main cast is stored

For a matched film the API SHALL store the TMDB id and link the film to its first 5 cast members in
billing order. Each actor SHALL be stored once, identified by their TMDB person id, with their name,
however many films they appear in. A new lookup for a film SHALL replace that film's cast.

#### Scenario: Cast shown in the list

- **GIVEN** "16 Blocks" was matched on TMDB
- **WHEN** the owner opens the film list
- **THEN** the entry shows up to 5 actors, starting with the top-billed one

#### Scenario: Actor in two films

- **GIVEN** "16 Blocks" and "Die Hard" both have Bruce Willis in their main cast
- **WHEN** both films have been captured
- **THEN** Bruce Willis is stored once and linked to both films
- **AND** searching for "willis" lists both films

#### Scenario: Re-capture changes the cast

- **GIVEN** a film is linked to five actors
- **WHEN** it is captured again and TMDB returns a different top 5
- **THEN** the film is linked only to the new five actors, in their billing order

### Requirement: Lookup problems do not lose the capture

When TMDB finds no match, or TMDB fails or times out, the film SHALL still be saved, and a later
re-capture SHALL retry the lookup.

#### Scenario: No match

- **GIVEN** TMDB has no movie for the title
- **WHEN** the film is captured
- **THEN** the film is saved and listed without cast

#### Scenario: TMDB unavailable

- **GIVEN** TMDB does not respond within 10 seconds
- **WHEN** the film is captured
- **THEN** the capture still succeeds and the film is listed

#### Scenario: TMDB unavailable on a re-capture

- **GIVEN** a film whose cast was found on an earlier capture
- **WHEN** it is captured again and TMDB does not respond within 10 seconds
- **THEN** the film keeps the cast from the earlier capture

### Requirement: The lookup outcome is recorded and shown

The API SHALL record the outcome of each film's latest cast lookup: found, not found, failed, or not
finished. The extension SHALL show the outcome with the capture result. The film list SHALL show, for
a film without a found cast, why it has none, and for a failed or unfinished lookup, that capturing
the film again retries it.

#### Scenario: Owner is told that TMDB has no match

- **GIVEN** TMDB has no movie for the title
- **WHEN** the film is captured
- **THEN** the extension reports the film as saved and says that no cast was found on TMDB
- **AND** the film's entry in the list says that no cast was found on TMDB

#### Scenario: Owner is told that the lookup failed

- **GIVEN** TMDB does not respond within 10 seconds
- **WHEN** the film is captured
- **THEN** the extension reports the film as saved and says that the cast lookup failed
- **AND** the film's entry in the list says that the cast lookup failed and that capturing the film
  again retries it

#### Scenario: Lookup did not finish

- **GIVEN** the API stopped after saving a film and before its cast lookup finished
- **WHEN** the owner opens the film list
- **THEN** the film's entry says that the cast lookup did not finish and that capturing the film again
  retries it

#### Scenario: Retry clears the flag

- **GIVEN** a film whose cast lookup failed
- **WHEN** it is captured again and TMDB matches it
- **THEN** its entry shows the cast and no lookup message

### Requirement: TMDB credentials stay on the server

The TMDB API key SHALL be read from the platform secret store, SHALL never be sent to the browser or
the extension, and the API SHALL refuse to start without it.

#### Scenario: Missing key at startup

- **WHEN** the API starts without a TMDB API key configured
- **THEN** it exits with an error naming the missing setting
