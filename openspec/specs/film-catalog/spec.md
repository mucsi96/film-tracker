# film-catalog Specification

## Purpose

Lets the signed-in owner browse the captured films in the web app as a searchable, filterable list of
metadata, without exposing subtitles.

## Requirements

### Requirement: Film list shows captured films

The web app SHALL show every captured film as a list entry with its poster, title, year, genres,
duration, description and main cast, ordered by most recently captured first unless the owner chooses
another sort.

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

The current search text, genre, language level, year range and sort SHALL be kept in the page URL so
that a reload or a shared link shows the same filtered and sorted list.

#### Scenario: Reload keeps the filter

- **GIVEN** the owner has selected the genre "Action"
- **WHEN** the owner reloads the page
- **THEN** the genre "Action" is still selected and the list is still filtered

#### Scenario: Reload keeps the sort, level and years

- **GIVEN** the owner has sorted the list easiest first and chosen the level "B1" and the years 2000 to
  2010
- **WHEN** the owner reloads the page
- **THEN** the "Language level" header still shows the ascending sort, "B1", 2000 and 2010 are still
  chosen, and the list is still sorted and filtered by them

### Requirement: Catalog requires the owner's sign-in

Reading the film list and posters SHALL require the platform sign-in. Extension keys SHALL NOT grant
read access to the catalog.

#### Scenario: Request with an extension key is rejected

- **WHEN** the film list is requested with only an extension key
- **THEN** the request is rejected as unauthorized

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

### Requirement: Film list API returns the language level

The film list response SHALL give each film its 95% score, its 98% score and its CEFR level, which
follows the 95% score, each empty for an unscored film.

#### Scenario: Scores in the list response

- **GIVEN** a captured film whose 95% score is 3,900 and whose 98% score is 12,000
- **WHEN** the film list is requested
- **THEN** the film's entry carries the 95% score 3,900, the 98% score 12,000 and the level B1

### Requirement: Sort by language difficulty

The owner SHALL be able to sort the list by the 95% score by clicking the "Language level" column
header: the first click lists the easiest first (lowest score first), the second the hardest first
(highest score first). Unscored films SHALL come last in both orders. Films with the same score SHALL
keep the most recently captured first.

#### Scenario: Easiest first

- **GIVEN** "Dune" with the 95% score 3,179, "16 Blocks" with 2,100 and an unscored "Heidi"
- **WHEN** the owner clicks the "Language level" header once
- **THEN** the films are listed "16 Blocks", "Dune", "Heidi"

#### Scenario: Hardest first

- **GIVEN** "Dune" with the 95% score 3,179, "16 Blocks" with 2,100 and an unscored "Heidi"
- **WHEN** the owner clicks the "Language level" header twice
- **THEN** the films are listed "Dune", "16 Blocks", "Heidi"

### Requirement: Sort by year

The owner SHALL be able to sort the list by year by clicking the "Year" column header: the first click
lists the newest first, the second the oldest first. A third click on the sorted header SHALL return
the list to the most recently captured first. Films of the same year SHALL keep the most recently
captured first.

#### Scenario: Newest first

- **GIVEN** "16 Blocks" (2006), "Dune" (2021) and "Heidi" (2015)
- **WHEN** the owner clicks the "Year" header once
- **THEN** the films are listed "Dune", "Heidi", "16 Blocks"

#### Scenario: Oldest first

- **GIVEN** "16 Blocks" (2006), "Dune" (2021) and "Heidi" (2015)
- **WHEN** the owner clicks the "Year" header twice
- **THEN** the films are listed "16 Blocks", "Heidi", "Dune"

#### Scenario: Back to the default order

- **GIVEN** the list is sorted oldest first
- **WHEN** the owner clicks the "Year" header again
- **THEN** the films are listed most recently captured first

### Requirement: Sort direction is shown

The sorted column header SHALL show the sort direction, as an arrow icon and to assistive technology.
Sortable headers that are not sorted SHALL show that they can be sorted. Only one column is sorted at
a time.

#### Scenario: Sorted column shows its direction

- **GIVEN** the list is in the default order
- **WHEN** the owner clicks the "Language level" header
- **THEN** the "Language level" header shows an ascending sort
- **AND** the "Year" header shows no sort direction but that it can be sorted

#### Scenario: Switching column

- **GIVEN** the list is sorted easiest first
- **WHEN** the owner clicks the "Year" header
- **THEN** the films are listed newest first
- **AND** only the "Year" header shows a sort direction, descending

### Requirement: Filter by language level

The owner SHALL be able to filter the list by one CEFR level, A1 to C2, or show all levels. While a
level is chosen, only films of that level SHALL be listed, and unscored films SHALL NOT be listed.

#### Scenario: One level

- **GIVEN** "Dune" at B1 (95% score 3,179), "16 Blocks" at A2 (95% score 2,100) and an unscored "Heidi"
- **WHEN** the owner chooses the level "B1"
- **THEN** only "Dune" is listed

#### Scenario: Level on a band's edge

- **GIVEN** a film whose 95% score is 2,610
- **WHEN** the owner chooses the level "A2"
- **THEN** the film is listed

#### Scenario: All levels

- **GIVEN** the owner has chosen the level "B1"
- **WHEN** the owner chooses "All levels"
- **THEN** every film is listed again, unscored ones included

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

### Requirement: Filters combine and clear together

The search text, genre, language level and year range SHALL all apply at once, with any sort. The
"no films match" state SHALL offer to clear the filters, which empties all of them and keeps the sort.

#### Scenario: Level, years and genre combine

- **GIVEN** "Dune" (2021, Action, B1), "16 Blocks" (2006, Action, B1) and "Heidi" (2015, Familie, B1)
- **WHEN** the owner chooses the genre "Action", the level "B1" and the "From year" 2010
- **THEN** only "Dune" is listed

#### Scenario: Clearing the filters keeps the sort

- **GIVEN** the owner has sorted the list oldest first and chosen the level "C2" and the search "zzz",
  and no film matches
- **WHEN** the owner clears the filters
- **THEN** the search, genre, level and years are empty
- **AND** every film is listed, oldest first

### Requirement: Film list API sorts and filters

The film list request SHALL accept a sort (recently captured, easiest, hardest, newest or oldest), a
CEFR level and a lower and upper year, each optional. A request without them SHALL return the list as
before. An unknown sort or level, or a year that is not a whole number, SHALL be rejected as a bad
request.

#### Scenario: Unknown sort

- **WHEN** the film list is requested with the sort "rating"
- **THEN** the request is rejected as a bad request

#### Scenario: Unknown level

- **WHEN** the film list is requested with the level "D1"
- **THEN** the request is rejected as a bad request

#### Scenario: Year that is not a number

- **WHEN** the film list is requested with the lower year "twenty"
- **THEN** the request is rejected as a bad request

### Requirement: Poster and title open the film's RTL+ detail page

In the film list, the film's poster and its title SHALL each be a link to the film's RTL+ detail page,
not to the player page the film was captured from. The detail page is the player page's address without
its "/video/..." part. The link SHALL open in a new tab.

#### Scenario: Clicking the title

- **GIVEN** "Dune" was captured from the player page
  "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002"
- **WHEN** the owner clicks the title "Dune" in the film list
- **THEN** "https://plus.rtl.de/video-tv/filme/dune-p_1001" opens in a new tab
- **AND** the film list stays open

#### Scenario: Clicking the poster

- **GIVEN** "Dune" was captured with a poster from the player page
  "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002"
- **WHEN** the owner clicks its poster in the film list
- **THEN** "https://plus.rtl.de/video-tv/filme/dune-p_1001" opens in a new tab

#### Scenario: Film without a poster

- **GIVEN** "Dune" was captured without a poster
- **WHEN** the owner clicks its "No poster" placeholder
- **THEN** its RTL+ detail page opens in a new tab

#### Scenario: Film captured before this change

- **GIVEN** a film captured before this change from a player page
- **WHEN** the owner clicks its title
- **THEN** its RTL+ detail page opens, derived from the stored player page

### Requirement: Film list shows the known-words share

Each film list entry SHALL show, under "Known words", the share of the film's distinct lemmas the owner
knows: a bar filled to that share, the percentage rounded down, written "<percent>% known", and
"<known> of <total> words" with thousands separators. The bar SHALL tell assistive technology its
value.

#### Scenario: Part of the words known

- **GIVEN** a film with 2,000 distinct lemmas, of which Learn Language knows 1,245
- **WHEN** the owner opens the web app
- **THEN** its entry shows "62% known" and "1,245 of 2,000 words"
- **AND** a bar 62% full

#### Scenario: Percentage is rounded down

- **GIVEN** a film with 1,000 distinct lemmas, of which 999 are known
- **WHEN** the owner opens the web app
- **THEN** its entry shows "99% known"

#### Scenario: Film without lemmas

- **GIVEN** a film with no stored lemmas
- **WHEN** the owner opens the web app
- **THEN** its entry says "No words. Capture the film again to list its words."

#### Scenario: Learn Language cannot be reached

- **GIVEN** Learn Language does not answer
- **WHEN** the owner opens the web app
- **THEN** the films are listed
- **AND** each entry with lemmas says "Known words unavailable" in place of its share

#### Scenario: Learn Language not set up

- **GIVEN** no Learn Language source group is chosen in Settings
- **WHEN** the owner opens the web app
- **THEN** each entry with lemmas says "Choose Learn Language source groups in Settings" in place of its
  share, with a link to the "Learn Language" section of Settings

### Requirement: Film list offers the word list for download

Each film list entry with stored lemmas SHALL offer a "Download words" link that downloads the film's
word list as CSV. An entry without lemmas SHALL NOT offer it.

#### Scenario: Downloading the word list

- **GIVEN** "Dune" has stored lemmas
- **WHEN** the owner clicks "Download words" in its entry
- **THEN** a file "Dune.csv" is downloaded holding its word list

#### Scenario: No lemmas, no download

- **GIVEN** a film with no stored lemmas
- **WHEN** the owner opens the web app
- **THEN** its entry offers no "Download words" link

### Requirement: Film list API returns the RTL+ detail URL and word counts

The film list response SHALL give each film its RTL+ detail page URL, its number of distinct stored lemmas, and how
many of them are known. The known count SHALL be empty when Learn Language cannot be reached or no
source group is chosen in Settings. Both counts SHALL be empty for a film without lemmas. Learn
Language failing SHALL NOT fail the list.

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
