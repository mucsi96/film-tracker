-- wordhoard's German lemma frequency list, one row per lowercased lemma, rank 1
-- being the most frequent. Reference data: the API downloads and stores it at
-- startup when the table is empty, and never changes it after that.
CREATE TABLE word_frequencies (
    lemma text PRIMARY KEY,
    rank integer NOT NULL CHECK (rank > 0)
);
