use actix_web::{middleware::from_fn, web};

use crate::error::AppError;

pub mod auth;
pub mod config;
mod csrf;
pub mod db;
pub mod error;
mod extension_keys;
mod films;
mod health;
pub mod schema;
pub mod storage;

/// Registers every route. Used by `main` and shared with anything that builds the app.
pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.app_data(web::QueryConfig::default().error_handler(|_, _| AppError::BadRequest.into()))
        .app_data(web::JsonConfig::default().error_handler(|_, _| AppError::BadRequest.into()))
        .app_data(web::PathConfig::default().error_handler(|_, _| AppError::BadRequest.into()))
        .configure(health::routes)
        .service(
            web::scope("/api")
                .wrap(from_fn(csrf::protect))
                .configure(films::routes)
                .configure(extension_keys::routes),
        );
}
