use std::io::{BufRead, BufReader, IsTerminal, Write};
use std::net::TcpStream;
use std::process::ExitCode;
use std::time::Duration;

use actix_web::{App, HttpServer, web};
use film_tracker_server::{auth::Auth, config::Config, configure, db, storage::Storage};
use tracing_actix_web::TracingLogger;

#[actix_web::main]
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
    let pool = db::connect(&config.database_url)?;
    // Before binding, so /healthz only answers once the migrations have run.
    db::run(&pool, db::migrate).await?;

    let pool = web::Data::new(pool);
    let auth = web::Data::new(Auth::new(config.oidc_issuer, config.api_client_id)?);
    let storage = web::Data::new(Storage::new(config.storage_directory));
    HttpServer::new(move || {
        App::new()
            .wrap(TracingLogger::default())
            .app_data(pool.clone())
            .app_data(auth.clone())
            .app_data(storage.clone())
            .configure(configure)
    })
    .bind(("0.0.0.0", 8080))?
    .run()
    .await?;
    Ok(())
}
