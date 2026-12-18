//! Verifies the platform's access tokens. The gateway signs the user in, but
//! the API still checks every token itself: signature, issuer, audience,
//! expiry, not-before, scope and role.

use std::future::Future;
use std::pin::Pin;
use std::time::{Duration, Instant};

use actix_web::{FromRequest, HttpRequest, dev::Payload, http::header, web};
use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::Deserialize;
use tokio::sync::Mutex;

use crate::error::AppError;

/// Scope the platform's SPA registration grants for this API.
const SCOPE: &str = "api-access";
/// Unknown key ids trigger a refetch at most this often, so forged tokens
/// cannot make every request call the identity provider.
const KEYS_REFRESH_INTERVAL: Duration = Duration::from_secs(300);

/// The issuer's signing keys, fetched on first use and cached.
pub struct Auth {
    issuer: String,
    audience: String,
    client: reqwest::Client,
    keys: Mutex<Option<Keys>>,
}

struct Keys {
    fetched_at: Instant,
    set: JwkSet,
}

#[derive(Deserialize)]
struct Discovery {
    issuer: String,
    jwks_uri: String,
}

#[derive(Deserialize)]
struct Claims {
    #[serde(default)]
    scp: String,
    #[serde(default)]
    roles: Vec<String>,
}

impl Auth {
    pub fn new(issuer: String, audience: String) -> Result<Self, reqwest::Error> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(Self {
            issuer,
            audience,
            client,
            keys: Mutex::new(None),
        })
    }

    /// Succeeds only for a valid token that has the API scope and `role`.
    async fn authorize(&self, token: &str, role: &str) -> Result<(), AppError> {
        let header = decode_header(token).map_err(|_| AppError::Unauthorized)?;
        if header.alg != Algorithm::RS256 {
            return Err(AppError::Unauthorized);
        }
        let kid = header.kid.ok_or(AppError::Unauthorized)?;
        let key = self.key(&kid).await?;

        let mut validation = Validation::new(Algorithm::RS256);
        validation.set_issuer(&[&self.issuer]);
        validation.set_audience(&[&self.audience]);
        validation.validate_nbf = true;
        let claims = decode::<Claims>(token, &key, &validation)
            .map_err(|_| AppError::Unauthorized)?
            .claims;

        let has_scope = claims.scp.split_whitespace().any(|scope| scope == SCOPE);
        let has_role = claims.roles.iter().any(|granted| granted == role);
        if has_scope && has_role {
            Ok(())
        } else {
            Err(AppError::Forbidden)
        }
    }

    async fn key(&self, kid: &str) -> Result<DecodingKey, AppError> {
        let mut keys = self.keys.lock().await;
        let stale = keys.as_ref().is_none_or(|keys| {
            keys.set.find(kid).is_none() && keys.fetched_at.elapsed() >= KEYS_REFRESH_INTERVAL
        });
        if stale {
            *keys = Some(Keys {
                fetched_at: Instant::now(),
                set: self.fetch_keys().await?,
            });
        }
        let jwk = keys
            .as_ref()
            .and_then(|keys| keys.set.find(kid))
            .ok_or(AppError::Unauthorized)?;
        DecodingKey::from_jwk(jwk).map_err(|_| AppError::Unauthorized)
    }

    async fn fetch_keys(&self) -> Result<JwkSet, AppError> {
        let discovery: Discovery = self
            .get_json(&format!("{}/.well-known/openid-configuration", self.issuer))
            .await?;
        if discovery.issuer != self.issuer {
            return Err(AppError::internal(format!(
                "OIDC discovery names issuer {}, expected {}",
                discovery.issuer, self.issuer
            )));
        }
        self.get_json(&discovery.jwks_uri).await
    }

    async fn get_json<T: serde::de::DeserializeOwned>(&self, url: &str) -> Result<T, AppError> {
        self.client
            .get(url)
            .send()
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(AppError::unavailable)?
            .json()
            .await
            .map_err(AppError::unavailable)
    }
}

/// Extracting it proves the caller may read the film catalog (role `readFilms`).
pub struct ReadFilms;

impl FromRequest for ReadFilms {
    type Error = AppError;
    type Future = Pin<Box<dyn Future<Output = Result<Self, AppError>>>>;

    fn from_request(req: &HttpRequest, _: &mut Payload) -> Self::Future {
        require_role(req, "readFilms", ReadFilms)
    }
}

/// Extracting it proves the caller may manage extension keys (role
/// `manageExtensionKeys`). An extension key is not a platform token, so it never passes.
pub struct ManageExtensionKeys;

impl FromRequest for ManageExtensionKeys {
    type Error = AppError;
    type Future = Pin<Box<dyn Future<Output = Result<Self, AppError>>>>;

    fn from_request(req: &HttpRequest, _: &mut Payload) -> Self::Future {
        require_role(req, "manageExtensionKeys", ManageExtensionKeys)
    }
}

/// Resolves to `proof` once the request's bearer token is valid and grants `role`.
fn require_role<T: 'static>(
    req: &HttpRequest,
    role: &'static str,
    proof: T,
) -> Pin<Box<dyn Future<Output = Result<T, AppError>>>> {
    let auth = req.app_data::<web::Data<Auth>>().cloned();
    let token = bearer_token(req);
    Box::pin(async move {
        let auth = auth.ok_or_else(|| AppError::internal("Auth is not registered"))?;
        auth.authorize(&token.ok_or(AppError::Unauthorized)?, role)
            .await?;
        Ok(proof)
    })
}

fn bearer_token(req: &HttpRequest) -> Option<String> {
    req.headers()
        .get(header::AUTHORIZATION)?
        .to_str()
        .ok()?
        .strip_prefix("Bearer ")
        .map(str::to_owned)
}
