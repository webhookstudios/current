//! Stage 2: the main-process calls the editor makes for files, dialogs, brand kits, recent
//! projects, app info and the window. Each mirrors its handler in the original main.js.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::{Value, json};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, Runtime, WebviewWindow};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};

use crate::paths;

type Res<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Keep the last complete file until the replacement has been written to disk.
pub(crate) fn write_atomic(p: &Path, bytes: &[u8]) -> Res<()> {
    static NEXT_TEMP: AtomicU64 = AtomicU64::new(0);
    let dir = p.parent().filter(|dir| !dir.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let (tmp, mut file) = loop {
        let tmp = dir.join(format!(".current-{}-{}.tmp", std::process::id(), NEXT_TEMP.fetch_add(1, Ordering::Relaxed)));
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&tmp) {
            Ok(file) => break (tmp, file),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(err(e)),
        }
    };
    let result = (|| {
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(&tmp, p)?;
        #[cfg(unix)]
        let _ = std::fs::File::open(dir).and_then(|directory| directory.sync_all());
        Ok::<(), std::io::Error>(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result.map_err(err)
}

fn recovery_path(id: &str) -> Res<PathBuf> {
    if id.is_empty() || id.len() > 80 || !id.bytes().all(|ch| ch.is_ascii_alphanumeric() || ch == b'-' || ch == b'_') {
        return Err("Invalid recovery draft ID".into());
    }
    Ok(paths::user_dir().join("recovery").join(format!("{id}.json")))
}

#[tauri::command]
pub async fn recovery_write(id: String, draft: Value) -> Res<()> {
    let path = recovery_path(&id)?;
    std::fs::create_dir_all(paths::user_dir().join("recovery")).map_err(err)?;
    write_atomic(&path, &serde_json::to_vec(&draft).map_err(err)?)
}

#[tauri::command]
pub async fn recovery_read(id: String) -> Res<Value> {
    let text = std::fs::read_to_string(recovery_path(&id)?).map_err(err)?;
    serde_json::from_str(&text).map_err(err)
}

#[tauri::command]
pub async fn recovery_remove(id: String) -> Res<()> {
    match std::fs::remove_file(recovery_path(&id)?) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(err(e)),
    }
}

#[tauri::command]
pub async fn recovery_list() -> Vec<Value> {
    let mut drafts = Vec::new();
    let Ok(entries) = std::fs::read_dir(paths::user_dir().join("recovery")) else { return drafts; };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(id) = path.file_stem().and_then(|id| id.to_str()) else { continue; };
        if path.extension().and_then(|ext| ext.to_str()) != Some("json") || recovery_path(id).is_err() {
            continue;
        }
        let Ok(bytes) = std::fs::read(&path) else { continue; };
        let Ok(draft) = serde_json::from_slice::<Value>(&bytes) else { continue; };
        let Some(name) = draft.pointer("/project/name").and_then(Value::as_str) else { continue; };
        drafts.push(json!({ "id": id, "name": name, "path": draft["path"], "updated": draft["updated"] }));
    }
    drafts.sort_by_key(|draft| std::cmp::Reverse(draft["updated"].as_u64().unwrap_or(0)));
    drafts
}

/// JSON.stringify(v, null, 1): one space of indent.
fn stringify_1(v: &Value) -> Res<Vec<u8>> {
    let mut out = Vec::new();
    let fmt = serde_json::ser::PrettyFormatter::with_indent(b" ");
    let mut ser = serde_json::Serializer::with_formatter(&mut out, fmt);
    serde::Serialize::serialize(v, &mut ser).map_err(err)?;
    Ok(out)
}

const MEDIA_EXT: &[&str] = &[
    "mp4", "mov", "m4v", "webm", "mkv", "avi", "mts", "m2ts", "ts", "flv", "wmv", "mpg", "mpeg",
    "3gp", "ogv", "png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "mp3", "wav", "ogg",
    "oga", "flac", "m4a", "aac", "opus", "wma",
];

fn path_string(p: tauri_plugin_dialog::FilePath) -> Option<String> {
    p.into_path().ok().map(|p| p.to_string_lossy().into_owned())
}

// ---------- dialogs ----------

#[tauri::command]
pub async fn dialog_import_media<R: Runtime>(window: WebviewWindow<R>) -> Vec<String> {
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Import media")
        .add_filter("Media", MEDIA_EXT)
        .add_filter("All files", &["*"])
        .blocking_pick_files()
        .map(|v| v.into_iter().filter_map(path_string).collect())
        .unwrap_or_default()
}

#[tauri::command]
pub async fn dialog_relink_media<R: Runtime>(
    window: WebviewWindow<R>,
    kind: String,
    name: String,
) -> Option<String> {
    let (label, extensions): (&str, &[&str]) = match kind.as_str() {
        "image" => ("Images", &["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"]),
        "video" => ("Videos", &["mp4", "mov", "m4v", "webm", "mkv", "avi", "mts", "m2ts", "ts", "mpg", "mpeg", "3gp", "ogv"]),
        "audio" => ("Audio", &["mp3", "wav", "ogg", "oga", "flac", "m4a", "aac", "opus", "wma", "aif", "aiff"]),
        _ => ("Media", MEDIA_EXT),
    };
    window.dialog().file()
        .set_parent(&window)
        .set_title(format!("Locate {name}"))
        .add_filter(label, extensions)
        .blocking_pick_file()
        .and_then(path_string)
}

#[tauri::command]
pub async fn dialog_open_project<R: Runtime>(window: WebviewWindow<R>) -> Option<String> {
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Open project")
        .add_filter("Current project", &["splice"])
        .blocking_pick_file()
        .and_then(path_string)
}

fn with_ext(p: String, ext: &str) -> String {
    if p.to_lowercase().ends_with(&format!(".{ext}")) {
        p
    } else {
        format!("{p}.{ext}")
    }
}

#[tauri::command]
pub async fn dialog_save_project<R: Runtime>(
    window: WebviewWindow<R>,
    suggested: Option<String>,
) -> Option<String> {
    let name = format!(
        "{}.splice",
        suggested
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "My Video".into())
    );
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Save project")
        .set_directory(paths::videos_dir())
        .set_file_name(name)
        .add_filter("Current project", &["splice"])
        .blocking_save_file()
        .and_then(path_string)?;
    // the original only adds .splice when it is missing (case-sensitive check)
    Some(if picked.ends_with(".splice") {
        picked
    } else {
        format!("{picked}.splice")
    })
}

#[tauri::command]
pub async fn dialog_export_path<R: Runtime>(
    window: WebviewWindow<R>,
    suggested: Option<String>,
    ext: String,
) -> Option<String> {
    let name = format!(
        "{}.{ext}",
        suggested
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "My Video".into())
    );
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Export video")
        .set_directory(paths::videos_dir())
        .set_file_name(name)
        .add_filter(ext.to_uppercase(), &[ext.as_str()])
        .blocking_save_file()
        .and_then(path_string)?;
    Some(with_ext(picked, &ext))
}

#[tauri::command]
pub async fn dialog_choose_image<R: Runtime>(
    window: WebviewWindow<R>,
    title: Option<String>,
) -> Option<String> {
    window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title(title.unwrap_or_else(|| "Choose an image".into()))
        .add_filter("Images", &["png", "svg", "jpg", "jpeg", "webp"])
        .blocking_pick_file()
        .and_then(path_string)
}

/// Electron's showMessageBox: returns the index of the button pressed.
#[tauri::command]
pub async fn dialog_message<R: Runtime>(window: WebviewWindow<R>, opts: Value) -> i64 {
    let s = |k: &str| {
        opts.get(k)
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let buttons: Vec<String> = opts
        .get("buttons")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|b| b.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();
    let cancel = opts
        .get("cancelId")
        .and_then(Value::as_i64)
        .unwrap_or(buttons.len().saturating_sub(1) as i64);
    let kind = match s("type").as_str() {
        "error" => MessageDialogKind::Error,
        "warning" => MessageDialogKind::Warning,
        _ => MessageDialogKind::Info,
    };
    let text = if s("detail").is_empty() {
        s("message")
    } else {
        format!("{}\n\n{}", s("message"), s("detail"))
    };
    let d = window
        .dialog()
        .message(text)
        .kind(kind)
        .parent(&window)
        .title("Current");
    let d = match buttons.as_slice() {
        [a, b, c, ..] => d.buttons(MessageDialogButtons::YesNoCancelCustom(
            a.clone(),
            b.clone(),
            c.clone(),
        )),
        [a, b] => d.buttons(MessageDialogButtons::OkCancelCustom(a.clone(), b.clone())),
        [a] => d.buttons(MessageDialogButtons::OkCustom(a.clone())),
        [] => d,
    };
    match d.blocking_show_with_result() {
        MessageDialogResult::Yes | MessageDialogResult::Ok => 0,
        MessageDialogResult::No => 1,
        MessageDialogResult::Cancel => {
            if buttons.len() >= 3 {
                2
            } else {
                cancel
            }
        }
        MessageDialogResult::Custom(label) => buttons
            .iter()
            .position(|b| *b == label)
            .map(|i| i as i64)
            .unwrap_or(cancel),
    }
}

// ---------- brand kits ----------

#[tauri::command]
pub async fn brand_load() -> Value {
    std::fs::read_to_string(paths::brand_file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or(Value::Null)
}

#[tauri::command]
pub async fn brand_save(data: Value) -> Res<bool> {
    write_atomic(&paths::brand_file(), &stringify_1(&data)?)?;
    Ok(true)
}

// ---------- files ----------

#[tauri::command]
pub async fn fs_read_text(p: String) -> Res<String> {
    std::fs::read_to_string(&p).map_err(|e| format!("ENOENT: {e}, open '{p}'"))
}

#[tauri::command]
pub async fn fs_write_text(p: String, text: String) -> Res<bool> {
    write_atomic(Path::new(&p), text.as_bytes())?;
    Ok(true)
}

#[tauri::command]
pub async fn fs_read_binary(p: String) -> Res<Response> {
    std::fs::read(&p)
        .map(Response::new)
        .map_err(|e| format!("ENOENT: {e}, open '{p}'"))
}

#[tauri::command]
pub async fn fs_exists(p: String) -> bool {
    Path::new(&p).exists()
}

#[tauri::command]
pub async fn fs_stat(p: String) -> Value {
    match std::fs::metadata(&p) {
        Ok(m) => {
            let mtime = m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs_f64() * 1000.0)
                .unwrap_or(0.0);
            json!({ "size": m.len(), "mtime": mtime })
        }
        Err(_) => Value::Null,
    }
}

/// Raw bytes in the body; the file name in the `x-name` header (percent-encoded).
fn raw_body_and_name(req: &Request<'_>) -> Res<(Vec<u8>, String)> {
    let InvokeBody::Raw(bytes) = req.body() else {
        return Err("expected raw bytes".into());
    };
    let name = req
        .headers()
        .get("x-name")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let name = percent_encoding::percent_decode_str(name)
        .decode_utf8_lossy()
        .into_owned();
    Ok((bytes.clone(), name))
}

/// Write bytes into the cache under `name` (its last part only); returns the path.
pub fn cache_write(name: &str, bytes: &[u8]) -> Res<String> {
    let p = paths::cache_dir().join(paths::base_name(name));
    std::fs::write(&p, bytes).map_err(err)?;
    Ok(p.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn fs_cache_write(request: Request<'_>) -> Res<String> {
    let (bytes, name) = raw_body_and_name(&request)?;
    cache_write(&name, &bytes)
}

#[tauri::command]
pub async fn fs_cache_path(name: String) -> String {
    paths::cache_dir()
        .join(paths::base_name(&name))
        .to_string_lossy()
        .into_owned()
}

/// Voiceovers go to ~/Movies/Current voiceovers (CURRENT_VOICEOVER_DIR in tests), named by time.
#[tauri::command]
pub async fn voiceover_save(request: Request<'_>) -> Res<String> {
    let (bytes, _) = raw_body_and_name(&request)?;
    save_voiceover(&bytes)
}

pub fn save_voiceover(bytes: &[u8]) -> Res<String> {
    let dir = std::env::var("CURRENT_VOICEOVER_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| paths::videos_dir().join("Current voiceovers"));
    let dir = std::path::absolute(&dir).unwrap_or(dir);
    std::fs::create_dir_all(&dir).map_err(err)?;
    let stamp = chrono::Local::now().format("%Y-%m-%d %H-%M-%S").to_string();
    let mut p = dir.join(format!("Voiceover {stamp}.wav"));
    let mut i = 2;
    while p.exists() {
        p = dir.join(format!("Voiceover {stamp} ({i}).wav"));
        i += 1;
    }
    std::fs::write(&p, bytes).map_err(err)?;
    Ok(p.to_string_lossy().into_owned())
}

// ---------- shell, app, window ----------

#[tauri::command]
pub async fn shell_show_item<R: Runtime>(app: AppHandle<R>, p: String) -> Res<()> {
    use tauri_plugin_opener::OpenerExt;
    app.opener().reveal_item_in_dir(p).map_err(err)
}

#[tauri::command]
pub async fn shell_open_export<R: Runtime>(app: AppHandle<R>, p: String) -> Res<()> {
    use tauri_plugin_opener::OpenerExt;
    let path = std::path::Path::new(&p);
    let ext = path.extension().and_then(|ext| ext.to_str()).unwrap_or("");
    if !path.is_absolute()
        || !path.is_file()
        || !matches!(ext.to_ascii_lowercase().as_str(), "mp4" | "mov" | "webm" | "mp3")
    {
        return Err("The exported media file could not be found.".into());
    }
    app.opener().open_path(p, None::<&str>).map_err(err)
}

#[tauri::command]
pub async fn shell_open_external<R: Runtime>(app: AppHandle<R>, url: String) -> Res<()> {
    use tauri_plugin_opener::OpenerExt;
    if url.starts_with("http:") || url.starts_with("https:") {
        app.opener().open_url(url, None::<&str>).map_err(err)?;
    }
    Ok(())
}

/// Node's `process.platform` names, so the editor's checks keep working.
pub fn platform() -> &'static str {
    match std::env::consts::OS {
        "macos" => "darwin",
        "windows" => "win32",
        o => o,
    }
}

#[tauri::command]
pub async fn app_info<R: Runtime>(app: AppHandle<R>) -> Value {
    let selftest = app.state::<crate::Launch>().selftest.is_some();
    json!({
        "platform": platform(),
        "selftest": selftest,
        "version": app.package_info().version.to_string(),
        "videos": paths::videos_dir(),
        "home": dirs::home_dir().unwrap_or_default(),
        "cpus": std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1),
    })
}

#[tauri::command]
pub async fn win_set_title<R: Runtime>(window: WebviewWindow<R>, t: String) -> Res<()> {
    window.set_title(&t).map_err(err)
}

#[tauri::command]
pub async fn win_minimize<R: Runtime>(window: WebviewWindow<R>) -> Res<()> {
    window.minimize().map_err(err)
}

#[tauri::command]
pub async fn win_restore<R: Runtime>(window: WebviewWindow<R>) -> Res<()> {
    window.unminimize().map_err(err)?;
    window.set_focus().map_err(err)
}

// ---------- recent projects ----------

fn read_recent() -> Vec<Value> {
    std::fs::read_to_string(paths::recent_file())
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}
fn write_recent(list: &[Value]) -> Res<()> {
    write_atomic(&paths::recent_file(), &serde_json::to_vec(list).map_err(err)?)
}
fn path_of(v: &Value) -> &str {
    v.get("path").and_then(Value::as_str).unwrap_or("")
}

#[tauri::command]
pub async fn recent_list() -> Vec<Value> {
    read_recent()
        .into_iter()
        .filter(|r| Path::new(path_of(r)).exists())
        .collect()
}

#[tauri::command]
pub async fn recent_add(entry: Value) -> Res<bool> {
    let p = path_of(&entry).to_string();
    let mut list: Vec<Value> = read_recent()
        .into_iter()
        .filter(|r| path_of(r) != p)
        .collect();
    let mut e = entry;
    if let Some(o) = e.as_object_mut() {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        o.insert("opened".into(), json!(now));
    }
    list.insert(0, e);
    list.truncate(24);
    write_recent(&list)?;
    Ok(true)
}

#[tauri::command]
pub async fn recent_remove(p: String) -> Res<bool> {
    let list: Vec<Value> = read_recent()
        .into_iter()
        .filter(|r| path_of(r) != p)
        .collect();
    write_recent(&list)?;
    Ok(true)
}
