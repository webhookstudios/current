//! Other AI services for the Assistant: ChatGPT (OpenAI), Gemini (Google), Kimi (Moonshot AI) and Other
//! (any service at an address that takes the common chat-completions API). The same list as Quill, Plot, Dais
//! and Folio. Each has its own API key, kept in the system keychain; a request is one chat-completions call
//! with the Assistant's tools, and the answer is turned back into Claude's shape, which is how the
//! conversation is kept (so a conversation can carry on after the model is changed).

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde_json::{Value, json};

use crate::assistant::{ApiError, Final, Usage};

pub struct Preset {
    pub id: &'static str,
    pub name: &'static str,
    pub address: &'static str,
    pub model: &'static str,
    /// Who runs the service, for the privacy note.
    pub company: &'static str,
    /// Where a person makes an API key.
    pub key_url: &'static str,
    /// Models to pick from: id and the name shown.
    pub models: &'static [(&'static str, &'static str)],
}

pub const PRESETS: [Preset; 4] = [
    Preset {
        id: "openai",
        name: "ChatGPT",
        address: "https://api.openai.com/v1",
        model: "gpt-5.5",
        company: "OpenAI",
        key_url: "https://platform.openai.com/api-keys",
        models: &[
            ("gpt-5.5", "GPT-5.5"),
            ("gpt-6.2-sol", "GPT-6.2 Sol"),
            ("gpt-6.2-astra", "GPT-6.2 Astra"),
        ],
    },
    Preset {
        id: "gemini",
        name: "Gemini",
        address: "https://generativelanguage.googleapis.com/v1beta/openai",
        model: "gemini-3-flash-preview",
        company: "Google",
        key_url: "https://aistudio.google.com/apikey",
        models: &[
            ("gemini-3-flash-preview", "Gemini 3 Flash"),
            ("gemini-3.5-flash", "Gemini 3.5 Flash"),
        ],
    },
    Preset {
        id: "kimi",
        name: "Kimi",
        address: "https://api.moonshot.ai/v1",
        model: "kimi-k3",
        company: "Moonshot AI",
        key_url: "https://platform.moonshot.ai/console/api-keys",
        models: &[("kimi-k3", "Kimi K3"), ("kimi-k2.7-code", "Kimi K2.7 Code")],
    },
    Preset {
        id: "other",
        name: "Other",
        address: "",
        model: "",
        company: "",
        key_url: "",
        models: &[],
    },
];

pub fn preset(id: &str) -> Option<&'static Preset> {
    PRESETS.iter().find(|p| p.id == id)
}

/// Whether `service` is one of these (a chat-completions service with its own key).
pub fn is_compat(service: &str) -> bool {
    preset(service).is_some()
}

/// The list for the panel: every service the Assistant can use, Claude and a local model included.
#[tauri::command]
pub async fn assistant_services() -> Value {
    let mut list = vec![
        json!({ "id": "claude", "name": "Claude", "company": "Anthropic", "address": "", "model": "claude-opus-5-5", "models": [], "keyUrl": "https://platform.claude.com/" }),
    ];
    for p in &PRESETS {
        list.push(json!({
            "id": p.id, "name": p.name, "company": p.company, "address": p.address, "model": p.model,
            "models": p.models.iter().map(|(i, n)| json!({ "id": i, "name": n })).collect::<Vec<_>>(),
            "keyUrl": p.key_url,
        }));
    }
    list.push(json!({ "id": "local", "name": "Local model", "company": "", "address": "", "model": "", "models": [], "keyUrl": "" }));
    Value::Array(list)
}

/// A service's address: a preset's own, or the one given for Other (without a trailing slash).
pub fn address_of(service: &str, given: &str) -> String {
    let base = if service == "other" {
        given.trim()
    } else {
        preset(service).map_or("", |p| p.address)
    };
    std::env::var("CURRENT_COMPAT_BASE").unwrap_or_else(|_| base.trim_end_matches('/').to_string())
}

fn agent(timeout: u64) -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_global(Some(Duration::from_secs(timeout)))
        .build()
        .into()
}

fn plain(status: u16, who: &str, message: &str) -> String {
    match status {
        0 => format!(
            "Could not reach {who}. Check your internet connection and the address, then try again."
        ),
        401 => format!("{who} didn’t accept this API key. Check it, or paste a new one."),
        403 => format!("This API key can’t use that model on {who}. Check its permissions."),
        404 => format!(
            "{who} doesn’t have that model or address. Check the model name in the Assistant’s settings."
        ),
        429 => format!(
            "{who} has had too many requests from this key just now, or the key is out of credit. Wait a minute and try again."
        ),
        400 if message.to_lowercase().contains("credit")
            || message.to_lowercase().contains("quota") =>
        {
            format!(
                "This API key’s account at {who} is out of credit. Add credit there, then try again."
            )
        }
        s if s >= 500 => format!("{who} is busy right now. Try again in a moment."),
        _ => format!("{who} couldn’t take that request: {message}"),
    }
}

fn error_text(body: &str) -> String {
    let v: Value = serde_json::from_str(body).unwrap_or_default();
    v["error"]["message"]
        .as_str()
        .or_else(|| v["error"].as_str())
        .or_else(|| v[0]["error"]["message"].as_str())
        .unwrap_or(body.trim())
        .chars()
        .take(400)
        .collect()
}

fn who_is(service: &str, address: &str) -> String {
    match preset(service) {
        Some(p) if !p.company.is_empty() => p.company.to_string(),
        _ => address
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .split('/')
            .next()
            .unwrap_or("the service")
            .to_string(),
    }
}

/// Asks the service for its model list, which only an accepted key can do. A service without that list
/// (it answers 404 or 405) is taken at its word; a refusal of the key is not.
pub fn check_key(service: &str, address: &str, key: &str) -> Result<(), String> {
    if address.is_empty() {
        return Err("Enter the service’s address first.".into());
    }
    let who = who_is(service, address);
    let mut r = agent(30)
        .get(&format!("{address}/models"))
        .header("authorization", &format!("Bearer {key}"))
        .call()
        .map_err(|_| plain(0, &who, ""))?;
    let status = r.status().as_u16();
    match status {
        200..=299 | 404 | 405 => Ok(()),
        s => Err(plain(
            s,
            &who,
            &error_text(&r.body_mut().read_to_string().unwrap_or_default()),
        )),
    }
}

fn result_text(content: &Value) -> (String, Vec<Value>) {
    match content {
        Value::String(s) => (s.clone(), vec![]),
        Value::Array(a) => {
            let text = a
                .iter()
                .filter(|c| c["type"] != "image")
                .map(|c| c["text"].as_str().unwrap_or("").to_string())
                .collect::<Vec<_>>()
                .join("\n");
            (
                text,
                a.iter().filter(|c| c["type"] == "image").cloned().collect(),
            )
        }
        _ => (String::new(), vec![]),
    }
}

/// The conversation (in Claude's shape) as chat-completions messages. A tool's pictures go in a message of
/// their own right after its results, since a tool result in this API is text only.
pub fn to_messages(system: &Value, messages: &[Value], vision: bool) -> Vec<Value> {
    let sys: Vec<&str> = system
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|b| b["text"].as_str())
        .collect();
    let mut out = vec![json!({ "role": "system", "content": sys.join("\n\n") })];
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
                        let mut c = json!({ "id": b["id"], "type": "function", "function": { "name": b["name"], "arguments": b["input"].to_string() } });
                        if !b["extra_content"].is_null() {
                            c["extra_content"] = b["extra_content"].clone(); // Gemini's thought signature comes back with the call
                        }
                        c
                    })
                    .collect();
                let mut msg = json!({ "role": "assistant", "content": text.join("") });
                if !calls.is_empty() {
                    msg["tool_calls"] = json!(calls);
                }
                out.push(msg);
            }
            (Some("user"), Value::Array(blocks)) => {
                let mut pictures: Vec<Value> = Vec::new();
                for b in blocks.iter().filter(|b| b["type"] == "tool_result") {
                    let (text, images) = result_text(&b["content"]);
                    let mut body = if b["is_error"] == true {
                        format!("Error: {text}")
                    } else {
                        text
                    };
                    if !images.is_empty() && !vision {
                        body.push_str("\n(a picture, which this model can't see)");
                    }
                    if vision && !images.is_empty() {
                        body.push_str(&format!(
                            "\n({} picture{} follow{} in the next message)",
                            images.len(),
                            if images.len() == 1 { "" } else { "s" },
                            if images.len() == 1 { "s" } else { "" }
                        ));
                        for i in images {
                            // Assistant tool results wrap the encoded image in source.
                            let image = i.get("source").unwrap_or(&i);
                            let mime = image["media_type"]
                                .as_str()
                                .or_else(|| image["mediaType"].as_str())
                                .unwrap_or("image/jpeg");
                            if let Some(data) = image["data"].as_str().filter(|s| !s.is_empty()) {
                                pictures.push(json!({ "type": "image_url", "image_url": { "url": format!("data:{mime};base64,{data}") } }));
                            }
                        }
                    }
                    out.push(json!({ "role": "tool", "tool_call_id": b["tool_use_id"], "content": body }));
                }
                if !pictures.is_empty() {
                    let mut parts = vec![
                        json!({ "type": "text", "text": "Pictures from the tool results above:" }),
                    ];
                    parts.extend(pictures);
                    out.push(json!({ "role": "user", "content": parts }));
                }
            }
            _ => {}
        }
    }
    out
}

fn to_tools(tools: &Value) -> Value {
    Value::Array(tools.as_array().into_iter().flatten().map(|t| json!({ "type": "function", "function": { "name": t["name"], "description": t["description"], "parameters": t["input_schema"] } })).collect())
}

/// One request: the service's answer as Claude-shaped blocks.
#[allow(clippy::too_many_arguments)]
pub fn turn(
    service: &str,
    address: &str,
    key: &str,
    model: &str,
    system: &Value,
    tools: &Value,
    messages: &[Value],
    vision: bool,
    stop: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> Result<Final, ApiError> {
    let who = who_is(service, address);
    let fail = |status: u16, msg: &str| ApiError {
        status: 900,
        message: plain(status, &who, msg),
    };
    if address.is_empty() || model.is_empty() {
        return Err(ApiError {
            status: 900,
            message: "Set the service’s address and model in the Assistant’s settings first."
                .into(),
        });
    }
    if stop.load(Ordering::SeqCst) {
        return Err(ApiError {
            status: 1,
            message: "stopped".into(),
        });
    }
    let mut body = json!({ "model": model, "messages": to_messages(system, messages, vision) });
    if tools.as_array().is_some_and(|t| !t.is_empty()) {
        body["tools"] = to_tools(tools);
    }
    let mut r = agent(600)
        .post(&format!("{address}/chat/completions"))
        .header("authorization", &format!("Bearer {key}"))
        .header("content-type", "application/json")
        .send(body.to_string().as_bytes())
        .map_err(|_| fail(0, ""))?;
    let status = r.status().as_u16();
    let text = r
        .body_mut()
        .with_config()
        .limit(64 << 20)
        .read_to_string()
        .map_err(|_| fail(0, ""))?;
    if status >= 300 {
        return Err(fail(status, &error_text(&text)));
    }
    let v: Value = serde_json::from_str(&text).map_err(|_| ApiError {
        status: 900,
        message: format!("{who} sent an answer that couldn’t be read."),
    })?;
    let msg = &v["choices"][0]["message"];
    let mut blocks: Vec<Value> = Vec::new();
    let content = match &msg["content"] {
        Value::String(s) => s.clone(),
        Value::Array(a) => a
            .iter()
            .filter_map(|p| p["text"].as_str())
            .collect::<Vec<_>>()
            .join(""),
        _ => String::new(),
    };
    if !content.trim().is_empty() {
        on_text(&content);
        blocks.push(json!({ "type": "text", "text": content }));
    }
    let mut ids: HashMap<String, usize> = HashMap::new();
    for (i, c) in msg["tool_calls"]
        .as_array()
        .into_iter()
        .flatten()
        .enumerate()
    {
        let args = c["function"]["arguments"].as_str().unwrap_or("{}");
        let input: Value = if args.trim().is_empty() {
            json!({})
        } else {
            serde_json::from_str(args).map_err(|e| ApiError {
                status: 2,
                message: format!("tool input: {e}"),
            })?
        };
        let mut id = c["id"].as_str().unwrap_or("").to_string();
        if id.is_empty() || ids.contains_key(&id) {
            id = format!("call_{i}_{}", chrono::Local::now().timestamp_millis());
        }
        ids.insert(id.clone(), i);
        let mut block =
            json!({ "type": "tool_use", "id": id, "name": c["function"]["name"], "input": input });
        if !c["extra_content"].is_null() {
            block["extra_content"] = c["extra_content"].clone();
        }
        blocks.push(block);
    }
    let has_calls = blocks.iter().any(|b| b["type"] == "tool_use");
    let stop_reason = match (
        has_calls,
        v["choices"][0]["finish_reason"].as_str().unwrap_or(""),
    ) {
        (true, _) => "tool_use",
        (_, "length") => "max_tokens",
        (_, "content_filter") => "refusal",
        _ => "end_turn",
    };
    Ok(Final {
        content: blocks,
        stop_reason: stop_reason.into(),
        usage: Usage {
            input: v["usage"]["prompt_tokens"].as_u64().unwrap_or(0),
            output: v["usage"]["completion_tokens"].as_u64().unwrap_or(0),
            ..Usage::default()
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::sync::{Arc, Mutex};

    #[test]
    fn the_list_and_the_addresses() {
        assert!(
            is_compat("openai") && is_compat("gemini") && is_compat("kimi") && is_compat("other")
        );
        assert!(!is_compat("claude") && !is_compat("local"));
        assert_eq!(address_of("kimi", ""), "https://api.moonshot.ai/v1");
        assert_eq!(
            address_of("other", " http://localhost:8080/v1/ "),
            "http://localhost:8080/v1"
        );
        assert!(plain(401, "OpenAI", "").starts_with("OpenAI didn’t accept"));
        assert!(who_is("other", "https://api.example.com/v1").starts_with("api.example.com"));
    }

    #[test]
    fn the_conversation_as_chat_completions() {
        let system = json!([{ "type": "text", "text": "A" }]);
        let msgs = vec![
            json!({ "role": "user", "content": "look" }),
            json!({ "role": "assistant", "content": [{ "type": "tool_use", "id": "t1", "name": "view_frame", "input": { "time": 1 }, "extra_content": { "google": { "thought_signature": "sig" } } }] }),
            json!({ "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "t1", "content": [{ "type": "text", "text": "ok" }, { "type": "image", "source": { "type":"base64", "data": "AA", "media_type": "image/png" } }] }] }),
        ];
        let m = to_messages(&system, &msgs, true);
        assert_eq!(
            m[2]["tool_calls"][0]["function"]["arguments"],
            "{\"time\":1}"
        );
        assert_eq!(
            m[2]["tool_calls"][0]["extra_content"]["google"]["thought_signature"],
            "sig"
        );
        assert_eq!(m[3]["role"], "tool");
        assert_eq!(m[3]["tool_call_id"], "t1");
        assert_eq!(
            m[4]["content"][1]["image_url"]["url"],
            "data:image/png;base64,AA"
        );
        let blind = to_messages(&system, &msgs, false);
        assert_eq!(blind.len(), 4);
        assert!(blind[3]["content"].as_str().unwrap().contains("can't see"));
    }

    #[test]
    fn a_turn_returns_text_and_a_tool_call() {
        let seen = Arc::new(Mutex::new(String::new()));
        let seen2 = seen.clone();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (mut c, _) = listener.accept().unwrap();
            let mut buf = vec![0u8; 1 << 20];
            let mut got = 0;
            loop {
                let n = c.read(&mut buf[got..]).unwrap();
                got += n;
                let t = String::from_utf8_lossy(&buf[..got]).to_string();
                if let Some(i) = t.find("\r\n\r\n") {
                    let len = t[..i]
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
            *seen2.lock().unwrap() = String::from_utf8_lossy(&buf[..got]).to_string();
            let reply = json!({ "choices": [{ "message": { "content": "Looking.", "tool_calls": [{ "id": "", "type": "function", "function": { "name": "get_project", "arguments": "{}" }, "extra_content": { "google": { "thought_signature": "s1" } } }] }, "finish_reason": "tool_calls" }], "usage": { "prompt_tokens": 50, "completion_tokens": 7 } }).to_string();
            let _ = write!(
                c,
                "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
                reply.len()
            );
        });
        let addr = format!("http://127.0.0.1:{port}/v1");
        let tools = json!([{ "name": "get_project", "description": "d", "input_schema": { "type": "object", "properties": {} } }]);
        let mut said = String::new();
        let f = turn(
            "other",
            &addr,
            "k-123",
            "some-model",
            &json!([{ "type": "text", "text": "S" }]),
            &tools,
            &[json!({ "role": "user", "content": "hi" })],
            false,
            &AtomicBool::new(false),
            &mut |d| said.push_str(d),
        )
        .ok()
        .unwrap();
        assert_eq!(said, "Looking.");
        assert_eq!(f.stop_reason, "tool_use");
        assert_eq!(f.content[1]["name"], "get_project");
        assert!(f.content[1]["id"].as_str().unwrap().starts_with("call_"));
        assert_eq!(
            f.content[1]["extra_content"]["google"]["thought_signature"],
            "s1"
        );
        assert_eq!((f.usage.input, f.usage.output), (50, 7));
        let req = seen.lock().unwrap().to_lowercase();
        assert!(
            req.contains("post /v1/chat/completions")
                && req.contains("authorization: bearer k-123"),
            "{req}"
        );
    }
}
