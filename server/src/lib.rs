use actix_web::web;

use crate::error::AppError;

pub mod auth;
pub mod config;
pub mod db;
pub mod error;
mod films;
mod health;
pub mod schema;
pub mod storage;

/// Registers every route. Used by `main` and shared with anything that builds the app.
pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.app_data(web::QueryConfig::default().error_handler(|_, _| AppError::BadRequest.into()))
        .configure(health::routes)
        .service(web::scope("/api").configure(films::routes));
}
