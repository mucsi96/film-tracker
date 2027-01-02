# film-badges Specification

## Purpose

Shows the owner on RTL+ itself which films are already saved in Film Tracker and how many of their
words the owner knows, through a badge on each saved film's image.

## Requirements

### Requirement: Saved films carry a badge on RTL+

On RTL+ pages, the extension SHALL show a badge in the top right corner of the image of each film saved
in Film Tracker, wherever the page shows that film with an image and a link to its program or player
page. A program that is not saved SHALL get no badge. A film shown several times SHALL get a badge each
time.

#### Scenario: Saved and unsaved films

- **GIVEN** "Der Wintergarten" is saved in Film Tracker and "Im Nebel" is not
- **WHEN** the owner opens an RTL+ page with a poster card for each
- **THEN** the image of "Der Wintergarten" has a badge
- **AND** the image of "Im Nebel" has none

#### Scenario: Card that links to the player

- **GIVEN** a saved film on a "continue watching" card, whose link leads to the player page and lies
  beside the image
- **WHEN** the owner opens the RTL+ page
- **THEN** the card's image has the film's badge

#### Scenario: Large film header

- **GIVEN** a saved film
- **WHEN** the owner opens its RTL+ program page
- **THEN** the large header at the top has the film's badge

#### Scenario: Links without an image

- **GIVEN** a saved film in the list of text links at the bottom of an RTL+ page
- **WHEN** the owner opens the page
- **THEN** no badge is shown for that link

### Requirement: Badge shows the known share

The badge SHALL show the share of the film's distinct lemmas the owner knows, as a percentage rounded
down, the same as in the web app. When the share is not available, the badge SHALL say "Saved" instead.
The badge SHALL tell assistive technology that the film is saved in Film Tracker and its share.

#### Scenario: Part of the words known

- **GIVEN** a saved film with 8 distinct lemmas, of which Learn Language knows 5
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its badge shows "62%"

#### Scenario: Learn Language cannot be reached

- **GIVEN** a saved film with lemmas, and Learn Language does not answer
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its badge says "Saved"

#### Scenario: Film without lemmas

- **GIVEN** a saved film with no stored lemmas
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its badge says "Saved"

### Requirement: Badges follow the page

The badges SHALL match the films on screen as RTL+ adds cards, reuses a card for another film, or moves
to another page without a reload.

#### Scenario: Cards loaded later

- **GIVEN** an RTL+ page is open
- **WHEN** RTL+ adds a card for a saved film
- **THEN** the new card's image gets the film's badge

#### Scenario: Card reused for another film

- **GIVEN** a card shows a saved film with its badge
- **WHEN** RTL+ changes the card to a film that is not saved
- **THEN** the card no longer has a badge

#### Scenario: Moving inside RTL+

- **WHEN** the owner moves to another RTL+ page without a reload
- **THEN** the saved films on that page have their badges

### Requirement: A captured film gets its badge without a reload

After a capture succeeds, the tab it was made in SHALL show the film's badge, with its current share,
without reloading RTL+.

#### Scenario: Back to the overview after a capture

- **GIVEN** the owner opened a film that is not saved from an RTL+ overview page, without a reload
- **WHEN** the owner captures the film and goes back to the overview
- **THEN** the film's image has a badge

### Requirement: Badges never disturb RTL+

A badge SHALL NOT take clicks, change the layout or block the link under it. When the extension is not
configured, its key is rejected, or Film Tracker cannot be reached, RTL+ pages SHALL look as without
the extension, with no badges and no message.

#### Scenario: Clicking the badge opens the film

- **WHEN** the owner clicks a card where its badge is
- **THEN** RTL+ opens the film as it does without the badge

#### Scenario: Extension not configured

- **GIVEN** the extension has no key
- **WHEN** the owner opens an RTL+ page
- **THEN** no badge and no message is shown

#### Scenario: Key rejected

- **GIVEN** the extension's key was revoked
- **WHEN** the owner opens an RTL+ page
- **THEN** no badge and no message is shown

### Requirement: API gives the extension the saved films' shares

The API SHALL give a caller with an extension key, for every saved film, its RTL+ program id, its number
of distinct stored lemmas, how many of them are known and whether the film is watched, and no other data. The counts SHALL be empty
in the same cases as in the film list, and Learn Language failing SHALL NOT fail the request. A request
without a valid extension key SHALL be rejected as unauthorized. The articles that `film-words` leaves out
SHALL be in neither count.

#### Scenario: Counts for a saved film

- **GIVEN** a film with program id 277130 and 4 distinct lemmas, of which Learn Language knows 3
- **WHEN** the shares are requested with an extension key
- **THEN** the only entry has the program id 277130, the word count 4 and the known word count 3
- **AND** it says that the film is not watched
- **AND** it has no title, description or other film data

#### Scenario: Watched film

- **GIVEN** a film that was marked as watched
- **WHEN** the shares are requested with an extension key
- **THEN** its entry says that the film is watched, without the date

#### Scenario: Learn Language fails

- **GIVEN** Learn Language answers with a server error
- **WHEN** the shares are requested with an extension key
- **THEN** each film with lemmas has its word count and an empty known word count

#### Scenario: No valid extension key

- **WHEN** the shares are requested without a key, with a revoked key, or with only the owner's sign-in
- **THEN** each request is rejected as unauthorized

### Requirement: The extension key stays out of RTL+ pages

The extension SHALL request the shares without giving RTL+ pages access to the extension key.

#### Scenario: Request made by the extension

- **WHEN** an RTL+ page with film images is opened
- **THEN** the request with the key is made by the extension's background, not by the page

### Requirement: Watched films carry a watched badge on RTL+

Wherever a saved film has its badge on RTL+ and the film is watched, a second badge saying "Watched" SHALL
be shown directly before it, on the same line. Assistive technology SHALL be told that the film is watched
together with its share. A film that is not watched SHALL get no "Watched" badge. A change made in the web
app SHALL show the next time the RTL+ page is loaded.

#### Scenario: Watched film with a known share

- **GIVEN** a saved film that is watched, with 62% of its words known
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its image shows "Watched" and then "62%"

#### Scenario: Watched film without a share

- **GIVEN** a saved film that is watched and has no stored lemmas
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its image shows "Watched" and then "Saved"

#### Scenario: Film that is not watched

- **GIVEN** a saved film that is not watched, with 62% of its words known
- **WHEN** the owner opens an RTL+ page that shows the film
- **THEN** its image shows only "62%"

#### Scenario: Marked in the web app since the page was loaded

- **GIVEN** an RTL+ page shows a saved film that is not watched
- **WHEN** the owner marks it as watched in the web app and reloads the RTL+ page
- **THEN** its image shows "Watched" before its share
