use actix_web::{HttpResponse, ResponseError, error::BlockingError, http::StatusCode};
use diesel::r2d2::PoolError;
use serde::Serialize;

type Source = Box<dyn std::error::Error + Send + Sync>;

/// Every failure a request can end in. The response never carries the source.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("no database connection available: {0}")]
    Unavailable(#[from] PoolError),
    #[error("internal error: {0}")]
    Internal(Source),
}

impl AppError {
    pub fn internal(source: impl Into<Source>) -> Self {
        Self::Internal(source.into())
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
            Self::Unavailable(_) => StatusCode::SERVICE_UNAVAILABLE,
            Self::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    fn error_response(&self) -> HttpResponse {
        let error = match self {
            Self::Unavailable(_) => {
                tracing::warn!(error = %self);
                "Service unavailable"
            }
            Self::Internal(_) => {
                tracing::error!(error = %self);
                "Internal server error"
            }
        };
        HttpResponse::build(self.status_code()).json(ErrorBody { error })
    }
}
