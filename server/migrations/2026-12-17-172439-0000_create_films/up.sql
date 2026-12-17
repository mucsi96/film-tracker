-- Tables live in the film_tracker schema, which the connection's search_path selects.

CREATE TABLE films (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rtl_program_id bigint NOT NULL UNIQUE,
    rtl_url text NOT NULL,
    title text NOT NULL CHECK (title <> ''),
    description text,
    year integer NOT NULL,
    duration_seconds integer CHECK (duration_seconds > 0),
    poster_path text,
    tmdb_id integer,
    captured_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE genres (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL UNIQUE CHECK (name <> '')
);

CREATE TABLE film_genres (
    film_id uuid NOT NULL REFERENCES films (id) ON DELETE CASCADE,
    genre_id uuid NOT NULL REFERENCES genres (id),
    position smallint NOT NULL CHECK (position >= 0),
    PRIMARY KEY (film_id, genre_id)
);

CREATE TABLE actors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tmdb_person_id integer NOT NULL UNIQUE,
    name text NOT NULL
);

CREATE TABLE film_actors (
    film_id uuid NOT NULL REFERENCES films (id) ON DELETE CASCADE,
    actor_id uuid NOT NULL REFERENCES actors (id),
    billing_order smallint NOT NULL CHECK (billing_order >= 0),
    PRIMARY KEY (film_id, billing_order),
    UNIQUE (film_id, actor_id)
);

-- A film's sentences are read in (start_ms, id) order: two sentences from the
-- same cue share start_ms, and id keeps the order they were inserted in.
CREATE TABLE film_sentences (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    film_id uuid NOT NULL REFERENCES films (id) ON DELETE CASCADE,
    start_ms integer NOT NULL CHECK (start_ms >= 0),
    end_ms integer NOT NULL CHECK (end_ms >= start_ms),
    text text NOT NULL
);

CREATE INDEX film_sentences_film_id_start_ms_idx ON film_sentences (film_id, start_ms);
