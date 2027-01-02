//! The film catalog: captures from the extension, the film list with search,
//! sort and filters, marking films as watched or being watched, the genres the list can be
//! filtered by, the posters, each film's unknown words, the words to learn next across all films and the known
//! shares for the extension's badges. Subtitle sentences never leave this module.

mod capture;
mod store;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::IntoResponse;
use axum::routing::{get, post, put};
use axum::{Json, Router};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde::{Deserialize, Deserializer};
use uuid::Uuid;

use crate::AppState;
use crate::auth::ReadFilms;
use crate::db::{DbConn, DbPool};
use crate::error::AppError;
use crate::extension_keys::ExtensionKeyHolder;
use crate::extract::{Path, Query};
use crate::learn_language::LearnLanguage;
use crate::posters::{self, Posters};
use crate::settings::{self, LearnLanguageSettings};

use store::{Film, FilmShare, RecommendedWord};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/films", get(list))
        .route(
            "/films/{id}/watched",
            put(mark_watched).delete(unmark_watched),
        )
        .route(
            "/films/{id}/watching",
            put(mark_watching).delete(unmark_watching),
        )
        .route("/films/{id}/poster", get(poster))
        .route("/films/{id}/unknown-words.csv", get(unknown_words))
        .route("/genres", get(genres))
        .route("/recommended-words", get(recommended_words))
        .route(
            CAPTURE_PATH,
            post(capture::capture)
                .layer(DefaultBodyLimit::max(CAPTURE_BODY_LIMIT))
                .get(shares),
        )
}

/// Where the extension submits captures and reads the saved films' shares. It
/// is called from the extension's origin, so the CSRF layer allows it (see
/// `crate::app`).
pub const CAPTURE_PATH: &str = "/extension/films";

/// A film's subtitles are about 100 KB of JSON; this leaves room for long films.
const CAPTURE_BODY_LIMIT: usize = 5 * 1024 * 1024;

#[derive(Deserialize)]
struct ListQuery {
    q: Option<String>,
    genre: Option<String>,
    /// The earliest year, included; a blank one means no lower bound and one
    /// that is not a whole number is a bad request.
    #[serde(default, deserialize_with = "year")]
    from: Option<i32>,
    /// The latest year, included, read like `from`.
    #[serde(default, deserialize_with = "year")]
    to: Option<i32>,
    /// An unknown sort, or an empty one, is a bad request.
    #[serde(default)]
    sort: store::Sort,
}

async fn list(
    _: ReadFilms,
    State(learn_language): State<LearnLanguage>,
    State(pool): State<DbPool>,
    conn: DbConn,
    Query(ListQuery {
        q,
        genre,
        from,
        to,
        sort,
    }): Query<ListQuery>,
) -> Result<Json<Vec<Film>>, AppError> {
    let filter = store::Filter {
        text: non_blank(q),
        genre: non_blank(genre),
        from,
        to,
    };
    let known_lemmas = known_lemmas(&learn_language, conn).await?;
    let mut conn = pool.get_owned().await?;
    let films = store::list(&mut conn, &filter, sort, known_lemmas.as_deref()).await?;
    Ok(Json(films))
}

/// Every saved film's program id and word counts, the same as in `list`, and
/// whether it is watched or being watched.
async fn shares(
    _: ExtensionKeyHolder,
    State(learn_language): State<LearnLanguage>,
    State(pool): State<DbPool>,
    conn: DbConn,
) -> Result<Json<Vec<FilmShare>>, AppError> {
    let known_lemmas = known_lemmas(&learn_language, conn).await?;
    let mut conn = pool.get_owned().await?;
    let films = store::list(
        &mut conn,
        &store::Filter::default(),
        store::Sort::default(),
        known_lemmas.as_deref(),
    )
    .await?;
    Ok(Json(films.into_iter().map(FilmShare::from).collect()))
}

/// The lemmas Learn Language knows; `None` when no source group is chosen or
/// when it fails, so films are still listed without their known share.
///
/// Takes the connection to give it back before asking Learn Language, so a
/// slow answer does not hold one from the pool.
async fn known_lemmas(
    learn_language: &LearnLanguage,
    DbConn(mut conn): DbConn,
) -> Result<Option<Vec<String>>, AppError> {
    let LearnLanguageSettings {
        source_group_ids,
        card_type,
    } = settings::learn_language(&mut conn).await?;
    drop(conn);
    if source_group_ids.is_empty() {
        return Ok(None);
    }
    Ok(learn_language
        .known_lemmas(&source_group_ids, &card_type)
        .await
        .inspect_err(
            |error| tracing::warn!(%error, "Learn Language's known lemmas are unavailable"),
        )
        .ok())
}

async fn mark_watched(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    no_content_if_found(store::mark_watched(&mut conn, id).await?)
}

async fn unmark_watched(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    no_content_if_found(store::unmark_watched(&mut conn, id).await?)
}

async fn mark_watching(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    no_content_if_found(store::mark_watching(&mut conn, id).await?)
}

async fn unmark_watching(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    no_content_if_found(store::unmark_watching(&mut conn, id).await?)
}

fn no_content_if_found(found: bool) -> Result<StatusCode, AppError> {
    if found {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(AppError::NotFound)
    }
}

async fn genres(_: ReadFilms, DbConn(mut conn): DbConn) -> Result<Json<Vec<String>>, AppError> {
    let genres = store::genres(&mut conn).await?;
    Ok(Json(genres))
}

/// A poster's URL carries its version (`?v=`), and a new poster gets a new
/// URL, so the browser may keep each one for good.
const POSTER_CACHE_CONTROL: &str = "public, max-age=31536000, immutable";

async fn poster(
    _: ReadFilms,
    State(posters): State<Posters>,
    DbConn(mut conn): DbConn,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let path = store::poster_path(&mut conn, id)
        .await?
        .ok_or(AppError::NotFound)?;
    let bytes = posters
        .read(path)
        .await
        .map_err(AppError::internal)?
        .ok_or(AppError::NotFound)?;
    Ok((
        [
            (header::CONTENT_TYPE, posters::CONTENT_TYPE),
            (header::CACHE_CONTROL, POSTER_CACHE_CONTROL),
        ],
        bytes,
    ))
}

/// The film's counted lemmas Learn Language does not know, as a CSV
/// attachment named after the film. They need a chosen source group.
async fn unknown_words(
    _: ReadFilms,
    State(learn_language): State<LearnLanguage>,
    State(pool): State<DbPool>,
    mut conn: DbConn,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let title = store::title(&mut conn.0, id)
        .await?
        .ok_or(AppError::NotFound)?;
    let known_lemmas = required_known_lemmas(&learn_language, conn).await?;
    let mut conn = pool.get_owned().await?;
    let lemmas = store::unknown_words(&mut conn, id, &known_lemmas).await?;
    Ok((
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("text/csv; charset=utf-8"),
            ),
            (header::CONTENT_DISPOSITION, attachment(&title)),
        ],
        words_csv(&lemmas).map_err(AppError::internal)?,
    ))
}

/// The words to learn next: the lemmas Learn Language does not know that occur
/// most often across all films. They need a chosen source group.
async fn recommended_words(
    _: ReadFilms,
    State(learn_language): State<LearnLanguage>,
    State(pool): State<DbPool>,
    conn: DbConn,
) -> Result<Json<Vec<RecommendedWord>>, AppError> {
    let known_lemmas = required_known_lemmas(&learn_language, conn).await?;
    let mut conn = pool.get_owned().await?;
    let words = store::recommended_words(&mut conn, &known_lemmas).await?;
    Ok(Json(words))
}

/// The lemmas Learn Language knows, for answers that make no sense without
/// them: a conflict when no source group is chosen, unavailable when Learn
/// Language fails. Takes the connection for the same reason as `known_lemmas`.
async fn required_known_lemmas(
    learn_language: &LearnLanguage,
    DbConn(mut conn): DbConn,
) -> Result<Vec<String>, AppError> {
    let LearnLanguageSettings {
        source_group_ids,
        card_type,
    } = settings::learn_language(&mut conn).await?;
    drop(conn);
    if source_group_ids.is_empty() {
        return Err(AppError::Conflict(
            "Choose Learn Language source groups in Settings",
        ));
    }
    learn_language
        .known_lemmas(&source_group_ids, &card_type)
        .await
        .map_err(AppError::unavailable)
}

/// `lemma,occurrences` and a row per lemma, each line ending in `\n`.
fn words_csv(lemmas: &[(String, i32)]) -> Result<Vec<u8>, csv::Error> {
    let mut writer = csv::WriterBuilder::new()
        .terminator(csv::Terminator::Any(b'\n'))
        .from_writer(Vec::new());
    writer.write_record(["lemma", "occurrences"])?;
    for (lemma, occurrences) in lemmas {
        writer.serialize((lemma, occurrences))?;
    }
    writer
        .into_inner()
        .map_err(|error| csv::Error::from(error.into_error()))
}

/// RFC 5987 `attr-char`s other than letters and digits, which `filename*`
/// may carry unencoded.
const FILENAME_CHARS: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'!')
    .remove(b'#')
    .remove(b'$')
    .remove(b'&')
    .remove(b'+')
    .remove(b'-')
    .remove(b'.')
    .remove(b'^')
    .remove(b'_')
    .remove(b'`')
    .remove(b'|')
    .remove(b'~');

/// Names the download `<title> - unknown words.csv` (RFC 6266), with
/// `unknown-words.csv` for clients that cannot read `filename*`.
fn attachment(title: &str) -> HeaderValue {
    let filename =
        utf8_percent_encode(&format!("{title} - unknown words.csv"), FILENAME_CHARS).to_string();
    HeaderValue::try_from(format!(
        "attachment; filename=\"unknown-words.csv\"; filename*=UTF-8''{filename}"
    ))
    .expect("a percent-encoded file name is a valid header value")
}

/// An empty or blank parameter means no filter, as an empty search box does.
fn non_blank(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn year<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<i32>, D::Error> {
    non_blank(Option::<String>::deserialize(deserializer)?)
        .map(|year| year.parse().map_err(serde::de::Error::custom))
        .transpose()
}
