//! Local models: AI models that run on this computer, for the Assistant's "Local model" service. They
//! run through Ollama, the free model runner (the same one Fleece uses), so a model downloaded once
//! serves every app. This module lists, downloads and removes models through Ollama's own interface
//! on this computer (`http://localhost:11434/api/…`), and runs one Assistant turn on a model.
//!
//! The model list, the offers and the loop-control notes are shared with Quill, Plot, Dais and Folio
//! (`sedge/local_models.rs` in those apps); the part that differs is the tools: Current's Assistant
//! calls its editing tools directly, so there is no propose-and-apply step here.

use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Runtime};

use crate::assistant::{ApiError, Final, Usage};

fn runner() -> String {
    std::env::var("CURRENT_OLLAMA").unwrap_or_else(|_| "http://localhost:11434".into())
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

/// A model offered in the download window. Only models that tested well with the Assistant are
/// offered (one for 8 GB computers), and only these are listed: others give a poor experience.
struct Offer {
    id: &'static str,
    name: &'static str,
    about: &'static str,
    size: &'static str,
    memory: u8,
}

const OFFERS: [Offer; 3] = [
    Offer {
        id: "qwen3.5:4b",
        name: "Qwen 3.5 · 4B",
        about: "Works on computers with 8 GB of memory. Fine for simple edits.",
        size: "3.3 GB",
        memory: 8,
    },
    Offer {
        id: "qwen3:8b",
        name: "Qwen 3 · 8B",
        about: "More reliable edits. The best choice for most computers with 16 GB of memory.",
        size: "5.2 GB",
        memory: 16,
    },
    Offer {
        id: "qwen3:14b",
        name: "Qwen 3 · 14B",
        about: "The best results of these, for computers with 32 GB of memory. Slower.",
        size: "9.3 GB",
        memory: 32,
    },
];

/// A model name as the runner lists it: `llama3.2` and `llama3.2:latest` are the same model.
fn full(id: &str) -> String {
    if id.contains(':') {
        id.to_string()
    } else {
        format!("{id}:latest")
    }
}

pub fn display_name(id: &str) -> String {
    let id = full(id.trim());
    OFFERS.iter().find(|o| o.id == id).map_or_else(
        || id.trim_end_matches(":latest").to_string(),
        |o| o.name.to_string(),
    )
}

fn agent(timeout: Option<u64>) -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(timeout.map(Duration::from_secs))
        .timeout_connect(Some(Duration::from_secs(3)))
        .http_status_as_error(false)
        .max_redirects(0)
        .user_agent("Current")
        .build()
        .into()
}

const UNREACHABLE: &str = "Local models need Ollama, the free app that runs them. Install it or start it, then choose Check again.";

fn read_json(mut r: ureq::http::Response<ureq::Body>, limit: u64) -> Result<Value, String> {
    let text = r
        .body_mut()
        .with_config()
        .limit(limit)
        .read_to_string()
        .map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

/// What a model can do, as the runner reports it: `tools`, `thinking`, `vision`… Empty when it can't be asked.
fn capabilities(id: &str) -> Vec<String> {
    let Ok(r) = agent(Some(10))
        .post(&format!("{}/api/show", runner()))
        .header("content-type", "application/json")
        .send(json!({ "model": id }).to_string())
    else {
        return Vec::new();
    };
    read_json(r, 16 << 20)
        .ok()
        .and_then(|v| {
            v["capabilities"].as_array().map(|a| {
                a.iter()
                    .filter_map(|c| c.as_str().map(str::to_string))
                    .collect()
            })
        })
        .unwrap_or_default()
}

/// The runner's models that are on the offer list and can call tools.
fn list() -> Result<Vec<Value>, String> {
    let r = agent(Some(10))
        .get(&format!("{}/api/tags", runner()))
        .call()
        .map_err(|_| UNREACHABLE.to_string())?;
    let v = read_json(r, 8 << 20).map_err(|_| UNREACHABLE.to_string())?;
    let mut models: Vec<Value> = v["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|m| {
            let id = m["name"].as_str()?.to_string();
            if !OFFERS.iter().any(|o| o.id == full(&id)) || !capabilities(&id).iter().any(|c| c == "tools") {
                return None;
            }
            Some(json!({ "id": id, "name": display_name(&id), "size": m["size"].as_u64().unwrap_or(0) }))
        })
        .collect();
    models.sort_by_key(|m| m["name"].as_str().unwrap_or("").to_lowercase());
    Ok(models)
}

#[derive(Default, Clone)]
struct Download {
    parts: HashMap<String, (u64, u64)>,
    status: String,
    ended: Option<Result<(), String>>,
}

impl Download {
    fn fraction(&self) -> Option<f64> {
        let (done, all) = self
            .parts
            .values()
            .fold((0u64, 0u64), |(d, a), (c, t)| (d + c, a + t));
        (all > 0).then(|| done as f64 / all as f64)
    }
    fn json(&self, id: &str) -> Value {
        json!({
            "id": id, "status": self.status, "fraction": self.fraction(),
            "ended": self.ended.as_ref().map(|r| r.is_ok()),
            "error": self.ended.as_ref().and_then(|r| r.as_ref().err().cloned()),
        })
    }
}

type Downloads = Mutex<HashMap<String, (Download, Arc<AtomicBool>)>>;

fn downloads() -> &'static Downloads {
    static D: OnceLock<Downloads> = OnceLock::new();
    D.get_or_init(|| Mutex::new(HashMap::new()))
}

fn offers_json() -> Value {
    Value::Array(OFFERS.iter().map(|o| json!({ "id": o.id, "name": o.name, "about": o.about, "size": o.size, "memory": o.memory })).collect())
}

#[tauri::command]
pub async fn local_status() -> Value {
    tauri::async_runtime::spawn_blocking(|| {
        let downloads: Vec<Value> = lock(downloads()).iter().map(|(id, (d, _))| d.json(id)).collect();
        match list() {
            Ok(models) => json!({ "ok": true, "models": models, "offers": offers_json(), "downloads": downloads }),
            Err(e) => json!({ "ok": false, "error": e, "models": [], "offers": offers_json(), "downloads": downloads }),
        }
    })
    .await
    .unwrap_or_else(|_| json!({ "ok": false, "error": UNREACHABLE, "models": [], "offers": offers_json(), "downloads": [] }))
}

fn pull(id: &str, stop: &AtomicBool, mut note: impl FnMut(&Download)) -> Result<(), String> {
    let r = agent(None)
        .post(&format!("{}/api/pull", runner()))
        .header("content-type", "application/json")
        .send(json!({ "model": id, "stream": true }).to_string())
        .map_err(|_| UNREACHABLE.to_string())?;
    let status = r.status().as_u16();
    if status != 200 {
        return Err(format!("The download couldn't start (status {status})."));
    }
    for line in BufReader::new(r.into_body().into_reader()).lines() {
        if stop.load(Ordering::SeqCst) {
            return Err("Stopped.".into());
        }
        let Ok(line) = line else {
            return Err("The download was cut off. Try again.".into());
        };
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if let Some(e) = v["error"].as_str() {
            return Err(e.to_string());
        }
        let mut d = lock(downloads())
            .get(id)
            .map(|(d, _)| d.clone())
            .unwrap_or_default();
        d.status = v["status"].as_str().unwrap_or_default().to_string();
        if let (Some(digest), Some(total)) = (v["digest"].as_str(), v["total"].as_u64()) {
            d.parts.insert(
                digest.to_string(),
                (v["completed"].as_u64().unwrap_or(0), total),
            );
        }
        if let Some(slot) = lock(downloads()).get_mut(id) {
            slot.0 = d.clone();
        }
        note(&d);
        if v["status"] == "success" {
            return Ok(());
        }
    }
    Err("The download ended early. Try again.".into())
}

#[tauri::command]
pub async fn local_pull<R: Runtime>(app: AppHandle<R>, id: String) -> bool {
    let id = full(id.trim());
    let stop = Arc::new(AtomicBool::new(false));
    {
        let mut d = lock(downloads());
        if d.get(&id).is_some_and(|(d, _)| d.ended.is_none()) {
            return true;
        }
        d.insert(
            id.clone(),
            (
                Download {
                    status: "Starting…".into(),
                    ..Download::default()
                },
                stop.clone(),
            ),
        );
    }
    std::thread::spawn(move || {
        let emit = |d: &Download| {
            let _ = app.emit("local:progress", d.json(&id));
        };
        let ended = pull(&id, &stop, |d| emit(d));
        let mut d = lock(downloads())
            .get(&id)
            .map(|(d, _)| d.clone())
            .unwrap_or_default();
        d.ended = Some(ended);
        if let Some(slot) = lock(downloads()).get_mut(&id) {
            slot.0 = d.clone();
        }
        emit(&d);
    });
    true
}

#[tauri::command]
pub async fn local_cancel(id: String) -> bool {
    if let Some((_, stop)) = lock(downloads()).get(&full(id.trim())) {
        stop.store(true, Ordering::SeqCst);
    }
    true
}

#[tauri::command]
pub async fn local_remove(id: String) -> Result<bool, String> {
    let id = full(id.trim());
    tauri::async_runtime::spawn_blocking(move || {
        let r = agent(Some(30))
            .delete(&format!("{}/api/delete", runner()))
            .force_send_body()
            .header("content-type", "application/json")
            .send(json!({ "model": id }).to_string())
            .map_err(|_| UNREACHABLE.to_string())?;
        lock(downloads()).remove(&id);
        match r.status().as_u16() {
            200 | 404 => Ok(true),
            s => Err(format!("The model couldn't be removed (status {s}).")),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------- one Assistant turn on a model ----------

/// How much text the model holds at once (prompt and reply together). The runner's own default is small,
/// and the Assistant's instructions and tools fill it before the model can answer, so it asks for more.
const ROOM: u32 = 20_480;
/// The longest reply a model may write; a small model can otherwise repeat itself until the room is full.
const MOST: u32 = 6_144;
const MOST_TURNS: usize = 24;
const MOST_FAILURES: usize = 10;
const MOST_PARTS: usize = 8;
const CARRY_ON: &str = "If anything I asked for is still missing, carry on with it now, the same way, with your tools, without asking me. If everything I asked for is done, don't add extras: just sum up what you did in one or two sentences.";
const DO_IT: &str = "Go ahead and do it now with your tools, one small step at a time.";
const SMALLER: &str =
    "Try again with a smaller step: just the next part, using only the tools you were given.";
const NO_ANSWER: &str = "You didn't answer. Carry on: do the next step with your tools, or if everything is done, sum up in one or two sentences.";
const WRAP_UP: &str =
    "Stop here. In one or two sentences, say what you did and what is left to do.";
/// Added to the Assistant's instructions for a model on this computer.
pub const LOCAL_NOTE: &str = "You are a small model running on the person's own computer. Work in small steps: call one or two tools at a time, carry on with the rest without asking, and finish with a short summary. You cannot see pictures, so never ask to look at a frame; read the project, the transcripts and the analysis instead.";

/// The Assistant's tools (as Claude's API takes them) in the runner's shape.
fn to_tools(tools: &Value) -> Value {
    Value::Array(
        tools
            .as_array()
            .into_iter()
            .flatten()
            .map(|t| json!({ "type": "function", "function": { "name": t["name"], "description": t["description"], "parameters": t["input_schema"] } }))
            .collect(),
    )
}

fn result_text(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(a) => a
            .iter()
            .map(|c| {
                if c["type"] == "image" {
                    "(a picture, which this model can't see)".to_string()
                } else {
                    c["text"].as_str().unwrap_or("").to_string()
                }
            })
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

/// The conversation (in Claude's API shape, which is how it is kept) as the runner's chat messages.
fn to_messages(system: &Value, messages: &[Value]) -> Vec<Value> {
    let sys: Vec<&str> = system
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|b| b["text"].as_str())
        .collect();
    let mut out = vec![json!({ "role": "system", "content": sys.join("\n\n") })];
    let mut names: HashMap<String, String> = HashMap::new();
    for m in messages {
        match (m["role"].as_str(), &m["content"]) {
            (Some("user"), Value::String(s)) => out.push(json!({ "role": "user", "content": s })),
            (Some("assistant"), Value::Array(blocks)) => {
                let text: Vec<&str> = blocks
                    .iter()
                    .filter(|b| b["type"] == "text")
                    .filter_map(|b| b["text"].as_str())
                    .collect();
                let calls: Vec<Value> = blocks
                    .iter()
                    .filter(|b| b["type"] == "tool_use")
                    .map(|b| {
                        names.insert(
                            b["id"].as_str().unwrap_or("").to_string(),
                            b["name"].as_str().unwrap_or("").to_string(),
                        );
                        json!({ "function": { "name": b["name"], "arguments": b["input"] } })
                    })
                    .collect();
                let mut msg = json!({ "role": "assistant", "content": text.join("") });
                if !calls.is_empty() {
                    msg["tool_calls"] = json!(calls);
                }
                out.push(msg);
            }
            (Some("user"), Value::Array(blocks)) => {
                for b in blocks.iter().filter(|b| b["type"] == "tool_result") {
                    let body = result_text(&b["content"]);
                    let body = if b["is_error"] == true {
                        format!("Error: {body}")
                    } else {
                        body
                    };
                    let name = names
                        .get(b["tool_use_id"].as_str().unwrap_or(""))
                        .cloned()
                        .unwrap_or_default();
                    out.push(json!({ "role": "tool", "tool_name": name, "content": body }));
                }
            }
            _ => {}
        }
    }
    out
}

#[derive(Debug, Default)]
struct Tally {
    turns: usize,
    applied: usize,
    failures: usize,
    failed_tail: bool,
    last_error: String,
}

/// What has happened since the person's last message: assistant turns, tool results that worked and that failed.
fn tally(messages: &[Value]) -> Tally {
    let start = messages
        .iter()
        .rposition(|m| m["role"] == "user" && m["content"].is_string())
        .map_or(0, |i| i + 1);
    let since = &messages[start.min(messages.len())..];
    let mut t = Tally {
        turns: since.iter().filter(|m| m["role"] == "assistant").count(),
        ..Tally::default()
    };
    for r in since
        .iter()
        .filter(|m| m["role"] == "user")
        .flat_map(|m| m["content"].as_array().cloned().unwrap_or_default())
        .filter(|b| b["type"] == "tool_result")
    {
        if r["is_error"] == true {
            t.failures += 1;
            t.failed_tail = true;
            t.last_error = result_text(&r["content"]).chars().take(300).collect();
        } else {
            t.applied += 1;
            t.failed_tail = false;
        }
    }
    t
}

fn ask_runner(model: &str, messages: &[Value], tools: &Value) -> Result<Value, ApiError> {
    let mut native = json!({ "model": model, "messages": messages, "stream": false, "options": { "num_ctx": ROOM, "num_predict": MOST } });
    if tools.as_array().is_some_and(|t| !t.is_empty()) {
        native["tools"] = tools.clone();
    }
    if capabilities(model).iter().any(|c| c == "thinking") {
        native["think"] = json!(false);
    }
    let local = |m: &str| ApiError {
        status: 900,
        message: m.to_string(),
    };
    let mut tries = 0;
    let r = loop {
        let sent = agent(Some(600)).post(&format!("{}/api/chat", runner())).header("content-type", "application/json").send(native.to_string());
        match sent {
            Ok(r) if r.status().as_u16() == 500 && tries < 2 => tries += 1,
            other => break other,
        }
    }
    .map_err(|_| local("The model on this computer couldn't be reached. Make sure Ollama is running, then try again."))?;
    let status = r.status().as_u16();
    let v = read_json(r, 32 << 20)
        .map_err(|_| local("The model on this computer sent an answer that couldn't be read."))?;
    if status == 200 {
        return Ok(v);
    }
    let e = v["error"].as_str().unwrap_or_default();
    Err(local(&if status == 404 {
        "That model isn't on this computer any more. Choose another in the Assistant's settings."
            .to_string()
    } else if e.contains("does not support tools") {
        "This model can't make edits. Choose another in the Assistant's settings.".to_string()
    } else {
        format!("The model on this computer couldn't answer: {e}")
    }))
}

fn strip_fence(text: &str) -> &str {
    let t = text.trim();
    t.strip_prefix("```json")
        .or_else(|| t.strip_prefix("```"))
        .map_or(t, |r| r.trim_end().trim_end_matches("```"))
        .trim()
}

fn loose_json(text: &str) -> Option<Value> {
    let t = text.trim();
    let found = serde_json::from_str::<Value>(t).ok().or_else(|| {
        let swapped = t
            .replace('\'', "\"")
            .replace("True", "true")
            .replace("False", "false")
            .replace("None", "null");
        serde_json::from_str::<Value>(&swapped).ok()
    })?;
    (found.is_array() || found.is_object()).then_some(found)
}

/// Whether a reply is the model's own tool list echoed back rather than an answer.
fn echoes_tools(text: &str) -> bool {
    let Some(v) = loose_json(strip_fence(text)) else {
        return false;
    };
    let items = v.as_array().cloned().unwrap_or_else(|| vec![v]);
    !items.is_empty()
        && items.iter().all(|i| {
            let f = if i["function"].is_object() {
                &i["function"]
            } else {
                i
            };
            f["name"].is_string()
                && (f["parameters"]["properties"].is_object()
                    || f["properties"].is_object()
                    || i["type"] == "function")
        })
}

/// Tool calls written out as text, as `{"name": …, "arguments"|"parameters": {…}}` (alone, in a list, or in a code
/// fence), when every one names one of `names`; `None` when the text is anything else.
fn written_calls(text: &str, names: &[&str]) -> Option<Vec<Value>> {
    let v: Value = serde_json::from_str(strip_fence(text)).ok()?;
    let items = match v {
        Value::Array(a) => a,
        o @ Value::Object(_) => vec![o],
        _ => return None,
    };
    let calls: Vec<Value> = items
        .iter()
        .map(|i| {
            let f = if i.get("function").is_some_and(Value::is_object) {
                &i["function"]
            } else {
                i
            };
            let name = f["name"].as_str().filter(|n| names.contains(n))?;
            let args = f
                .get("arguments")
                .or_else(|| f.get("parameters"))
                .cloned()
                .unwrap_or_else(|| json!({}));
            let args = match args {
                Value::String(s) => serde_json::from_str(&s).unwrap_or_else(|_| json!({})),
                a => a,
            };
            if args.get("type") == Some(&json!("object")) && args.get("properties").is_some() {
                return None; // a tool's own definition echoed back is not a call
            }
            Some(json!({ "function": { "name": name, "arguments": args } }))
        })
        .collect::<Option<Vec<_>>>()?;
    (!calls.is_empty()).then_some(calls)
}

/// Arguments a small model wrote as text where an object or a list belongs (`"{...}"`, single-quoted).
fn unstring(v: Value) -> Value {
    match v {
        Value::String(s) if s.trim_start().starts_with(['{', '[']) => {
            loose_json(&s).map_or(Value::String(s), unstring)
        }
        Value::Object(m) => Value::Object(m.into_iter().map(|(k, x)| (k, unstring(x))).collect()),
        Value::Array(a) => Value::Array(a.into_iter().map(unstring).collect()),
        other => other,
    }
}

/// A reply without Markdown's emphasis and heading marks, which the Assistant shows as plain text.
fn plain(text: &str) -> String {
    text.lines()
        .map(|l| {
            let l = l.replace("**", "").replace("__", "");
            let trimmed = l.trim_start();
            if trimmed.starts_with('#') {
                trimmed.trim_start_matches('#').trim_start().to_string()
            } else {
                l
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn offers_more(text: &str) -> bool {
    let l = text.to_lowercase();
    [
        "would you like",
        "shall i",
        "should i",
        "do you want",
        "want me to",
        "next, i",
        "next i",
        "i'll continue",
        "continue with",
        "let me know if",
        "next step",
        "next part",
        "next section",
    ]
    .iter()
    .any(|p| l.contains(p))
}

fn announces(text: &str) -> bool {
    let l = text.to_lowercase();
    !l.contains('?')
        && [
            "i'll ",
            "i will ",
            "let me ",
            "let's ",
            "i'm going to ",
            "i am going to ",
        ]
        .iter()
        .any(|p| l.contains(p))
}

/// One turn: what the model says and the tools it calls, in Claude's API shape. Small models stall, repeat and
/// announce instead of acting, so a turn may ask the model again (with a nudge) before it answers.
pub fn turn(
    model: &str,
    system: &Value,
    tools: &Value,
    messages: &[Value],
    stop: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> Result<Final, ApiError> {
    let local = |m: &str| ApiError {
        status: 900,
        message: m.to_string(),
    };
    let t = tally(messages);
    let mut chat = to_messages(system, messages);
    let names: Vec<String> = tools
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| x["name"].as_str().map(str::to_string))
        .collect();
    let mut wrap_up = false;
    if t.turns >= MOST_TURNS {
        wrap_up = true;
        chat.push(json!({ "role": "user", "content": WRAP_UP }));
    } else if t.failed_tail {
        if t.failures >= MOST_FAILURES {
            return Err(local(
                "The model on this computer couldn't make an edit that works. Try asking in a simpler way, or choose a bigger model.",
            ));
        }
        chat.push(json!({ "role": "user", "content": format!("That didn't work: {}. {SMALLER}", t.last_error) }));
    }
    let offered = if wrap_up { json!([]) } else { to_tools(tools) };
    let mut nudges = 0;
    loop {
        if stop.load(Ordering::SeqCst) {
            return Err(ApiError {
                status: 1,
                message: "stopped".into(),
            });
        }
        let v = ask_runner(model, &chat, &offered)?;
        let mut content = v["message"]["content"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        let mut calls: Vec<Value> = v["message"]["tool_calls"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        if calls.is_empty() && echoes_tools(&content) {
            return Err(local(
                "This model answered with its list of tools instead of a reply. Try again, or choose another model.",
            ));
        }
        if calls.is_empty() {
            let known: Vec<&str> = names.iter().map(String::as_str).collect();
            if let Some(found) = written_calls(&content, &known) {
                calls = found;
                content.clear();
            }
        }
        if calls.is_empty() && content.trim().is_empty() {
            if nudges >= 3 {
                return Err(local(
                    "The model on this computer didn't answer. Try again, or choose another model.",
                ));
            }
            nudges += 1;
            chat.push(
                json!({ "role": "user", "content": if wrap_up { WRAP_UP } else { NO_ANSWER } }),
            );
            continue;
        }
        if calls.is_empty() && !wrap_up && nudges == 0 {
            let nudge = if t.applied > 0 && t.applied < MOST_PARTS && offers_more(&content) {
                Some(CARRY_ON)
            } else if t.applied == 0 && t.turns < 3 && announces(&content) {
                Some(DO_IT)
            } else {
                None
            };
            if let Some(n) = nudge {
                nudges += 1;
                chat.push(json!({ "role": "assistant", "content": content }));
                chat.push(json!({ "role": "user", "content": n }));
                continue;
            }
        }
        let mut blocks: Vec<Value> = Vec::new();
        let text = plain(&content);
        if !text.trim().is_empty() {
            on_text(&text);
            blocks.push(json!({ "type": "text", "text": text }));
        }
        for (i, c) in calls.iter().enumerate() {
            blocks.push(json!({ "type": "tool_use", "id": format!("call_{i}_{}", chrono::Local::now().timestamp_millis()), "name": c["function"]["name"], "input": unstring(c["function"]["arguments"].clone()) }));
        }
        let stop_reason = if !calls.is_empty() {
            "tool_use"
        } else if v["done_reason"] == "length" {
            "max_tokens"
        } else {
            "end_turn"
        };
        return Ok(Final {
            content: blocks,
            stop_reason: stop_reason.into(),
            usage: Usage {
                input: v["prompt_eval_count"].as_u64().unwrap_or(0),
                output: v["eval_count"].as_u64().unwrap_or(0),
                ..Usage::default()
            },
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tool_call_written_as_text_is_read_as_a_call() {
        let names = ["split", "add_media"];
        let c = written_calls(
            "```json\n{\"name\": \"split\", \"arguments\": {\"time\": 4}}\n```",
            &names,
        )
        .unwrap();
        assert_eq!(c[0]["function"]["name"], "split");
        assert_eq!(c[0]["function"]["arguments"]["time"], 4);
        assert!(written_calls("{\"name\": \"nope\", \"arguments\": {}}", &names).is_none());
        assert!(written_calls("Sure, I'll split it.", &names).is_none());
    }

    #[test]
    fn echoed_tool_lists_and_notes() {
        assert!(echoes_tools(
            "[{\"type\": \"function\", \"function\": {\"name\": \"split\", \"parameters\": {\"properties\": {}}}}]"
        ));
        assert!(!echoes_tools("Done: I split the clip."));
        assert!(offers_more("Would you like me to add music next?") && !offers_more("All done."));
        assert!(announces("I'll add the title now.") && !announces("Shall I add the title?"));
        assert_eq!(plain("## Done\n**Added** a title"), "Done\nAdded a title");
        assert_eq!(
            unstring(json!({ "params": "{'time': 4, 'ok': True}" })),
            json!({ "params": { "time": 4, "ok": true } })
        );
        assert_eq!(full("llama3.2"), "llama3.2:latest");
        assert_eq!(display_name("qwen3:8b"), "Qwen 3 · 8B");
    }

    #[test]
    fn the_conversation_becomes_runner_messages_and_the_tally_counts() {
        let system = json!([{ "type": "text", "text": "A" }, { "type": "text", "text": "B" }]);
        let msgs = vec![
            json!({ "role": "user", "content": "cut pauses" }),
            json!({ "role": "assistant", "content": [{ "type": "thinking", "thinking": "x" }, { "type": "text", "text": "On it." }, { "type": "tool_use", "id": "t1", "name": "find_pauses", "input": { "media_id": "m1" } }] }),
            json!({ "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "t1", "content": [{ "type": "text", "text": "2 pauses" }, { "type": "image", "data": "AA" }] }] }),
            json!({ "role": "assistant", "content": [{ "type": "tool_use", "id": "t2", "name": "split", "input": {} }] }),
            json!({ "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "t2", "is_error": true, "content": [{ "type": "text", "text": "no clip" }] }] }),
        ];
        let m = to_messages(&system, &msgs);
        assert_eq!(m[0], json!({ "role": "system", "content": "A\n\nB" }));
        assert_eq!(m[2]["tool_calls"][0]["function"]["name"], "find_pauses");
        assert_eq!(m[3]["tool_name"], "find_pauses");
        assert!(
            m[3]["content"].as_str().unwrap().contains("2 pauses")
                && m[3]["content"].as_str().unwrap().contains("can't see")
        );
        assert_eq!(
            m[5],
            json!({ "role": "tool", "tool_name": "split", "content": "Error: no clip" })
        );
        let t = tally(&msgs);
        assert_eq!(
            (
                t.turns,
                t.applied,
                t.failures,
                t.failed_tail,
                t.last_error.as_str()
            ),
            (2, 1, 1, true, "no clip")
        );
    }

    #[test]
    fn a_turn_nudges_an_announcement_and_returns_the_tool_call() {
        use std::io::{Read, Write};
        let chats = Arc::new(Mutex::new(Vec::<Value>::new()));
        let seen = chats.clone();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let mut chat_no = 0;
            for stream in listener.incoming() {
                let mut c = stream.unwrap();
                let mut buf = vec![0u8; 1 << 20];
                let mut got = 0;
                loop {
                    let n = c.read(&mut buf[got..]).unwrap();
                    got += n;
                    let text = String::from_utf8_lossy(&buf[..got]).to_string();
                    if let Some(i) = text.find("\r\n\r\n") {
                        let len = text[..i]
                            .to_lowercase()
                            .split("content-length:")
                            .nth(1)
                            .and_then(|r| r.split("\r\n").next())
                            .and_then(|n| n.trim().parse::<usize>().ok())
                            .unwrap_or(0);
                        if got >= i + 4 + len || n == 0 {
                            break;
                        }
                    }
                    if n == 0 {
                        break;
                    }
                }
                let text = String::from_utf8_lossy(&buf[..got]).to_string();
                let body = text.split("\r\n\r\n").nth(1).unwrap_or("");
                let reply = if text.contains("/api/show") {
                    json!({ "capabilities": ["tools", "thinking"] })
                } else {
                    let req: Value = serde_json::from_str(body).unwrap_or_default();
                    seen.lock().unwrap().push(req);
                    chat_no += 1;
                    if chat_no == 1 {
                        json!({ "message": { "role": "assistant", "content": "I'll cut the pauses now." }, "prompt_eval_count": 100, "eval_count": 10 })
                    } else {
                        json!({ "message": { "role": "assistant", "content": "", "tool_calls": [{ "function": { "name": "find_pauses", "arguments": "{'media_id': 'm1'}" } }] }, "prompt_eval_count": 120, "eval_count": 12 })
                    }
                }
                .to_string();
                let _ = write!(
                    c,
                    "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
                    reply.len()
                );
            }
        });
        // SAFETY: only this test uses the variable, and it sets it before any request.
        unsafe { std::env::set_var("CURRENT_OLLAMA", format!("http://127.0.0.1:{port}")) };
        let system = json!([{ "type": "text", "text": "You edit videos." }]);
        let tools = json!([{ "name": "find_pauses", "description": "Finds pauses", "input_schema": { "type": "object", "properties": { "media_id": { "type": "string" } } } }]);
        let msgs = vec![json!({ "role": "user", "content": "cut the pauses" })];
        let mut said = String::new();
        let f = turn(
            "qwen3:8b",
            &system,
            &tools,
            &msgs,
            &AtomicBool::new(false),
            &mut |d| said.push_str(d),
        )
        .ok()
        .unwrap();
        assert_eq!(f.stop_reason, "tool_use");
        assert_eq!(f.content[0]["name"], "find_pauses");
        assert_eq!(f.content[0]["input"], json!({ "media_id": "m1" }));
        assert_eq!((f.usage.input, f.usage.output), (120, 12));
        assert!(said.is_empty());
        let sent = chats.lock().unwrap().clone();
        assert_eq!(sent.len(), 2);
        assert_eq!(sent[0]["think"], false);
        assert_eq!(sent[0]["options"]["num_ctx"], 20480);
        assert_eq!(sent[0]["tools"][0]["function"]["name"], "find_pauses");
        assert_eq!(
            sent[1]["messages"].as_array().unwrap().last().unwrap()["content"],
            DO_IT
        );
    }
}
