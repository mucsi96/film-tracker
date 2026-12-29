use axum::Router;
use axum::extract::FromRef;
use tower_sec_fetch::SecFetchLayer;

use crate::auth::Auth;
use crate::db::DbPool;
use crate::learn_language::LearnLanguage;
use crate::lemmas::Lemmas;
use crate::nlp::Nlp;
use crate::posters::Posters;
use crate::storage::Storage;
use crate::tmdb::Tmdb;

pub mod auth;
pub mod config;
pub mod db;
pub mod error;
mod extension_keys;
mod extract;
mod films;
mod health;
pub mod learn_language;
pub mod lemmas;
pub mod nlp;
pub mod posters;
pub mod schema;
mod settings;
pub mod storage;
pub mod tmdb;

/// What handlers share. Each field is extracted on its own with `State<T>`.
#[derive(Clone, FromRef)]
pub struct AppState {
    pub pool: DbPool,
    pub auth: Auth,
    pub storage: Storage,
    pub nlp: Nlp,
    pub lemmas: Lemmas,
    pub learn_language: LearnLanguage,
    pub posters: Posters,
    pub tmdb: Tmdb,
}

/// Every route. Used by `main` and shared with anything that builds the app.
pub fn app(state: AppState) -> Router {
    // Browsers send Fetch Metadata the page cannot forge, so requests another
    // site makes with the user's gateway session are rejected (CSRF). The
    // extension's endpoint is called from the extension's origin; it carries no
    // session, only an extension key, so it is allowed. The layer sees paths
    // without the `/api` prefix.
    let api = Router::new()
        .merge(films::routes())
        .merge(extension_keys::routes())
        .merge(settings::routes())
        .layer(SecFetchLayer::default().allowing([films::CAPTURE_PATH]));
    Router::new()
        .merge(health::routes())
        .nest("/api", api)
        .with_state(state)
}
