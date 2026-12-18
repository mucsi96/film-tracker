use std::time::Duration;

use diesel::PgConnection;
use diesel::r2d2::{ConnectionManager, Pool, PoolError};
use diesel_migrations::{EmbeddedMigrations, MigrationHarness, embed_migrations};

use crate::error::AppError;

pub type DbPool = Pool<ConnectionManager<PgConnection>>;

const MIGRATIONS: EmbeddedMigrations = embed_migrations!();

/// Opens the pool, failing if the database cannot be reached within the timeout.
pub fn connect(database_url: &str) -> Result<DbPool, PoolError> {
    Pool::builder()
        .max_size(5)
        .connection_timeout(Duration::from_secs(5))
        .build(ConnectionManager::new(database_url))
}

/// Runs the migrations not applied yet. They are forward-only.
pub fn migrate(conn: &mut PgConnection) -> Result<(), AppError> {
    conn.run_pending_migrations(MIGRATIONS)
        .map(|_| ())
        .map_err(AppError::Internal)
}

/// Runs blocking Diesel work on Tokio's blocking thread pool, never on an async
/// worker. This is the only place that checks out a connection.
pub async fn run<T, F>(pool: &DbPool, work: F) -> Result<T, AppError>
where
    F: FnOnce(&mut PgConnection) -> Result<T, AppError> + Send + 'static,
    T: Send + 'static,
{
    let pool = pool.clone();
    tokio::task::spawn_blocking(move || {
        let mut conn = pool.get()?;
        work(&mut conn)
    })
    .await?
}
