# Spec Delta

## ADDED Requirements

### Requirement: Filter by watched

The film list SHALL offer a filter named "Watched" with the options "Not watched", "Watched" and "All
films", and list only the films it names. "Not watched" SHALL be the default.

#### Scenario: Watched films are hidden by default

- **GIVEN** "Dune" is watched and "Heidi" is not
- **WHEN** the owner opens the web app
- **THEN** the "Watched" filter shows "Not watched" and only "Heidi" is listed

#### Scenario: Only watched films

- **GIVEN** "Dune" is watched and "Heidi" is not
- **WHEN** the owner chooses "Watched" in the filter
- **THEN** only "Dune" is listed

#### Scenario: All films

- **GIVEN** "Dune" is watched and "Heidi" is not
- **WHEN** the owner chooses "All films" in the filter
- **THEN** both films are listed

#### Scenario: Film leaves the list when marked

- **GIVEN** the details of "Dune" are open over the list of films not watched
- **WHEN** the owner marks it as watched and closes the details
- **THEN** "Dune" is no longer listed

### Requirement: Cards mark watched films

The card of a watched film SHALL say "Watched". The card of any other film SHALL NOT.

#### Scenario: Watched and unwatched cards

- **GIVEN** "Dune" is watched and "Heidi" is not
- **WHEN** the owner lists all films
- **THEN** the card of "Dune" says "Watched" and the card of "Heidi" does not

### Requirement: List tells when only watched films match

When the "Watched" filter is "Not watched" and hides every film that matches the search, genre and years,
the list SHALL say that only watched films match, in place of the "no films match" state. It SHALL offer
"Show watched films", which sets the filter to "Watched" and keeps the other filters.

#### Scenario: Searching for a watched film

- **GIVEN** "Dune" is watched and "Heidi" is not
- **WHEN** the owner searches for "dune"
- **THEN** the list says that only watched films match
- **AND** choosing "Show watched films" lists "Dune", still searching for "dune"

#### Scenario: Every film is watched

- **GIVEN** every captured film is watched
- **WHEN** the owner opens the web app
- **THEN** the list says that only watched films match, not that there are no films yet

### Requirement: Film list API returns the watched time

The film list response SHALL give each film the time it was marked as watched, empty for a film that is
not watched. It SHALL include watched films.

#### Scenario: Watched and unwatched films in the response

- **GIVEN** "Dune" was marked as watched on 1 January 2027 at 20:00 UTC and "Heidi" is not watched
- **WHEN** the film list is requested
- **THEN** "Dune" carries that time and "Heidi" an empty one

## MODIFIED Requirements

### Requirement: Film list shows captured films

The web app SHALL show every captured film that its filters let through, by default every film not
watched, as a card with its poster, title, year, duration, genres and known-words share, ordered by most
recently captured first unless the owner chooses another sort. The film's cast and description SHALL be shown in its details, not on its card.

#### Scenario: Films are listed

- **GIVEN** two films have been captured, "Dune" before "16 Blocks"
- **WHEN** the owner opens the web app
- **THEN** both films are listed as cards, "16 Blocks" first
- **AND** each card shows its title, year, genres, duration and poster

#### Scenario: Cast and description are left to the details

- **GIVEN** "16 Blocks" has the cast member "Bruce Willis" and a description
- **WHEN** the owner opens the web app
- **THEN** the card of "16 Blocks" shows neither "Bruce Willis" nor the description

#### Scenario: No films yet

- **GIVEN** no film has been captured
- **WHEN** the owner opens the web app
- **THEN** an empty state explains that films are added with the browser extension

### Requirement: List state survives a reload

The current search text, genre, year range, watched filter, sort and open film SHALL be kept in the page
URL so that a reload or a shared link shows the same filtered and sorted list, with the same film's details open.

#### Scenario: Reload keeps the filter

- **GIVEN** the owner has selected the genre "Action"
- **WHEN** the owner reloads the page
- **THEN** the genre "Action" is still selected and the list is still filtered

#### Scenario: Reload keeps the sort and years

- **GIVEN** the owner has sorted the list oldest first and chosen the years 2000 to 2010
- **WHEN** the owner reloads the page
- **THEN** the sort control still shows "Oldest", 2000 and 2010 are still chosen, and the list is still
  sorted and filtered by them

#### Scenario: Reload keeps the watched filter

- **GIVEN** the owner has chosen "All films" in the "Watched" filter
- **WHEN** the owner reloads the page
- **THEN** "All films" is still chosen and watched films are still listed

#### Scenario: Address from before the language level was removed

- **WHEN** the owner opens the web app at an address with the sort "easiest" and the level "B1"
- **THEN** every film not watched is listed, most recently captured first

### Requirement: Search, genre and years combine and clear together

The search text, genre, year range and watched filter SHALL all apply at once, with any sort. The "no
films match" state SHALL offer to clear the filters, which empties the search, genre and years, sets the
watched filter back to "Not watched" and keeps the sort.

#### Scenario: Years and genre combine

- **GIVEN** "Dune" (2021, Action), "16 Blocks" (2006, Action) and "Heidi" (2015, Familie)
- **WHEN** the owner chooses the genre "Action" and the "From year" 2010
- **THEN** only "Dune" is listed

#### Scenario: Clearing the filters keeps the sort

- **GIVEN** the owner has sorted the list oldest first and searched for "zzz", and no film matches
- **WHEN** the owner clears the filters
- **THEN** the search, genre and years are empty
- **AND** every film not watched is listed, oldest first

#### Scenario: Clearing the filters resets the watched filter

- **GIVEN** no film is watched, and the owner has chosen "Watched" in the "Watched" filter
- **WHEN** the owner clears the filters in the "no films match" state
- **THEN** the "Watched" filter shows "Not watched" and every film is listed

### Requirement: Open film is kept in the URL

Opening a film's details SHALL add a history entry whose address names the film, so the browser's Back
closes the details and a reload or a shared link opens them again. An address naming a film that is not
listed SHALL show the list without details, unless only the watched filter hides the film: its details
SHALL open all the same.

#### Scenario: Back closes the details

- **GIVEN** the owner opened the details of "16 Blocks" from the film list
- **WHEN** the owner goes back in the browser
- **THEN** the details are closed and the film list is shown

#### Scenario: Reload keeps the details open

- **GIVEN** the details of "16 Blocks" are open
- **WHEN** the owner reloads the page
- **THEN** the details of "16 Blocks" are open again

#### Scenario: Film that is not listed

- **WHEN** the owner opens the web app at an address naming a film that does not exist
- **THEN** the film list is shown without details

#### Scenario: Film hidden by the watched filter

- **GIVEN** "Dune" is watched and the "Watched" filter is "Not watched"
- **WHEN** the owner opens the web app at an address naming "Dune"
- **THEN** its details are open
- **AND** "Dune" is not among the listed films

### Requirement: Catalog requires the owner's sign-in

Reading the film list and posters SHALL require the platform sign-in. Extension keys SHALL NOT grant
read access to the catalog, except to each saved film's RTL+ program id, word counts and whether it is
watched, which the extension needs for its badges.

#### Scenario: Request with an extension key is rejected

- **WHEN** the film list is requested with only an extension key
- **THEN** the request is rejected as unauthorized
