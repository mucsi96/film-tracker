-- Whether the owner is watching the film. A film that is neither being watched
-- nor watched is not watched, and no film is both.
ALTER TABLE films
    ADD COLUMN watching boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT films_not_watching_and_watched CHECK (NOT watching OR watched_at IS NULL);
