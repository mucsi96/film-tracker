-- The outcome of a film's latest TMDB cast lookup. A capture saves the film as
-- `pending`, and the lookup after the commit sets `found`, `not_found` or
-- `failed`, so a film still `pending` is one whose lookup never finished.
-- Films captured before this column existed get `pending`, as their lookup
-- never ran. Text with a check rather than an enum, so a new value needs no
-- ALTER TYPE.
ALTER TABLE films
    ADD COLUMN cast_lookup text NOT NULL DEFAULT 'pending'
        CHECK (cast_lookup IN ('pending', 'found', 'not_found', 'failed'));
