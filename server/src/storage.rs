use std::fs::{self, OpenOptions};
use std::io::{self, ErrorKind, Write};
use std::path::PathBuf;

/// The directory the server keeps its files in (`STORAGE_DIRECTORY`), on a
/// volume that outlives the pod.
#[derive(Clone)]
pub struct Storage {
    directory: PathBuf,
}

impl Storage {
    pub fn new(directory: PathBuf) -> Self {
        Self { directory }
    }

    /// Writes and removes a probe file, because a directory that exists can still
    /// be unwritable, for example a `hostPath` folder owned by root.
    /// Blocking, so run it off the async workers.
    pub fn check_writable(&self) -> io::Result<()> {
        let probe = self.directory.join(".healthz");
        OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&probe)?
            .write_all(b"ok")?;
        // Two probes at once may race to remove it; either way the write worked.
        match fs::remove_file(&probe) {
            Err(error) if error.kind() != ErrorKind::NotFound => Err(error),
            _ => Ok(()),
        }
    }
}
