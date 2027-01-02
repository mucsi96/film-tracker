use std::collections::{BTreeMap, HashMap};

use diesel::deserialize::{self, FromSql, FromSqlRow};
use diesel::dsl::{count_star, exists, now, sum};
use diesel::expression::SqlLiteral;
use diesel::pg::{Pg, PgValue};
use diesel::sql_types::{Array, BigInt, Bool, Integer, Nullable, Text, Timestamptz, Uuid};
use diesel::upsert::excluded;
use diesel::{
    AsChangeset, ExpressionMethods, Insertable, NullableExpressionMethods, OptionalExtension,
    QueryDsl, QueryResult, Queryable, QueryableByName,
};
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

use super::capture::{Capture, SentenceRow};
use crate::posters;
use crate::schema::film_tracker::{
    actors, film_actors, film_genres, film_lemmas, film_sentences, films, genres,
};
use crate::tmdb;

/// The lemmas of the German articles, which every film has and nobody needs to
/// learn. They stay stored, but every read of a film's words leaves them out,
/// also where they are a pronoun or a number: both have the same lemma.
const ARTICLES: &[&str] = &["der", "ein"];

/// A film list entry: metadata only, with genre and actor names in display order.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Film {
    #[serde(flatten)]
    row: FilmListRow,
    /// Where the web app loads the poster from; a new poster gets a new URL.
    poster_url: Option<String>,
    /// The film's RTL+ detail page, derived from the player page it was captured from.
    rtl_url: String,
    /// The number of distinct stored lemmas without `ARTICLES`; `None` for a
    /// film without any.
    word_count: Option<i32>,
    /// How many of them Learn Language knows; `None` for a film without
    /// lemmas, when no source group is chosen or when Learn Language failed.
    known_word_count: Option<i32>,
}

#[derive(QueryableByName, Serialize)]
#[serde(rename_all = "camelCase")]
struct FilmListRow {
    #[diesel(sql_type = Uuid)]
    id: uuid::Uuid,
    #[diesel(sql_type = BigInt)]
    #[serde(skip)]
    rtl_program_id: i64,
    #[diesel(sql_type = Text)]
    #[serde(skip)]
    rtl_url: String,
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
    #[diesel(sql_type = Text)]
    cast_lookup: CastLookup,
    /// When the owner marked the film as watched; `None` when it is not.
    #[diesel(sql_type = Nullable<Timestamptz>)]
    #[serde(with = "time::serde::rfc3339::option")]
    watched_at: Option<OffsetDateTime>,
    /// Whether the owner is watching the film; never together with `watched_at`.
    #[diesel(sql_type = Bool)]
    watching: bool,
    #[diesel(sql_type = Integer)]
    #[serde(skip)]
    word_count: i32,
    /// `None` when the list was loaded without known lemmas.
    #[diesel(sql_type = Nullable<Integer>)]
    #[serde(skip)]
    known_word_count: Option<i32>,
}

/// The outcome of a film's latest TMDB cast lookup.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, FromSqlRow)]
#[serde(rename_all = "camelCase")]
pub enum CastLookup {
    /// Saved, but the lookup did not finish, for example because the API stopped.
    Pending,
    /// Matched on TMDB, with its cast stored.
    Found,
    /// TMDB has no movie for the title, even with the shorter title.
    NotFound,
    /// TMDB failed or did not answer in time; an earlier cast is kept.
    Failed,
}

impl CastLookup {
    /// The value in `films.cast_lookup`.
    fn as_db(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Found => "found",
            Self::NotFound => "not_found",
            Self::Failed => "failed",
        }
    }
}

impl FromSql<Text, Pg> for CastLookup {
    fn from_sql(bytes: PgValue<'_>) -> deserialize::Result<Self> {
        let value = <String as FromSql<Text, Pg>>::from_sql(bytes)?;
        [Self::Pending, Self::Found, Self::NotFound, Self::Failed]
            .into_iter()
            .find(|lookup| lookup.as_db() == value)
            .ok_or_else(|| format!("unknown cast lookup outcome {value:?}").into())
    }
}

impl From<FilmListRow> for Film {
    fn from(row: FilmListRow) -> Self {
        let poster_url = row
            .poster_path
            .as_deref()
            .map(|path| format!("/api/films/{}/poster?v={}", row.id, posters::version(path)));
        let rtl_url = detail_url(&row.rtl_url);
        let word_count = Some(row.word_count).filter(|&count| count > 0);
        let known_word_count = row.known_word_count.filter(|_| word_count.is_some());
        Self {
            row,
            poster_url,
            rtl_url,
            word_count,
            known_word_count,
        }
    }
}

/// All the extension learns about a saved film: which one it is on RTL+, the
/// word counts of its film list entry and whether it is watched, not when, or
/// being watched.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FilmShare {
    program_id: i64,
    word_count: Option<i32>,
    known_word_count: Option<i32>,
    watched: bool,
    watching: bool,
}

impl From<Film> for FilmShare {
    fn from(film: Film) -> Self {
        Self {
            program_id: film.row.rtl_program_id,
            word_count: film.word_count,
            known_word_count: film.known_word_count,
            watched: film.row.watched_at.is_some(),
            watching: film.row.watching,
        }
    }
}

/// The RTL+ detail page of a player page: the address up to its last
/// `-p_<programId>` path segment, without query or fragment. An address
/// without such a segment is returned as it is.
fn detail_url(player_url: &str) -> String {
    let Ok(mut url) = url::Url::parse(player_url) else {
        return player_url.to_owned();
    };
    let segments: Vec<&str> = url.path_segments().into_iter().flatten().collect();
    let Some(program) = segments.iter().rposition(|segment| is_program(segment)) else {
        return player_url.to_owned();
    };
    let path = segments[..=program].join("/");
    url.set_path(&path);
    url.set_query(None);
    url.set_fragment(None);
    url.into()
}

/// A path segment naming an RTL+ program, such as `dune-p_1001`.
fn is_program(segment: &str) -> bool {
    segment
        .rsplit_once("-p_")
        .is_some_and(|(_, id)| !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_digit()))
}

/// Which films to list; the default is all of them.
#[derive(Default)]
pub struct Filter {
    /// Matched case-insensitively against title, description and actor names.
    pub text: Option<String>,
    /// An exact genre name.
    pub genre: Option<String>,
    /// The earliest year, included.
    pub from: Option<i32>,
    /// The latest year, included.
    pub to: Option<i32>,
}

/// The order of the film list. Ties keep the most recently captured first.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Sort {
    /// Most recently captured first.
    #[default]
    Captured,
    /// Latest year first.
    Newest,
    /// Earliest year first.
    Oldest,
    /// Highest known share first; films without a share last.
    MostKnown,
    /// Lowest known share first; films without a share last.
    LeastKnown,
}

impl Sort {
    /// A fixed clause per sort, never request text: Postgres cannot bind an
    /// `ORDER BY` direction.
    fn order_by(self) -> &'static str {
        match self {
            Self::Captured => "ORDER BY f.captured_at DESC, f.id",
            Self::Newest => "ORDER BY f.year DESC, f.captured_at DESC, f.id",
            Self::Oldest => "ORDER BY f.year ASC, f.captured_at DESC, f.id",
            Self::MostKnown => {
                "ORDER BY w.known_word_count::float8 / NULLIF(w.word_count, 0) DESC NULLS LAST, \
                 f.captured_at DESC, f.id"
            }
            Self::LeastKnown => {
                "ORDER BY w.known_word_count::float8 / NULLIF(w.word_count, 0) ASC NULLS LAST, \
                 f.captured_at DESC, f.id"
            }
        }
    }
}

/// The sub-selects are why this is raw SQL: Diesel's DSL has no `array(...)`.
/// The word counts are a lateral join, so the known sorts can order by them.
/// The `ORDER BY` clause of the chosen sort follows it.
const LIST_SQL: &str = r"
SELECT f.id, f.rtl_program_id, f.rtl_url, f.title, f.year, f.description, f.duration_seconds,
    f.poster_path, f.cast_lookup, f.watched_at, f.watching,
    array(SELECT g.name FROM film_genres fg JOIN genres g ON g.id = fg.genre_id
          WHERE fg.film_id = f.id ORDER BY fg.position) AS genres,
    array(SELECT a.name FROM film_actors fa JOIN actors a ON a.id = fa.actor_id
          WHERE fa.film_id = f.id ORDER BY fa.billing_order) AS cast,
    w.word_count, w.known_word_count
FROM films f
CROSS JOIN LATERAL (
    SELECT count(*)::int AS word_count,
           CASE WHEN $5::text[] IS NULL THEN NULL
                ELSE (count(*) FILTER (WHERE fl.lemma = ANY($5)))::int END AS known_word_count
    FROM film_lemmas fl WHERE fl.film_id = f.id AND fl.lemma <> ALL($6)) w
WHERE ($1::text IS NULL
       OR f.title ILIKE $1
       OR f.description ILIKE $1
       OR EXISTS (SELECT 1 FROM film_actors fa JOIN actors a ON a.id = fa.actor_id
                  WHERE fa.film_id = f.id AND a.name ILIKE $1))
  AND ($2::text IS NULL
       OR EXISTS (SELECT 1 FROM film_genres fg JOIN genres g ON g.id = fg.genre_id
                  WHERE fg.film_id = f.id AND g.name = $2))
  AND ($3::int IS NULL OR f.year >= $3)
  AND ($4::int IS NULL OR f.year <= $4)
";

/// The films matching `filter`, each with how many of its lemmas are among
/// `known_lemmas`; without them, no film has a known word count.
pub async fn list(
    conn: &mut AsyncPgConnection,
    filter: &Filter,
    sort: Sort,
    known_lemmas: Option<&[String]>,
) -> QueryResult<Vec<Film>> {
    let rows: Vec<FilmListRow> = diesel::sql_query(format!("{LIST_SQL}{}", sort.order_by()))
        .bind::<Nullable<Text>, _>(filter.text.as_deref().map(contains_pattern))
        .bind::<Nullable<Text>, _>(filter.genre.as_deref())
        .bind::<Nullable<Integer>, _>(filter.from)
        .bind::<Nullable<Integer>, _>(filter.to)
        .bind::<Nullable<Array<Text>>, _>(known_lemmas)
        .bind::<Array<Text>, _>(ARTICLES)
        .load(conn)
        .await?;
    Ok(rows.into_iter().map(Film::from).collect())
}

#[diesel::declare_sql_function]
extern "SQL" {
    fn coalesce(value: Nullable<Timestamptz>, default: Timestamptz) -> Timestamptz;
}

/// Marks a film as watched now, and no longer being watched; one already
/// watched keeps its time. Returns false when there is no such film.
pub async fn mark_watched(conn: &mut AsyncPgConnection, film_id: uuid::Uuid) -> QueryResult<bool> {
    let updated = diesel::update(films::table.find(film_id))
        .set((
            films::watched_at.eq(coalesce(films::watched_at, now).nullable()),
            films::watching.eq(false),
        ))
        .execute(conn)
        .await?;
    Ok(updated > 0)
}

/// Undoes `mark_watched`, forgetting when the film was watched; one being
/// watched stays so. Returns false when there is no such film.
pub async fn unmark_watched(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
) -> QueryResult<bool> {
    let updated = diesel::update(films::table.find(film_id))
        .set(films::watched_at.eq(None::<OffsetDateTime>))
        .execute(conn)
        .await?;
    Ok(updated > 0)
}

/// Marks a film as being watched, forgetting when it was watched. Returns false
/// when there is no such film.
pub async fn mark_watching(conn: &mut AsyncPgConnection, film_id: uuid::Uuid) -> QueryResult<bool> {
    let updated = diesel::update(films::table.find(film_id))
        .set((
            films::watching.eq(true),
            films::watched_at.eq(None::<OffsetDateTime>),
        ))
        .execute(conn)
        .await?;
    Ok(updated > 0)
}

/// Undoes `mark_watching`; a watched film stays watched. Returns false when
/// there is no such film.
pub async fn unmark_watching(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
) -> QueryResult<bool> {
    let updated = diesel::update(films::table.find(film_id))
        .set(films::watching.eq(false))
        .execute(conn)
        .await?;
    Ok(updated > 0)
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

/// What a capture overwrites. `watched_at` and `watching` are left out, so a
/// film captured again keeps its status.
#[derive(Insertable, AsChangeset)]
#[diesel(table_name = films, treat_none_as_null = true)]
struct FilmRow<'a> {
    rtl_program_id: i64,
    rtl_url: &'a str,
    title: &'a str,
    description: Option<&'a str>,
    year: i32,
    duration_seconds: Option<i32>,
    /// A capture starts a new lookup, which runs after the commit.
    cast_lookup: &'static str,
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

/// Rows per lemma insert, well below PostgreSQL's 65,535 bind parameters.
const LEMMAS_PER_INSERT: usize = 10_000;

pub struct Saved {
    pub film_id: uuid::Uuid,
    /// The poster file the film referred to before this capture replaced it.
    pub replaced_poster: Option<String>,
}

/// Saves a capture in one transaction: the film is inserted, or updated when
/// its program id was captured before, and its counted lemmas, genres and
/// sentences replace the stored ones. A new poster path replaces the stored one; without
/// one, the stored poster is kept.
pub async fn save(
    conn: &mut AsyncPgConnection,
    capture: &Capture,
    sentences: &[SentenceRow],
    lemmas: &BTreeMap<String, i32>,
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
            cast_lookup: CastLookup::Pending.as_db(),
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
        replace_lemmas(conn, film_id, lemmas).await?;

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

async fn replace_lemmas(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
    lemmas: &BTreeMap<String, i32>,
) -> QueryResult<()> {
    diesel::delete(film_lemmas::table.filter(film_lemmas::film_id.eq(film_id)))
        .execute(conn)
        .await?;
    let rows: Vec<_> = lemmas
        .iter()
        .map(|(lemma, occurrences)| {
            (
                film_lemmas::film_id.eq(film_id),
                film_lemmas::lemma.eq(lemma),
                film_lemmas::occurrences.eq(occurrences),
            )
        })
        .collect();
    for chunk in rows.chunks(LEMMAS_PER_INSERT) {
        diesel::insert_into(film_lemmas::table)
            .values(chunk)
            .execute(conn)
            .await?;
    }
    Ok(())
}

/// A film's title; `None` when there is no such film.
pub async fn title(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
) -> QueryResult<Option<String>> {
    films::table
        .find(film_id)
        .select(films::title)
        .first(conn)
        .await
        .optional()
}

/// A film's counted lemmas that are neither among `known_lemmas` nor
/// `ARTICLES`, with their occurrences, sorted alphabetically.
pub async fn unknown_words(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
    known_lemmas: &[String],
) -> QueryResult<Vec<(String, i32)>> {
    film_lemmas::table
        .filter(film_lemmas::film_id.eq(film_id))
        .filter(film_lemmas::lemma.ne_all(known_lemmas))
        .filter(film_lemmas::lemma.ne_all(ARTICLES))
        .select((film_lemmas::lemma, film_lemmas::occurrences))
        .order(alphabetically())
        .load(conn)
        .await
}

/// A lemma with its occurrences summed over all films.
#[derive(Queryable, Serialize)]
pub struct RecommendedWord {
    lemma: String,
    occurrences: i64,
}

/// How many words are recommended at most.
const RECOMMENDED_WORDS: i64 = 50;

/// The lemmas neither among `known_lemmas` nor `ARTICLES` that occur most often
/// across all films.
/// Ties go to the lemma in more films, then alphabetically.
pub async fn recommended_words(
    conn: &mut AsyncPgConnection,
    known_lemmas: &[String],
) -> QueryResult<Vec<RecommendedWord>> {
    // Never null: every group has at least one row.
    let occurrences = sum(film_lemmas::occurrences).assume_not_null();
    film_lemmas::table
        .filter(film_lemmas::lemma.ne_all(known_lemmas))
        .filter(film_lemmas::lemma.ne_all(ARTICLES))
        .group_by(film_lemmas::lemma)
        .select((film_lemmas::lemma, occurrences))
        .order((occurrences.desc(), count_star().desc(), alphabetically()))
        .limit(RECOMMENDED_WORDS)
        .load(conn)
        .await
}

/// Orders lemmas with umlauts next to their base letter.
fn alphabetically() -> SqlLiteral<Text> {
    diesel::dsl::sql(r#"lemma COLLATE "und-x-icu""#)
}

/// Records a finished lookup: a match replaces the film's TMDB id and cast,
/// storing each actor once by TMDB person id with their latest name; no match
/// clears both. Actors left without films are kept.
pub async fn record_cast(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
    found: Option<&tmdb::Match>,
) -> QueryResult<()> {
    conn.transaction(async |conn| {
        let (tmdb_id, lookup) = match found {
            Some(found) => (Some(found.tmdb_id), CastLookup::Found),
            None => (None, CastLookup::NotFound),
        };
        diesel::update(films::table.find(film_id))
            .set((
                films::tmdb_id.eq(tmdb_id),
                films::cast_lookup.eq(lookup.as_db()),
            ))
            .execute(conn)
            .await?;
        diesel::delete(film_actors::table.filter(film_actors::film_id.eq(film_id)))
            .execute(conn)
            .await?;

        let cast = found.map(|found| found.cast.as_slice()).unwrap_or_default();
        if cast.is_empty() {
            return Ok(());
        }
        let new_actors: Vec<_> = cast
            .iter()
            .map(|actor| {
                (
                    actors::tmdb_person_id.eq(actor.tmdb_person_id),
                    actors::name.eq(&actor.name),
                )
            })
            .collect();
        let ids: HashMap<i32, uuid::Uuid> = diesel::insert_into(actors::table)
            .values(&new_actors)
            .on_conflict(actors::tmdb_person_id)
            .do_update()
            .set(actors::name.eq(excluded(actors::name)))
            .returning((actors::tmdb_person_id, actors::id))
            .get_results(conn)
            .await?
            .into_iter()
            .collect();
        let links: Vec<_> = cast
            .iter()
            .zip(0i16..)
            .map(|(actor, billing_order)| {
                (
                    film_actors::film_id.eq(film_id),
                    film_actors::actor_id.eq(ids[&actor.tmdb_person_id]),
                    film_actors::billing_order.eq(billing_order),
                )
            })
            .collect();
        diesel::insert_into(film_actors::table)
            .values(&links)
            .execute(conn)
            .await?;
        Ok(())
    })
    .await
}

/// Records a failed lookup, keeping the TMDB id and cast an earlier one stored:
/// a TMDB outage says nothing about the film.
pub async fn record_cast_lookup_failed(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
) -> QueryResult<()> {
    diesel::update(films::table.find(film_id))
        .set(films::cast_lookup.eq(CastLookup::Failed.as_db()))
        .execute(conn)
        .await?;
    Ok(())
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detail_url_cuts_a_player_url_after_its_program() {
        assert_eq!(
            detail_url("https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002"),
            "https://plus.rtl.de/video-tv/filme/dune-p_1001"
        );
    }

    #[test]
    fn detail_url_drops_the_query() {
        assert_eq!(
            detail_url(
                "https://plus.rtl.de/video-tv/filme/dune-p_1001/video/dune-c_2002?autoplay=1"
            ),
            "https://plus.rtl.de/video-tv/filme/dune-p_1001"
        );
    }

    #[test]
    fn detail_url_keeps_a_detail_page() {
        assert_eq!(
            detail_url("https://plus.rtl.de/video-tv/filme/dune-p_1001"),
            "https://plus.rtl.de/video-tv/filme/dune-p_1001"
        );
    }

    #[test]
    fn detail_url_keeps_an_address_without_a_program() {
        for address in [
            "https://plus.rtl.de/video-tv/filme/dune/video/dune-c_2002",
            "https://plus.rtl.de/video-tv/filme/dune-p_/video/dune-c_2002",
            "not a url",
        ] {
            assert_eq!(detail_url(address), address);
        }
    }
}
