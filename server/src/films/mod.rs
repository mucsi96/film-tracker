//! The film catalog: the film list with search and genre filter, and the
//! genres it can be filtered by. Subtitle sentences never leave this module.

mod store;

use axum::http::StatusCode;
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;

use crate::AppState;
use crate::auth::ReadFilms;
use crate::db::DbConn;
use crate::error::AppError;
use crate::extension_keys::ExtensionKeyHolder;
use crate::extract::Query;

use store::Film;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/films", get(list))
        .route("/genres", get(genres))
        .route(CAPTURE_PATH, post(capture))
}

/// Where the extension submits captures. It is called from the extension's
/// origin, so the CSRF layer allows it (see `crate::app`).
pub const CAPTURE_PATH: &str = "/extension/films";

/// For now it only authenticates the extension key; ingest comes later.
async fn capture(_: ExtensionKeyHolder) -> StatusCode {
    StatusCode::NO_CONTENT
}

#[derive(Deserialize)]
struct ListQuery {
    q: Option<String>,
    genre: Option<String>,
}

async fn list(
    _: ReadFilms,
    DbConn(mut conn): DbConn,
    Query(ListQuery { q, genre }): Query<ListQuery>,
) -> Result<Json<Vec<Film>>, AppError> {
    let filter = store::Filter {
        text: non_blank(q),
        genre: non_blank(genre),
    };
    let films = store::list(&mut conn, &filter).await?;
    Ok(Json(films))
}

async fn genres(_: ReadFilms, DbConn(mut conn): DbConn) -> Result<Json<Vec<String>>, AppError> {
    let genres = store::genres(&mut conn).await?;
    Ok(Json(genres))
}

/// An empty or blank parameter means no filter, as an empty search box does.
fn non_blank(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}
