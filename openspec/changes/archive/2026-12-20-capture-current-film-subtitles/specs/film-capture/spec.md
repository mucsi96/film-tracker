# Spec Delta

## ADDED Requirements

### Requirement: Subtitles are those of the film on the player page

The extension SHALL collect the subtitles of the film whose player page is open when the capture is
triggered, also when the owner moved to it inside RTL+ without reloading the page. It SHALL NOT use a
stream manifest loaded for another film. When it has not seen the current film's stream manifest, it
SHALL ask the owner to start the film and SHALL send nothing to the API.

#### Scenario: Film reached inside RTL+ after another film

- **GIVEN** the owner played one film, then moved to another film's player page inside RTL+ without
  reloading the page, and started it
- **WHEN** the owner triggers a capture
- **THEN** the submitted cues are those of the second film, not the first

#### Scenario: Film not started after another film was played

- **GIVEN** the owner played one film, then moved to another film's player page inside RTL+ without
  starting it
- **WHEN** the owner triggers a capture
- **THEN** the extension asks the owner to start the film and try again, reloading the page first if
  it is already playing
- **AND** no subtitles are fetched and nothing is sent to the API
