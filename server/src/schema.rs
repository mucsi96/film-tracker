// @generated automatically by Diesel CLI.

pub mod film_tracker {
    diesel::table! {
        film_tracker.actors (id) {
            id -> Uuid,
            tmdb_person_id -> Int4,
            name -> Text,
        }
    }

    diesel::table! {
        film_tracker.extension_keys (id) {
            id -> Uuid,
            name -> Text,
            key_hash -> Bytea,
            created_at -> Timestamptz,
            last_used_at -> Nullable<Timestamptz>,
        }
    }

    diesel::table! {
        film_tracker.film_actors (film_id, billing_order) {
            film_id -> Uuid,
            actor_id -> Uuid,
            billing_order -> Int2,
        }
    }

    diesel::table! {
        film_tracker.film_genres (film_id, genre_id) {
            film_id -> Uuid,
            genre_id -> Uuid,
            position -> Int2,
        }
    }

    diesel::table! {
        film_tracker.film_lemmas (film_id, lemma) {
            film_id -> Uuid,
            lemma -> Text,
            occurrences -> Int4,
        }
    }

    diesel::table! {
        film_tracker.film_sentences (id) {
            id -> Int8,
            film_id -> Uuid,
            start_ms -> Int4,
            end_ms -> Int4,
            text -> Text,
        }
    }

    diesel::table! {
        film_tracker.films (id) {
            id -> Uuid,
            rtl_program_id -> Int8,
            rtl_url -> Text,
            title -> Text,
            description -> Nullable<Text>,
            year -> Int4,
            duration_seconds -> Nullable<Int4>,
            poster_path -> Nullable<Text>,
            tmdb_id -> Nullable<Int4>,
            captured_at -> Timestamptz,
            cast_lookup -> Text,
            vocabulary_95 -> Nullable<Int4>,
            vocabulary_98 -> Nullable<Int4>,
        }
    }

    diesel::table! {
        film_tracker.genres (id) {
            id -> Uuid,
            name -> Text,
        }
    }

    diesel::table! {
        film_tracker.learn_language_settings (id) {
            id -> Bool,
            source_group_ids -> Array<Nullable<Text>>,
            card_type -> Text,
        }
    }

    diesel::table! {
        film_tracker.word_forms (form) {
            form -> Text,
            rank -> Int4,
        }
    }

    diesel::table! {
        film_tracker.word_frequencies (lemma) {
            lemma -> Text,
            rank -> Int4,
        }
    }

    diesel::joinable!(film_actors -> actors (actor_id));
    diesel::joinable!(film_actors -> films (film_id));
    diesel::joinable!(film_genres -> films (film_id));
    diesel::joinable!(film_genres -> genres (genre_id));
    diesel::joinable!(film_lemmas -> films (film_id));
    diesel::joinable!(film_sentences -> films (film_id));

    diesel::allow_tables_to_appear_in_same_query!(
        actors,
        extension_keys,
        film_actors,
        film_genres,
        film_lemmas,
        film_sentences,
        films,
        genres,
        learn_language_settings,
        word_forms,
        word_frequencies,
    );
}
