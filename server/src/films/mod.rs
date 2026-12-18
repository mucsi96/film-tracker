//! The film catalog: the film list with search and genre filter, and the
//! genres it can be filtered by. Subtitle sentences never leave this module.

mod store;

use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use serde::Deserialize;

use crate::AppState;
use crate::auth::ReadFilms;
use crate::db::{self, DbPool};
use crate::error::AppError;
use crate::extract::Query;

use store::Film;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/films", get(list))
        .route("/genres", get(genres))
}

#[derive(Deserialize)]
struct ListQuery {
    q: Option<String>,
    genre: Option<String>,
}

async fn list(
    _: ReadFilms,
    State(pool): State<DbPool>,
    Query(ListQuery { q, genre }): Query<ListQuery>,
) -> Result<Json<Vec<Film>>, AppError> {
    let filter = store::Filter {
        text: non_blank(q),
        genre: non_blank(genre),
    };
    let films = db::run(&pool, move |conn| Ok(store::list(conn, &filter)?)).await?;
    Ok(Json(films))
}

async fn genres(_: ReadFilms, State(pool): State<DbPool>) -> Result<Json<Vec<String>>, AppError> {
    let genres = db::run(&pool, |conn| Ok(store::genres(conn)?)).await?;
    Ok(Json(genres))
}

/// An empty or blank parameter means no filter, as an empty search box does.
fn non_blank(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}
