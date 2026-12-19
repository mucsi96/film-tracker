//! Poster files. The extension sends a film's poster with its capture; it is
//! kept in `posters/` under the storage directory, named after the program and
//! a hash of the image, so each version of a poster has its own name, and the
//! web app its own URL.

use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::task::spawn_blocking;

/// A poster as a capture carries it: the image's content type and its bytes in base64.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PosterPayload {
    content_type: String,
    data: String,
}

/// A poster that passed validation.
pub struct Poster {
    bytes: Vec<u8>,
}

pub const INVALID_POSTER: &str = "The poster must be a JPEG image of at most 1 MB";

/// RTL+ posters are JPEGs of about 50 KB. Only JPEG is accepted, as that is all
/// RTL+ serves today; posters are served from the app's own origin, so a type
/// is added only when it is needed.
pub const CONTENT_TYPE: &str = "image/jpeg";
const JPEG_SIGNATURE: [u8; 3] = [0xFF, 0xD8, 0xFF];
const MAX_BYTES: usize = 1024 * 1024;

impl TryFrom<PosterPayload> for Poster {
    type Error = &'static str;

    fn try_from(payload: PosterPayload) -> Result<Self, Self::Error> {
        if payload.content_type != CONTENT_TYPE {
            return Err(INVALID_POSTER);
        }
        let bytes = STANDARD.decode(payload.data).map_err(|_| INVALID_POSTER)?;
        if bytes.len() > MAX_BYTES || !bytes.starts_with(&JPEG_SIGNATURE) {
            return Err(INVALID_POSTER);
        }
        Ok(Self { bytes })
    }
}

#[derive(Clone)]
pub struct Posters {
    storage_directory: PathBuf,
}

/// A poster file `Posters::save` wrote.
pub struct Stored {
    /// Relative to the storage directory, as the database stores it.
    pub path: String,
    /// False when the file was already there: the same image of the same program.
    new_file: bool,
}

const FOLDER: &str = "posters";

impl Posters {
    pub fn new(storage_directory: PathBuf) -> Self {
        Self { storage_directory }
    }

    /// Writes the poster as `posters/<programId>-<hash>.jpg`. The file appears
    /// under that name only once it is completely written.
    pub async fn save(&self, program_id: i64, poster: Poster) -> io::Result<Stored> {
        let name = file_name(program_id, &poster.bytes);
        let path = format!("{FOLDER}/{name}");
        let directory = self.storage_directory.join(FOLDER);
        let new_file = spawn_blocking(move || write_once(&directory, &name, &poster.bytes))
            .await
            .map_err(io::Error::other)??;
        Ok(Stored { path, new_file })
    }

    /// The bytes of a stored poster, or `None` when its file is gone.
    pub async fn read(&self, path: String) -> io::Result<Option<Vec<u8>>> {
        let file = self.storage_directory.join(path);
        match spawn_blocking(move || fs::read(file))
            .await
            .map_err(io::Error::other)?
        {
            Ok(bytes) => Ok(Some(bytes)),
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error),
        }
    }

    /// Removes a file `save` wrote for a capture that was then not saved,
    /// unless an earlier capture stored the same file.
    pub async fn discard(&self, poster: Stored) {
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

/// What tells a poster's versions apart: the content hash in its file name.
pub fn version(path: &str) -> &str {
    let name = path.rsplit('/').next().unwrap_or(path);
    let stem = name.strip_suffix(".jpg").unwrap_or(name);
    stem.rsplit('-').next().unwrap_or(stem)
}

/// `<programId>-<first 16 hex digits of the SHA-256>.jpg`.
fn file_name(program_id: i64, bytes: &[u8]) -> String {
    let hash: String = Sha256::digest(bytes)[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("{program_id}-{hash}.jpg")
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
