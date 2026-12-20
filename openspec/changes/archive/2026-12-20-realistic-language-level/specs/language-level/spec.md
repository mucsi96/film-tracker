# Spec Delta

## ADDED Requirements

### Requirement: Interjections are not counted

Scoring SHALL NOT count interjections, such as fillers, exclamations and greetings, because they are
not vocabulary a viewer needs to follow the film.

#### Scenario: Fillers and exclamations

- **GIVEN** the sentence "Äh, hm, ich weiß nicht."
- **WHEN** the film is scored
- **THEN** the counted words are "ich", "wissen" and "nicht"

### Requirement: A contracted "es" is not counted

A word written with an attached "'s" or "’s" SHALL count as the word without it, and the contracted
"es" SHALL NOT be counted.

#### Scenario: Contracted verb

- **GIVEN** the sentence "Wie geht's?"
- **WHEN** the film is scored
- **THEN** the counted words are written "wie" and "geht"

### Requirement: A word ranks by the better of its lemma and its written form

A counted word SHALL take the best rank among its lemma, when the list has it, and the listed lemmas
that have the word, as written and ignoring case, among their word forms.

#### Scenario: Wrong lemma, listed word form

- **GIVEN** the word "hast" is counted with the lemma "hast", which the list does not contain
- **AND** the list has "hast" among the forms of "haben" (rank 8)
- **WHEN** the word is ranked
- **THEN** its rank is 8

#### Scenario: Rare wrong lemma, common word form

- **GIVEN** the word "bin" is counted with the lemma "bin", which the list ranks 50,813
- **AND** the list has "bin" among the forms of "sein" (rank 2)
- **WHEN** the word is ranked
- **THEN** its rank is 2

#### Scenario: Plural kept as its own lemma

- **GIVEN** the word "rosen" is counted with the lemma "rosen", which the list ranks 30,764
- **AND** the list has "rosen" among the forms of a lemma "rose" ranked 3,775
- **WHEN** the word is ranked
- **THEN** its rank is 3,775, as a form of the singular

#### Scenario: Word form of several lemmas

- **GIVEN** the word "gedacht" is counted with the lemma "gedacht", which the list does not contain
- **AND** the list has "gedacht" among the forms of "denken" (rank 77) and of "gedenken" (rank 5,147)
- **WHEN** the word is ranked
- **THEN** its rank is 77

#### Scenario: Lemma better than the word form

- **GIVEN** the word "rosen" is counted with the lemma "rose" (rank 1,465)
- **AND** the list has "rosen" among the forms of a lemma "rose" ranked 3,775
- **WHEN** the word is ranked
- **THEN** its rank is 1,465

### Requirement: Words missing from the frequency list are not counted

A word whose lemma and written form are both missing from the list SHALL NOT be counted. Such words
are mostly names, compounds, dialect and typos, which the list cannot rank.

#### Scenario: Name the language processing did not recognize

- **GIVEN** the sentences "Hahnbert kommt." and "Wir gehen."
- **AND** neither "hahnbert" as lemma nor as word form is on the list
- **WHEN** the film is scored
- **THEN** the counted words are "kommen", "wir" and "gehen"

#### Scenario: Only unknown words

- **GIVEN** a capture whose words are all missing from the list
- **WHEN** the capture is saved
- **THEN** the film is saved without a score

### Requirement: CEFR level is derived from the 95% score

A scored film's CEFR level SHALL follow from its 95% score using the list's frequency bands: up to
1,368 is A1, up to 2,610 is A2, up to 4,623 is B1, up to 9,244 is B2, up to 18,488 is C1, and anything
above is C2.

#### Scenario: Score inside a band

- **GIVEN** a film whose 95% score is 3,900 and whose 98% score is 12,000
- **WHEN** its level is derived
- **THEN** its level is B1

#### Scenario: Score on a band's upper edge

- **GIVEN** a film whose 95% score is 2,610
- **WHEN** its level is derived
- **THEN** its level is A2

#### Scenario: Score above the last band

- **GIVEN** a film whose 95% score is 20,000
- **WHEN** its level is derived
- **THEN** its level is C2

### Requirement: Scores by earlier rules are cleared

When the API first starts with these scoring rules, it SHALL clear every stored score, so a film keeps
no score computed by earlier rules. The film's other data SHALL stay unchanged.

#### Scenario: Film scored by the earlier rules

- **GIVEN** a film scored before these rules
- **WHEN** the API starts with these rules
- **THEN** the film has no score
- **AND** its sentences, genres, cast and poster are unchanged

#### Scenario: Capture after the change

- **GIVEN** a film whose score was cleared
- **WHEN** the owner captures it again
- **THEN** it is scored by these rules

## MODIFIED Requirements

### Requirement: Film is scored by 95% and 98% lexical coverage

A film's score SHALL be two numbers: the smallest rank N such that the counted words of rank N or better
make up at least 95% of all counted words, and the same for 98%.

#### Scenario: Coverage of a small film

- **GIVEN** a film whose counted words are "ich" 95 times (rank 1), "königreich" 3 times (rank 2,959)
  and "verborgen" twice (rank 7,537)
- **WHEN** the film is scored
- **THEN** its 95% score is 1 and its 98% score is 2,959

#### Scenario: Too many words beyond the list

- **GIVEN** a film whose counted words are "ich" 95 times (rank 1), "königreich" 3 times (rank 2,959)
  and "verborgen" twice (rank 7,537)
- **AND** its subtitles also hold 10 words missing from the list, more than 2% of all its words
- **WHEN** the film is scored
- **THEN** its 95% score is 1 and its 98% score is 2,959

## REMOVED Requirements

### Requirement: A lemma the list lacks is ranked by its written form

**Reason**: A listed lemma no longer always wins over the written form, and a word missing from the list
is no longer ranked at 69,878.
**Migration**: Replaced by "A word ranks by the better of its lemma and its written form" and "Words
missing from the frequency list are not counted".

### Requirement: CEFR level is derived from the 98% score

**Reason**: Covering 98% of a native film needs C1 to C2 vocabulary, so every film was C1 or C2.
**Migration**: Replaced by "CEFR level is derived from the 95% score", with the same bands.
