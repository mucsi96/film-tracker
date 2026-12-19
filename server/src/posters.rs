//! Poster files. A capture's poster is downloaded from the RTL+ image host and
//! kept in `posters/` under the storage directory, named after the program and
//! a hash of the image, so each version of a poster has its own name.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use reqwest::StatusCode;
use reqwest::header::CONTENT_TYPE;
use reqwest::redirect::Policy;
use sha2::{Digest, Sha256};
use tokio::task::{JoinError, spawn_blocking};
use url::Url;

#[derive(Clone)]
pub struct Posters {
    http: reqwest::Client,
    /// The image host, as `authority` writes it.
    host: String,
    storage_directory: PathBuf,
}

/// A poster file `Posters::download` wrote.
pub struct Downloaded {
    /// Relative to the storage directory, as the database stores it.
    pub path: String,
    /// False when the file was already there: the same image of the same program.
    new_file: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum PosterError {
    #[error("download failed: {0}")]
    Http(#[from] reqwest::Error),
    #[error("the image host answered {0}")]
    Status(StatusCode),
    #[error("not a supported image type: {0:?}")]
    NotAnImage(Option<String>),
    #[error("larger than {MAX_BYTES} bytes")]
    TooLarge,
    #[error("writing the file failed: {0}")]
    Io(#[from] io::Error),
    #[error("writing the file failed: {0}")]
    Join(#[from] JoinError),
}

const FOLDER: &str = "posters";
const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_BYTES: usize = 10 * 1024 * 1024;

impl Posters {
    pub fn new(storage_directory: PathBuf, host: String) -> Result<Self, reqwest::Error> {
        let http = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .https_only(true)
            // A redirect could lead off the image host.
            .redirect(Policy::none())
            .build()?;
        Ok(Self {
            http,
            host,
            storage_directory,
        })
    }

    /// Only HTTPS addresses on the image host are downloaded.
    pub fn accepts(&self, url: &Url) -> bool {
        url.scheme() == "https" && authority(url).as_deref() == Some(self.host.as_str())
    }

    /// Downloads an image the caller checked with `accepts`. The file appears
    /// under its final name only once it is completely written.
    pub async fn download(&self, program_id: i64, url: &Url) -> Result<Downloaded, PosterError> {
        let mut response = self.http.get(url.clone()).send().await?;
        if !response.status().is_success() {
            return Err(PosterError::Status(response.status()));
        }
        let content_type = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .map(str::to_owned);
        let extension = content_type
            .as_deref()
            .and_then(extension)
            .ok_or(PosterError::NotAnImage(content_type.clone()))?;
        if response
            .content_length()
            .is_some_and(|length| length > MAX_BYTES as u64)
        {
            return Err(PosterError::TooLarge);
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            if bytes.len() + chunk.len() > MAX_BYTES {
                return Err(PosterError::TooLarge);
            }
            bytes.extend_from_slice(&chunk);
        }

        let name = file_name(program_id, &bytes, extension);
        let path = format!("{FOLDER}/{name}");
        let directory = self.storage_directory.join(FOLDER);
        let new_file = spawn_blocking(move || write_once(&directory, &name, &bytes)).await??;
        Ok(Downloaded { path, new_file })
    }

    /// Removes a file `download` wrote for a capture that was then not saved,
    /// unless an earlier capture stored the same file.
    pub async fn discard(&self, poster: Downloaded) {
        if poster.new_file {
            self.remove(poster.path).await;
        }
    }

    /// Removes a poster file no film refers to any more. A failure is only
    /// logged: the capture it belongs to is already saved.
    pub async fn remove(&self, path: String) {
        let file = self.storage_directory.join(&path);
        let error = match spawn_blocking(move || fs::remove_file(file)).await {
            Ok(Ok(())) => return,
            Ok(Err(error)) if error.kind() == ErrorKind::NotFound => return,
            Ok(Err(error)) => error.to_string(),
            Err(error) => error.to_string(),
        };
        tracing::warn!(error, path, "removing a poster file failed");
    }
}

/// A URL's host, with its port when that is not the scheme's default, as
/// `POSTER_HOST` is written.
pub fn authority(url: &Url) -> Option<String> {
    let host = url.host_str()?;
    Some(match url.port() {
        Some(port) => format!("{host}:{port}"),
        None => host.to_owned(),
    })
}

/// Raster images only. SVG is an image type too, but it can carry script and
/// posters are served from the app's own origin.
fn extension(content_type: &str) -> Option<&'static str> {
    let mime = content_type.split(';').next()?.trim().to_ascii_lowercase();
    match mime.as_str() {
        "image/jpeg" => Some("jpg"),
        "image/png" => Some("png"),
        "image/webp" => Some("webp"),
        "image/avif" => Some("avif"),
        "image/gif" => Some("gif"),
        _ => None,
    }
}

/// `<programId>-<first 16 hex digits of the SHA-256>.<extension>`.
fn file_name(program_id: i64, bytes: &[u8], extension: &str) -> String {
    let hash: String = Sha256::digest(bytes)[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("{program_id}-{hash}.{extension}")
}

/// Writes a temporary file, flushes it to disk and renames it to `name`, so a
/// reader never sees a partly written poster. Returns false when `name`
/// already exists: its content is the same, as the hash is in the name.
fn write_once(directory: &Path, name: &str, bytes: &[u8]) -> io::Result<bool> {
    fs::create_dir_all(directory)?;
    let target = directory.join(name);
    if target.exists() {
        return Ok(false);
    }
    // Random, so two captures at once never write the same temporary file.
    let suffix = getrandom::u64().map_err(io::Error::other)?;
    let temporary = directory.join(format!(".{name}.{suffix:016x}.tmp"));
    let written = File::create_new(&temporary)
        .and_then(|mut file| file.write_all(bytes).and_then(|()| file.sync_all()))
        .and_then(|()| fs::rename(&temporary, &target));
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written.map(|()| true)
}
