//! The owner's settings, chosen in the web app's Settings page: which Learn
//! Language source groups and card type make a word known. They are global,
//! because Film Tracker has one owner.

mod store;

use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::{Json, Router};
use serde::Deserialize;

use crate::AppState;
use crate::auth::ReadFilms;
use crate::db::DbConn;
use crate::error::AppError;
use crate::extract;
use crate::learn_language::{LearnLanguage, WordSources};

pub use store::{LearnLanguageSettings, learn_language};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/settings/learn-language",
            get(get_learn_language).put(put_learn_language),
        )
        .route("/learn-language/word-sources", get(get_word_sources))
}

/// Learn Language settings as the owner saves them. The ids are not checked
/// against Learn Language, so an outage there cannot block saving.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct NewLearnLanguageSettings {
    source_group_ids: Vec<NonBlank>,
    card_type: NonBlank,
}

/// A trimmed string that is not empty.
#[derive(Deserialize)]
#[serde(try_from = "String")]
struct NonBlank(String);

impl TryFrom<String> for NonBlank {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        match value.trim() {
            "" => Err("must not be blank"),
            value => Ok(Self(value.to_owned())),
        }
    }
}

async fn get_learn_language(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
) -> Result<Json<LearnLanguageSettings>, AppError> {
    Ok(Json(store::learn_language(&mut conn).await?))
}

async fn put_learn_language(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
    extract::Json(settings): extract::Json<NewLearnLanguageSettings>,
) -> Result<StatusCode, AppError> {
    let settings = LearnLanguageSettings {
        source_group_ids: settings
            .source_group_ids
            .into_iter()
            .map(|NonBlank(id)| id)
            .collect(),
        card_type: settings.card_type.0,
    };
    store::save_learn_language(&mut conn, &settings).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Learn Language's source groups and card types, or 503 when it fails or does
/// not answer in time, so Settings can say it cannot be reached.
async fn get_word_sources(
    _: ReadFilms,
    State(learn_language): State<LearnLanguage>,
) -> Result<Json<WordSources>, AppError> {
    let sources = learn_language
        .word_sources()
        .await
        .map_err(AppError::unavailable)?;
    Ok(Json(sources))
}
