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
    /// A request the route understood but refuses, with a message for the caller.
    #[error("invalid request: {0}")]
    Invalid(&'static str),
    #[error("missing or invalid access token")]
    Unauthorized,
    #[error("access token lacks the required scope or role")]
    Forbidden,
    #[error("not found")]
    NotFound,
    /// A request the current state does not allow, with a message for the caller.
    #[error("conflict: {0}")]
    Conflict(&'static str),
    #[error("request body too large")]
    PayloadTooLarge,
    #[error("a dependency is unavailable: {0}")]
    Unavailable(Source),
    /// The NLP service failed or did not answer in time, so a capture has no sentences.
    #[error("splitting subtitles into sentences failed: {0}")]
    SentencesUnavailable(Source),
    /// OpenAI failed or did not answer in time, so a capture has no words.
    #[error("counting the words of the subtitles failed: {0}")]
    WordsUnavailable(Source),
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
    fn from(rejection: JsonRejection) -> Self {
        match rejection.status() {
            StatusCode::PAYLOAD_TOO_LARGE => Self::PayloadTooLarge,
            _ => Self::BadRequest,
        }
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
            Self::Invalid(message) => (StatusCode::BAD_REQUEST, *message),
            Self::Unauthorized => (StatusCode::UNAUTHORIZED, "Unauthorized"),
            Self::Forbidden => (StatusCode::FORBIDDEN, "Forbidden"),
            Self::NotFound => (StatusCode::NOT_FOUND, "Not found"),
            Self::Conflict(message) => (StatusCode::CONFLICT, *message),
            Self::PayloadTooLarge => (StatusCode::PAYLOAD_TOO_LARGE, "Request body too large"),
            Self::Unavailable(_) => {
                tracing::warn!(error = %self);
                (StatusCode::SERVICE_UNAVAILABLE, "Service unavailable")
            }
            Self::SentencesUnavailable(_) => {
                tracing::warn!(error = %self);
                (
                    StatusCode::SERVICE_UNAVAILABLE,
                    "The subtitles could not be split into sentences",
                )
            }
            Self::WordsUnavailable(_) => {
                tracing::warn!(error = %self);
                (
                    StatusCode::SERVICE_UNAVAILABLE,
                    "The words of the subtitles could not be counted",
                )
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
