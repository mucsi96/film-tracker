use axum::Json;
use axum::extract::rejection::{JsonRejection, PathRejection, QueryRejection};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use diesel_async::pooled_connection::bb8::RunError;
use serde::Serialize;
use tokio::task::JoinError;

type Source = Box<dyn std::error::Error + Send + Sync>;

/// Every failure a request can end in. The response never carries the source.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("bad request")]
    BadRequest,
    #[error("missing or invalid access token")]
    Unauthorized,
    #[error("access token lacks the required scope or role")]
    Forbidden,
    #[error("not found")]
    NotFound,
    #[error("a dependency is unavailable: {0}")]
    Unavailable(Source),
    #[error("internal error: {0}")]
    Internal(Source),
}

impl AppError {
    pub fn unavailable(source: impl Into<Source>) -> Self {
        Self::Unavailable(source.into())
    }

    pub fn internal(source: impl Into<Source>) -> Self {
        Self::Internal(source.into())
    }
}

/// No connection within the pool's timeout, or the database refused one.
impl From<RunError> for AppError {
    fn from(error: RunError) -> Self {
        Self::unavailable(error)
    }
}

impl From<diesel::result::Error> for AppError {
    fn from(error: diesel::result::Error) -> Self {
        Self::internal(error)
    }
}

impl From<JoinError> for AppError {
    fn from(error: JoinError) -> Self {
        Self::internal(error)
    }
}

impl From<QueryRejection> for AppError {
    fn from(_: QueryRejection) -> Self {
        Self::BadRequest
    }
}

impl From<PathRejection> for AppError {
    fn from(_: PathRejection) -> Self {
        Self::BadRequest
    }
}

impl From<JsonRejection> for AppError {
    fn from(_: JsonRejection) -> Self {
        Self::BadRequest
    }
}

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, error) = match &self {
            Self::BadRequest => (StatusCode::BAD_REQUEST, "Bad request"),
            Self::Unauthorized => (StatusCode::UNAUTHORIZED, "Unauthorized"),
            Self::Forbidden => (StatusCode::FORBIDDEN, "Forbidden"),
            Self::NotFound => (StatusCode::NOT_FOUND, "Not found"),
            Self::Unavailable(_) => {
                tracing::warn!(error = %self);
                (StatusCode::SERVICE_UNAVAILABLE, "Service unavailable")
            }
            Self::Internal(_) => {
                tracing::error!(error = %self);
                (StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
            }
        };
        let body = Json(ErrorBody { error });
        if let Self::Unauthorized = self {
            (status, [(header::WWW_AUTHENTICATE, "Bearer")], body).into_response()
        } else {
            (status, body).into_response()
        }
    }
}
