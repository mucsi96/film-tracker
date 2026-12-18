use axum::Router;
use axum::extract::State;
use axum::routing::get;
use diesel::RunQueryDsl;

use crate::AppState;
use crate::db::{self, DbPool};
use crate::error::AppError;
use crate::storage::Storage;

pub fn routes() -> Router<AppState> {
    Router::new().route("/healthz", get(healthz))
}

/// The server only listens after the migrations have run, so answering here
/// means they are applied. This checks that the database is still reachable
/// and that the storage directory can be written to.
async fn healthz(
    State(pool): State<DbPool>,
    State(storage): State<Storage>,
) -> Result<(), AppError> {
    db::run(&pool, |conn| {
        diesel::sql_query("SELECT 1").execute(conn)?;
        Ok(())
    })
    .await?;
    tokio::task::spawn_blocking(move || storage.check_writable())
        .await?
        .map_err(AppError::unavailable)
}
