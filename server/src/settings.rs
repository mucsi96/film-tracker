use anyhow::{Context, ensure};
use url::Url;

/// Startup configuration. Names mirror the Key Vault secrets (`db-url`, ...).
/// A missing value stops the server instead of falling back to a default.
pub struct Settings {
    pub database_url: String,
    pub port: u16,
}

impl Settings {
    pub fn from_env() -> anyhow::Result<Self> {
        Ok(Self {
            database_url: database_url(
                &required("DB_URL")?,
                &required("DB_USERNAME")?,
                &required("DB_PASSWORD")?,
            )?,
            port: required("PORT")?
                .parse()
                .context("PORT must be a port number")?,
        })
    }
}

fn required(name: &str) -> anyhow::Result<String> {
    let value = std::env::var(name).with_context(|| format!("{name} is required"))?;
    ensure!(!value.trim().is_empty(), "{name} must not be empty");
    Ok(value)
}

/// Puts the separately stored credentials into the PostgreSQL URL.
pub fn database_url(url: &str, username: &str, password: &str) -> anyhow::Result<String> {
    let mut url = Url::parse(url).context("DB_URL must be a URL")?;
    ensure!(
        matches!(url.scheme(), "postgres" | "postgresql"),
        "DB_URL must be a PostgreSQL URL"
    );
    // The setters percent-encode delimiters but keep `%` as is, so escape it first
    // to keep credentials that look percent-encoded intact.
    url.set_username(&username.replace('%', "%25"))
        .map_err(|()| anyhow::anyhow!("DB_URL cannot carry a username"))?;
    url.set_password(Some(&password.replace('%', "%25")))
        .map_err(|()| anyhow::anyhow!("DB_URL cannot carry a password"))?;
    Ok(url.into())
}

#[cfg(test)]
mod tests {
    use super::database_url;

    #[test]
    fn adds_credentials_to_the_url() {
        assert_eq!(
            database_url("postgres://db:5432/app", "film_tracker", "secret").unwrap(),
            "postgres://film_tracker:secret@db:5432/app"
        );
    }

    #[test]
    fn percent_encodes_credentials() {
        assert_eq!(
            database_url("postgres://db/app", "user", "a:b@c/%41").unwrap(),
            "postgres://user:a%3Ab%40c%2F%2541@db/app"
        );
    }

    #[test]
    fn rejects_other_databases() {
        assert!(database_url("mysql://db/app", "user", "secret").is_err());
    }
}
