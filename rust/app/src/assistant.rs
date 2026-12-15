//! Stage 5 (ADR-009): the Assistant panel's side of Claude. The person's own API key lives in the
//! system keychain (never in the page); a request streams from the Claude API over HTTPS, each tool
//! call runs in the editor page (`ask_page`) and its result goes back, until Claude is done, the
//! person presses Stop, or the step limit is reached. The conversation is kept until New conversation
//! or another project. Tests set CURRENT_FAKE_CLAUDE=1 and give scripted turns instead of calling Claude.

use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Runtime};

use crate::paths;

const MODEL: &str = "claude-opus-5-5";
const API: &str = "https://api.anthropic.com";

/// The API address; CURRENT_API_BASE points tests at a local server.
fn api() -> String {
    std::env::var("CURRENT_API_BASE").unwrap_or_else(|_| API.to_string())
}
const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";
// Dollars per million tokens, for the estimate shown after each request (5-minute cache writes cost 1.25x).
const PRICE: [f64; 4] = [4.0, 20.0, 0.2, 5.0]; // input, output, cache read, cache write
const STEP_LIMIT: u32 = 60;
const FRAME_TOOLS: [&str; 3] = ["view_media", "view_media_frame", "view_frame"];
const PANEL_NOTE: &str = "You are working in the Assistant panel inside Current. The person sees each step you take listed in the panel, so keep your messages short: a line before you start, and a brief summary at the end.";

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn is_fake() -> bool {
    std::env::var_os("CURRENT_FAKE_CLAUDE").is_some()
}

/// Where the Assistant keeps its files: the user data folder, or the folder of CURRENT_ASSISTANT_SOCKET in tests.
pub fn assist_dir() -> PathBuf {
    match std::env::var_os("CURRENT_ASSISTANT_SOCKET") {
        Some(s) => std::path::absolute(PathBuf::from(s))
            .ok()
            .and_then(|p| p.parent().map(PathBuf::from))
            .unwrap_or_else(paths::user_dir),
        None => paths::user_dir(),
    }
}

// ---------- asking the editor page ----------
// A call goes to the page as an `assistant:call` event; the page answers with `assistant_result`.

#[derive(Default)]
pub struct Bridge {
    pub ready: AtomicBool,
    seq: AtomicU64,
    pending: Mutex<std::collections::HashMap<u64, Sender<Value>>>,
}

pub fn bridge() -> &'static Bridge {
    static B: OnceLock<Bridge> = OnceLock::new();
    B.get_or_init(Bridge::default)
}

fn fail_msg(text: &str) -> Value {
    json!({ "ok": false, "content": [{ "type": "text", "text": text }] })
}

/// `method` is "catalog" or "call"; `extra` is merged into the message (the panel sends `panel: true`).
pub fn ask_page<R: Runtime>(
    app: &AppHandle<R>,
    method: &str,
    name: Option<&str>,
    input: Option<&Value>,
    extra: Value,
) -> Value {
    let b = bridge();
    if !b.ready.load(Ordering::SeqCst) {
        return fail_msg("Current is still starting. Try again in a moment.");
    }
    let id = b.seq.fetch_add(1, Ordering::SeqCst) + 1;
    let (tx, rx) = mpsc::channel();
    lock(&b.pending).insert(id, tx);
    let mut msg = json!({ "id": id, "method": method, "name": name, "input": input });
    if let (Some(m), Some(e)) = (msg.as_object_mut(), extra.as_object()) {
        m.extend(e.clone());
    }
    if app.emit("assistant:call", msg).is_err() {
        lock(&b.pending).remove(&id);
        return fail_msg("Current is still starting. Try again in a moment.");
    }
    let out = rx.recv_timeout(Duration::from_secs(15 * 60));
    lock(&b.pending).remove(&id);
    out.unwrap_or_else(|_| fail_msg("Current took too long to answer."))
}

#[tauri::command]
pub async fn assistant_result(id: u64, out: Value) {
    if let Some(tx) = lock(&bridge().pending).remove(&id) {
        let _ = tx.send(out);
    }
}

#[tauri::command]
pub async fn assistant_ready() {
    bridge().ready.store(true, Ordering::SeqCst);
}

// ---------- the API key ----------

/// Claude's key keeps its old file name; every other service has its own.
fn key_file(service: &str) -> PathBuf {
    if service == "claude" {
        assist_dir().join("assistant-key.bin")
    } else {
        assist_dir().join(format!("assistant-key-{service}.bin"))
    }
}

fn entry(service: &str) -> Result<keyring::Entry, keyring::Error> {
    let name = if service == "claude" {
        "Claude API key".to_string()
    } else {
        format!("{service} API key")
    };
    keyring::Entry::new("Current", &name)
}

fn backend() -> &'static str {
    if cfg!(target_os = "macos") {
        "keychain"
    } else if cfg!(windows) {
        "credential-manager"
    } else {
        "secret-service"
    }
}

/// Tests keep the key in a file in their own folder (scrambled, so it is not readable as text) instead
/// of the real keychain.
fn scramble(b: &[u8]) -> Vec<u8> {
    b.iter().map(|x| x ^ 0x5a).collect()
}

fn read_key(service: &str) -> Option<String> {
    if is_fake() {
        let raw = std::fs::read(key_file(service)).ok()?;
        return Some(String::from_utf8_lossy(&scramble(&raw)).trim().to_string())
            .filter(|s| !s.is_empty());
    }
    entry(service).ok()?.get_password().ok()
}

fn keyring_ok() -> bool {
    if is_fake() {
        return true;
    }
    // The keychain answers "no entry" when it works, and an error of another kind when it does not.
    match entry("claude").and_then(|e| e.get_password()) {
        Ok(_) | Err(keyring::Error::NoEntry) => true,
        Err(_) => false,
    }
}

#[tauri::command]
pub async fn assistant_key_status(service: Option<String>) -> Value {
    let service = service.unwrap_or_else(|| "claude".into());
    tauri::async_runtime::spawn_blocking(move || {
        let k = read_key(&service);
        let hint = k.as_ref().map_or(String::new(), |k| {
            format!("…{}", &k[k.len().saturating_sub(4)..])
        });
        json!({ "hasKey": k.is_some(), "hint": hint, "secure": keyring_ok(), "backend": backend() })
    })
    .await
    .unwrap_or_else(
        |_| json!({ "hasKey": false, "hint": "", "secure": false, "backend": backend() }),
    )
}

fn looks_like_key(k: &str) -> bool {
    k.strip_prefix("sk-ant-").is_some_and(|r| {
        r.len() >= 20
            && r.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    })
}

#[tauri::command]
pub async fn assistant_save_key(
    raw: Option<String>,
    service: Option<String>,
    address: Option<String>,
) -> Value {
    let service = service.unwrap_or_else(|| "claude".into());
    let address = address.unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        let key = raw.unwrap_or_default().trim().to_string();
        let compat = crate::providers::is_compat(&service);
        if compat {
            if key.len() < 8 || key.contains(char::is_whitespace) {
                return json!({ "ok": false, "message": "That doesn’t look like an API key." });
            }
        } else if !looks_like_key(&key) {
            return json!({ "ok": false, "message": "That doesn’t look like a Claude API key. Keys start with “sk-ant-”." });
        }
        if !keyring_ok() {
            return json!({ "ok": false, "message": "This computer has no keyring to keep the key safe, so it was not saved." });
        }
        if compat {
            // tests give a key containing "bad" to see a refusal; otherwise the service is asked
            let checked = if is_fake() && std::env::var_os("CURRENT_COMPAT_BASE").is_none() && address.is_empty() {
                if key.contains("bad") { Err("That service didn’t accept this API key. Check it, or paste a new one.".to_string()) } else { Ok(()) }
            } else {
                crate::providers::check_key(&service, &crate::providers::address_of(&service, &address), &key)
            };
            if let Err(m) = checked {
                return json!({ "ok": false, "message": m });
            }
        } else if let Err(e) = check_key(&key) {
            return json!({ "ok": false, "message": explain(e.status, &e.message) });
        }
        let saved = if is_fake() {
            std::fs::create_dir_all(assist_dir()).and_then(|_| std::fs::write(key_file(&service), scramble(key.as_bytes()))).map_err(|e| e.to_string())
        } else {
            entry(&service).and_then(|e| e.set_password(&key)).map_err(|e| e.to_string())
        };
        match saved {
            Ok(()) => json!({ "ok": true, "message": "Key saved. It is kept encrypted on this computer." }),
            Err(e) => json!({ "ok": false, "message": format!("The key could not be saved: {e}") }),
        }
    })
    .await
    .unwrap_or_else(|_| json!({ "ok": false, "message": "The key could not be saved." }))
}

#[tauri::command]
pub async fn assistant_remove_key(service: Option<String>) -> bool {
    let service = service.unwrap_or_else(|| "claude".into());
    if is_fake() {
        let _ = std::fs::remove_file(key_file(&service));
    } else if let Ok(e) = entry(&service) {
        let _ = e.delete_credential();
    }
    true
}

// ---------- the API ----------

pub(crate) struct ApiError {
    pub status: u16, // 0: no connection, 1: stopped, 2: unreadable tool input, 900: a model on this computer
    pub message: String,
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_response(Some(Duration::from_secs(120)))
        .build()
        .into()
}

fn check_key(key: &str) -> Result<(), ApiError> {
    if is_fake() {
        return if key.contains("bad") {
            Err(ApiError {
                status: 401,
                message: "fake error 401".into(),
            })
        } else {
            Ok(())
        };
    }
    let mut resp = agent()
        .get(&format!("{}/v1/models/{MODEL}", api()))
        .header("x-api-key", key)
        .header("anthropic-version", "2023-06-01")
        .call()
        .map_err(|e| ApiError {
            status: 0,
            message: e.to_string(),
        })?;
    let status = resp.status().as_u16();
    if status < 300 {
        return Ok(());
    }
    Err(ApiError {
        status,
        message: error_text(&resp.body_mut().read_to_string().unwrap_or_default()),
    })
}

fn error_text(body: &str) -> String {
    serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v["error"]["message"].as_str().map(str::to_string))
        .unwrap_or_else(|| body.trim().to_string())
}

/// Errors in plain words.
fn explain(status: u16, message: &str) -> String {
    match status {
        900 => message.to_string(), // already in plain words (a model on this computer)
        1 => "Stopped.".into(),
        0 => "Could not reach Claude. Check your internet connection and try again.".into(),
        401 => "Claude didn’t accept this API key. Check it, or paste a new one.".into(),
        403 => "This API key can’t use Claude Opus 5.5. Check its workspace and permissions.".into(),
        404 => "Claude Opus 5.5 isn’t available to this API key.".into(),
        429 => "Claude has had too many requests from this key just now. Wait a minute and try again.".into(),
        400 if message.to_lowercase().contains("credit") => "This API key’s account is out of credit. Add credit in your Claude developer account, then try again.".into(),
        s if s >= 500 => "Claude is busy right now. Try again in a moment.".into(),
        _ => format!("Claude couldn’t take that request: {message}"),
    }
}

#[derive(Default, Clone, Copy)]
pub(crate) struct Usage {
    pub input: u64,
    pub output: u64,
    pub cache_read: u64,
    pub cache_write: u64,
}

pub(crate) struct Final {
    pub content: Vec<Value>,
    pub stop_reason: String,
    pub usage: Usage,
}

fn add_usage(u: &mut Usage, v: &Value) {
    let g = |k: &str| v[k].as_u64().unwrap_or(0);
    u.input += g("input_tokens");
    u.output += g("output_tokens");
    u.cache_read += g("cache_read_input_tokens");
    u.cache_write += g("cache_creation_input_tokens");
}

/// Streams one request and returns the assembled message. `on_text` gets each piece of Claude's words.
fn stream_message(
    key: &str,
    params: &Value,
    stop: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> Result<Final, ApiError> {
    let mut body = params.clone();
    let betas: Vec<String> = body["betas"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|b| b.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default();
    if let Some(o) = body.as_object_mut() {
        o.remove("betas");
        o.insert("stream".into(), json!(true));
    }
    let mut req = agent()
        .post(&format!("{}/v1/messages?beta=true", api()))
        .header("x-api-key", key)
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json");
    if !betas.is_empty() {
        req = req.header("anthropic-beta", &betas.join(","));
    }
    let mut resp = req
        .send(serde_json::to_vec(&body).unwrap_or_default().as_slice())
        .map_err(|e| ApiError {
            status: 0,
            message: e.to_string(),
        })?;
    let status = resp.status().as_u16();
    if status >= 300 {
        return Err(ApiError {
            status,
            message: error_text(&resp.body_mut().read_to_string().unwrap_or_default()),
        });
    }
    let reader = BufReader::new(resp.into_body().into_reader());
    let mut blocks: Vec<Value> = Vec::new();
    let mut partial: Vec<String> = Vec::new(); // a tool_use block's input JSON, as it streams in
    let mut usage = Usage::default();
    let mut stop_reason = String::new();
    for line in reader.lines() {
        if stop.load(Ordering::SeqCst) {
            return Err(ApiError {
                status: 1,
                message: "stopped".into(),
            });
        }
        let line = line.map_err(|e| ApiError {
            status: 0,
            message: e.to_string(),
        })?;
        let Some(data) = line.strip_prefix("data:") else {
            continue;
        };
        let Ok(ev) = serde_json::from_str::<Value>(data.trim()) else {
            continue;
        };
        match ev["type"].as_str().unwrap_or("") {
            "message_start" => add_usage(&mut usage, &ev["message"]["usage"]),
            "content_block_start" => {
                let i = ev["index"].as_u64().unwrap_or(0) as usize;
                while blocks.len() <= i {
                    blocks.push(Value::Null);
                    partial.push(String::new());
                }
                let mut b = ev["content_block"].clone();
                if b["type"] == "tool_use" {
                    b["input"] = json!({});
                }
                blocks[i] = b;
            }
            "content_block_delta" => {
                let i = ev["index"].as_u64().unwrap_or(0) as usize;
                let d = &ev["delta"];
                let Some(b) = blocks.get_mut(i) else { continue };
                match d["type"].as_str().unwrap_or("") {
                    "text_delta" => {
                        let t = d["text"].as_str().unwrap_or("");
                        let cur = b["text"].as_str().unwrap_or("").to_string();
                        b["text"] = json!(cur + t);
                        on_text(t);
                    }
                    "input_json_delta" => {
                        partial[i].push_str(d["partial_json"].as_str().unwrap_or(""))
                    }
                    "thinking_delta" => {
                        let cur = b["thinking"].as_str().unwrap_or("").to_string();
                        b["thinking"] = json!(cur + d["thinking"].as_str().unwrap_or(""));
                    }
                    "signature_delta" => {
                        let cur = b["signature"].as_str().unwrap_or("").to_string();
                        b["signature"] = json!(cur + d["signature"].as_str().unwrap_or(""));
                    }
                    _ => {}
                }
            }
            "content_block_stop" => {
                let i = ev["index"].as_u64().unwrap_or(0) as usize;
                if let Some(b) = blocks.get_mut(i)
                    && b["type"] == "tool_use"
                {
                    let src = if partial[i].trim().is_empty() {
                        "{}"
                    } else {
                        partial[i].as_str()
                    };
                    b["input"] = serde_json::from_str(src).map_err(|e| ApiError {
                        status: 2,
                        message: format!("tool input: {e}"),
                    })?;
                }
            }
            "message_delta" => {
                if let Some(r) = ev["delta"]["stop_reason"].as_str() {
                    stop_reason = r.to_string();
                }
                // output_tokens here is the running total, the others stay as message_start gave them
                if let Some(o) = ev["usage"]["output_tokens"].as_u64() {
                    usage.output = o;
                }
            }
            "error" => {
                let status = match ev["error"]["type"].as_str().unwrap_or("") {
                    "overloaded_error" => 529,
                    "rate_limit_error" => 429,
                    "authentication_error" => 401,
                    _ => 500,
                };
                return Err(ApiError {
                    status,
                    message: ev["error"]["message"].as_str().unwrap_or("").to_string(),
                });
            }
            _ => {}
        }
    }
    Ok(Final {
        content: blocks.into_iter().filter(|b| !b.is_null()).collect(),
        stop_reason,
        usage,
    })
}

// ---------- tests: a scripted Claude ----------

fn fake_state() -> &'static Mutex<(Vec<Value>, Vec<Value>)> {
    static S: OnceLock<Mutex<(Vec<Value>, Vec<Value>)>> = OnceLock::new();
    S.get_or_init(|| Mutex::new((Vec::new(), Vec::new())))
}

fn fake_message(
    params: &Value,
    stop: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> Result<Final, ApiError> {
    let turn = {
        let mut s = lock(fake_state());
        s.1.push(params.clone());
        if s.0.is_empty() {
            json!({ "content": [{ "type": "text", "text": "Done." }], "stop_reason": "end_turn" })
        } else {
            s.0.remove(0)
        }
    };
    let wait = turn["delay_ms"].as_u64().unwrap_or(20);
    let t0 = std::time::Instant::now();
    while t0.elapsed() < Duration::from_millis(wait) {
        if stop.load(Ordering::SeqCst) {
            return Err(ApiError {
                status: 1,
                message: "stopped".into(),
            });
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    if let Some(e) = turn["error"].as_u64() {
        return Err(ApiError {
            status: e as u16,
            message: format!("fake error {e}"),
        });
    }
    let content = turn["content"].as_array().cloned().unwrap_or_default();
    for b in content.iter().filter(|b| b["type"] == "text") {
        let chars: Vec<char> = b["text"].as_str().unwrap_or("").chars().collect();
        for part in chars.chunks(12) {
            on_text(&part.iter().collect::<String>());
        }
    }
    Ok(Final {
        content,
        stop_reason: turn["stop_reason"]
            .as_str()
            .unwrap_or("end_turn")
            .to_string(),
        usage: Usage {
            input: 1200,
            output: 150,
            cache_read: 9000,
            cache_write: 0,
        },
    })
}

#[tauri::command]
pub async fn selftest_fake_claude(turns: Vec<Value>) -> bool {
    lock(fake_state()).0.extend(turns);
    true
}

#[tauri::command]
pub async fn selftest_fake_claude_requests() -> Vec<Value> {
    std::mem::take(&mut lock(fake_state()).1)
}

// ---------- one request ----------

#[derive(Default)]
struct Convo {
    messages: Vec<Value>,
    running: bool,
}

fn convo() -> &'static Mutex<Convo> {
    static C: OnceLock<Mutex<Convo>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(Convo::default()))
}

fn stop_flag() -> &'static AtomicBool {
    static F: AtomicBool = AtomicBool::new(false);
    &F
}

fn to_api_content(content: &Value) -> Value {
    Value::Array(
        content
            .as_array()
            .map(|a| {
                a.iter()
                    .map(|c| {
                        if c["type"] == "image" {
                            json!({ "type": "image", "source": { "type": "base64", "media_type": c["mediaType"].as_str().unwrap_or("image/jpeg"), "data": c["data"] } })
                        } else {
                            json!({ "type": "text", "text": c["text"] })
                        }
                    })
                    .collect()
            })
            .unwrap_or_default(),
    )
}

fn done_text(out: &Value) -> String {
    let t = out["content"][0]["text"].as_str().unwrap_or("");
    match serde_json::from_str::<Value>(t) {
        Ok(v) => v["done"].as_str().unwrap_or("").to_string(),
        Err(_) => t.to_string(),
    }
}

fn cost(u: &Usage) -> f64 {
    (u.input as f64 * PRICE[0]
        + u.output as f64 * PRICE[1]
        + u.cache_read as f64 * PRICE[2]
        + u.cache_write as f64 * PRICE[3])
        / 1e6
}

fn emit<R: Runtime>(app: &AppHandle<R>, ev: Value) {
    let _ = app.emit("assistant:panelEvent", ev);
}

#[tauri::command]
pub async fn assistant_panel_send<R: Runtime>(app: AppHandle<R>, request: Value) -> Value {
    tauri::async_runtime::spawn_blocking(move || run(&app, &request))
        .await
        .unwrap_or_else(
            |_| json!({ "ok": false, "message": "The Assistant stopped unexpectedly." }),
        )
}

#[tauri::command]
pub async fn assistant_panel_stop() -> bool {
    stop_flag().store(true, Ordering::SeqCst);
    true
}

#[tauri::command]
pub async fn assistant_panel_reset() -> bool {
    stop_flag().store(true, Ordering::SeqCst);
    lock(convo()).messages.clear();
    true
}

fn run<R: Runtime>(app: &AppHandle<R>, request: &Value) -> Value {
    let text = request["text"].as_str().unwrap_or("").to_string();
    let effort = request["effort"].as_str().unwrap_or("medium").to_string();
    // A model on this computer (Ollama) instead of Claude: no key, no pictures (a small model can't see them).
    let local_model = (request["service"] == "local")
        .then(|| request["model"].as_str().unwrap_or("").to_string());
    let frames = request["frames"].as_bool().unwrap_or(true) && local_model.is_none();
    if local_model.as_deref() == Some("") {
        return json!({ "ok": false, "message": "Choose a model on this computer first." });
    }
    // ChatGPT, Gemini, Kimi or Other: a chat-completions service with its own key (see providers.rs).
    let service = request["service"].as_str().unwrap_or("claude").to_string();
    let compat = crate::providers::is_compat(&service).then(|| {
        (
            crate::providers::address_of(&service, request["address"].as_str().unwrap_or("")),
            request["model"].as_str().unwrap_or("").to_string(),
        )
    });
    let key = if local_model.is_some() {
        String::new()
    } else {
        let Some(key) = read_key(&service) else {
            return json!({ "ok": false, "message": "Add your API key first." });
        };
        key
    };
    {
        let mut c = lock(convo());
        if c.running {
            return json!({ "ok": false, "message": "Claude is still working on the last request." });
        }
        c.running = true;
    }
    let cat = ask_page(app, "catalog", None, None, json!({}));
    let Some(tools_in) = cat["tools"].as_array() else {
        lock(convo()).running = false;
        return json!({ "ok": false, "message": "Current is still starting. Try again in a moment." });
    };
    let tools: Vec<Value> = tools_in
        .iter()
        .filter(|t| frames || !FRAME_TOOLS.contains(&t["name"].as_str().unwrap_or("")))
        .map(|t| json!({ "name": t["name"], "description": t["description"], "input_schema": t["inputSchema"], "eager_input_streaming": true }))
        .collect();
    let mut system_blocks = vec![
        json!({ "type": "text", "text": cat["instructions"] }),
        json!({ "type": "text", "text": PANEL_NOTE }),
    ];
    if local_model.is_some() {
        system_blocks.push(json!({ "type": "text", "text": crate::local_models::LOCAL_NOTE }));
    }
    let system = Value::Array(system_blocks);
    stop_flag().store(false, Ordering::SeqCst);
    lock(convo())
        .messages
        .push(json!({ "role": "user", "content": text }));

    let mut usage = Usage::default();
    let (mut calls, mut retries) = (0u32, 0u32);
    let mut reason = "done".to_string();
    let mut message = String::new();
    'outer: loop {
        emit(app, json!({ "type": "turn" }));
        let params = json!({
            "model": MODEL, "max_tokens": 64000, "system": system, "tools": tools,
            "messages": lock(convo()).messages.clone(),
            "thinking": { "type": "adaptive" }, "output_config": { "effort": effort },
            "cache_control": { "type": "ephemeral" }, "betas": [FALLBACK_BETA], "fallbacks": "default",
        });
        let mut on_text = |d: &str| emit(app, json!({ "type": "text", "delta": d }));
        let res = if let Some((address, model)) = &compat {
            crate::providers::turn(
                &service,
                address,
                &key,
                model,
                &system,
                &json!(tools),
                &lock(convo()).messages.clone(),
                frames,
                stop_flag(),
                &mut on_text,
            )
        } else if let Some(model) = &local_model {
            crate::local_models::turn(
                model,
                &system,
                &json!(tools),
                &lock(convo()).messages.clone(),
                stop_flag(),
                &mut on_text,
            )
        } else if is_fake() {
            fake_message(&params, stop_flag(), &mut on_text)
        } else {
            stream_message(&key, &params, stop_flag(), &mut on_text)
        };
        let msg = match res {
            Ok(m) => {
                retries = 0;
                m
            }
            Err(e) if e.status == 1 => {
                reason = "stopped".into();
                break;
            }
            // only a tool input that could not be parsed at all is worth asking again
            Err(e) if e.status == 2 && retries < 2 => {
                retries += 1;
                continue;
            }
            Err(e) => {
                reason = "error".into();
                message = explain(e.status, &e.message);
                break;
            }
        };
        usage.input += msg.usage.input;
        usage.output += msg.usage.output;
        usage.cache_read += msg.usage.cache_read;
        usage.cache_write += msg.usage.cache_write;
        if msg.stop_reason == "refusal" {
            reason = "refusal".into();
            message = "Claude declined this request.".into();
            break;
        }
        if msg.stop_reason == "pause_turn" {
            lock(convo())
                .messages
                .push(json!({ "role": "assistant", "content": msg.content }));
            continue;
        }
        let uses: Vec<Value> = msg
            .content
            .iter()
            .filter(|b| b["type"] == "tool_use")
            .cloned()
            .collect();
        if msg.stop_reason == "max_tokens" && !uses.is_empty() {
            reason = "error".into();
            message = "Claude’s answer was cut off. Try asking for less at once.".into();
            break;
        }
        lock(convo())
            .messages
            .push(json!({ "role": "assistant", "content": msg.content }));
        if uses.is_empty() {
            break;
        }
        let mut results: Vec<Value> = Vec::new();
        for tu in &uses {
            let id = tu["id"].clone();
            if stop_flag().load(Ordering::SeqCst) {
                results.push(json!({ "type": "tool_result", "tool_use_id": id, "is_error": true, "content": "Stopped by the person." }));
                continue;
            }
            calls += 1;
            if calls > STEP_LIMIT {
                results.push(json!({ "type": "tool_result", "tool_use_id": id, "is_error": true, "content": "The step limit for one request is reached. Stop here and summarise what you did; the person can ask you to carry on." }));
                continue;
            }
            emit(
                app,
                json!({ "type": "tool", "id": id, "name": tu["name"], "input": tu["input"] }),
            );
            let out = ask_page(
                app,
                "call",
                tu["name"].as_str(),
                Some(&tu["input"]),
                json!({ "panel": true }),
            );
            let ok = out["ok"].as_bool().unwrap_or(false);
            emit(
                app,
                json!({ "type": "toolDone", "id": id, "name": tu["name"], "ok": ok, "text": done_text(&out) }),
            );
            let mut r = json!({ "type": "tool_result", "tool_use_id": id, "content": to_api_content(&out["content"]) });
            if !ok {
                r["is_error"] = json!(true);
            }
            results.push(r);
        }
        lock(convo())
            .messages
            .push(json!({ "role": "user", "content": results }));
        if stop_flag().load(Ordering::SeqCst) {
            reason = "stopped".into();
            break 'outer;
        }
        if calls > STEP_LIMIT + 10 {
            reason = "limit".into();
            message = "Claude reached the step limit for one request. Ask it to carry on if there is more to do.".into();
            break;
        }
    }
    lock(convo()).running = false;
    let summary = json!({
        "ok": reason == "done", "reason": reason, "message": message,
        "usage": { "input": usage.input, "output": usage.output, "cacheRead": usage.cache_read, "cacheWrite": usage.cache_write },
        "cost": if local_model.is_some() || compat.is_some() { 0.0 } else { cost(&usage) }, "steps": calls, "local": local_model.is_some(),
        "provider": crate::providers::preset(&service).map_or("", |p| p.company),
    });
    let mut ev = summary.clone();
    ev["type"] = json!("end");
    emit(app, ev);
    summary
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn streams_text_thinking_and_tool_input() {
        use std::io::{Read, Write};
        let sse = [
            r#"{"type":"message_start","message":{"usage":{"input_tokens":10,"cache_read_input_tokens":5,"output_tokens":1}}}"#,
            r#"{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}"#,
            r#"{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"hm"}}"#,
            r#"{"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"sig"}}"#,
            r#"{"type":"content_block_stop","index":0}"#,
            r#"{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}"#,
            r#"{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Adding "}}"#,
            r#"{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"it."}}"#,
            r#"{"type":"content_block_stop","index":1}"#,
            r#"{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"t1","name":"add_media","input":{}}}"#,
            r#"{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\"media_id\": 5,"}}"#,
            r#"{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":" \"out\": 4}"}}"#,
            r#"{"type":"content_block_stop","index":2}"#,
            r#"{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":42}}"#,
        ]
        .iter()
        .map(|d| format!("event: x\ndata: {d}\n\n"))
        .collect::<String>();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let seen = std::sync::Arc::new(Mutex::new(String::new()));
        let seen2 = seen.clone();
        std::thread::spawn(move || {
            let (mut c, _) = listener.accept().unwrap();
            // Headers and body can arrive separately. Closing with unread
            // request bytes can reset the connection on Windows.
            let mut reader = std::io::BufReader::new(&c);
            let mut headers = String::new();
            while !headers.ends_with("\r\n\r\n") {
                assert!(reader.read_line(&mut headers).unwrap() > 0);
            }
            let headers = headers.to_ascii_lowercase();
            let length: usize = headers
                .lines()
                .find_map(|line| line.strip_prefix("content-length:"))
                .unwrap()
                .trim()
                .parse()
                .unwrap();
            let mut body = vec![0; length];
            reader.read_exact(&mut body).unwrap();
            assert_eq!(
                serde_json::from_slice::<Value>(&body).unwrap()["stream"],
                true
            );
            *seen2.lock().unwrap() = headers;
            let head = format!(
                "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                sse.len()
            );
            c.write_all(head.as_bytes()).unwrap();
            c.write_all(sse.as_bytes()).unwrap();
        });
        // SAFETY: only this test uses the variable, and it sets it before any request.
        unsafe { std::env::set_var("CURRENT_API_BASE", format!("http://127.0.0.1:{port}")) };
        let params = json!({ "model": MODEL, "betas": [FALLBACK_BETA], "messages": [] });
        let mut text = String::new();
        let f = stream_message("sk-ant-test", &params, &AtomicBool::new(false), &mut |d| {
            text.push_str(d)
        })
        .unwrap_or_else(|e| panic!("Streaming failed ({}): {}", e.status, e.message));
        assert_eq!(text, "Adding it.");
        assert_eq!(f.stop_reason, "tool_use");
        assert_eq!(f.content.len(), 3);
        assert_eq!(f.content[0]["signature"], "sig");
        assert_eq!(f.content[2]["input"], json!({ "media_id": 5, "out": 4 }));
        assert_eq!(
            (f.usage.input, f.usage.cache_read, f.usage.output),
            (10, 5, 42)
        );
        let head = seen.lock().unwrap().clone();
        assert!(
            head.contains("x-api-key: sk-ant-test")
                && head.contains("anthropic-beta: server-side-fallback-2026-07-01"),
            "{head}"
        );
        assert!(head.contains("post /v1/messages?beta=true"), "{head}");
    }

    #[test]
    fn key_shapes() {
        assert!(looks_like_key("sk-ant-api03-abcdefghijklmnopqrstuvwx"));
        assert!(!looks_like_key("sk-ant-short"));
        assert!(!looks_like_key("hello"));
    }

    #[test]
    fn plain_errors() {
        assert!(explain(401, "").contains("didn’t accept"));
        assert!(explain(400, "Your credit balance is too low").contains("out of credit"));
        assert!(explain(529, "").contains("busy"));
        assert!(explain(0, "").contains("internet"));
    }

    #[test]
    fn price() {
        let u = Usage {
            input: 1200,
            output: 150,
            cache_read: 9000,
            cache_write: 0,
        };
        assert!((cost(&u) - 0.0096).abs() < 1e-9, "{}", cost(&u));
        assert_eq!(
            done_text(&json!({ "content": [{ "text": "{\"done\":\"Added x\"}" }] })),
            "Added x"
        );
    }
}
