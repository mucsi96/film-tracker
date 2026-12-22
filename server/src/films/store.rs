use std::collections::{BTreeMap, HashMap};

use diesel::deserialize::{self, FromSql, FromSqlRow};
use diesel::dsl::{exists, now};
use diesel::pg::{Pg, PgValue};
use diesel::sql_types::{Array, Integer, Nullable, Text, Uuid};
use diesel::upsert::excluded;
use diesel::{
    AsChangeset, ExpressionMethods, Insertable, OptionalExtension, QueryDsl, QueryResult,
    QueryableByName,
};
use diesel_async::{AsyncConnection, AsyncPgConnection, RunQueryDsl};
use serde::{Deserialize, Serialize};

use super::capture::{Capture, SentenceRow};
use crate::language_level::{Cefr, Score, cefr_level};
use crate::posters;
use crate::schema::film_tracker::{
    actors, film_actors, film_genres, film_lemmas, film_sentences, films, genres,
};
use crate::tmdb;

/// A film list entry: metadata only, with genre and actor names in display order.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Film {
    #[serde(flatten)]
    row: FilmListRow,
    /// Where the web app loads the poster from; a new poster gets a new URL.
    poster_url: Option<String>,
    /// Derived from the 95% score; `None` for an unscored film.
    cefr_level: Option<Cefr>,
    /// The film's RTL+ detail page, derived from the player page it was captured from.
    rtl_url: String,
    /// The number of distinct stored lemmas; `None` for a film without any.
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
    /// The film's lexical coverage scores; both `None` for an unscored film.
    #[diesel(sql_type = Nullable<Integer>)]
    vocabulary_95: Option<i32>,
    #[diesel(sql_type = Nullable<Integer>)]
    vocabulary_98: Option<i32>,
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
        let cefr_level = row.vocabulary_95.map(cefr_level);
        let rtl_url = detail_url(&row.rtl_url);
        let word_count = Some(row.word_count).filter(|&count| count > 0);
        let known_word_count = row.known_word_count.filter(|_| word_count.is_some());
        Self {
            row,
            poster_url,
            cefr_level,
            rtl_url,
            word_count,
            known_word_count,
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

pub struct Filter {
    /// Matched case-insensitively against title, description and actor names.
    pub text: Option<String>,
    /// An exact genre name.
    pub genre: Option<String>,
    /// Only films of this level, so no unscored ones.
    pub level: Option<Cefr>,
    /// The earliest year, included.
    pub from: Option<i32>,
    /// The latest year, included.
    pub to: Option<i32>,
}

/// The order of the film list. Ties keep the most recently captured first.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sort {
    /// Most recently captured first.
    #[default]
    Captured,
    /// Lowest 95% score first; unscored films last.
    Easiest,
    /// Highest 95% score first; unscored films last.
    Hardest,
    /// Latest year first.
    Newest,
    /// Earliest year first.
    Oldest,
}

impl Sort {
    /// A fixed clause per sort, never request text: Postgres cannot bind an
    /// `ORDER BY` direction.
    fn order_by(self) -> &'static str {
        match self {
            Self::Captured => "ORDER BY f.captured_at DESC, f.id",
            Self::Easiest => "ORDER BY f.vocabulary_95 ASC NULLS LAST, f.captured_at DESC, f.id",
            Self::Hardest => "ORDER BY f.vocabulary_95 DESC NULLS LAST, f.captured_at DESC, f.id",
            Self::Newest => "ORDER BY f.year DESC, f.captured_at DESC, f.id",
            Self::Oldest => "ORDER BY f.year ASC, f.captured_at DESC, f.id",
        }
    }
}

/// The sub-selects are why this is raw SQL: Diesel's DSL has no `array(...)`.
/// The `ORDER BY` clause of the chosen sort follows it.
const LIST_SQL: &str = r"
SELECT f.id, f.rtl_url, f.title, f.year, f.description, f.duration_seconds, f.poster_path, f.cast_lookup,
    f.vocabulary_95, f.vocabulary_98,
    array(SELECT g.name FROM film_genres fg JOIN genres g ON g.id = fg.genre_id
          WHERE fg.film_id = f.id ORDER BY fg.position) AS genres,
    array(SELECT a.name FROM film_actors fa JOIN actors a ON a.id = fa.actor_id
          WHERE fa.film_id = f.id ORDER BY fa.billing_order) AS cast,
    (SELECT count(*) FROM film_lemmas fl WHERE fl.film_id = f.id)::int AS word_count,
    CASE WHEN $7::text[] IS NULL THEN NULL
         ELSE (SELECT count(*) FROM film_lemmas fl
               WHERE fl.film_id = f.id AND fl.lemma = ANY($7))::int END AS known_word_count
FROM films f
WHERE ($1::text IS NULL
       OR f.title ILIKE $1
       OR f.description ILIKE $1
       OR EXISTS (SELECT 1 FROM film_actors fa JOIN actors a ON a.id = fa.actor_id
                  WHERE fa.film_id = f.id AND a.name ILIKE $1))
  AND ($2::text IS NULL
       OR EXISTS (SELECT 1 FROM film_genres fg JOIN genres g ON g.id = fg.genre_id
                  WHERE fg.film_id = f.id AND g.name = $2))
  AND ($3::int IS NULL OR f.vocabulary_95 > $3)
  AND ($4::int IS NULL OR f.vocabulary_95 <= $4)
  AND ($5::int IS NULL OR f.year >= $5)
  AND ($6::int IS NULL OR f.year <= $6)
";

/// The films matching `filter`, each with how many of its lemmas are among
/// `known_lemmas`; without them, no film has a known word count.
pub async fn list(
    conn: &mut AsyncPgConnection,
    filter: &Filter,
    sort: Sort,
    known_lemmas: Option<&[String]>,
) -> QueryResult<Vec<Film>> {
    // A level always has a lower edge, which also drops unscored films.
    let (lower_edge, upper_edge) = filter
        .level
        .map(Cefr::vocabulary_95_range)
        .map_or((None, None), |(lower, upper)| (Some(lower), upper));
    let rows: Vec<FilmListRow> = diesel::sql_query(format!("{LIST_SQL}{}", sort.order_by()))
        .bind::<Nullable<Text>, _>(filter.text.as_deref().map(contains_pattern))
        .bind::<Nullable<Text>, _>(filter.genre.as_deref())
        .bind::<Nullable<Integer>, _>(lower_edge)
        .bind::<Nullable<Integer>, _>(upper_edge)
        .bind::<Nullable<Integer>, _>(filter.from)
        .bind::<Nullable<Integer>, _>(filter.to)
        .bind::<Nullable<Array<Text>>, _>(known_lemmas)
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
    /// A capture starts a new lookup, which runs after the commit.
    cast_lookup: &'static str,
    /// `None` for a capture with no counted words, clearing an earlier score.
    vocabulary_95: Option<i32>,
    vocabulary_98: Option<i32>,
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
/// its program id was captured before, and its score, counted lemmas, genres
/// and sentences replace the stored ones. A new poster path replaces the stored one; without
/// one, the stored poster is kept.
pub async fn save(
    conn: &mut AsyncPgConnection,
    capture: &Capture,
    sentences: &[SentenceRow],
    score: &Score,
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
            vocabulary_95: score.coverage.map(|coverage| coverage.vocabulary_95),
            vocabulary_98: score.coverage.map(|coverage| coverage.vocabulary_98),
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
        replace_lemmas(conn, film_id, &score.lemmas).await?;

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

/// A film's title and its counted lemmas with their occurrences, sorted
/// alphabetically with umlauts next to their base letter; `None` when there
/// is no such film.
pub async fn words(
    conn: &mut AsyncPgConnection,
    film_id: uuid::Uuid,
) -> QueryResult<Option<(String, Vec<(String, i32)>)>> {
    let Some(title) = films::table
        .find(film_id)
        .select(films::title)
        .first::<String>(conn)
        .await
        .optional()?
    else {
        return Ok(None);
    };
    let lemmas = film_lemmas::table
        .filter(film_lemmas::film_id.eq(film_id))
        .select((film_lemmas::lemma, film_lemmas::occurrences))
        .order(diesel::dsl::sql::<Text>(r#"lemma COLLATE "und-x-icu""#))
        .load(conn)
        .await?;
    Ok(Some((title, lemmas)))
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
