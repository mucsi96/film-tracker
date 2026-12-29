# Spec Delta

## ADDED Requirements

### Requirement: Capture fails when words cannot be counted

If the words of the subtitles cannot be counted within 20 seconds, the API SHALL reject the capture with a clear error
and SHALL NOT save any part of it. An answer of the language model that does not cover every sentence it was asked about
exactly once SHALL NOT be used. The API SHALL ask once more for those sentences before it fails.

#### Scenario: Words cannot be counted

- **GIVEN** OpenAI answers with a server error, or does not answer in time
- **WHEN** a capture is submitted
- **THEN** the API rejects it with an error saying the words of the subtitles could not be counted
- **AND** nothing is saved

#### Scenario: Incomplete answer is asked for again

- **GIVEN** OpenAI's first answer leaves out one sentence and the second is complete
- **WHEN** a capture is submitted
- **THEN** the film is saved with the words of every sentence
