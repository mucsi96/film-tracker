# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
