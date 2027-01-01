-- When the owner marked the film as watched; NULL for a film not watched, as
-- every film captured so far. A time rather than a date, because only the
-- browser knows the owner's time zone.
ALTER TABLE films
    ADD COLUMN watched_at timestamptz;
