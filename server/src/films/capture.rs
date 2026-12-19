//! Capture ingest: the extension submits a film's metadata, its poster address
//! and German subtitle cues; the cues become sentences through the NLP
//! service, the poster is downloaded, and the film, its genres, its sentences
//! and its poster replace what an earlier capture stored.

use axum::Json;
use axum::extract::State;
use serde::{Deserialize, Serialize};
use url::Url;
use uuid::Uuid;

use crate::db::DbConn;
use crate::error::AppError;
use crate::extension_keys::ExtensionKeyHolder;
use crate::extract;
use crate::nlp::{self, Nlp};
use crate::posters::Posters;

use super::store;

/// A capture as the extension sends it. Every field is optional here, so a
/// missing one is reported by name from `Capture::try_from`.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Payload {
    kind: Option<String>,
    program_id: Option<i64>,
    url: Option<String>,
    title: Option<String>,
    description: Option<String>,
    year: Option<i32>,
    duration_seconds: Option<i32>,
    #[serde(default)]
    genres: Vec<String>,
    poster_url: Option<String>,
    #[serde(default)]
    cues: Vec<Cue>,
}

/// A subtitle cue, with times in milliseconds from the start of the film.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cue {
    start_ms: i32,
    end_ms: i32,
    text: String,
}

/// A capture that passed validation.
pub struct Capture {
    pub program_id: i64,
    pub url: String,
    pub title: String,
    pub description: Option<String>,
    pub year: i32,
    pub duration_seconds: Option<i32>,
    /// Trimmed, without duplicates, in the order RTL+ shows them.
    pub genres: Vec<String>,
    /// Whether it is on the image host is checked against the configuration.
    poster_url: Option<Url>,
    /// In film order.
    cues: Vec<Cue>,
}

/// A sentence as it is stored, timed by the cues it comes from.
pub struct SentenceRow {
    pub start_ms: i32,
    pub end_ms: i32,
    pub text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Captured {
    film_id: Uuid,
    sentence_count: usize,
    /// False when the capture had no poster or its download failed; the film
    /// is saved either way, keeping a poster an earlier capture stored.
    poster_saved: bool,
}

const INVALID_POSTER_URL: &str = "The poster must be an HTTPS address on the RTL+ image host";

/// The extension key is checked before the body is read. The NLP call and the
/// poster download come before the transaction, so a failure there saves
/// nothing. A poster the transaction replaced is removed after the commit.
pub async fn capture(
    _: ExtensionKeyHolder,
    State(nlp): State<Nlp>,
    State(posters): State<Posters>,
    DbConn(mut conn): DbConn,
    extract::Json(payload): extract::Json<Payload>,
) -> Result<Json<Captured>, AppError> {
    let capture = Capture::try_from(payload).map_err(AppError::Invalid)?;
    if let Some(url) = &capture.poster_url
        && !posters.accepts(url)
    {
        return Err(AppError::Invalid(INVALID_POSTER_URL));
    }
    let cue_texts: Vec<&str> = capture.cues.iter().map(|cue| cue.text.as_str()).collect();
    let sentences = nlp
        .sentences(&cue_texts)
        .await
        .map_err(|error| AppError::SentencesUnavailable(error.into()))?;
    let rows = sentence_rows(&capture.cues, sentences)?;
    let poster = match &capture.poster_url {
        Some(url) => posters
            .download(capture.program_id, url)
            .await
            .inspect_err(|error| {
                tracing::warn!(%error, program_id = capture.program_id, "poster not saved");
            })
            .ok(),
        None => None,
    };

    let poster_path = poster.as_ref().map(|poster| poster.path.as_str());
    let saved = match store::save(&mut conn, &capture, &rows, poster_path).await {
        Ok(saved) => saved,
        Err(error) => {
            if let Some(poster) = poster {
                posters.discard(poster).await;
            }
            return Err(error.into());
        }
    };
    if let Some(replaced) = saved.replaced_poster {
        posters.remove(replaced).await;
    }
    Ok(Json(Captured {
        film_id: saved.film_id,
        sentence_count: rows.len(),
        poster_saved: poster.is_some(),
    }))
}

impl TryFrom<Payload> for Capture {
    type Error = &'static str;

    fn try_from(payload: Payload) -> Result<Self, Self::Error> {
        if payload.kind.as_deref() != Some("film") {
            return Err("Only films are supported");
        }
        let genres = distinct_genres(payload.genres);
        if genres.is_empty() {
            return Err("At least one genre is required");
        }
        // Genre positions are stored as smallint.
        if genres.len() > i16::MAX as usize {
            return Err("Too many genres");
        }
        check_cues(&payload.cues)?;
        Ok(Self {
            program_id: payload
                .program_id
                .filter(|id| *id > 0)
                .ok_or("Program id is required")?,
            url: non_blank(payload.url).ok_or("URL is required")?,
            title: non_blank(payload.title).ok_or("Title is required")?,
            description: non_blank(payload.description),
            year: payload.year.ok_or("Year is required")?,
            duration_seconds: match payload.duration_seconds {
                Some(seconds) if seconds <= 0 => return Err("Duration must be positive"),
                seconds => seconds,
            },
            genres,
            poster_url: non_blank(payload.poster_url)
                .map(|url| Url::parse(&url).map_err(|_| INVALID_POSTER_URL))
                .transpose()?,
            cues: payload.cues,
        })
    }
}

fn non_blank(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn distinct_genres(genres: Vec<String>) -> Vec<String> {
    genres
        .into_iter()
        .filter_map(|genre| non_blank(Some(genre)))
        .fold(Vec::new(), |mut distinct, genre| {
            if !distinct.contains(&genre) {
                distinct.push(genre);
            }
            distinct
        })
}

/// Sentence timings come from the cues, so each cue must be a valid span and
/// the cues must be in film order.
fn check_cues(cues: &[Cue]) -> Result<(), &'static str> {
    if !cues.iter().any(|cue| !cue.text.trim().is_empty()) {
        return Err("At least one subtitle cue with text is required");
    }
    if cues.iter().any(|cue| cue.start_ms < 0) {
        return Err("A subtitle cue starts before the film");
    }
    if cues.iter().any(|cue| cue.end_ms < cue.start_ms) {
        return Err("A subtitle cue ends before it starts");
    }
    if cues
        .windows(2)
        .any(|pair| pair[1].start_ms < pair[0].start_ms)
    {
        return Err("Subtitle cues are not in film order");
    }
    Ok(())
}

/// A sentence starts with its first cue and ends with its last.
fn sentence_rows(
    cues: &[Cue],
    sentences: Vec<nlp::Sentence>,
) -> Result<Vec<SentenceRow>, AppError> {
    sentences
        .into_iter()
        .map(
            |sentence| match (cues.get(sentence.first_cue), cues.get(sentence.last_cue)) {
                (Some(first), Some(last)) if sentence.first_cue <= sentence.last_cue => {
                    Ok(SentenceRow {
                        start_ms: first.start_ms,
                        end_ms: last.end_ms,
                        text: sentence.text,
                    })
                }
                _ => Err(AppError::internal(
                    "the NLP service returned an unknown cue",
                )),
            },
        )
        .collect()
}
