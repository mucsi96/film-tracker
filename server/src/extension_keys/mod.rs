//! Extension keys: the owner creates, lists and revokes the credentials the
//! browser extension sends its captures with. A key value is shown once, at
//! creation; only its SHA-256 is stored. Extension endpoints authenticate
//! with `ExtensionKeyHolder`.

mod store;

use axum::extract::{FromRef, FromRequestParts};
use axum::http::StatusCode;
use axum::http::request::Parts;
use axum::routing::{delete, get};
use axum::{Json, Router};
use axum_extra::TypedHeader;
use axum_extra::headers::{Authorization, authorization::Bearer};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::AppState;
use crate::auth::ManageExtensionKeys;
use crate::db::{DbConn, DbPool};
use crate::error::AppError;
use crate::extract::{self, Path};

use store::ExtensionKey;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/extension-keys", get(list).post(create))
        .route("/extension-keys/{id}", delete(revoke))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NewKey {
    name: KeyName,
}

/// A key's name, trimmed and not empty.
#[derive(Deserialize)]
#[serde(try_from = "String")]
struct KeyName(String);

impl TryFrom<String> for KeyName {
    type Error = &'static str;

    fn try_from(name: String) -> Result<Self, Self::Error> {
        match name.trim() {
            "" => Err("name is required"),
            name => Ok(Self(name.to_owned())),
        }
    }
}

/// The only response that carries the key value.
#[derive(Serialize)]
struct CreatedKey {
    #[serde(flatten)]
    record: ExtensionKey,
    key: String,
}

async fn list(
    _: ManageExtensionKeys,
    DbConn(mut conn): DbConn,
) -> Result<Json<Vec<ExtensionKey>>, AppError> {
    Ok(Json(store::list(&mut conn).await?))
}

async fn create(
    _: ManageExtensionKeys,
    DbConn(mut conn): DbConn,
    extract::Json(NewKey { name }): extract::Json<NewKey>,
) -> Result<(StatusCode, Json<CreatedKey>), AppError> {
    let key = generate_key()?;
    let record = store::insert(&mut conn, &name.0, &hash(&key)).await?;
    Ok((StatusCode::CREATED, Json(CreatedKey { record, key })))
}

async fn revoke(
    _: ManageExtensionKeys,
    DbConn(mut conn): DbConn,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, AppError> {
    match store::delete(&mut conn, id).await? {
        0 => Err(AppError::NotFound),
        _ => Ok(StatusCode::NO_CONTENT),
    }
}

/// Extracting it proves the request carries an extension key that exists now,
/// and records that the key was used. Every failure is the same
/// `Unauthorized`, so a caller cannot tell a missing key from a revoked one.
pub struct ExtensionKeyHolder;

impl<S> FromRequestParts<S> for ExtensionKeyHolder
where
    DbPool: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, AppError> {
        let TypedHeader(Authorization(bearer)) =
            TypedHeader::<Authorization<Bearer>>::from_request_parts(parts, state)
                .await
                .map_err(|_| AppError::Unauthorized)?;
        let DbConn(mut conn) = DbConn::from_request_parts(parts, state).await?;
        if store::mark_used(&mut conn, &hash(bearer.token())).await? {
            Ok(Self)
        } else {
            Err(AppError::Unauthorized)
        }
    }
}

/// 32 random bytes from the operating system, base64url-encoded.
fn generate_key() -> Result<String, AppError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(AppError::internal)?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// What is stored and looked up instead of the key. A random 256-bit key
/// needs no salt or slow hash.
fn hash(key: &str) -> Vec<u8> {
    Sha256::digest(key.as_bytes()).to_vec()
}
