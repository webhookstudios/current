//! Current's bridge to the Sedge shared appearance files used by Grove and the other apps.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

const APP_ID: &str = "io.github.webhookstudios.Current";

#[derive(Clone, Default, Deserialize, PartialEq, Serialize)]
#[serde(default)]
pub struct Look {
    theme: String,
    scheme: String,
    accent: String,
}

impl Look {
    fn clean(mut self) -> Self {
        if self.theme.is_empty()
            || self.theme.len() > 40
            || !self
                .theme
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        {
            self.theme = "sedge".into();
        }
        if !matches!(self.scheme.as_str(), "system" | "light" | "dark") {
            self.scheme = "system".into();
        }
        if !self
            .accent
            .strip_prefix('#')
            .is_some_and(|hex| hex.len() == 6 && hex.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            self.accent.clear();
        }
        self.accent.make_ascii_lowercase();
        self
    }
}

#[derive(Deserialize)]
pub struct InitialTheme {
    look: Look,
    existing: bool,
}

#[derive(Serialize)]
pub struct ThemeState {
    follow: bool,
    following: usize,
    shared: Option<Look>,
    grove: bool,
}

fn root() -> Result<PathBuf, String> {
    dirs::config_dir()
        .map(|path| path.join("webhookstudios"))
        .ok_or_else(|| "Could not find the shared appearance settings folder.".to_string())
}

fn read<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn update(path: &Path, fields: Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut data: Map<String, Value> = read(path).unwrap_or_default();
    if let Value::Object(fields) = fields {
        data.extend(fields);
    }
    crate::commands::write_atomic(
        path,
        &serde_json::to_vec_pretty(&data).map_err(|e| e.to_string())?,
    )
}

fn follow(path: &Path) -> Option<bool> {
    read::<Value>(path)?.get("follow")?.as_bool()
}

fn save_look(path: &Path, look: Look) -> Result<(), String> {
    let look = look.clean();
    update(
        path,
        json!({"version": 1, "theme": look.theme, "scheme": look.scheme, "accent": look.accent, "by": APP_ID}),
    )
}

#[derive(Deserialize)]
struct Grove {
    exe: PathBuf,
    #[serde(default)]
    args: Vec<String>,
}

fn grove(dir: &Path) -> Option<Grove> {
    let grove: Grove = read(&dir.join("grove.json"))?;
    (grove.exe.is_absolute() && grove.exe.is_file()).then_some(grove)
}

#[tauri::command]
pub async fn theme_state(init: Option<InitialTheme>) -> Result<ThemeState, String> {
    let dir = root()?;
    let shared_path = dir.join("theme.json");
    let apps = dir.join("apps");
    let app_path = apps.join(format!("{APP_ID}.json"));
    let mut shared = read::<Look>(&shared_path).map(Look::clean);
    let mut follows = follow(&app_path);
    if follows.is_none()
        && let Some(init) = init
    {
        let look = init.look.clean();
        let new_follower = shared
            .as_ref()
            .is_none_or(|shared| !init.existing || *shared == look);
        if shared.is_none() {
            save_look(&shared_path, look.clone())?;
            shared = Some(look);
        }
        update(
            &app_path,
            json!({"name": "Current", "follow": new_follower}),
        )?;
        follows = Some(new_follower);
    }
    let following = fs::read_dir(apps)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .filter_map(|path| read::<Value>(&path))
        .filter(|entry| entry.get("follow").and_then(Value::as_bool).unwrap_or(true))
        .count();
    Ok(ThemeState {
        follow: follows.unwrap_or(false),
        following,
        shared,
        grove: grove(&dir).is_some(),
    })
}

#[tauri::command]
pub async fn theme_save(look: Look, enabled: Option<bool>) -> Result<(), String> {
    let dir = root()?;
    let app_path = dir.join("apps").join(format!("{APP_ID}.json"));
    if enabled.or_else(|| follow(&app_path)).unwrap_or(false) {
        save_look(&dir.join("theme.json"), look)?;
    }
    if let Some(enabled) = enabled {
        update(&app_path, json!({"name": "Current", "follow": enabled}))?;
    }
    Ok(())
}

#[tauri::command]
pub async fn theme_open_grove() -> Result<(), String> {
    let grove =
        grove(&root()?).ok_or("Open Grove once to make its Appearance page available here.")?;
    std::process::Command::new(grove.exe)
        .args(grove.args)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}
