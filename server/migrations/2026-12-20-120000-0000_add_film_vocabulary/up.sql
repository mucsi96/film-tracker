-- A film's language level as lexical coverage: the frequency rank a viewer
-- must know up to, to know 95% and 98% of the words in its subtitles. A
-- capture sets both, or clears both when it has no counted words. Films
-- captured before this column existed stay NULL, which means unscored.
ALTER TABLE films
    ADD COLUMN vocabulary_95 integer,
    ADD COLUMN vocabulary_98 integer,
    ADD CONSTRAINT films_vocabulary_check CHECK (
        (vocabulary_95 IS NULL AND vocabulary_98 IS NULL)
        OR (1 <= vocabulary_95 AND vocabulary_95 <= vocabulary_98)
    );
