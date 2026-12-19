# extension-auth Specification

## Purpose

Lets the owner give the browser extension its own revocable credential, so the extension can submit
captures without the web sign-in, and lets the API authenticate those submissions.

## Requirements

### Requirement: Create an extension key

The signed-in owner SHALL be able to create an extension key with a name. The key value SHALL be shown
exactly once, at creation, and SHALL contain at least 256 bits of randomness.

#### Scenario: Key is shown once

- **WHEN** the owner creates a key named "Windows Chrome"
- **THEN** the web app shows the key value with a copy action
- **AND** after leaving that view, the key value cannot be displayed again

#### Scenario: Name is required

- **WHEN** the owner tries to create a key with an empty name
- **THEN** no key is created and the name field shows an error

### Requirement: Key values are not stored in recoverable form

The API SHALL store only a one-way hash of each key value, so that database access alone does not
reveal usable keys.

#### Scenario: Database holds no key value

- **GIVEN** a key has been created
- **WHEN** the stored key records are inspected
- **THEN** none of them contains the key value

### Requirement: List and revoke keys

The owner SHALL see all keys with their name, creation time and last use time, and SHALL be able to
revoke any key. A revoked key SHALL stop working immediately.

#### Scenario: Revoked key is rejected

- **GIVEN** a key that has been used successfully
- **WHEN** the owner revokes it and the extension then submits a capture with it
- **THEN** the submission is rejected as unauthorized

#### Scenario: Last use is recorded

- **WHEN** a capture is submitted with a key
- **THEN** that key's last use time shows the submission time

### Requirement: Extension endpoints accept only extension keys

Extension endpoints SHALL require a valid extension key as a bearer token and SHALL be reachable
without the web sign-in. Missing, malformed or unknown keys SHALL be rejected without revealing which
case applied.

#### Scenario: Missing key

- **WHEN** a capture is submitted without an Authorization header
- **THEN** the request is rejected as unauthorized

#### Scenario: Unknown key

- **WHEN** a capture is submitted with a key that was never created
- **THEN** the request is rejected as unauthorized with the same response as a missing key

### Requirement: Key management requires the owner's sign-in

Creating, listing and revoking keys SHALL require the platform sign-in and SHALL NOT be possible with
an extension key.

#### Scenario: Extension key cannot create keys

- **WHEN** a key creation request is sent with only an extension key
- **THEN** the request is rejected as unauthorized

### Requirement: Extension stores its key and API address

The extension SHALL have an options page where the owner enters the API address and the key. The
key SHALL be kept only in the extension's local storage and sent only to that API address.

#### Scenario: Extension not configured

- **GIVEN** the extension has no key configured
- **WHEN** the owner triggers a capture
- **THEN** the extension shows that it needs to be configured and opens its options page
