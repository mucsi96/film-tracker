//! The film catalog: the film list with search and genre filter, and the
//! genres it can be filtered by. Subtitle sentences never leave this module.

mod store;

use actix_web::web;
use serde::Deserialize;

use crate::auth::ReadFilms;
use crate::db::{self, DbPool};
use crate::error::AppError;

use store::Film;

pub fn routes(cfg: &mut web::ServiceConfig) {
    cfg.route("/films", web::get().to(list))
        .route("/genres", web::get().to(genres));
}

#[derive(Deserialize)]
struct ListQuery {
    q: Option<String>,
    genre: Option<String>,
}

async fn list(
    _: ReadFilms,
    pool: web::Data<DbPool>,
    query: web::Query<ListQuery>,
) -> Result<web::Json<Vec<Film>>, AppError> {
    let ListQuery { q, genre } = query.into_inner();
    let filter = store::Filter {
        text: non_blank(q),
        genre: non_blank(genre),
    };
    let films = db::run(&pool, move |conn| Ok(store::list(conn, &filter)?)).await?;
    Ok(web::Json(films))
}

async fn genres(_: ReadFilms, pool: web::Data<DbPool>) -> Result<web::Json<Vec<String>>, AppError> {
    let genres = db::run(&pool, |conn| Ok(store::genres(conn)?)).await?;
    Ok(web::Json(genres))
}

/// An empty or blank parameter means no filter, as an empty search box does.
fn non_blank(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}
