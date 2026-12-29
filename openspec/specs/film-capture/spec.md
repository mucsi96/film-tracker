# film-capture Specification

## Purpose

Lets the owner capture the RTL+ film they are watching with one action in the browser extension, so
the film's metadata, poster and complete German subtitles are saved to Film Tracker. The subtitles are
stored as sentences, the basis for judging later how hard the film is for learning German.

## Requirements

### Requirement: Capture is triggered from the extension on an RTL+ player page

The extension SHALL start a capture when the owner clicks its toolbar button on an RTL+ film player
page, whose address has the form `https://plus.rtl.de/<slug>-p_<programId>/video/<slug>-c_<clipId>`.
On any other page it SHALL do nothing except say that only RTL+ film player pages are supported.

#### Scenario: Not a player page

- **WHEN** the owner clicks the extension button on the RTL+ home page
- **THEN** the extension reports that capture works only on an RTL+ film player page
- **AND** nothing is sent to the API

### Requirement: Only films are captured

The extension SHALL tell from the player page and the program page whether the video is a film or an
episode of a series, before it collects any subtitles. It SHALL capture only films. For a series
episode, or when it cannot tell, it SHALL stop with an error and send nothing to the API. The API
SHALL reject a capture whose kind is not film.

#### Scenario: Film is captured

- **GIVEN** the player page describes a movie and the program page line starts with "Film"
- **WHEN** the owner triggers a capture
- **THEN** the capture continues and is submitted as a film

#### Scenario: Series episode is refused

- **GIVEN** an episode of a series is playing
- **WHEN** the owner triggers a capture
- **THEN** the extension reports that series are not supported yet, only films
- **AND** no subtitles are fetched and nothing is sent to the API

#### Scenario: Kind cannot be told

- **GIVEN** the player page and the program page do not both say the video is a film
- **WHEN** the owner triggers a capture
- **THEN** the extension reports that it could not tell whether the video is a film
- **AND** nothing is sent to the API

#### Scenario: API refuses a series

- **WHEN** a capture with the kind "series" is submitted to the API
- **THEN** the API rejects it with a validation error saying only films are supported
- **AND** nothing is saved

### Requirement: Metadata is collected from RTL+

The extension SHALL collect the RTL+ program id, the page address, the title, the description,
and the duration from the player page. It SHALL collect the release year, at least one genre and
the poster image from the film's RTL+ program page. The poster SHALL be the program's key art (the
image RTL+ shows behind the player), not a still from the film. If the year or the genre is missing,
the capture SHALL fail and nothing SHALL be sent to the API.

#### Scenario: Metadata of a playing film

- **GIVEN** "The Royal Nanny - Ein königlicher Geheimauftrag" is playing at program id 277130
- **WHEN** the owner triggers a capture
- **THEN** the submitted capture has program id 277130, that title, a duration of 5021 seconds, and
  the year, genres and key art poster shown on the program page

#### Scenario: Poster is the key art, not a still from the film

- **GIVEN** the player page describes the video with a still from the film, and the program page
  carries the film's key art
- **WHEN** the owner triggers a capture
- **THEN** the submitted poster is the key art

#### Scenario: Program page has no year or genre

- **GIVEN** the program page shows no year or no genre
- **WHEN** the owner triggers a capture
- **THEN** the extension reports that the capture failed because the year or the genre could not be
  read from the RTL+ program page, naming which one is missing
- **AND** nothing is sent to the API

### Requirement: All German subtitle cues are collected

The extension SHALL collect every German subtitle cue of the whole film, each with its start and
end time in milliseconds and its text, with line breaks turned into spaces and whitespace
collapsed. It SHALL NOT include duplicates, and SHALL order cues by start time. It SHALL find the
subtitles through the film's stream manifest, which the player loads when the film starts, so the
owner does not have to turn subtitles on.

#### Scenario: Film with German subtitles

- **GIVEN** the film is playing and its stream has a German subtitle track
- **WHEN** the owner triggers a capture
- **THEN** the texts of cues covering the whole film duration are submitted, ordered by start time

#### Scenario: Film without German subtitles

- **GIVEN** the film's stream has no German subtitle track
- **WHEN** the owner triggers a capture
- **THEN** the extension reports that the film has no German subtitles on RTL+
- **AND** no subtitles are fetched and nothing is sent to the API

#### Scenario: Film not started

- **GIVEN** the player page has not loaded the film's stream manifest
- **WHEN** the owner triggers a capture
- **THEN** the extension asks the owner to start the film and try again, reloading the page first if
  it is already playing
- **AND** nothing is sent to the API

#### Scenario: Cue with a line break

- **GIVEN** a cue whose text is "So schworen sie, das Königreich aus den" then a line break then
  "Schatten heraus zu beschützen, behutsam"
- **WHEN** the cue is collected
- **THEN** its text is "So schworen sie, das Königreich aus den Schatten heraus zu beschützen,
  behutsam"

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

### Requirement: Subtitles are stored as sentences

The API SHALL turn the submitted subtitle cues, in film order, into German sentences and store each
sentence with its text, the start time of its first cue and the end time of its last cue. A sentence
MAY span several subtitle cues, and a cue MAY hold several sentences. Abbreviations, ordinals and
dates SHALL NOT end a sentence. Speaker dashes and continuation ellipses SHALL be removed, a speaker dash
also when no space follows it. Subtitle cue ids SHALL NOT be stored.

#### Scenario: Sentence spread over two cues

- **GIVEN** the cue "So schworen sie, das Königreich aus den Schatten heraus zu beschützen, behutsam"
  from 10000 to 13000 ms and the cue "und im Verborgenen." from 13200 to 15000 ms
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "So schworen sie, das Königreich aus den Schatten heraus zu
  beschützen, behutsam und im Verborgenen.", from 10000 to 15000 ms

#### Scenario: Two sentences in one cue

- **GIVEN** the cue "Komm her! Wir müssen los."
- **WHEN** the capture is saved
- **THEN** two sentences are stored in this order: "Komm her!" and "Wir müssen los."
- **AND** both have the start and end time of that cue

#### Scenario: Abbreviations do not end a sentence

- **GIVEN** the cue "Dr. Müller kommt am 3. Mai, z. B. mit dem Zug."
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "Dr. Müller kommt am 3. Mai, z. B. mit dem Zug."

#### Scenario: Dialogue cue with speaker dashes

- **GIVEN** the cue "- Wo warst du? - Bei Anna."
- **WHEN** the capture is saved
- **THEN** two sentences are stored: "Wo warst du?" and "Bei Anna."

#### Scenario: Speaker dashes without a space

- **GIVEN** the cue "-Guten Morgen. -Morgen, Eder."
- **WHEN** the capture is saved
- **THEN** two sentences are stored: "Guten Morgen." and "Morgen, Eder."

#### Scenario: Hyphen inside a word

- **GIVEN** the cue "Du bist kein Glitzer-Eichhörnchen."
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "Du bist kein Glitzer-Eichhörnchen."

#### Scenario: Sentence continued with an ellipsis

- **GIVEN** the cues "Ich wollte dir sagen..." and "...dass ich gehe."
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "Ich wollte dir sagen dass ich gehe."

### Requirement: Sound descriptions and speaker labels are not stored

Text in square brackets or parentheses, which subtitles use for sound descriptions and speaker labels,
SHALL be removed before the subtitles become sentences, also when it starts in one cue and ends in the
next. A cue left without words SHALL give no sentence.

#### Scenario: Description before speech

- **GIVEN** the cue "[Musik] Amalie, ich warte noch auf Ihre Kolumne."
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "Amalie, ich warte noch auf Ihre Kolumne."

#### Scenario: Speaker label

- **GIVEN** the cue "(Eder) Pumuckl, komm her!"
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "Pumuckl, komm her!"

#### Scenario: Description over two cues

- **GIVEN** the cues "[Hund winselt" and "bellt] Ruhig, Marty."
- **WHEN** the capture is saved
- **THEN** one sentence is stored: "Ruhig, Marty."

#### Scenario: Cue with only a description

- **GIVEN** the cue "[Musik]"
- **WHEN** the capture is saved
- **THEN** no sentence is stored for it

### Requirement: Capture fails when sentences cannot be produced

If the subtitles cannot be split into sentences, the API SHALL reject the capture with a clear error
and SHALL NOT save any part of it.

#### Scenario: Sentences cannot be produced

- **GIVEN** the language processing does not answer within 30 seconds
- **WHEN** a capture is submitted
- **THEN** the API rejects it with an error saying the subtitles could not be split into sentences
- **AND** nothing is saved

### Requirement: Capture is saved through the API

The API SHALL validate a submitted capture and save the film and its sentences in one transaction.
It SHALL reject a capture without a program id, a title, a year, at least one genre or any subtitle
cue with text, or with a cue that ends before it starts, with a validation error.

#### Scenario: Successful capture

- **WHEN** a valid capture is submitted
- **THEN** the API confirms it with the film id and the number of saved sentences
- **AND** the film appears in the film list

#### Scenario: Invalid capture

- **WHEN** a capture without a title is submitted
- **THEN** the API rejects it with a validation error naming the missing field
- **AND** nothing is saved

### Requirement: Re-capturing a film replaces it

A capture for a program id that is already stored SHALL update that film's metadata and replace all
of its sentences, without creating a second film.

#### Scenario: Same film captured twice

- **GIVEN** program id 277130 has been captured
- **WHEN** it is captured again
- **THEN** the film list still contains one entry for it, showing the latest metadata
- **AND** only the genres and sentences of the latest capture are stored

### Requirement: Owner sees the capture result

The extension SHALL show progress while it collects subtitles and SHALL show the outcome: the saved
title and sentence count on success, or the reason on failure.

#### Scenario: API rejects the key

- **WHEN** the API rejects a capture as unauthorized
- **THEN** the extension says the key is invalid or revoked and links to its options page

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
