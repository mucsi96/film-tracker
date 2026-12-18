use actix_web::{HttpResponse, web};
use diesel::RunQueryDsl;

use crate::db::{self, DbPool};
use crate::error::AppError;
use crate::storage::Storage;

pub fn routes(cfg: &mut web::ServiceConfig) {
    cfg.route("/healthz", web::get().to(healthz));
}

/// The server only listens after the migrations have run, so answering here
/// means they are applied. This checks that the database is still reachable
/// and that the storage directory can be written to.
async fn healthz(
    pool: web::Data<DbPool>,
    storage: web::Data<Storage>,
) -> Result<HttpResponse, AppError> {
    db::run(&pool, |conn| {
        diesel::sql_query("SELECT 1").execute(conn)?;
        Ok(())
    })
    .await?;
    web::block(move || storage.check_writable())
        .await?
        .map_err(AppError::unavailable)?;
    Ok(HttpResponse::Ok().finish())
}
