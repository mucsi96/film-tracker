pub mod database;
pub mod settings;

use axum::{Router, extract::State, http::StatusCode, routing::get};
use sea_orm::DatabaseConnection;

pub fn app(db: DatabaseConnection) -> Router {
    Router::new().route("/healthz", get(healthz)).with_state(db)
}

async fn healthz(State(db): State<DatabaseConnection>) -> StatusCode {
    match database::is_ready(&db).await {
        Ok(true) => StatusCode::OK,
        Ok(false) => {
            tracing::warn!("health check failed: migrations are pending");
            StatusCode::SERVICE_UNAVAILABLE
        }
        Err(error) => {
            tracing::warn!(%error, "health check failed: database is not reachable");
            StatusCode::SERVICE_UNAVAILABLE
        }
    }
}
