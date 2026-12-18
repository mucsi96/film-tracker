use diesel::dsl::exists;
use diesel::sql_types::{Array, Integer, Nullable, Text, Uuid};
use diesel::{ExpressionMethods, QueryDsl, QueryResult, QueryableByName};
use diesel_async::{AsyncPgConnection, RunQueryDsl};
use serde::Serialize;

use crate::schema::film_tracker::{film_genres, genres};

/// A film list entry: metadata only, with genre and actor names in display order.
#[derive(QueryableByName, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Film {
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
}

pub struct Filter {
    /// Matched case-insensitively against title, description and actor names.
    pub text: Option<String>,
    /// An exact genre name.
    pub genre: Option<String>,
}

/// The sub-selects are why this is raw SQL: Diesel's DSL has no `array(...)`.
const LIST_SQL: &str = r"
SELECT f.id, f.title, f.year, f.description, f.duration_seconds,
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
    diesel::sql_query(LIST_SQL)
        .bind::<Nullable<Text>, _>(filter.text.as_deref().map(contains_pattern))
        .bind::<Nullable<Text>, _>(filter.genre.as_deref())
        .load(conn)
        .await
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
