//! Double-submit CSRF protection for the browser's API calls. The gateway's
//! session cookie rides along on any request the browser sends, so a bearer
//! token added by the gateway proves nothing about who asked for an unsafe
//! request. The SPA proves it by copying the CSRF cookie, which only pages
//! on the app's origin can read, into the `X-XSRF-TOKEN` header.

use actix_web::body::MessageBody;
use actix_web::dev::{ServiceRequest, ServiceResponse};
use actix_web::http::Method;
use actix_web::http::header::{self, HeaderValue};
use actix_web::middleware::Next;

use crate::error::AppError;

const COOKIE: &str = "__Host-XSRF-TOKEN";
const HEADER: &str = "X-XSRF-TOKEN";

/// Rejects unsafe requests whose header does not match the CSRF cookie, and
/// hands a new token to callers that have none.
pub async fn protect(
    req: ServiceRequest,
    next: Next<impl MessageBody>,
) -> Result<ServiceResponse<impl MessageBody>, actix_web::Error> {
    let token = cookie_token(&req);
    if !is_safe(req.method()) && !header_matches(&req, token.as_deref()) {
        return Err(AppError::Forbidden.into());
    }
    let mut response = next.call(req).await?;
    if token.is_none() {
        let cookie = format!(
            "{COOKIE}={}; Path=/; Secure; SameSite=Lax",
            uuid::Uuid::new_v4()
        );
        response.headers_mut().append(
            header::SET_COOKIE,
            HeaderValue::from_str(&cookie).map_err(AppError::internal)?,
        );
    }
    Ok(response)
}

fn is_safe(method: &Method) -> bool {
    matches!(
        *method,
        Method::GET | Method::HEAD | Method::OPTIONS | Method::TRACE
    )
}

/// The token from the CSRF cookie, if it is one this module could have issued.
fn cookie_token(req: &ServiceRequest) -> Option<String> {
    req.headers()
        .get_all(header::COOKIE)
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .find_map(|pair| pair.trim().strip_prefix(COOKIE)?.strip_prefix('='))
        .filter(|value| uuid::Uuid::parse_str(value).is_ok())
        .map(str::to_owned)
}

fn header_matches(req: &ServiceRequest, token: Option<&str>) -> bool {
    token.is_some_and(|token| {
        req.headers()
            .get(HEADER)
            .is_some_and(|value| value.as_bytes() == token.as_bytes())
    })
}
