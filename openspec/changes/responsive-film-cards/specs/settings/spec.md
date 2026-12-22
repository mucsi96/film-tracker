# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
