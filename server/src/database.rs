use std::time::Duration;

use migration::{Migrator, MigratorTrait};
use sea_orm::{ConnectOptions, ConnectionTrait, Database, DatabaseConnection, DbErr};

const SCHEMA: &str = "film_tracker";

/// Connects with the app schema on the search path and applies pending migrations,
/// so the server only serves once the schema is current.
pub async fn connect(url: &str) -> Result<DatabaseConnection, DbErr> {
    let mut options = ConnectOptions::new(url);
    options
        .set_schema_search_path(SCHEMA)
        .max_connections(10)
        // Keeps /healthz answering within the probe timeout when the database is down.
        .acquire_timeout(Duration::from_secs(5))
        .sqlx_logging(false);
    let db = Database::connect(options).await?;
    // The platform creates the schema in production; a fresh dev or test database has none.
    db.execute_unprepared(&format!("CREATE SCHEMA IF NOT EXISTS {SCHEMA}"))
        .await?;
    Migrator::up(&db, None).await?;
    Ok(db)
}

/// The database answers and every migration this build knows has been applied.
pub async fn is_ready(db: &DatabaseConnection) -> Result<bool, DbErr> {
    Ok(Migrator::get_pending_migrations_read_only(db)
        .await?
        .is_empty())
}
