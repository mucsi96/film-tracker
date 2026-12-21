# Spec Delta

## ADDED Requirements

### Requirement: Poster and title open the film on RTL+

In the film list, the film's poster and its title SHALL each be a link to the film's RTL+ page, the
page it was captured from. The link SHALL open in a new tab.

#### Scenario: Clicking the title

- **GIVEN** "Dune" was captured from its RTL+ page
- **WHEN** the owner clicks the title "Dune" in the film list
- **THEN** that RTL+ page opens in a new tab
- **AND** the film list stays open

#### Scenario: Clicking the poster

- **GIVEN** "Dune" was captured from its RTL+ page with a poster
- **WHEN** the owner clicks its poster in the film list
- **THEN** that RTL+ page opens in a new tab

#### Scenario: Film without a poster

- **GIVEN** "Dune" was captured without a poster
- **WHEN** the owner clicks its "No poster" placeholder
- **THEN** its RTL+ page opens in a new tab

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

### Requirement: Film list API returns the RTL+ URL and word counts

The film list response SHALL give each film its RTL+ URL, its number of distinct stored lemmas, and how
many of them are known. The known count SHALL be empty when Learn Language cannot be reached. Both
counts SHALL be empty for a film without lemmas. Learn Language failing SHALL NOT fail the list.

#### Scenario: Counts in the list response

- **GIVEN** a film captured from "https://plus.rtl.de/video-tv/filme/dune-p_1001" with 4 distinct lemmas,
  of which Learn Language knows 3
- **WHEN** the film list is requested
- **THEN** the film's entry carries that RTL+ URL, the word count 4 and the known word count 3

#### Scenario: Learn Language fails

- **GIVEN** Learn Language answers with a server error
- **WHEN** the film list is requested
- **THEN** the list is returned
- **AND** each film with lemmas carries its word count and an empty known word count
