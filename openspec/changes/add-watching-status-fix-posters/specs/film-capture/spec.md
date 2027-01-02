# Spec Delta

## ADDED Requirements

### Requirement: Poster does not depend on the pages opened before

The submitted poster SHALL be the film's key art, never the RTL+ logo, whether or not the owner is signed in to
RTL+ and whatever RTL+ pages the owner opened before the capture.

#### Scenario: Program page opened shortly before the capture

- **GIVEN** the owner is signed in to RTL+, where the program page names the RTL+ logo as its image
- **AND** the owner opened the film's program page and then started the film
- **WHEN** the owner triggers a capture
- **THEN** the submitted poster is the film's key art, not the RTL+ logo
