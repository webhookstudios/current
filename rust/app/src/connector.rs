//! Stage 6: the connector for Claude's apps (mcp/bridge.js and the socket in main.js).
//!
//! Two halves, as in Current:
//! - inside the app, a socket server (a Unix socket only this user can open) that passes each request
//!   to the editor page, on while Tools › Assistant › "Let Claude edit in Current" is on;
//! - the MCP stdio bridge, which Claude's apps start as a child process. Here it is this same
//!   executable run with `--mcp-bridge` (no Node needed). The Node `mcp/bridge.js` still goes into
//!   the `.mcpb` for Claude's desktop app, which runs it with its own Node.
//!
//! The bridge answers exactly as bridge.js does (ADR-011), written by hand rather than with rmcp
//! (ADR-015): the messages, protocol versions and error texts are the ones Claude's apps already know.

use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde_json::{Map, Value, json};
use tauri::{AppHandle, Runtime, WebviewWindow, Wry};
use tauri_plugin_dialog::DialogExt;

use crate::assistant::{ask_page, assist_dir};
use crate::paths;

type Res<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

const VERSION: &str = "1.0.0";
const PROTOCOLS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]; // newest first
const NOT_OPEN: &str = "Current is not open, or \"Let Claude edit in Current\" is switched off (in Current: Tools › Assistant). Ask the person to open Current with their project and switch it on, then try again.";
const SAVED_CATALOG: &str = include_str!("../../../mcp/catalog.json");
const BRIDGE_JS: &str = include_str!("../../../mcp/bridge.js");
const ICON: &[u8] = include_bytes!("../../../data/io.github.webhookstudios.Current.png");

pub fn socket_path() -> PathBuf {
    match std::env::var_os("CURRENT_ASSISTANT_SOCKET") {
        Some(s) => std::path::absolute(PathBuf::from(s)).unwrap_or_default(),
        None => paths::user_dir().join("assistant.sock"),
    }
}

fn settings_file() -> PathBuf {
    if std::env::var_os("CURRENT_ASSISTANT_SOCKET").is_some() {
        assist_dir().join("assistant-settings.json")
    } else {
        paths::user_dir().join("assistant.json")
    }
}

fn settings() -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("connector".into(), json!(false));
    if let Some(Value::Object(o)) = std::fs::read(settings_file())
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
    {
        m.extend(o);
    }
    m
}

// ---------- the bridge (Claude's apps start it: `current --mcp-bridge`) ----------

#[cfg(windows)]
mod pipe;
#[cfg(windows)]
type Connection = std::fs::File;
#[cfg(unix)]
type Connection = std::os::unix::net::UnixStream;

fn ask(
    message: Value,
    timeout: Duration,
    beat: Option<(Duration, &dyn Fn())>,
) -> Result<Value, String> {
    #[cfg(windows)]
    let mut sock = pipe::client().map_err(|_| NOT_OPEN.to_string())?;
    #[cfg(unix)]
    let mut sock = Connection::connect(socket_path()).map_err(|_| NOT_OPEN.to_string())?;
    let mut msg = json!({ "id": 1 });
    if let (Some(m), Some(o)) = (msg.as_object_mut(), message.as_object()) {
        m.extend(o.clone());
    }
    sock.write_all(format!("{msg}\n").as_bytes())
        .map_err(|_| NOT_OPEN.to_string())?;
    let tick = beat.map_or(Duration::from_millis(250), |b| {
        b.0.min(Duration::from_millis(250))
    });
    #[cfg(unix)]
    sock.set_read_timeout(Some(tick)).map_err(err)?;
    let (start, mut last_beat) = (Instant::now(), Instant::now());
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 65536];
    loop {
        #[cfg(windows)]
        let read = match pipe::ready(&sock, tick) {
            Ok(true) => sock.read(&mut chunk),
            Ok(false) => Err(std::io::ErrorKind::WouldBlock.into()),
            Err(e) => Err(e),
        };
        #[cfg(unix)]
        let read = sock.read(&mut chunk);
        match read {
            Ok(0) => return Err(NOT_OPEN.into()),
            Ok(n) => {
                buf.extend_from_slice(&chunk[..n]);
                if let Some(i) = buf.iter().position(|&b| b == b'\n') {
                    let v: Value = serde_json::from_slice(&buf[..i]).map_err(err)?;
                    return Ok(v["result"].clone());
                }
            }
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) => {}
            Err(_) => return Err(NOT_OPEN.into()),
        }
        if start.elapsed() > timeout {
            return Err("Current took too long to answer.".into());
        }
        if let Some((every, f)) = &beat
            && last_beat.elapsed() >= *every
        {
            last_beat = Instant::now();
            f();
        }
    }
}

fn catalog() -> Value {
    match ask(json!({ "method": "catalog" }), Duration::from_secs(2), None) {
        Ok(v) if v.is_object() => v,
        _ => serde_json::from_str(SAVED_CATALOG).unwrap_or_else(|_| json!({})),
    }
}

fn stdout_lock() -> &'static Mutex<()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(()))
}

fn send(v: &Value) {
    let _g = lock(stdout_lock());
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{v}");
    let _ = out.flush();
}

fn rpc_result(id: &Value, value: Value) {
    send(&json!({ "jsonrpc": "2.0", "id": id, "result": value }));
}

fn rpc_error(id: &Value, code: i64, message: &str) {
    send(&json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }));
}

/// Current's tool results ({ ok, content: [text | image{data, mediaType}] }) in MCP's shape.
fn to_mcp(out: &Value) -> Value {
    let content: Vec<Value> = out["content"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|c| {
                    if c["type"] == "image" {
                        json!({ "type": "image", "data": c["data"], "mimeType": c["mediaType"].as_str().unwrap_or("image/jpeg") })
                    } else {
                        json!({ "type": "text", "text": c["text"] })
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    let content = if content.is_empty() {
        vec![json!({ "type": "text", "text": "Done." })]
    } else {
        content
    };
    json!({ "content": content, "isError": !out["ok"].as_bool().unwrap_or(false) })
}

/// `{{key}}` or `{{key|default}}` in a prompt template.
fn fill_prompt(template: &str, args: &Value) -> String {
    let mut out = String::new();
    let mut rest = template;
    while let Some(i) = rest.find("{{") {
        out.push_str(&rest[..i]);
        let tail = &rest[i + 2..];
        let Some(j) = tail.find("}}") else {
            out.push_str(&rest[i..]);
            return out;
        };
        let (key, dflt) = tail[..j]
            .split_once('|')
            .map_or((&tail[..j], ""), |(k, d)| (k, d));
        let given = args[key].as_str().map_or_else(
            || {
                args[key]
                    .as_f64()
                    .map(|n| n.to_string())
                    .unwrap_or_default()
            },
            str::to_string,
        );
        out.push_str(if given.trim().is_empty() {
            dflt
        } else {
            given.trim()
        });
        rest = &tail[j + 2..];
    }
    out.push_str(rest);
    out
}

fn handle(msg: &Value) {
    let id = &msg["id"];
    if id.is_null() {
        return; // a notification: nothing to answer
    }
    let method = msg["method"].as_str().unwrap_or("");
    let params = &msg["params"];
    match method {
        "initialize" => {
            let want = params["protocolVersion"].as_str().unwrap_or("");
            let cat = catalog();
            rpc_result(
                id,
                json!({
                    "protocolVersion": if PROTOCOLS.contains(&want) { want } else { PROTOCOLS[0] },
                    "capabilities": { "tools": { "listChanged": false }, "prompts": { "listChanged": false } },
                    "serverInfo": { "name": "current", "title": "Current", "version": VERSION },
                    "instructions": cat["instructions"],
                }),
            );
        }
        "ping" => rpc_result(id, json!({})),
        "tools/list" => rpc_result(id, json!({ "tools": catalog()["tools"] })),
        "prompts/list" => {
            let prompts: Vec<Value> = catalog()["prompts"]
                .as_array()
                .map(|a| a.iter().map(|p| json!({ "name": p["name"], "title": p["title"], "description": p["description"], "arguments": p["arguments"] })).collect())
                .unwrap_or_default();
            rpc_result(id, json!({ "prompts": prompts }));
        }
        "prompts/get" => {
            let cat = catalog();
            let name = params["name"].as_str().unwrap_or("");
            let Some(p) = cat["prompts"]
                .as_array()
                .and_then(|a| a.iter().find(|p| p["name"] == name))
            else {
                return rpc_error(id, -32602, &format!("There is no prompt called {name}."));
            };
            let missing: Vec<&str> = p["arguments"]
                .as_array()
                .map(|a| {
                    a.iter()
                        .filter(|x| {
                            x["required"].as_bool().unwrap_or(false)
                                && params["arguments"][x["name"].as_str().unwrap_or("")]
                                    .as_str()
                                    .unwrap_or("")
                                    .trim()
                                    .is_empty()
                        })
                        .filter_map(|x| x["name"].as_str())
                        .collect()
                })
                .unwrap_or_default();
            if !missing.is_empty() {
                return rpc_error(id, -32602, &format!("Missing: {}.", missing.join(", ")));
            }
            let text = fill_prompt(p["template"].as_str().unwrap_or(""), &params["arguments"]);
            rpc_result(
                id,
                json!({ "description": p["description"], "messages": [{ "role": "user", "content": { "type": "text", "text": text } }] }),
            );
        }
        "tools/call" => {
            let token = params["_meta"]["progressToken"].clone();
            let n = AtomicU64::new(0);
            let note = || {
                send(
                    &json!({ "jsonrpc": "2.0", "method": "notifications/progress", "params": { "progressToken": token, "progress": n.fetch_add(1, Ordering::SeqCst) + 1, "message": "Current is working…" } }),
                );
            };
            let beat_ms = std::env::var("CURRENT_BRIDGE_BEAT_MS")
                .ok()
                .and_then(|s| s.parse().ok())
                .filter(|&n: &u64| n > 0)
                .unwrap_or(5000);
            let beat: Option<(Duration, &dyn Fn())> = if token.is_null() {
                None
            } else {
                Some((Duration::from_millis(beat_ms), &note))
            };
            let input = if params["arguments"].is_null() {
                json!({})
            } else {
                params["arguments"].clone()
            };
            match ask(
                json!({ "method": "call", "name": params["name"], "input": input }),
                Duration::from_secs(15 * 60),
                beat,
            ) {
                Ok(out) => rpc_result(id, to_mcp(&out)),
                Err(e) => rpc_result(
                    id,
                    json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
                ),
            }
        }
        _ => rpc_error(id, -32601, &format!("Unknown method {method}.")),
    }
}

/// `current --mcp-bridge`: an MCP server on stdin/stdout, one thread per request.
pub fn run_bridge() {
    let stdin = std::io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let line = line.trim().to_string();
        if line.is_empty() {
            continue;
        }
        match serde_json::from_str::<Value>(&line) {
            Ok(msg) => {
                std::thread::spawn(move || handle(&msg));
            }
            Err(_) => send(
                &json!({ "jsonrpc": "2.0", "id": null, "error": { "code": -32700, "message": "Parse error" } }),
            ),
        }
    }
    // stdin closed: let answers still being written finish, then leave
    std::thread::sleep(Duration::from_millis(200));
}

// ---------- the socket inside the app ----------

static APP: OnceLock<AppHandle<Wry>> = OnceLock::new();
static RUNNING: AtomicBool = AtomicBool::new(false);
static GENERATION: AtomicU64 = AtomicU64::new(0);
static LAST_USED: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    chrono::Local::now().timestamp_millis() as u64
}

#[cfg(unix)]
fn start_connector() {
    use std::os::unix::fs::PermissionsExt;
    use std::os::unix::net::UnixListener;
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let Some(app) = APP.get().cloned() else {
        RUNNING.store(false, Ordering::SeqCst);
        return;
    };
    let sock = socket_path();
    if let Some(dir) = sock.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::remove_file(&sock);
    let listener = match UnixListener::bind(&sock) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("[assistant] {e}");
            RUNNING.store(false, Ordering::SeqCst);
            return;
        }
    };
    let _ = std::fs::set_permissions(&sock, std::fs::Permissions::from_mode(0o600));
    let _ = listener.set_nonblocking(true);
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::spawn(move || {
        while RUNNING.load(Ordering::SeqCst) && GENERATION.load(Ordering::SeqCst) == generation {
            match listener.accept() {
                Ok((stream, _)) => {
                    let app = app.clone();
                    std::thread::spawn(move || serve(&app, stream, generation));
                }
                Err(_) => std::thread::sleep(Duration::from_millis(60)),
            }
        }
    });
}

fn serve(app: &AppHandle<Wry>, stream: Connection, generation: u64) {
    #[cfg(unix)]
    let _ = stream.set_nonblocking(false);
    let Ok(writer) = stream.try_clone() else {
        return;
    };
    let writer = std::sync::Arc::new(Mutex::new(writer));
    for line in BufReader::new(stream).lines() {
        let Ok(line) = line else { break };
        let Ok(msg) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let (app, writer) = (app.clone(), writer.clone());
        std::thread::spawn(move || {
            if !RUNNING.load(Ordering::SeqCst) || GENERATION.load(Ordering::SeqCst) != generation {
                return;
            }
            let method = msg["method"].as_str().unwrap_or("");
            if method == "call" {
                LAST_USED.store(now_ms(), Ordering::SeqCst);
            }
            let result = match method {
                "hello" => json!({ "app": "Current", "version": env!("CARGO_PKG_VERSION") }),
                "catalog" | "call" => ask_page(
                    &app,
                    method,
                    msg["name"].as_str(),
                    Some(&msg["input"]),
                    json!({}),
                ),
                m => {
                    json!({ "ok": false, "content": [{ "type": "text", "text": format!("Unknown request {m}.") }] })
                }
            };
            let _ = writeln!(
                lock(&writer),
                "{}",
                json!({ "id": msg["id"], "result": result })
            );
        });
    }
}

#[cfg(windows)]
fn start_connector() {
    let Some(app) = APP.get().cloned() else {
        return;
    };
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    let mut listener = match pipe::listen(true) {
        Ok(file) => file,
        Err(e) => {
            eprintln!("[assistant] {e}");
            RUNNING.store(false, Ordering::SeqCst);
            return;
        }
    };
    std::thread::spawn(move || {
        while RUNNING.load(Ordering::SeqCst) && GENERATION.load(Ordering::SeqCst) == generation {
            let connected = match pipe::accept(&listener) {
                Ok(false) => {
                    std::thread::sleep(Duration::from_millis(20));
                    continue;
                }
                Ok(true) => true,
                Err(_) => false,
            };
            // Open the next instance before handing this one to the worker.
            let next = match pipe::listen(false) {
                Ok(file) => file,
                Err(e) => {
                    eprintln!("[assistant] {e}");
                    if GENERATION.load(Ordering::SeqCst) == generation {
                        RUNNING.store(false, Ordering::SeqCst);
                    }
                    return;
                }
            };
            let stream = std::mem::replace(&mut listener, next);
            if connected {
                let app = app.clone();
                std::thread::spawn(move || serve(&app, stream, generation));
            }
        }
    });
}

fn stop_connector() {
    if RUNNING.swap(false, Ordering::SeqCst) {
        GENERATION.fetch_add(1, Ordering::SeqCst);
        #[cfg(unix)]
        let _ = std::fs::remove_file(socket_path());
    }
}

/// Called once the window exists: remember the app and switch the socket on if the setting says so.
pub fn init(app: &AppHandle<Wry>) {
    let _ = APP.set(app.clone());
    if settings()
        .get("connector")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        start_connector();
    }
}

pub fn shutdown() {
    stop_connector();
}

fn shell_quote(s: &str) -> String {
    if !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || "_@%+=:,./-".contains(c))
    {
        s.to_string()
    } else {
        format!("'{}'", s.replace('\'', "'\\''"))
    }
}

fn exe() -> String {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| "current".into())
}

#[tauri::command]
pub async fn assistant_get() -> Value {
    let mut s = settings();
    let exe = exe();
    s.insert("running".into(), json!(RUNNING.load(Ordering::SeqCst)));
    let last = LAST_USED.load(Ordering::SeqCst);
    s.insert(
        "lastUsed".into(),
        if last == 0 { Value::Null } else { json!(last) },
    );
    s.insert(
        "claudeCode".into(),
        json!(format!(
            "claude mcp add current --scope user -- {} --mcp-bridge",
            shell_quote(&exe)
        )),
    );
    s.insert("mcpConfig".into(), json!(serde_json::to_string_pretty(&json!({ "mcpServers": { "current": { "command": exe, "args": ["--mcp-bridge"], "env": {} } } })).unwrap_or_default()));
    Value::Object(s)
}

#[tauri::command]
pub async fn assistant_set(change: Value) -> Res<Value> {
    let mut s = settings();
    if let Some(o) = change.as_object() {
        s.extend(o.clone());
    }
    let file = settings_file();
    if let Some(d) = file.parent() {
        let _ = std::fs::create_dir_all(d);
    }
    std::fs::write(&file, serde_json::to_vec(&s).map_err(err)?).map_err(err)?;
    if s.get("connector").and_then(Value::as_bool).unwrap_or(false) {
        start_connector();
    } else {
        stop_connector();
    }
    Ok(Value::Object(s))
}

// ---------- the bundle for Claude's desktop app ----------

fn crc32(data: &[u8]) -> u32 {
    let mut c = 0xffff_ffffu32;
    for &b in data {
        c ^= u32::from(b);
        for _ in 0..8 {
            c = if c & 1 == 1 {
                0xedb8_8320 ^ (c >> 1)
            } else {
                c >> 1
            };
        }
    }
    !c
}

/// A zip with every file stored (not compressed).
fn zip_stored(files: &[(&str, Vec<u8>)]) -> Vec<u8> {
    let (mut out, mut central) = (Vec::new(), Vec::new());
    for (name, data) in files {
        let crc = crc32(data);
        let offset = out.len() as u32;
        let (nl, dl) = (name.len() as u16, data.len() as u32);
        out.extend([0x50, 0x4b, 0x03, 0x04]);
        out.extend(20u16.to_le_bytes());
        out.extend(0x0800u16.to_le_bytes());
        out.extend(0u16.to_le_bytes());
        out.extend(0u16.to_le_bytes());
        out.extend(0x21u16.to_le_bytes());
        out.extend(crc.to_le_bytes());
        out.extend(dl.to_le_bytes());
        out.extend(dl.to_le_bytes());
        out.extend(nl.to_le_bytes());
        out.extend(0u16.to_le_bytes());
        out.extend(name.as_bytes());
        out.extend(data);
        central.extend([0x50, 0x4b, 0x01, 0x02]);
        central.extend(0x0314u16.to_le_bytes());
        central.extend(20u16.to_le_bytes());
        central.extend(0x0800u16.to_le_bytes());
        central.extend(0u16.to_le_bytes());
        central.extend(0u16.to_le_bytes());
        central.extend(0x21u16.to_le_bytes());
        central.extend(crc.to_le_bytes());
        central.extend(dl.to_le_bytes());
        central.extend(dl.to_le_bytes());
        central.extend(nl.to_le_bytes());
        central.extend([0u8; 8]); // extra, comment, disk, internal attributes
        central.extend(((0o100644u32) << 16).to_le_bytes());
        central.extend(offset.to_le_bytes());
        central.extend(name.as_bytes());
    }
    let (cd_len, cd_at) = (central.len() as u32, out.len() as u32);
    out.extend(central);
    out.extend([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0]);
    out.extend((files.len() as u16).to_le_bytes());
    out.extend((files.len() as u16).to_le_bytes());
    out.extend(cd_len.to_le_bytes());
    out.extend(cd_at.to_le_bytes());
    out.extend(0u16.to_le_bytes());
    out
}

fn manifest(catalog: &Value) -> Value {
    let tools: Vec<Value> = catalog["tools"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|t| json!({ "name": t["name"], "description": t["description"] }))
                .collect()
        })
        .unwrap_or_default();
    let prompts: Vec<Value> = catalog["prompts"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|p| {
                    let args: Vec<Value> = p["arguments"].as_array().map(|x| x.iter().map(|y| y["name"].clone()).collect()).unwrap_or_default();
                    json!({ "name": p["name"], "description": p["description"], "arguments": args, "text": bundle_template(p["template"].as_str().unwrap_or("")) })
                })
                .collect()
        })
        .unwrap_or_default();
    json!({
        "manifest_version": "0.3",
        "name": "current",
        "display_name": "Current",
        "version": env!("CARGO_PKG_VERSION"),
        "description": "Lets Claude edit the project open in Current: build a first cut from your media, trim, add titles, music and captions.",
        "long_description": "Works while Current is open and **Let Claude edit in Current** is on (Tools › Assistant). Claude sees the project outline (clip and file names, times, texts and captions), transcripts of what is said, and the still frames it asks to see; these go to Anthropic under your Claude plan’s terms and its privacy policy, and webhookstudios never sees them. Your video and sound files stay on your computer. Everything Claude changes can be undone in Current. Claude is a trademark of Anthropic, PBC; Current is an independent app, not made or endorsed by Anthropic.",
        "author": { "name": "webhookstudios", "url": "https://github.com/webhookstudios" },
        "homepage": "https://github.com/webhookstudios/current",
        "repository": { "type": "git", "url": "https://github.com/webhookstudios/current.git" },
        "license": "GPL-2.0-or-later",
        "icon": "icon.png",
        "server": { "type": "node", "entry_point": "server/bridge.js", "mcp_config": { "command": "node", "args": ["${__dirname}/server/bridge.js"], "env": {} } },
        "tools": tools,
        "prompts": prompts,
        "compatibility": { "platforms": ["darwin", "win32", "linux"], "runtimes": { "node": ">=18.0.0" } },
    })
}

/// `{{key}}` or `{{key|default}}` becomes `${arguments.key}`.
fn bundle_template(t: &str) -> String {
    let mut out = String::new();
    let mut rest = t;
    while let Some(i) = rest.find("{{") {
        out.push_str(&rest[..i]);
        let tail = &rest[i + 2..];
        let Some(j) = tail.find("}}") else {
            out.push_str(&rest[i..]);
            return out;
        };
        let key = tail[..j].split('|').next().unwrap_or("");
        out.push_str(&format!("${{arguments.{key}}}"));
        rest = &tail[j + 2..];
    }
    out.push_str(rest);
    out
}

#[tauri::command]
pub async fn assistant_save_bundle<R: Runtime>(
    window: WebviewWindow<R>,
    catalog: Value,
) -> Res<Option<String>> {
    let out = match std::env::var("CURRENT_BUNDLE_PATH") {
        Ok(p) if !p.is_empty() => std::path::absolute(&p).unwrap_or_else(|_| p.into()),
        _ => {
            let Some(picked) = window
                .dialog()
                .file()
                .set_parent(&window)
                .set_title("Save the connector for Claude’s desktop app")
                .set_file_name("Current.mcpb")
                .add_filter("Claude desktop extension", &["mcpb"])
                .blocking_save_file()
                .and_then(|p| p.into_path().ok())
            else {
                return Ok(None);
            };
            if picked.extension().is_some_and(|e| e == "mcpb") {
                picked
            } else {
                PathBuf::from(format!("{}.mcpb", picked.display()))
            }
        }
    };
    let files = [
        (
            "manifest.json",
            serde_json::to_vec_pretty(&manifest(&catalog)).map_err(err)?,
        ),
        ("server/bridge.js", BRIDGE_JS.as_bytes().to_vec()),
        (
            "server/catalog.json",
            serde_json::to_vec(&catalog).map_err(err)?,
        ),
        ("icon.png", ICON.to_vec()),
    ];
    std::fs::write(&out, zip_stored(&files)).map_err(err)?;
    Ok(Some(out.to_string_lossy().into_owned()))
}

// ---------- tests: start the bridge as Claude's apps do ----------

#[tauri::command]
pub async fn selftest_bridge(messages: Vec<Value>, env: Option<Map<String, Value>>) -> Res<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::process::{Command, Stdio};
        let mut cmd = Command::new(std::env::current_exe().map_err(err)?);
        cmd.arg("--mcp-bridge")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        for (k, v) in env.unwrap_or_default() {
            cmd.env(k, v.as_str().unwrap_or(""));
        }
        let mut child = cmd.spawn().map_err(err)?;
        let mut want: std::collections::HashSet<String> = messages
            .iter()
            .filter(|m| !m["id"].is_null())
            .map(|m| m["id"].to_string())
            .collect();
        let mut stdin = child.stdin.take().ok_or("no stdin")?;
        for m in &messages {
            writeln!(stdin, "{m}").map_err(err)?;
        }
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let stderr = child.stderr.take().ok_or("no stderr")?;
        let errs = std::thread::spawn(move || {
            let mut s = String::new();
            let _ = BufReader::new(stderr).read_to_string(&mut s);
            s
        });
        let (tx, rx) = std::sync::mpsc::channel::<Value>();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if let Ok(v) = serde_json::from_str::<Value>(&line) {
                    let _ = tx.send(v);
                }
            }
        });
        let (mut answers, mut notes) = (Vec::new(), Vec::new());
        let limit = Instant::now() + Duration::from_secs(120);
        while !want.is_empty() && Instant::now() < limit {
            match rx.recv_timeout(Duration::from_millis(200)) {
                Ok(v) => {
                    if v["id"].is_null() {
                        notes.push(v);
                    } else {
                        want.remove(&v["id"].to_string());
                        answers.push(v);
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                Err(_) => {}
            }
        }
        drop(stdin);
        let _ = child.kill();
        let _ = child.wait();
        let stderr = errs.join().unwrap_or_default();
        Ok(json!({ "answers": answers, "notes": notes, "stderr": stderr }))
    })
    .await
    .map_err(err)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompts_fill_and_bundle() {
        let t = "What it is: {{about}}. Target length: {{length|what the footage supports}}.";
        assert_eq!(
            fill_prompt(t, &json!({ "about": "a weekend in Porto" })),
            "What it is: a weekend in Porto. Target length: what the footage supports."
        );
        assert_eq!(
            fill_prompt(t, &json!({ "about": " x ", "length": "30 s" })),
            "What it is: x. Target length: 30 s."
        );
        assert_eq!(
            bundle_template(t),
            "What it is: ${arguments.about}. Target length: ${arguments.length}."
        );
    }

    #[test]
    fn mcp_shapes() {
        let ok = to_mcp(
            &json!({ "ok": true, "content": [{ "type": "text", "text": "hi" }, { "type": "image", "data": "AA", "mediaType": "image/png" }] }),
        );
        assert_eq!(ok["isError"], false);
        assert_eq!(
            ok["content"][1],
            json!({ "type": "image", "data": "AA", "mimeType": "image/png" })
        );
        let empty = to_mcp(&json!({ "ok": false, "content": [] }));
        assert_eq!(
            empty,
            json!({ "content": [{ "type": "text", "text": "Done." }], "isError": true })
        );
    }

    #[test]
    fn zip_is_readable() {
        let z = zip_stored(&[
            ("a.txt", b"hello".to_vec()),
            ("server/b.js", b"x".repeat(100)),
        ]);
        assert_eq!(&z[..4], b"PK\x03\x04");
        assert_eq!(crc32(b"hello"), 0x3610_a686);
        let end = z.len() - 22;
        assert_eq!(&z[end..end + 4], b"PK\x05\x06");
        assert_eq!(u16::from_le_bytes([z[end + 10], z[end + 11]]), 2);
        // the central directory starts where the end record says, and its first entry names a.txt
        let at = u32::from_le_bytes([z[end + 16], z[end + 17], z[end + 18], z[end + 19]]) as usize;
        assert_eq!(&z[at..at + 4], b"PK\x01\x02");
        assert_eq!(&z[at + 46..at + 51], b"a.txt");
        assert_eq!(at + 46 + 5 + 46 + 11, end);
    }
}
