//! Extension keys: the owner creates, lists and revokes the keys the browser
//! extension sends its captures with. A key's value leaves the API once, in
//! the response that creates it. Only its SHA-256 hash is stored, and a
//! random 256-bit key needs no slow or salted hash.

mod store;

use actix_web::{HttpResponse, web};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::auth::ManageExtensionKeys;
use crate::db::{self, DbPool};
use crate::error::AppError;

use store::ExtensionKey;

pub fn routes(cfg: &mut web::ServiceConfig) {
    cfg.route("/extension-keys", web::get().to(list))
        .route("/extension-keys", web::post().to(create))
        .route("/extension-keys/{id}", web::delete().to(revoke));
}

async fn list(
    _: ManageExtensionKeys,
    pool: web::Data<DbPool>,
) -> Result<web::Json<Vec<ExtensionKey>>, AppError> {
    let keys = db::run(&pool, |conn| Ok(store::list(conn)?)).await?;
    Ok(web::Json(keys))
}

#[derive(Deserialize)]
struct CreateRequest {
    name: String,
}

/// The new key with its value, the only time the value is shown.
#[derive(Serialize)]
struct Created {
    #[serde(flatten)]
    stored: ExtensionKey,
    key: String,
}

async fn create(
    _: ManageExtensionKeys,
    pool: web::Data<DbPool>,
    body: web::Json<CreateRequest>,
) -> Result<HttpResponse, AppError> {
    let name = body.into_inner().name.trim().to_owned();
    if name.is_empty() {
        return Err(AppError::BadRequest);
    }
    let key = new_key()?;
    let key_hash = hash(&key);
    let stored = db::run(&pool, move |conn| {
        Ok(store::create(conn, &name, &key_hash)?)
    })
    .await?;
    Ok(HttpResponse::Created().json(Created { stored, key }))
}

/// Deletes the key, so it stops working at once.
async fn revoke(
    _: ManageExtensionKeys,
    pool: web::Data<DbPool>,
    id: web::Path<Uuid>,
) -> Result<HttpResponse, AppError> {
    let id = id.into_inner();
    let deleted = db::run(&pool, move |conn| Ok(store::delete(conn, id)?)).await?;
    if deleted {
        Ok(HttpResponse::NoContent().finish())
    } else {
        Err(AppError::NotFound)
    }
}

/// 32 random bytes, base64url-encoded without padding.
fn new_key() -> Result<String, AppError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| AppError::internal(error.to_string()))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// What is stored for a key, and what a presented key is looked up by.
fn hash(key: &str) -> Vec<u8> {
    Sha256::digest(key.as_bytes()).to_vec()
}
