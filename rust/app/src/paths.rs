//! Where Current keeps things. The same folders Electron used (ADR-005), so projects, settings,
//! the cache and recent projects carry over between Current and Current - Rust.

use std::path::{Path, PathBuf};

/// The user data folder: `~/Library/Application Support/Current`, `%APPDATA%\Current` or
/// `~/.config/Current` (Electron's `app.getPath('userData')` for an app named Current).
pub fn user_dir() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("Current")
}

/// The cache folder inside the user data folder.
pub fn cache_dir() -> PathBuf {
    user_dir().join("cache")
}

/// The recent-projects list.
pub fn recent_file() -> PathBuf {
    user_dir().join("recent.json")
}

/// Brand kits, kept for the whole app next to the recent list.
pub fn brand_file() -> PathBuf {
    user_dir().join("brand-kits.json")
}

/// The person's videos folder (Electron's `app.getPath('videos')`): ~/Movies on a Mac.
pub fn videos_dir() -> PathBuf {
    dirs::video_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_default())
}

/// The folder holding Current's editor page and the original sources: `CURRENT_ROOT`, else the app's
/// own resources when it is installed (`resources/` next to the program, or in a Mac bundle), else the
/// repository root of the checkout it was built in.
pub fn app_root() -> PathBuf {
    if let Ok(r) = std::env::var("CURRENT_ROOT") {
        return PathBuf::from(r);
    }
    if let Ok(me) = std::env::current_exe()
        && let Some(dir) = me.parent()
    {
        for cand in [
            dir.join("resources"),
            dir.join("../Resources"),
            dir.join("../lib/current/resources"),
            dir.to_path_buf(),
        ] {
            if cand.join("src").join("index.html").is_file() {
                return cand.canonicalize().unwrap_or(cand);
            }
        }
    }
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    dev.canonicalize().unwrap_or(dev)
}

/// Only the last part of a name, as Electron's `path.basename` gave the cache handlers.
pub fn base_name(name: &str) -> String {
    Path::new(name)
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default()
}
