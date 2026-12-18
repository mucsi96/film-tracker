use actix_web::{HttpResponse, ResponseError, error::BlockingError, http::StatusCode};
use diesel::r2d2::PoolError;
use serde::Serialize;

type Source = Box<dyn std::error::Error + Send + Sync>;

/// Every failure a request can end in. The response never carries the source.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("bad request")]
    BadRequest,
    #[error("missing or invalid access token")]
    Unauthorized,
    #[error("access token lacks the required scope or role, or the CSRF token is missing")]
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

impl From<PoolError> for AppError {
    fn from(error: PoolError) -> Self {
        Self::unavailable(error)
    }
}

impl From<diesel::result::Error> for AppError {
    fn from(error: diesel::result::Error) -> Self {
        Self::internal(error)
    }
}

impl From<BlockingError> for AppError {
    fn from(error: BlockingError) -> Self {
        Self::internal(error)
    }
}

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

impl ResponseError for AppError {
    fn status_code(&self) -> StatusCode {
        match self {
            Self::BadRequest => StatusCode::BAD_REQUEST,
            Self::Unauthorized => StatusCode::UNAUTHORIZED,
            Self::Forbidden => StatusCode::FORBIDDEN,
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::Unavailable(_) => StatusCode::SERVICE_UNAVAILABLE,
            Self::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    fn error_response(&self) -> HttpResponse {
        let error = match self {
            Self::BadRequest => "Bad request",
            Self::Unauthorized => "Unauthorized",
            Self::Forbidden => "Forbidden",
            Self::NotFound => "Not found",
            Self::Unavailable(_) => {
                tracing::warn!(error = %self);
                "Service unavailable"
            }
            Self::Internal(_) => {
                tracing::error!(error = %self);
                "Internal server error"
            }
        };
        let mut response = HttpResponse::build(self.status_code());
        if let Self::Unauthorized = self {
            response.insert_header(("WWW-Authenticate", "Bearer"));
        }
        response.json(ErrorBody { error })
    }
}
