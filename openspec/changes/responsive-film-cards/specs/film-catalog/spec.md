# Spec Delta

## MODIFIED Requirements

### Requirement: Film list shows captured films

The web app SHALL show every captured film as a card with its poster, title, year, duration, genres and
known-words share, ordered by most recently captured first unless the owner chooses another sort. The
film's cast and description SHALL be shown in its details, not on its card.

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

## ADDED Requirements

### Requirement: List state survives a reload

The current search text, genre, year range, sort and open film SHALL be kept in the page URL so that a
reload or a shared link shows the same filtered and sorted list, with the same film's details open.

#### Scenario: Reload keeps the filter

- **GIVEN** the owner has selected the genre "Action"
- **WHEN** the owner reloads the page
- **THEN** the genre "Action" is still selected and the list is still filtered

#### Scenario: Reload keeps the sort and years

- **GIVEN** the owner has sorted the list oldest first and chosen the years 2000 to 2010
- **WHEN** the owner reloads the page
- **THEN** the sort control still shows "Oldest", 2000 and 2010 are still chosen, and the list is still
  sorted and filtered by them

#### Scenario: Address from before the language level was removed

- **WHEN** the owner opens the web app at an address with the sort "easiest" and the level "B1"
- **THEN** every film is listed, most recently captured first

### Requirement: Search, genre and years combine and clear together

The search text, genre and year range SHALL all apply at once, with any sort. The "no films match" state
SHALL offer to clear the filters, which empties all of them and keeps the sort.

#### Scenario: Years and genre combine

- **GIVEN** "Dune" (2021, Action), "16 Blocks" (2006, Action) and "Heidi" (2015, Familie)
- **WHEN** the owner chooses the genre "Action" and the "From year" 2010
- **THEN** only "Dune" is listed

#### Scenario: Clearing the filters keeps the sort

- **GIVEN** the owner has sorted the list oldest first and searched for "zzz", and no film matches
- **WHEN** the owner clears the filters
- **THEN** the search, genre and years are empty
- **AND** every film is listed, oldest first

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
listed SHALL show the list without details.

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

## REMOVED Requirements

### Requirement: Film list shows each film's language level and scores

**Reason**: The language level is dropped in favour of the known-words share, which says how much of a
film this learner already knows.
**Migration**: Use the known-words share on each card and in the details.

### Requirement: Film list API returns the language level

**Reason**: Films are no longer scored, so there is no level or score to return.
**Migration**: Use `wordCount` and `knownWordCount` from the film list response.

### Requirement: Sort by language difficulty

**Reason**: Films are no longer scored.
**Migration**: Sort by "Most known" or "Least known".

### Requirement: Sort direction is shown

**Reason**: Column headers are gone with the table; the sort control shows the current sort.
**Migration**: See "Sort is chosen in one control".

### Requirement: Filter by language level

**Reason**: Films are no longer scored.
**Migration**: Sort by "Most known" to find the films the owner knows most of.

### Requirement: Poster and title open the film's RTL+ detail page

**Reason**: On a card, the poster and title open the film's details instead.
**Migration**: Use "Open on RTL+" in the film's details (see "Film details open the film's RTL+ detail
page").

### Requirement: Film list offers the word list for download

**Reason**: The all-words download is replaced by the unknown words, offered in the film's details.
**Migration**: Use "Download unknown words" in the film's details.

### Requirement: Search and filter survive a reload

**Reason**: The language level is no longer part of the list's state, and the open film is.
**Migration**: See "List state survives a reload".

### Requirement: Filters combine and clear together

**Reason**: The language level filter is removed.
**Migration**: See "Search, genre and years combine and clear together".

### Requirement: Film list API sorts and filters

**Reason**: The level parameter and the difficulty sorts are removed, and the known sorts are added.
**Migration**: See "Film list API sorts and filters by year"; a `level` parameter is ignored.
