-- The lemmas a film's language level is scored from, with how often each is
-- counted. A capture replaces them. Films captured before this table existed
-- have none until they are backfilled or captured again.
CREATE TABLE film_lemmas (
    film_id uuid NOT NULL REFERENCES films (id) ON DELETE CASCADE,
    lemma text NOT NULL,
    occurrences integer NOT NULL CHECK (occurrences > 0),
    PRIMARY KEY (film_id, lemma)
);
