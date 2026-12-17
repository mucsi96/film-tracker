use actix_web::{HttpResponse, web};
use diesel::RunQueryDsl;

use crate::db::{self, DbPool};
use crate::error::AppError;

pub fn routes(cfg: &mut web::ServiceConfig) {
    cfg.route("/healthz", web::get().to(healthz));
}

/// The server only listens after the migrations have run, so answering here
/// means they are applied. This checks that the database is still reachable.
async fn healthz(pool: web::Data<DbPool>) -> Result<HttpResponse, AppError> {
    db::run(&pool, |conn| {
        diesel::sql_query("SELECT 1").execute(conn)?;
        Ok(())
    })
    .await?;
    Ok(HttpResponse::Ok().finish())
}
