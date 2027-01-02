# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Filter by watched`
- TO: `### Requirement: Filter by status`

## ADDED Requirements

### Requirement: Films being watched come first

The film list SHALL show the films being watched before all others, with every sort and filter. The chosen sort
SHALL order the films being watched among themselves, and the other films after them.

#### Scenario: Film being watched is on top

- **GIVEN** "Dune" was captured before "Heidi" and is being watched, and "Heidi" is not watched
- **WHEN** the owner opens the web app
- **THEN** the films are listed "Dune", "Heidi"

#### Scenario: The sort applies within each part

- **GIVEN** "Heidi" (2015) and "16 Blocks" (2006) are being watched, and "Dune" (2021) and "Nachtzug" (2019)
  are not watched
- **WHEN** the owner chooses the sort "Newest"
- **THEN** the films are listed "Heidi", "16 Blocks", "Dune", "Nachtzug"

#### Scenario: Among all films

- **GIVEN** "Dune" is being watched, and "Heidi", captured later, is watched
- **WHEN** the owner chooses "All films" in the "Status" filter
- **THEN** the films are listed "Dune", "Heidi"

### Requirement: Cards mark films being watched

The card of a film that is being watched SHALL carry a yellow "Watching" badge. The card of any other film
SHALL NOT.

#### Scenario: Badge on the card

- **GIVEN** "Dune" is being watched and "Heidi" is not watched
- **WHEN** the owner opens the web app
- **THEN** the card of "Dune" has the badge "Watching" and the card of "Heidi" does not

### Requirement: Film list API tells which films are being watched

The film list response SHALL tell for each film whether it is being watched. A film being watched SHALL have
an empty watched time.

#### Scenario: Film being watched in the response

- **GIVEN** "Dune" is being watched and "Heidi" is not watched
- **WHEN** the film list is requested
- **THEN** "Dune" is being watched and "Heidi" is not, and both have an empty watched time

## MODIFIED Requirements

### Requirement: Film list shows captured films

The web app SHALL show every captured film that its filters let through, by default every film except
watched ones, as a card with its poster, title, year, duration, genres and known-words share, ordered by most
recently captured first unless the owner chooses another sort, with the films being watched on top. The film's cast and description SHALL be shown in its details, not on its card.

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

### Requirement: Catalog requires the owner's sign-in

Reading the film list and posters SHALL require the platform sign-in. Extension keys SHALL NOT grant
read access to the catalog, except to each saved film's RTL+ program id, word counts and whether it is
watched or being watched, which the extension needs for its badges.

#### Scenario: Request with an extension key is rejected

- **WHEN** the film list is requested with only an extension key
- **THEN** the request is rejected as unauthorized

### Requirement: List state survives a reload

The current search text, genre, year range, status filter, sort and open film SHALL be kept in the page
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

- **GIVEN** the owner has chosen "All films" in the "Status" filter
- **WHEN** the owner reloads the page
- **THEN** "All films" is still chosen and watched films are still listed

#### Scenario: Address from before the language level was removed

- **WHEN** the owner opens the web app at an address with the sort "easiest" and the level "B1"
- **THEN** every film except watched ones is listed, most recently captured first

#### Scenario: Link saved before the status filter

- **GIVEN** a link to the list of watched films, saved when the filter was named "Watched"
- **WHEN** the owner opens it
- **THEN** the "Status" filter shows "Watched" and only watched films are listed

### Requirement: Search, genre and years combine and clear together

The search text, genre, year range and status filter SHALL all apply at once, with any sort. The "no
films match" state SHALL offer to clear the filters, which empties the search, genre and years, sets the
status filter back to "Watching and not watched" and keeps the sort.

#### Scenario: Years and genre combine

- **GIVEN** "Dune" (2021, Action), "16 Blocks" (2006, Action) and "Heidi" (2015, Familie)
- **WHEN** the owner chooses the genre "Action" and the "From year" 2010
- **THEN** only "Dune" is listed

#### Scenario: Clearing the filters keeps the sort

- **GIVEN** the owner has sorted the list oldest first and searched for "zzz", and no film matches
- **WHEN** the owner clears the filters
- **THEN** the search, genre and years are empty
- **AND** every film except watched ones is listed, oldest first

#### Scenario: Clearing the filters resets the watched filter

- **GIVEN** no film is watched, and the owner has chosen "Watched" in the "Status" filter
- **WHEN** the owner clears the filters in the "no films match" state
- **THEN** the "Status" filter shows "Watching and not watched" and every film is listed

### Requirement: Open film is kept in the URL

Opening a film's details SHALL add a history entry whose address names the film, so the browser's Back
closes the details and a reload or a shared link opens them again. An address naming a film that is not
listed SHALL show the list without details, unless only the status filter hides the film: its details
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

- **GIVEN** "Dune" is watched and the "Status" filter is "Watching and not watched"
- **WHEN** the owner opens the web app at an address naming "Dune"
- **THEN** its details are open
- **AND** "Dune" is not among the listed films

### Requirement: Filter by status

The film list SHALL offer a filter named "Status" with the options "Watching and not watched", "Watching",
"Not watched", "Watched" and "All films", and list only the films it names. "Watching and not watched" SHALL
be the default.

#### Scenario: Watched films are hidden by default

- **GIVEN** "Dune" is watched, "Heidi" is not watched and "Nachtzug" is being watched
- **WHEN** the owner opens the web app
- **THEN** the "Status" filter shows "Watching and not watched"
- **AND** "Nachtzug" and "Heidi" are listed and "Dune" is not

#### Scenario: Only films being watched

- **GIVEN** "Dune" is watched, "Heidi" is not watched and "Nachtzug" is being watched
- **WHEN** the owner chooses "Watching" in the filter
- **THEN** only "Nachtzug" is listed

#### Scenario: Only films not watched

- **GIVEN** "Dune" is watched, "Heidi" is not watched and "Nachtzug" is being watched
- **WHEN** the owner chooses "Not watched" in the filter
- **THEN** only "Heidi" is listed

#### Scenario: Only watched films

- **GIVEN** "Dune" is watched, "Heidi" is not watched and "Nachtzug" is being watched
- **WHEN** the owner chooses "Watched" in the filter
- **THEN** only "Dune" is listed

#### Scenario: All films

- **GIVEN** "Dune" is watched, "Heidi" is not watched and "Nachtzug" is being watched
- **WHEN** the owner chooses "All films" in the filter
- **THEN** all three films are listed

#### Scenario: Film leaves the list when marked

- **GIVEN** the details of "Dune" are open over the default list
- **WHEN** the owner sets its status to "Watched" and closes the details
- **THEN** "Dune" is no longer listed

### Requirement: List tells when only watched films match

When the "Status" filter is "Watching and not watched" and hides every film that matches the search, genre and years,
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
