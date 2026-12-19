use std::collections::HashMap;

use diesel::dsl::{exists, now};
use diesel::sql_types::{Array, Integer, Nullable, Text, Uuid};
use diesel::{
    AsChangeset, ExpressionMethods, Insertable, OptionalExtension, QueryDsl, QueryResult,
    QueryableByName,
};
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use serde::Serialize;

use super::capture::{Capture, SentenceRow};
use crate::posters;
use crate::schema::film_tracker::{film_genres, film_sentences, films, genres};

/// A film list entry: metadata only, with genre and actor names in display order.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Film {
    #[serde(flatten)]
    row: FilmListRow,
    /// Where the web app loads the poster from; a new poster gets a new URL.
    poster_url: Option<String>,
}

#[derive(QueryableByName, Serialize)]
#[serde(rename_all = "camelCase")]
struct FilmListRow {
    #[diesel(sql_type = Uuid)]
    id: uuid::Uuid,
    #[diesel(sql_type = Text)]
    title: String,
    #[diesel(sql_type = Integer)]
    year: i32,
    #[diesel(sql_type = Nullable<Text>)]
    description: Option<String>,
    #[diesel(sql_type = Nullable<Integer>)]
    duration_seconds: Option<i32>,
    #[diesel(sql_type = Array<Text>)]
    genres: Vec<String>,
    /// Actor names in billing order.
    #[diesel(sql_type = Array<Text>)]
    cast: Vec<String>,
    #[diesel(sql_type = Nullable<Text>)]
    #[serde(skip)]
    poster_path: Option<String>,
}

impl From<FilmListRow> for Film {
    fn from(row: FilmListRow) -> Self {
        let poster_url = row
            .poster_path
            .as_deref()
            .map(|path| format!("/api/films/{}/poster?v={}", row.id, posters::version(path)));
        Self { row, poster_url }
    }
}

pub struct Filter {
    /// Matched case-insensitively against title, description and actor names.
    pub text: Option<String>,
    /// An exact genre name.
    pub genre: Option<String>,
}

/// The sub-selects are why this is raw SQL: Diesel's DSL has no `array(...)`.
const LIST_SQL: &str = r"
SELECT f.id, f.title, f.year, f.description, f.duration_seconds, f.poster_path,
    array(SELECT g.name FROM film_genres fg JOIN genres g ON g.id = fg.genre_id
          WHERE fg.film_id = f.id ORDER BY fg.position) AS genres,
    array(SELECT a.name FROM film_actors fa JOIN actors a ON a.id = fa.actor_id
          WHERE fa.film_id = f.id ORDER BY fa.billing_order) AS cast
FROM films f
WHERE ($1::text IS NULL
       OR f.title ILIKE $1
       OR f.description ILIKE $1
       OR EXISTS (SELECT 1 FROM film_actors fa JOIN actors a ON a.id = fa.actor_id
                  WHERE fa.film_id = f.id AND a.name ILIKE $1))
  AND ($2::text IS NULL
       OR EXISTS (SELECT 1 FROM film_genres fg JOIN genres g ON g.id = fg.genre_id
                  WHERE fg.film_id = f.id AND g.name = $2))
ORDER BY f.captured_at DESC, f.id
";

/// Most recently captured first.
pub async fn list(conn: &mut AsyncPgConnection, filter: &Filter) -> QueryResult<Vec<Film>> {
    let rows: Vec<FilmListRow> = diesel::sql_query(LIST_SQL)
        .bind::<Nullable<Text>, _>(filter.text.as_deref().map(contains_pattern))
        .bind::<Nullable<Text>, _>(filter.genre.as_deref())
        .load(conn)
        .await?;
    Ok(rows.into_iter().map(Film::from).collect())
}

/// The film's poster path, or `None` when there is no such film or it has no poster.
pub async fn poster_path(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
) -> QueryResult<Option<String>> {
    Ok(films::table
        .find(film_id)
        .select(films::poster_path)
        .first::<Option<String>>(conn)
        .await
        .optional()?
        .flatten())
}

/// Genres linked to at least one film, so one a re-capture left behind is not offered.
pub async fn genres(conn: &mut AsyncPgConnection) -> QueryResult<Vec<String>> {
    genres::table
        .filter(exists(
            film_genres::table.filter(film_genres::genre_id.eq(genres::id)),
        ))
        .select(genres::name)
        .order(genres::name)
        .load(conn)
        .await
}

/// An `ILIKE` pattern matching `text` anywhere, with its wildcards taken literally.
fn contains_pattern(text: &str) -> String {
    let escaped = text
        .replace('\\', r"\\")
        .replace('%', r"\%")
        .replace('_', r"\_");
    format!("%{escaped}%")
}

#[derive(Insertable, AsChangeset)]
#[diesel(table_name = films, treat_none_as_null = true)]
struct FilmRow<'a> {
    rtl_program_id: i64,
    rtl_url: &'a str,
    title: &'a str,
    description: Option<&'a str>,
    year: i32,
    duration_seconds: Option<i32>,
}

#[derive(Insertable)]
#[diesel(table_name = film_sentences)]
struct NewSentence<'a> {
    film_id: uuid::Uuid,
    start_ms: i32,
    end_ms: i32,
    text: &'a str,
}

/// Rows per sentence insert, well below PostgreSQL's 65,535 bind parameters.
const SENTENCES_PER_INSERT: usize = 10_000;

pub struct Saved {
    pub film_id: uuid::Uuid,
    /// The poster file the film referred to before this capture replaced it.
    pub replaced_poster: Option<String>,
}

/// Saves a capture in one transaction: the film is inserted, or updated when
/// its program id was captured before, and its genres and sentences replace
/// the stored ones. A new poster path replaces the stored one; without one,
/// the stored poster is kept.
pub async fn save(
    conn: &mut AsyncPgConnection,
    capture: &Capture,
    sentences: &[SentenceRow],
    poster_path: Option<&str>,
) -> QueryResult<Saved> {
    conn.transaction(async |conn| {
        // Locked, so a capture of the same film at the same time waits and
        // reads the poster path this one stores.
        let previous_poster: Option<String> = films::table
            .filter(films::rtl_program_id.eq(capture.program_id))
            .select(films::poster_path)
            .for_update()
            .first::<Option<String>>(conn)
            .await
            .optional()?
            .flatten();

        let film = FilmRow {
            rtl_program_id: capture.program_id,
            rtl_url: &capture.url,
            title: &capture.title,
            description: capture.description.as_deref(),
            year: capture.year,
            duration_seconds: capture.duration_seconds,
        };
        let film_id: uuid::Uuid = diesel::insert_into(films::table)
            .values(&film)
            .on_conflict(films::rtl_program_id)
            .do_update()
            .set((&film, films::captured_at.eq(now)))
            .returning(films::id)
            .get_result(conn)
            .await?;

        if let Some(path) = poster_path {
            diesel::update(films::table.find(film_id))
                .set(films::poster_path.eq(path))
                .execute(conn)
                .await?;
        }

        replace_genres(conn, film_id, &capture.genres).await?;

        diesel::delete(film_sentences::table.filter(film_sentences::film_id.eq(film_id)))
            .execute(conn)
            .await?;
        for chunk in sentences.chunks(SENTENCES_PER_INSERT) {
            let rows: Vec<NewSentence> = chunk
                .iter()
                .map(|sentence| NewSentence {
                    film_id,
                    start_ms: sentence.start_ms,
                    end_ms: sentence.end_ms,
                    text: &sentence.text,
                })
                .collect();
            // One statement per chunk: identity ids follow the row order, which
            // keeps two sentences of the same cue in film order.
            diesel::insert_into(film_sentences::table)
                .values(&rows)
                .execute(conn)
                .await?;
        }
        Ok(Saved {
            film_id,
            replaced_poster: previous_poster
                .filter(|previous| poster_path.is_some_and(|path| path != previous.as_str())),
        })
    })
    .await
}

/// Links the film to exactly these genres, in this order, creating the ones
/// not stored yet.
async fn replace_genres(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
    names: &[String],
) -> QueryResult<()> {
    let new_genres: Vec<_> = names.iter().map(|name| genres::name.eq(name)).collect();
    diesel::insert_into(genres::table)
        .values(&new_genres)
        .on_conflict_do_nothing()
        .execute(conn)
        .await?;
    let ids: HashMap<String, uuid::Uuid> = genres::table
        .filter(genres::name.eq_any(names))
        .select((genres::name, genres::id))
        .load(conn)
        .await?
        .into_iter()
        .collect();

    diesel::delete(film_genres::table.filter(film_genres::film_id.eq(film_id)))
        .execute(conn)
        .await?;
    let links: Vec<_> = names
        .iter()
        .zip(0i16..)
        .map(|(name, position)| {
            (
                film_genres::film_id.eq(film_id),
                film_genres::genre_id.eq(ids[name]),
                film_genres::position.eq(position),
            )
        })
        .collect();
    diesel::insert_into(film_genres::table)
        .values(&links)
        .execute(conn)
        .await?;
    Ok(())
}
