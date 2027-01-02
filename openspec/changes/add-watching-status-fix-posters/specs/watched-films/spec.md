# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Film is marked as watched in its details`
- TO: `### Requirement: Film's status is set in its details`

- FROM: `### Requirement: Watched mark can be undone`
- TO: `### Requirement: Status can be set back to not watched`

- FROM: `### Requirement: Capturing a film again keeps it watched`
- TO: `### Requirement: Capturing a film again keeps its status`

## ADDED Requirements

### Requirement: Only watched films have a watched date

Setting a watched film to "Watching" SHALL forget its watched date. Setting a film that is being watched to
"Watched" SHALL store the current time as its watched date.

#### Scenario: Finishing a film

- **GIVEN** "Dune" is being watched and its details are open
- **WHEN** the owner chooses the status "Watched"
- **THEN** the details show today as its watched date

#### Scenario: Watching a film again

- **GIVEN** "Dune" is watched and its details are open
- **WHEN** the owner chooses the status "Watching"
- **THEN** the details show the status "Watching" and no watched date

### Requirement: API marks films as being watched

The API SHALL let the owner mark a film as being watched and undo it. Repeating either request SHALL succeed
without changing anything. Undoing it for a film that is not being watched SHALL leave the film as it is, so a
watched film stays watched. A request for a film that does not exist SHALL be rejected as not found.

#### Scenario: Marked as being watched twice

- **GIVEN** a film that is being watched
- **WHEN** it is marked as being watched again
- **THEN** the request succeeds and the film is still being watched

#### Scenario: Undone for a watched film

- **GIVEN** a film was marked as watched yesterday
- **WHEN** its mark as being watched is undone
- **THEN** the request succeeds and the film is still watched, with yesterday's date

#### Scenario: Unknown film marked as being watched

- **WHEN** a film that does not exist is marked as being watched, or that mark is undone
- **THEN** the request is rejected as not found

## MODIFIED Requirements

### Requirement: Film's status is set in its details

The details of a film SHALL offer a "Status" control with "Not watched", "Watching" and "Watched", showing the
film's status. Choosing another one SHALL save it and keep the details open. A captured film SHALL be not
watched until the owner changes its status.

#### Scenario: Marking a film

- **GIVEN** "Dune" is not watched and its details are open
- **WHEN** the owner chooses the status "Watched"
- **THEN** the details stay open and show that "Dune" is watched
- **AND** they still do after a reload

#### Scenario: Starting a film

- **GIVEN** "Dune" is not watched and its details are open
- **WHEN** the owner chooses the status "Watching"
- **THEN** the details stay open and show the status "Watching" and no watched date
- **AND** they still do after a reload

#### Scenario: Newly captured film

- **WHEN** a film is captured for the first time
- **THEN** its details show the status "Not watched"

### Requirement: Status can be set back to not watched

Choosing "Not watched" in the details of a film that is watched or being watched SHALL make it not watched,
forget any watched date and keep the details open.

#### Scenario: Undoing the mark

- **GIVEN** "Dune" is watched and its details are open
- **WHEN** the owner chooses the status "Not watched"
- **THEN** the details stay open and show the status "Not watched" and no watched date

#### Scenario: Giving up a film

- **GIVEN** "Dune" is being watched and its details are open
- **WHEN** the owner chooses the status "Not watched"
- **THEN** the details stay open and show the status "Not watched"

### Requirement: Failed change is reported

When changing a film's status fails, the details SHALL say that the change could not be saved, and SHALL
show the film's saved status.

#### Scenario: Marking fails

- **GIVEN** the details of "Dune", not watched, are open and the API answers with a server error
- **WHEN** the owner chooses the status "Watched"
- **THEN** the details say that the change could not be saved
- **AND** they show the status "Not watched"

### Requirement: Capturing a film again keeps its status

A capture of a film that is already stored SHALL keep its status and its watched date.

#### Scenario: Watched film captured again

- **GIVEN** a film was marked as watched
- **WHEN** it is captured again
- **THEN** it is still watched, with the same date

#### Scenario: Film being watched captured again

- **GIVEN** a film that is being watched
- **WHEN** it is captured again
- **THEN** it is still being watched

### Requirement: Marking requires the owner's sign-in

Marking a film as watched or as being watched, and undoing either, SHALL require the platform sign-in. Extension keys SHALL NOT
grant access to any of them.

#### Scenario: Request with an extension key is rejected

- **WHEN** a film is marked as watched or as being watched, or either mark is undone, with only an extension key
- **THEN** the request is rejected as unauthorized
- **AND** the film is unchanged
