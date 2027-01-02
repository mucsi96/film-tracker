# watched-films Specification

## Purpose

Lets the owner mark captured films as watched and undo it, and remembers when each was marked, so films
already seen can be told apart from those still ahead.

## Requirements

### Requirement: Film is marked as watched in its details

The details of a film that is not watched SHALL offer a "Mark as watched" button. Choosing it SHALL mark
the film as watched and keep its details open. A captured film SHALL be not watched until the owner marks
it.

#### Scenario: Marking a film

- **GIVEN** "Dune" is not watched and its details are open
- **WHEN** the owner chooses "Mark as watched"
- **THEN** the details stay open and show that "Dune" is watched
- **AND** they still do after a reload

#### Scenario: Newly captured film

- **WHEN** a film is captured for the first time
- **THEN** its details offer "Mark as watched"

### Requirement: Details show the watched date

The details of a watched film SHALL show "Watched on <date>", the day it was marked as watched, in the
browser's time zone and date format.

#### Scenario: Date of a watched film

- **GIVEN** "Dune" was marked as watched on 31 December 2026 at 23:30 UTC
- **WHEN** the owner opens its details in a browser in Berlin with British English formats
- **THEN** they show "Watched on 1 Jan 2027"

### Requirement: Watched mark can be undone

The details of a watched film SHALL offer a "Mark as not watched" button in place of "Mark as watched".
Choosing it SHALL make the film not watched, forget the date and keep the details open.

#### Scenario: Undoing the mark

- **GIVEN** "Dune" is watched and its details are open
- **WHEN** the owner chooses "Mark as not watched"
- **THEN** the details stay open, show no watched date and offer "Mark as watched"

### Requirement: Failed change is reported

When marking a film or undoing it fails, the details SHALL say that the change could not be saved, and
SHALL keep showing the film's saved state.

#### Scenario: Marking fails

- **GIVEN** the details of "Dune", not watched, are open and the API answers with a server error
- **WHEN** the owner chooses "Mark as watched"
- **THEN** the details say that the change could not be saved
- **AND** they still offer "Mark as watched"

### Requirement: Capturing a film again keeps it watched

A capture of a film that is already stored SHALL keep whether it is watched and its watched date.

#### Scenario: Watched film captured again

- **GIVEN** a film was marked as watched
- **WHEN** it is captured again
- **THEN** it is still watched, with the same date

### Requirement: API marks films as watched

The API SHALL let the owner mark a film as watched and undo it. Repeating either request SHALL succeed
without changing anything, so a film already watched keeps its first date. A request for a film that does
not exist SHALL be rejected as not found.

#### Scenario: Marked twice

- **GIVEN** a film was marked as watched yesterday
- **WHEN** it is marked as watched again
- **THEN** the request succeeds and the film keeps yesterday's date

#### Scenario: Undone twice

- **GIVEN** a film that is not watched
- **WHEN** the mark is undone
- **THEN** the request succeeds and the film is not watched

#### Scenario: Unknown film

- **WHEN** a film that does not exist is marked as watched, or its mark is undone
- **THEN** the request is rejected as not found

### Requirement: Marking requires the owner's sign-in

Marking a film as watched and undoing it SHALL require the platform sign-in. Extension keys SHALL NOT
grant access to either.

#### Scenario: Request with an extension key is rejected

- **WHEN** a film is marked as watched, or its mark is undone, with only an extension key
- **THEN** the request is rejected as unauthorized
- **AND** the film is unchanged
