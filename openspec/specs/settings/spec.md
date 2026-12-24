# settings Specification

## Purpose

Gives the owner one place, reached from the avatar in the header, to set up the web app: which Learn
Language words count as known, and the browser extension's keys.

## Requirements

### Requirement: Profile menu shows the owner and leads to Settings

The header SHALL show an avatar button, named "Profile menu" for assistive technology, holding the
initials of the signed-in owner's name. Activating it SHALL open a menu showing the owner's full name
and a "Settings" item that opens the Settings page.

#### Scenario: Avatar shows the initials

- **GIVEN** the owner is signed in as "Test User"
- **WHEN** the owner opens the web app
- **THEN** the header shows the avatar "TU"

#### Scenario: Menu leads to Settings

- **GIVEN** the owner is signed in as "Test User"
- **WHEN** the owner opens the profile menu
- **THEN** it shows "Test User"
- **AND** choosing "Settings" opens the Settings page

### Requirement: Settings page has sections

The Settings page SHALL list its sections in a settings navigation and show one section at a time,
each at its own address, so a reload or a shared link keeps the section. Opening Settings without a
section SHALL show the first one. The extension keys SHALL be managed in the "Extension keys" section,
and the earlier extension keys address SHALL lead to that section.

#### Scenario: Opening Settings

- **WHEN** the owner chooses "Settings" in the profile menu
- **THEN** the settings navigation lists "Learn Language" and "Extension keys"
- **AND** the "Learn Language" section is shown

#### Scenario: Extension keys in Settings

- **WHEN** the owner chooses "Extension keys" in the settings navigation
- **THEN** the extension keys are listed and can be created and revoked there

#### Scenario: Earlier extension keys address

- **WHEN** the owner opens "/extension-keys"
- **THEN** the "Extension keys" section of Settings is shown

### Requirement: Learn Language sources are chosen in Settings

The "Learn Language" section SHALL offer every source group Learn Language has, by name, to tick, and
every Learn Language card type to pick one of. Each change SHALL be saved at once, without a save
button, and SHALL be kept after a reload. Until the owner saves a choice, no group SHALL be ticked and
the card type SHALL be vocabulary. When a change cannot be saved, the section SHALL say so and show
the saved choice again.

#### Scenario: Choosing groups and a card type

- **GIVEN** Learn Language has the source groups "German" and "Swiss German"
- **WHEN** the owner ticks "German" and picks the card type "Vocabulary"
- **THEN** after a reload "German" is ticked, "Swiss German" is not, and "Vocabulary" is picked

#### Scenario: Nothing chosen yet

- **WHEN** the owner opens the "Learn Language" section for the first time
- **THEN** no source group is ticked and the card type is "Vocabulary"

#### Scenario: Saving fails

- **GIVEN** the API cannot save settings
- **WHEN** the owner ticks "German"
- **THEN** the section says the change was not saved
- **AND** "German" is shown unticked

#### Scenario: Learn Language cannot be reached

- **GIVEN** Learn Language does not answer
- **WHEN** the owner opens the "Learn Language" section
- **THEN** it says "Learn Language cannot be reached" and offers nothing to change

### Requirement: Settings require the owner's sign-in

Reading and saving settings, and listing Learn Language's source groups and card types, SHALL require
the platform sign-in. Extension keys SHALL NOT grant access to them.

#### Scenario: Request with an extension key is rejected

- **WHEN** the settings are read or saved with only an extension key
- **THEN** the request is rejected as unauthorized

#### Scenario: Invalid settings are rejected

- **WHEN** settings with an empty source group id or no card type are saved
- **THEN** the request is rejected as a bad request and the saved settings are unchanged

### Requirement: Settings fit the screen

The settings navigation and every section SHALL be usable from a 375 px wide screen up, without
scrolling sideways. On a narrow screen the settings navigation SHALL sit above the section. On a screen
narrower than 768 px each extension key SHALL be shown as a list entry with its name, dates and
"Revoke" button rather than as a table row.

#### Scenario: Learn Language on a phone

- **GIVEN** Learn Language has the source groups "German" and "Swiss German"
- **WHEN** the owner opens the "Learn Language" section on a 375 px wide screen
- **THEN** both groups can be ticked and the page does not scroll sideways

#### Scenario: Extension keys on a phone

- **GIVEN** an extension key named "Chrome on the work laptop"
- **WHEN** the owner opens the "Extension keys" section on a 375 px wide screen
- **THEN** the key is listed with its name and a "Revoke" button
- **AND** the page does not scroll sideways
