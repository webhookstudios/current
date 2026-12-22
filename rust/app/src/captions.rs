//! Stage 4 (ADR-008): automatic captions with whisper.cpp's `whisper-cli`, as main.js ran them. The
//! speech models are downloaded once into the user data folder with a SHA-256 check; the engine is
//! found next to the app (bundled), in `vendor/`, or installed (Ubuntu: `sudo apt install whisper.cpp`).

use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, OnceLock};

use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Runtime};

use crate::paths;

type Res<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

struct Model {
    file: &'static str,
    size: u64,
    sha256: &'static str,
    dtw: &'static str,
}

fn model(id: &str) -> Option<Model> {
    match id {
        "standard" => Some(Model {
            file: "ggml-base-q5_1.bin",
            size: 59_707_625,
            sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
            dtw: "base",
        }),
        "accurate" => Some(Model {
            file: "ggml-small-q5_1.bin",
            size: 190_085_487,
            sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
            dtw: "small",
        }),
        _ => None,
    }
}

fn model_dir() -> PathBuf {
    paths::user_dir().join("models")
}

fn model_path(m: &Model) -> PathBuf {
    model_dir().join(m.file)
}

fn fake() -> Option<PathBuf> {
    std::env::var_os("CURRENT_FAKE_WHISPER").map(PathBuf::from)
}

/// `CURRENT_WHISPER_CLI`, then whisper-cli next to the app, in `vendor/<os>/`, Ubuntu's install,
/// and last any `whisper-cli` on the PATH. None when there is none.
pub fn whisper_path() -> Option<PathBuf> {
    let exe = if cfg!(windows) {
        "whisper-cli.exe"
    } else {
        "whisper-cli"
    };
    let mut c: Vec<PathBuf> = Vec::new();
    if let Ok(p) = std::env::var("CURRENT_WHISPER_CLI") {
        c.push(p.into());
    }
    if let Ok(me) = std::env::current_exe()
        && let Some(d) = me.parent()
    {
        c.extend([
            d.join(exe),
            d.join("bin").join(exe),
            d.join("../Resources/bin").join(exe),
        ]);
    }
    let os = if cfg!(target_os = "macos") {
        "mac"
    } else if cfg!(windows) {
        "win"
    } else {
        "linux"
    };
    c.push(paths::app_root().join("vendor").join(os).join(exe));
    c.push(PathBuf::from("/usr/bin/whisper-cli"));
    if let Some(path) = std::env::var_os("PATH") {
        c.extend(std::env::split_paths(&path).map(|d| d.join(exe)));
    }
    c.into_iter().find(|p| p.is_file())
}

#[tauri::command]
pub async fn captions_status() -> Value {
    let f = fake().is_some();
    let models: serde_json::Map<String, Value> = ["standard", "accurate"]
        .iter()
        .filter_map(|id| model(id).map(|m| (id.to_string(), m)))
        .map(|(id, m)| {
            (
                id,
                json!({ "have": f || model_path(&m).is_file(), "size": m.size }),
            )
        })
        .collect();
    json!({ "engine": f || whisper_path().is_some(), "models": models })
}

fn progress<R: Runtime>(app: &AppHandle<R>, phase: &str, p: f64) {
    let _ = app.emit("captions:progress", json!({ "phase": phase, "p": p }));
}

#[tauri::command]
pub async fn captions_download<R: Runtime>(app: AppHandle<R>, id: String) -> Res<bool> {
    tauri::async_runtime::spawn_blocking(move || {
        let m = model(&id).ok_or("Unknown model")?;
        std::fs::create_dir_all(model_dir()).map_err(err)?;
        let part = model_path(&m).with_extension("bin.part");
        let url = format!(
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/{}",
            m.file
        );
        let resp = ureq::get(&url)
            .call()
            .map_err(|e| format!("The download failed ({e})."))?;
        let mut body = resp.into_body().into_reader();
        let mut out = std::fs::File::create(&part).map_err(err)?;
        let mut hash = Sha256::new();
        let (mut got, mut last) = (0u64, 0u64);
        let mut buf = vec![0u8; 1 << 16];
        loop {
            let n = body
                .read(&mut buf)
                .map_err(|e| format!("The download failed ({e})."))?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).map_err(err)?;
            hash.update(&buf[..n]);
            got += n as u64;
            if got - last > 1 << 20 {
                last = got;
                progress(&app, "download", got as f64 / m.size as f64);
            }
        }
        drop(out);
        let sum: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        if sum != m.sha256 {
            let _ = std::fs::remove_file(&part);
            return Err(
                "The downloaded model did not match its checksum, so it was not used. Try again."
                    .into(),
            );
        }
        std::fs::rename(&part, model_path(&m)).map_err(err)?;
        Ok(true)
    })
    .await
    .map_err(err)?
}

static JOB: OnceLock<Mutex<Option<u32>>> = OnceLock::new();

fn job() -> &'static Mutex<Option<u32>> {
    JOB.get_or_init(|| Mutex::new(None))
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

pub fn whisper_args(
    model_file: &str,
    wav: &str,
    lang: &str,
    dtw: &str,
    base: &str,
    threads: usize,
) -> Vec<String> {
    // -dtw aligns each word to the sound (whisper's own word times drift by seconds); it needs flash attention off
    let mut a: Vec<String> = [
        "-m",
        model_file,
        "-f",
        wav,
        "-l",
        if lang.is_empty() { "auto" } else { lang },
        "-ml",
        "1",
        "-sow",
        "-ojf",
        "-nfa",
        "-dtw",
        dtw,
        "-of",
        base,
        "-pp",
        "-t",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    a.push(threads.clamp(2, 8).to_string());
    // Intel Macs: whisper.cpp's Metal path is made for Apple Silicon and times out on Intel graphics, so use the CPU.
    if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        a.push("-ng".into());
    }
    a
}

#[tauri::command]
pub async fn captions_transcribe<R: Runtime>(
    app: AppHandle<R>,
    wav_path: String,
    id: String,
    lang: Option<String>,
) -> Res<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(f) = fake() {
            // tests: a ready-made transcript
            progress(&app, "transcribe", 0.5);
            let json: Value =
                serde_json::from_slice(&std::fs::read(f).map_err(err)?).map_err(err)?;
            return Ok(parse_whisper(&json));
        }
        let m = model(&id).ok_or("Unknown model")?;
        let exe = whisper_path().ok_or("Speech recognition is not installed.")?;
        let base = paths::cache_dir().join(format!(
            "captions-{}",
            chrono::Local::now().timestamp_millis()
        ));
        let threads = std::thread::available_parallelism().map_or(2, |n| n.get().saturating_sub(1));
        let args = whisper_args(
            &model_path(&m).to_string_lossy(),
            &wav_path,
            lang.as_deref().unwrap_or(""),
            m.dtw,
            &base.to_string_lossy(),
            threads,
        );
        let mut child: Child = Command::new(exe)
            .args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(err)?;
        *lock(job()) = Some(child.id());
        let mut stderr = child.stderr.take().ok_or("no stderr")?;
        let mut err_text = String::new();
        let mut chunk = [0u8; 2048];
        while let Ok(n) = stderr.read(&mut chunk) {
            if n == 0 {
                break;
            }
            let s = String::from_utf8_lossy(&chunk[..n]).into_owned();
            if let Some(p) = progress_in(&s) {
                progress(&app, "transcribe", p);
            }
            err_text.push_str(&s);
        }
        let status = child.wait().map_err(err)?;
        *lock(job()) = None;
        if !status.success() {
            let tail: Vec<&str> = err_text.trim().lines().rev().take(2).collect();
            let msg = tail.into_iter().rev().collect::<Vec<_>>().join("\n");
            return Err(if msg.is_empty() {
                format!("whisper-cli stopped ({})", status.code().unwrap_or(-1))
            } else {
                msg
            });
        }
        let jf = PathBuf::from(format!("{}.json", base.display()));
        let json: Value = serde_json::from_slice(&std::fs::read(&jf).map_err(err)?).map_err(err)?;
        let _ = std::fs::remove_file(&jf);
        Ok(parse_whisper(&json))
    })
    .await
    .map_err(err)?
}

#[tauri::command]
pub async fn captions_cancel() {
    if let Some(pid) = lock(job()).take() {
        #[cfg(unix)]
        let _ = Command::new("kill").args(["-9", &pid.to_string()]).status();
        #[cfg(windows)]
        let _ = Command::new("taskkill")
            .args(["/F", "/PID", &pid.to_string()])
            .status();
    }
}

/// The last "progress = NN%" in a piece of whisper-cli's output.
fn progress_in(s: &str) -> Option<f64> {
    let i = s.rfind("progress =")?;
    let digits: String = s[i + 10..]
        .trim_start()
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    digits.parse::<f64>().ok().map(|n| n / 100.0)
}

/// whisper-cli `-ml 1 -sow` gives one segment per word. Where the aligned time (`t_dtw`, in 10 ms steps)
/// of the word's first token is there, it is the word's start; the page then reads each word's end from
/// the sound.
pub fn parse_whisper(json: &Value) -> Value {
    let segs = json["transcription"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let mut words: Vec<(String, f64, f64)> = segs
        .iter()
        .filter_map(|s| {
            let text = s["text"].as_str().unwrap_or("").trim().to_string();
            let tok = s["tokens"].as_array().and_then(|ts| {
                ts.iter().find(|t| {
                    let tx = t["text"].as_str().unwrap_or("");
                    !tx.trim().is_empty()
                        && !tx.starts_with("[_")
                        && t["t_dtw"].as_f64().is_some_and(|d| d >= 0.0)
                })
            });
            let from = s["offsets"]["from"].as_f64().unwrap_or(0.0) / 1000.0;
            let t0 = tok
                .and_then(|t| t["t_dtw"].as_f64())
                .map_or(from, |d| d / 100.0);
            let t1 = s["offsets"]["to"].as_f64().unwrap_or(0.0) / 1000.0;
            let bracketed = (text.starts_with('[') && text.ends_with(']'))
                || (text.starts_with('(') && text.ends_with(')'));
            (!text.is_empty() && !bracketed).then_some((text, t0, t1))
        })
        .collect();
    for i in 1..words.len() {
        words[i].1 = words[i].1.max(words[i - 1].1);
    }
    for i in 0..words.len() {
        let next = words.get(i + 1).map_or(f64::INFINITY, |w| w.1);
        words[i].2 = (words[i].1 + 0.1).max(words[i].2.min(next));
    }
    Value::Array(
        words
            .into_iter()
            .map(|(text, t0, t1)| json!({ "text": text, "t0": t0, "t1": t1 }))
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_use_dtw_and_skip_brackets() {
        let j = json!({ "transcription": [
            { "offsets": { "from": 300, "to": 740 }, "text": " Welcome", "tokens": [ { "text": "[_BEG_]", "t_dtw": -1 }, { "text": " Welcome", "t_dtw": 45 } ] },
            { "offsets": { "from": 800, "to": 1200 }, "text": " to" },
            { "offsets": { "from": 900, "to": 1000 }, "text": " [BLANK_AUDIO]" },
            { "offsets": { "from": 1260, "to": 1300 }, "text": " (music)" },
            { "offsets": { "from": 700, "to": 1700 }, "text": " lesson." }
        ] });
        let w = parse_whisper(&j);
        assert_eq!(w[0], json!({ "text": "Welcome", "t0": 0.45, "t1": 0.74 }));
        assert_eq!(w[1]["text"], "to");
        // a start never goes backwards (0.7 < 0.8), and an end never passes the next word's start
        assert_eq!(w[2]["t0"], 0.8);
        assert_eq!(w[2]["t1"], 1.7);
        assert_eq!(w.as_array().unwrap().len(), 3);
    }

    #[test]
    fn args_and_progress() {
        let a = whisper_args("/m.bin", "/a.wav", "", "base", "/o/c", 12).join(" ");
        assert!(
            a.starts_with(
                "-m /m.bin -f /a.wav -l auto -ml 1 -sow -ojf -nfa -dtw base -of /o/c -pp -t 8"
            ),
            "{a}"
        );
        assert_eq!(
            progress_in("whisper_print_progress_callback: progress =  45%"),
            Some(0.45)
        );
        assert_eq!(progress_in("nothing"), None);
    }
}
