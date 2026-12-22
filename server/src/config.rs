use std::env;
use std::path::PathBuf;

use azure_identity::WorkloadIdentityCredential;
use azure_security_keyvault_secrets::SecretClient;
use url::Url;

/// Settings read at startup. A missing value stops the server.
pub struct Config {
    /// Holds the database password, so it is never logged.
    pub database_url: String,
    /// The access tokens' issuer, which also serves the OIDC discovery document.
    pub oidc_issuer: String,
    /// The API's app registration, the audience of its access tokens.
    pub api_client_id: String,
    /// Where the server keeps its files. An environment variable in every
    /// environment, because it is where the deployment mounts the volume.
    pub storage_directory: PathBuf,
    /// The NLP service's base URL. An environment variable in every
    /// environment, because the deployment knows its in-cluster address.
    pub nlp_url: Url,
    /// TMDB's API address, so the test pod can point the server at a mock.
    pub tmdb_base_url: Url,
    /// Learn Language's in-cluster base URL, ending in `/`. An environment
    /// variable in every environment, like `nlp_url`.
    pub learn_language_url: Url,
    /// The Learn Language source groups whose cards make a word known.
    pub learn_language_source_groups: Vec<String>,
    /// The Learn Language card type that makes a word known, such as `VOCABULARY`.
    pub learn_language_card_type: String,
    /// TMDB's v3 API key. It never leaves the server.
    pub tmdb_api_key: String,
}

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("environment variable {0} is required")]
    Missing(&'static str),
    #[error("Key Vault secret {0} is required")]
    MissingSecret(&'static str),
    #[error("reading Key Vault secret {name} failed: {source}")]
    KeyVault {
        name: &'static str,
        source: azure_core::Error,
    },
    #[error("DB_URL must be a postgres:// URL with a host")]
    InvalidDbUrl,
    #[error("OIDC_ISSUER must be an HTTPS URL, or HTTP on localhost")]
    InvalidOidcIssuer,
    #[error("{0} must be an HTTP or HTTPS URL")]
    InvalidHttpUrl(&'static str),
    #[error("{0} must be comma-separated names, none of them empty")]
    InvalidList(&'static str),
}

impl Config {
    /// In production `AZURE_KEYVAULT_ENDPOINT` is set and the settings come from
    /// the app's Key Vault through workload identity. Elsewhere (the test pod)
    /// they come from environment variables.
    pub async fn load() -> Result<Self, ConfigError> {
        match optional("AZURE_KEYVAULT_ENDPOINT") {
            Some(endpoint) => Self::from_key_vault(&endpoint).await,
            None => Self::from_env(),
        }
    }

    fn from_env() -> Result<Self, ConfigError> {
        Ok(Self {
            database_url: database_url(
                &required("DB_URL")?,
                &required("DB_USERNAME")?,
                &required("DB_PASSWORD")?,
            )?,
            oidc_issuer: oidc_issuer(required("OIDC_ISSUER")?)?,
            api_client_id: required("API_CLIENT_ID")?,
            storage_directory: required("STORAGE_DIRECTORY")?.into(),
            nlp_url: http_url("NLP_URL")?,
            tmdb_base_url: http_url("TMDB_BASE_URL")?,
            learn_language_url: http_url("LEARN_LANGUAGE_URL")?,
            learn_language_source_groups: list("LEARN_LANGUAGE_SOURCE_GROUPS")?,
            learn_language_card_type: required("LEARN_LANGUAGE_CARD_TYPE")?,
            tmdb_api_key: required("TMDB_API_KEY")?,
        })
    }

    async fn from_key_vault(endpoint: &str) -> Result<Self, ConfigError> {
        let key_vault_error = |source| ConfigError::KeyVault {
            name: "AZURE_KEYVAULT_ENDPOINT",
            source,
        };
        let credential = WorkloadIdentityCredential::new(None).map_err(key_vault_error)?;
        let client = SecretClient::new(endpoint, credential, None).map_err(key_vault_error)?;
        Ok(Self {
            database_url: database_url(
                &secret(&client, "db-url").await?,
                &secret(&client, "db-username").await?,
                &secret(&client, "db-password").await?,
            )?,
            oidc_issuer: oidc_issuer(entra_issuer(&secret(&client, "tenant-id").await?))?,
            api_client_id: secret(&client, "api-client-id").await?,
            storage_directory: required("STORAGE_DIRECTORY")?.into(),
            nlp_url: http_url("NLP_URL")?,
            tmdb_base_url: http_url("TMDB_BASE_URL")?,
            learn_language_url: http_url("LEARN_LANGUAGE_URL")?,
            learn_language_source_groups: list("LEARN_LANGUAGE_SOURCE_GROUPS")?,
            learn_language_card_type: required("LEARN_LANGUAGE_CARD_TYPE")?,
            tmdb_api_key: secret(&client, "tmdb-api-key").await?,
        })
    }
}

fn optional(name: &str) -> Option<String> {
    env::var(name).ok().filter(|value| !value.is_empty())
}

fn required(name: &'static str) -> Result<String, ConfigError> {
    optional(name).ok_or(ConfigError::Missing(name))
}

async fn secret(client: &SecretClient, name: &'static str) -> Result<String, ConfigError> {
    let error = |source| ConfigError::KeyVault { name, source };
    client
        .get_secret(name, None)
        .await
        .map_err(error)?
        .into_model()
        .map_err(error)?
        .value
        .filter(|value| !value.trim().is_empty())
        .ok_or(ConfigError::MissingSecret(name))
}

/// The issuer of the v2.0 access tokens Microsoft Entra ID issues for the tenant.
fn entra_issuer(tenant_id: &str) -> String {
    format!("https://login.microsoftonline.com/{tenant_id}/v2.0")
}

/// Adds the credentials to the URL and selects the app's schema, so that the
/// unqualified names in the migrations and Diesel's migration table land in it.
fn database_url(base: &str, username: &str, password: &str) -> Result<String, ConfigError> {
    let mut url = Url::parse(base).map_err(|_| ConfigError::InvalidDbUrl)?;
    url.set_username(username)
        .and_then(|()| url.set_password(Some(password)))
        .map_err(|()| ConfigError::InvalidDbUrl)?;
    url.query_pairs_mut()
        .append_pair("options", "-csearch_path=film_tracker");
    Ok(url.into())
}

/// Tokens are only trusted from an issuer reached over TLS, except in the test pod.
fn oidc_issuer(issuer: String) -> Result<String, ConfigError> {
    let url = Url::parse(&issuer).map_err(|_| ConfigError::InvalidOidcIssuer)?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1"));
    match url.scheme() {
        "https" => Ok(issuer),
        "http" if local => Ok(issuer),
        _ => Err(ConfigError::InvalidOidcIssuer),
    }
}

/// An HTTP(S) URL from the environment variable `name`. Plain HTTP is allowed
/// for the NLP service, reached over the cluster network, and for the mocks in
/// the test pod.
fn http_url(name: &'static str) -> Result<Url, ConfigError> {
    Url::parse(&required(name)?)
        .ok()
        .filter(|url| matches!(url.scheme(), "http" | "https") && url.has_host())
        .ok_or(ConfigError::InvalidHttpUrl(name))
}

/// The comma-separated names in the environment variable `name`, trimmed.
/// An empty name, as in `german,,swiss`, is rejected rather than skipped.
fn list(name: &'static str) -> Result<Vec<String>, ConfigError> {
    required(name)?
        .split(',')
        .map(|item| {
            Some(item.trim())
                .filter(|item| !item.is_empty())
                .map(str::to_owned)
        })
        .collect::<Option<_>>()
        .ok_or(ConfigError::InvalidList(name))
}
