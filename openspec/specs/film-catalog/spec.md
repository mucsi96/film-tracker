# film-catalog Specification

## Purpose

Lets the signed-in owner browse the captured films in the web app as a searchable, filterable list of
metadata, without exposing subtitles.

## Requirements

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

### Requirement: Posters are large enough to recognize

Each card SHALL show the film's poster across the card's full width, keeping the poster's 1200 × 630
aspect ratio, and never narrower than 192 px. The placeholder for a film without a poster SHALL take
the same size.

#### Scenario: Poster is shown at the larger size

- **GIVEN** a captured film with a poster
- **WHEN** the owner opens the web app
- **THEN** the film's poster is as wide as its card, at least 192 px, and 21/40 as high as it is wide

#### Scenario: Placeholder matches the poster size

- **GIVEN** a captured film without a poster
- **WHEN** the owner opens the web app
- **THEN** the "No poster" placeholder is as wide as its card and 21/40 as high as it is wide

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

### Requirement: Catalog requires the owner's sign-in

Reading the film list and posters SHALL require the platform sign-in. Extension keys SHALL NOT grant
read access to the catalog, except to each saved film's RTL+ program id, word counts and whether it is
watched, which the extension needs for its badges.

#### Scenario: Request with an extension key is rejected

- **WHEN** the film list is requested with only an extension key
- **THEN** the request is rejected as unauthorized

### Requirement: Sort by year

The owner SHALL be able to sort the list by year by choosing "Newest" or "Oldest" in the sort control,
and return to the default order by choosing "Recently captured". Films of the same year SHALL keep the
most recently captured first.

#### Scenario: Newest first

- **GIVEN** "16 Blocks" (2006), "Dune" (2021) and "Heidi" (2015)
- **WHEN** the owner chooses the sort "Newest"
- **THEN** the films are listed "Dune", "Heidi", "16 Blocks"

#### Scenario: Oldest first

- **GIVEN** "16 Blocks" (2006), "Dune" (2021) and "Heidi" (2015)
- **WHEN** the owner chooses the sort "Oldest"
- **THEN** the films are listed "16 Blocks", "Heidi", "Dune"

#### Scenario: Back to the default order

- **GIVEN** the list is sorted oldest first
- **WHEN** the owner chooses the sort "Recently captured"
- **THEN** the films are listed most recently captured first

### Requirement: Filter by year range

The owner SHALL be able to narrow the list to films whose year is at or after a "From year", at or
before a "To year", or both. Either bound MAY be left empty.

#### Scenario: Both bounds

- **GIVEN** "16 Blocks" (2006), "Heidi" (2015) and "Dune" (2021)
- **WHEN** the owner sets the years from 2006 to 2015
- **THEN** "16 Blocks" and "Heidi" are listed and "Dune" is not

#### Scenario: Only a lower bound

- **GIVEN** "16 Blocks" (2006), "Heidi" (2015) and "Dune" (2021)
- **WHEN** the owner sets only the "From year" 2015
- **THEN** "Heidi" and "Dune" are listed

#### Scenario: Range that excludes every film

- **GIVEN** films from 2006 to 2021
- **WHEN** the owner sets the years from 2022 to 2030
- **THEN** the list shows the "no films match" state

### Requirement: Film list shows the known-words share

Each card and the film's details SHALL show, under "Known words", the share of the film's distinct
lemmas the owner knows: a bar filled to that share, the percentage rounded down, written
"<percent>% known", and "<known> of <total> words" with thousands separators. The bar SHALL tell
assistive technology its value.

#### Scenario: Part of the words known

- **GIVEN** a film with 2,000 distinct lemmas, of which Learn Language knows 1,245
- **WHEN** the owner opens the web app
- **THEN** its card shows "62% known" and "1,245 of 2,000 words"
- **AND** a bar 62% full

#### Scenario: Percentage is rounded down

- **GIVEN** a film with 1,000 distinct lemmas, of which 999 are known
- **WHEN** the owner opens the web app
- **THEN** its card shows "99% known"

#### Scenario: Film without lemmas

- **GIVEN** a film with no stored lemmas
- **WHEN** the owner opens the web app
- **THEN** its card says "No words. Capture the film again to list its words."

#### Scenario: Learn Language cannot be reached

- **GIVEN** Learn Language does not answer
- **WHEN** the owner opens the web app
- **THEN** the films are listed
- **AND** each card of a film with lemmas says "Known words unavailable" in place of its share

#### Scenario: Learn Language not set up

- **GIVEN** no Learn Language source group is chosen in Settings
- **WHEN** the owner opens the web app
- **THEN** each card of a film with lemmas says "Choose Learn Language source groups in Settings" in
  place of its share, with a link to the "Learn Language" section of Settings

### Requirement: Film list API returns the RTL+ detail URL and word counts

The film list response SHALL give each film its RTL+ detail page URL, its number of distinct stored lemmas, and how
many of them are known. The known count SHALL be empty when Learn Language cannot be reached or no
source group is chosen in Settings. Both counts SHALL be empty for a film without lemmas. Learn
Language failing SHALL NOT fail the list. The articles that `film-words` leaves out SHALL be in neither count.

#### Scenario: Counts in the list response

- **GIVEN** a film captured from "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002"
  with 4 distinct lemmas, of which Learn Language knows 3
- **WHEN** the film list is requested
- **THEN** the film's entry carries the RTL+ URL "https://plus.rtl.de/video-tv/filme/dune-p_1001", the
  word count 4 and the known word count 3

#### Scenario: Learn Language fails

- **GIVEN** Learn Language answers with a server error
- **WHEN** the film list is requested
- **THEN** the list is returned
- **AND** each film with lemmas carries its word count and an empty known word count

#### Scenario: No source group chosen

- **GIVEN** no source group is chosen in Settings
- **WHEN** the film list is requested
- **THEN** each film with lemmas carries its word count and an empty known word count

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

### Requirement: Film list API sorts and filters by year

The film list request SHALL accept a sort (recently captured, newest, oldest, most known or least known)
and a lower and upper year, each optional. A request without them SHALL return the list most recently
captured first. An unknown sort, or a year that is not a whole number, SHALL be rejected as a bad
request.

#### Scenario: Unknown sort

- **WHEN** the film list is requested with the sort "rating"
- **THEN** the request is rejected as a bad request

#### Scenario: Removed difficulty sort

- **WHEN** the film list is requested with the sort "easiest"
- **THEN** the request is rejected as a bad request

#### Scenario: Year that is not a number

- **WHEN** the film list is requested with the lower year "twenty"
- **THEN** the request is rejected as a bad request

### Requirement: Sort is chosen in one control

The film list SHALL offer one sort control, named "Sort", with the options "Recently captured",
"Newest", "Oldest", "Most known" and "Least known", showing the current sort. While no Learn Language
source group is chosen in Settings, "Most known" and "Least known" SHALL be offered but disabled.

#### Scenario: Default sort

- **WHEN** the owner opens the web app
- **THEN** the sort control shows "Recently captured"

#### Scenario: Known sorts need Learn Language

- **GIVEN** no Learn Language source group is chosen in Settings
- **WHEN** the owner opens the sort control
- **THEN** "Most known" and "Least known" are disabled and the other sorts can be chosen

### Requirement: Sort by known share

The owner SHALL be able to sort the list by the known-words share: "Most known" lists the highest share
first and "Least known" the lowest first. Films without a share SHALL come last in both orders. Films
with the same share SHALL keep the most recently captured first.

#### Scenario: Most known first

- **GIVEN** "Dune" with 30% known, "16 Blocks" with 62% known and "Heidi" without lemmas
- **WHEN** the owner chooses the sort "Most known"
- **THEN** the films are listed "16 Blocks", "Dune", "Heidi"

#### Scenario: Least known first

- **GIVEN** "Dune" with 30% known, "16 Blocks" with 62% known and "Heidi" without lemmas
- **WHEN** the owner chooses the sort "Least known"
- **THEN** the films are listed "Dune", "16 Blocks", "Heidi"

#### Scenario: The share is compared exactly

- **GIVEN** "Dune" with 1 of 3 words known and "Heidi" with 33 of 100 words known
- **WHEN** the owner chooses the sort "Most known"
- **THEN** "Dune" is listed before "Heidi", though both show "33% known"

#### Scenario: Learn Language cannot be reached

- **GIVEN** Learn Language does not answer
- **WHEN** the film list is requested sorted most known first
- **THEN** the films are listed most recently captured first

### Requirement: Film details open from the list

Choosing a film's title or poster on its card SHALL open the film's details: its poster, title, year,
duration, genres, cast, description and known-words share. The cast SHALL be in billing order, and
when the cast lookup found no cast, the details SHALL say why. Closing the details SHALL return to the
list where it was.

#### Scenario: Opening a film

- **GIVEN** "16 Blocks" (2006, Action) with the cast "Bruce Willis, Mos Def" and a description
- **WHEN** the owner chooses its title in the film list
- **THEN** a "16 Blocks" details panel shows 2006, Action, "Bruce Willis, Mos Def", the description and
  the known-words share

#### Scenario: Film whose cast was not found

- **GIVEN** a film whose cast lookup found no movie on TMDB
- **WHEN** the owner opens its details
- **THEN** they say "No cast found on TMDB."

#### Scenario: Closing the details

- **GIVEN** the details of "16 Blocks" are open
- **WHEN** the owner closes them, with the close button or Escape
- **THEN** the film list is shown with the same filters and sort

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

### Requirement: Film details open the film's RTL+ detail page

A film's details SHALL offer an "Open on RTL+" link to the film's RTL+ detail page, not to the player
page the film was captured from. The detail page is the player page's address without its "/video/..."
part. The link SHALL open in a new tab.

#### Scenario: Opening RTL+

- **GIVEN** "Dune" was captured from the player page
  "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002"
- **WHEN** the owner chooses "Open on RTL+" in its details
- **THEN** "https://plus.rtl.de/video-tv/filme/dune-p_1001" opens in a new tab
- **AND** the details stay open

#### Scenario: Film captured before detail URLs

- **GIVEN** a film captured before detail URLs from a player page
- **WHEN** the owner chooses "Open on RTL+" in its details
- **THEN** its RTL+ detail page opens, derived from the stored player page

### Requirement: Film details offer the unknown words for download

The details of a film with stored lemmas and a known-words share SHALL offer a "Download unknown words"
link that downloads the film's unknown words as CSV. While no Learn Language source group is chosen,
the details SHALL link to Settings instead. A film without lemmas, or without a share because Learn
Language cannot be reached, SHALL offer no download.

#### Scenario: Downloading the unknown words

- **GIVEN** "Dune" has stored lemmas and Learn Language is set up
- **WHEN** the owner chooses "Download unknown words" in its details
- **THEN** a file "Dune - unknown words.csv" is downloaded holding its unknown words

#### Scenario: Learn Language not set up

- **GIVEN** no Learn Language source group is chosen in Settings
- **WHEN** the owner opens the details of a film with lemmas
- **THEN** they offer no "Download unknown words" link
- **AND** they say "Choose Learn Language source groups in Settings", linking to that section

#### Scenario: No lemmas, no download

- **GIVEN** a film with no stored lemmas
- **WHEN** the owner opens its details
- **THEN** they offer no "Download unknown words" link

### Requirement: Film list fits the screen

The film list, its toolbar and the film details SHALL be usable from a 375 px wide screen up, without
scrolling sideways. Cards SHALL be laid out in as many columns as fit, one on a phone. On a screen
narrower than 768 px the details SHALL cover the whole screen; on a wider one they SHALL open as a side
panel beside the list.

#### Scenario: Phone

- **GIVEN** five captured films with long German titles
- **WHEN** the owner opens the web app on a 375 px wide screen
- **THEN** the cards are in one column and the page does not scroll sideways

#### Scenario: Desktop

- **GIVEN** five captured films
- **WHEN** the owner opens the web app on a 1400 px wide screen
- **THEN** at least three cards are side by side

#### Scenario: Details on a phone

- **WHEN** the owner opens a film's details on a 375 px wide screen
- **THEN** they cover the whole screen

### Requirement: App name leads to the film list

The header SHALL show the app name "Film Tracker" as a link to the film list, and the avatar, with no
page navigation.

#### Scenario: Back to the films from Settings

- **GIVEN** the owner is on the Settings page
- **WHEN** the owner chooses "Film Tracker" in the header
- **THEN** the film list is shown

#### Scenario: No page navigation

- **WHEN** the owner opens the web app
- **THEN** the header offers no "Films" link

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
