use actix_web::web;

pub mod config;
pub mod db;
pub mod error;
mod health;
pub mod schema;

/// Registers every route. Used by `main` and shared with anything that builds the app.
pub fn configure(cfg: &mut web::ServiceConfig) {
    health::routes(cfg);
}
