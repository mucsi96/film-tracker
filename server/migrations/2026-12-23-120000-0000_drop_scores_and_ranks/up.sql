-- Films are no longer scored, and the word filter only needs to know which
-- lemmas and word forms are listed. Drop the scores and the ranks. Forward-only:
-- neither can be rebuilt.
ALTER TABLE films
    DROP CONSTRAINT films_vocabulary_check,
    DROP COLUMN vocabulary_95,
    DROP COLUMN vocabulary_98;

ALTER TABLE word_frequencies DROP COLUMN rank;

ALTER TABLE word_forms DROP COLUMN rank;
