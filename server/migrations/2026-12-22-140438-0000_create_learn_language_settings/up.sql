-- Which Learn Language words count as known, as the owner chose them in
-- Settings. One row at most: the settings are global. Without it no source
-- group is chosen and the card type is VOCABULARY.
CREATE TABLE learn_language_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    source_group_ids text[] NOT NULL,
    card_type text NOT NULL
);
