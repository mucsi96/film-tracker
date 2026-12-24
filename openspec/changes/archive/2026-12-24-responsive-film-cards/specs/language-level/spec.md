# Spec Delta

## REMOVED Requirements

### Requirement: Words of the subtitles are counted as lemmas

**Reason**: Counting words no longer serves a language level, only the film's word list.
**Migration**: Moved to `film-words` ("Words of the subtitles are counted as lemmas"), without keeping
the written form for ranking.

### Requirement: Interjections are not counted

**Reason**: Moved with the word counting.
**Migration**: See `film-words` ("Interjections are not counted").

### Requirement: A contracted "es" is not counted

**Reason**: Moved with the word counting.
**Migration**: See `film-words` ("A contracted \"es\" is not counted").

### Requirement: Words are ranked by a German frequency list

**Reason**: Ranks only served the coverage score, which is dropped. The list now only decides which
words count.
**Migration**: See `film-words` ("Only words on the frequency list are counted").

### Requirement: A word ranks by the better of its lemma and its written form

**Reason**: Ranks are no longer compared; a word counts when its lemma or its written form is listed.
**Migration**: See `film-words` ("Only words on the frequency list are counted").

### Requirement: Words missing from the frequency list are not counted

**Reason**: Moved with the word counting.
**Migration**: See `film-words` ("Only words on the frequency list are counted").

### Requirement: Frequency list is loaded when the API starts

**Reason**: Moved with the word counting, which still needs the list.
**Migration**: See `film-words` ("Frequency list is loaded when the API starts").

### Requirement: Film is scored by 95% and 98% lexical coverage

**Reason**: The language level is dropped in favour of the known-words share.
**Migration**: None; the known-words share in `film-catalog` takes its place. Stored scores are deleted.

### Requirement: Film is scored when it is captured

**Reason**: Films are no longer scored; a capture still stores its lemmas (`film-words`).
**Migration**: None.

### Requirement: CEFR level is derived from the 95% score

**Reason**: There is no score to derive a level from.
**Migration**: None.

### Requirement: Scores by earlier rules are cleared

**Reason**: Every stored score is deleted with the scores themselves.
**Migration**: None.
