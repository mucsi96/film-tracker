-- Films are no longer scored. Drop the scores. Forward-only: they cannot be
-- rebuilt.
ALTER TABLE films
    DROP CONSTRAINT films_vocabulary_check,
    DROP COLUMN vocabulary_95,
    DROP COLUMN vocabulary_98;
