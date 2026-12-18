use axum::Router;
use axum::extract::State;
use axum::routing::get;
use diesel_async::RunQueryDsl;

use crate::AppState;
use crate::db::DbConn;
use crate::error::AppError;
use crate::storage::Storage;

pub fn routes() -> Router<AppState> {
    Router::new().route("/healthz", get(healthz))
}

/// The server only listens after the migrations have run, so answering here
/// means they are applied. This checks that the database is still reachable
/// and that the storage directory can be written to.
async fn healthz(DbConn(mut conn): DbConn, State(storage): State<Storage>) -> Result<(), AppError> {
    diesel::sql_query("SELECT 1").execute(&mut conn).await?;
    tokio::task::spawn_blocking(move || storage.check_writable())
        .await?
        .map_err(AppError::unavailable)
}
