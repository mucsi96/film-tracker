use std::io::{BufRead, BufReader, IsTerminal, Write};
use std::net::TcpStream;
use std::process::ExitCode;
use std::time::Duration;

use film_tracker_server::{
    AppState, app, auth::Auth, config::Config, db, language_level, learn_language::LearnLanguage,
    nlp::Nlp, posters::Posters, storage::Storage, tmdb::Tmdb,
};
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};
use tower_http::trace::{DefaultMakeSpan, DefaultOnResponse, TraceLayer};
use tracing::Level;

#[tokio::main]
async fn main() -> ExitCode {
    // Handled first: the image smoke test runs it without a database.
    if std::env::args().nth(1).as_deref() == Some("--version") {
        println!("{} {}", env!("CARGO_PKG_NAME"), env!("CARGO_PKG_VERSION"));
        return ExitCode::SUCCESS;
    }
    // The container probe: the distroless image has no shell or curl.
    if std::env::args().nth(1).as_deref() == Some("--healthcheck") {
        return match healthcheck() {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("unhealthy: {error}");
                ExitCode::FAILURE
            }
        };
    }

    // Colors only on a terminal, so container logs stay plain text.
    tracing_subscriber::fmt()
        .with_ansi(std::io::stdout().is_terminal())
        .init();

    match serve().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            tracing::error!(%error, "server stopped");
            ExitCode::FAILURE
        }
    }
}

/// Asks the running server's `/healthz` and succeeds only on `200`.
fn healthcheck() -> std::io::Result<()> {
    let timeout = Some(Duration::from_secs(5));
    let mut stream = TcpStream::connect(("127.0.0.1", 8080))?;
    stream.set_read_timeout(timeout)?;
    stream.set_write_timeout(timeout)?;
    stream.write_all(b"GET /healthz HTTP/1.0\r\nHost: localhost\r\n\r\n")?;
    let mut status_line = String::new();
    BufReader::new(stream).read_line(&mut status_line)?;
    match status_line.split_whitespace().nth(1) {
        Some("200") => Ok(()),
        _ => Err(std::io::Error::other(status_line.trim().to_owned())),
    }
}

async fn serve() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::load().await?;
    let pool = db::connect(&config.database_url).await?;
    // Before binding, so /healthz only answers once the migrations have run
    // and the word frequency list is stored.
    db::migrate(&pool).await?;
    language_level::load(&pool).await?;

    let state = AppState {
        pool,
        auth: Auth::connect(&config.oidc_issuer, &config.api_client_id).await?,
        posters: Posters::new(config.storage_directory.clone()),
        storage: Storage::new(config.storage_directory),
        nlp: Nlp::new(&config.nlp_url)?,
        learn_language: LearnLanguage::new(
            &config.learn_language_url,
            &config.learn_language_source_groups,
            &config.learn_language_card_type,
        )?,
        tmdb: Tmdb::new(config.tmdb_base_url, config.tmdb_api_key)?,
    };
    let app = app(state).layer(
        TraceLayer::new_for_http()
            .make_span_with(DefaultMakeSpan::new().level(Level::INFO))
            .on_response(DefaultOnResponse::new().level(Level::INFO)),
    );
    let listener = TcpListener::bind(("0.0.0.0", 8080)).await?;
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

/// Kubernetes sends SIGTERM before stopping the pod. The server then stops
/// accepting connections and finishes the requests in flight.
async fn shutdown_signal() {
    let terminate = async {
        match signal(SignalKind::terminate()) {
            Ok(mut stream) => {
                stream.recv().await;
            }
            Err(error) => {
                tracing::error!(%error, "cannot listen for SIGTERM");
                std::future::pending::<()>().await;
            }
        }
    };
    tokio::select! {
        _ = terminate => {},
        _ = tokio::signal::ctrl_c() => {},
    }
}
