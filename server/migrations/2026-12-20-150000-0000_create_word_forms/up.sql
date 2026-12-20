-- wordhoard's German word forms, one row per lowercased form with the best rank
-- of the lemmas listing it. Ranks a counted word whose lemma is not in
-- word_frequencies. Reference data: the API downloads and stores it at startup
-- when the table is empty, and never changes it after that.
CREATE TABLE word_forms (
    form text PRIMARY KEY,
    rank integer NOT NULL CHECK (rank > 0)
);
