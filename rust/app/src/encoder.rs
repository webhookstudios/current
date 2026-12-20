//! Stage 3 (ADR-008): export, media proxies and recording clean-up with ffmpeg on every platform.
//! The arguments are those of encoder.js's ffmpeg backend (the one macOS Current uses), so a
//! Current - Rust export is the same command as Current's.

use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{Value, json};

use crate::paths;

type Res<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

// ---------- ffmpeg ----------

/// `CURRENT_FFMPEG`, then ffmpeg next to the app (a packaged build), then `vendor/<os>/ffmpeg` in a
/// checkout, and a plain `ffmpeg` on the PATH last.
pub fn ffmpeg_path() -> PathBuf {
    let exe = if cfg!(windows) {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    let mut cands: Vec<PathBuf> = Vec::new();
    if let Ok(p) = std::env::var("CURRENT_FFMPEG") {
        cands.push(PathBuf::from(p));
    }
    if let Ok(me) = std::env::current_exe()
        && let Some(dir) = me.parent()
    {
        cands.push(dir.join(exe));
        cands.push(dir.join("bin").join(exe));
        cands.push(dir.join("../Resources/bin").join(exe));
    }
    let os = if cfg!(target_os = "macos") {
        "mac"
    } else if cfg!(windows) {
        "win"
    } else {
        "linux"
    };
    cands.push(paths::app_root().join("vendor").join(os).join(exe));
    cands
        .into_iter()
        .find(|p| p.is_file())
        .unwrap_or_else(|| PathBuf::from("ffmpeg"))
}

pub(crate) fn ffmpeg() -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(ffmpeg_path());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // no console window
    }
    c
}

/// True when this ffmpeg has every encoder Current uses.
#[tauri::command]
pub async fn gst_check() -> bool {
    let Ok(out) = ffmpeg().args(["-hide_banner", "-encoders"]).output() else {
        return false;
    };
    let text = String::from_utf8_lossy(&out.stdout);
    out.status.success()
        && ["libx264", "libvpx-vp9", "libopus", "libmp3lame", " aac "]
            .iter()
            .all(|e| text.contains(e))
}

// ---------- arguments (encoder.js, ffmpeg backend) ----------

const BASE: [&str; 4] = ["-hide_banner", "-loglevel", "error", "-y"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOpts {
    pub path: String,
    pub format: String,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    #[serde(default)]
    pub quality: String,
    #[serde(default)]
    pub audio_path: Option<String>,
}

fn s(x: impl ToString) -> String {
    x.to_string()
}

fn crf(q: &str) -> u32 {
    match q {
        "high" => 17,
        "low" => 26,
        _ => 21,
    }
}

pub fn export_args(o: &ExportOpts, cpus: usize) -> Vec<String> {
    let mut a: Vec<String> = BASE.iter().map(s).collect();
    if o.format == "mp3" {
        let audio = o.audio_path.clone().unwrap_or_default();
        for x in [
            "-i",
            &audio,
            "-vn",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "256k",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-f",
            "mp3",
            &o.path,
        ] {
            a.push(s(x));
        }
        return a;
    }
    // Frames arrive as raw RGBA, bottom row first.
    for x in [
        "-f".to_string(),
        "rawvideo".into(),
        "-pix_fmt".into(),
        "rgba".into(),
        "-s".into(),
        format!("{}x{}", o.width, o.height),
        "-r".into(),
        o.fps.to_string(),
        "-i".into(),
        "pipe:0".into(),
    ] {
        a.push(x);
    }
    if let Some(au) = &o.audio_path {
        a.extend([s("-i"), au.clone()]);
    }
    a.extend([s("-map"), s("0:v:0")]);
    if o.audio_path.is_some() {
        a.extend([s("-map"), s("1:a:0")]);
    }
    a.extend([s("-vf"), s("vflip,format=yuv420p")]);
    if o.format == "webm" {
        let cpu = match o.quality.as_str() {
            "high" => 2,
            "low" => 6,
            _ => 4,
        };
        let k = match o.quality.as_str() {
            "high" => 0.12,
            "low" => 0.04,
            _ => 0.07,
        };
        let br = (o.width as f64 * o.height as f64 * o.fps as f64 * k / 1000.0).round() as u64;
        a.extend([
            s("-c:v"),
            s("libvpx-vp9"),
            s("-deadline"),
            s("realtime"),
            s("-cpu-used"),
            s(cpu),
            s("-row-mt"),
            s("1"),
            s("-threads"),
            s(cpus.saturating_sub(1).max(2)),
            s("-b:v"),
            format!("{br}k"),
            s("-g"),
            s(o.fps * 4),
        ]);
        if o.audio_path.is_some() {
            a.extend([
                s("-c:a"),
                s("libopus"),
                s("-b:a"),
                s("160k"),
                s("-ar"),
                s("48000"),
                s("-ac"),
                s("2"),
            ]);
        }
        a.extend([s("-f"), s("webm")]);
    } else {
        let preset = match o.quality.as_str() {
            "high" => "slow",
            "low" => "veryfast",
            _ => "medium",
        };
        a.extend([
            s("-c:v"),
            s("libx264"),
            s("-preset"),
            s(preset),
            s("-crf"),
            s(crf(&o.quality)),
            s("-g"),
            s(o.fps * 2),
            s("-profile:v"),
            s("high"),
        ]);
        if o.audio_path.is_some() {
            a.extend([
                s("-c:a"),
                s("aac"),
                s("-b:a"),
                s("256k"),
                s("-ar"),
                s("48000"),
                s("-ac"),
                s("2"),
            ]);
        }
        a.extend([
            s("-movflags"),
            s("+faststart"),
            s("-f"),
            s(if o.format == "mov" { "mov" } else { "mp4" }),
        ]);
    }
    a.push(o.path.clone());
    a
}

const BASE_QUIET: [&str; 5] = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y"];

pub fn proxy_args(src: &str, tmp: &str, with_audio: bool) -> Vec<String> {
    let mut a: Vec<String> = BASE_QUIET.iter().map(s).collect();
    a.extend([s("-i"), s(src), s("-map"), s("0:v:0")]);
    if with_audio {
        a.extend([s("-map"), s("0:a:0?")]);
    }
    a.extend([
        s("-vf"),
        s("scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p"),
        s("-c:v"),
        s("libx264"),
        s("-preset"),
        s("veryfast"),
        s("-crf"),
        s("20"),
        s("-g"),
        s("30"),
    ]);
    if with_audio {
        a.extend([
            s("-c:a"),
            s("aac"),
            s("-b:a"),
            s("192k"),
            s("-ar"),
            s("48000"),
        ]);
    } else {
        a.push(s("-an"));
    }
    a.extend([s("-movflags"), s("+faststart"), s("-f"), s("mp4"), s(tmp)]);
    a
}

pub fn remux_args(raw: &str, out: &str) -> Vec<String> {
    let mut a: Vec<String> = BASE_QUIET.iter().map(s).collect();
    a.extend([s("-i"), s(raw), s("-map"), s("0:v:0"), s("-c"), s("copy")]);
    if out.to_lowercase().ends_with(".mp4") {
        a.extend([s("-movflags"), s("+faststart"), s("-f"), s("mp4")]);
    } else {
        a.extend([s("-f"), s("webm")]);
    }
    a.push(s(out));
    a
}

// ---------- export jobs ----------

struct Job {
    child: Child,
    stdin: Option<ChildStdin>,
    stderr: Arc<Mutex<String>>,
    opts: ExportOpts,
}

static JOB: OnceLock<Mutex<Option<Job>>> = OnceLock::new();

fn job_slot() -> &'static Mutex<Option<Job>> {
    JOB.get_or_init(|| Mutex::new(None))
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn cancel_job(slot: &mut Option<Job>) {
    if let Some(mut j) = slot.take() {
        drop(j.stdin.take());
        let _ = j.child.kill();
        let _ = j.child.wait();
        let path = j.opts.path.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            let _ = std::fs::remove_file(path);
        });
    }
}

fn collect_stderr(child: &mut Child) -> Arc<Mutex<String>> {
    let buf = Arc::new(Mutex::new(String::new()));
    if let Some(mut e) = child.stderr.take() {
        let b = buf.clone();
        std::thread::spawn(move || {
            let mut chunk = [0u8; 4096];
            while let Ok(n) = std::io::Read::read(&mut e, &mut chunk) {
                if n == 0 {
                    break;
                }
                lock(&b).push_str(&String::from_utf8_lossy(&chunk[..n]));
            }
        });
    }
    buf
}

/// The wave file the page mixed, kept in the cache until the export ends.
pub fn export_audio(bytes: &[u8]) -> Res<String> {
    let name = format!(
        "export-audio-{}.wav",
        chrono::Local::now().timestamp_millis()
    );
    crate::commands::cache_write(&name, bytes)
}

#[tauri::command]
pub async fn export_start(opts: Value) -> Res<bool> {
    crate::decoder::clear();
    let opts: ExportOpts = serde_json::from_value(opts).map_err(err)?;
    let args = export_args(
        &opts,
        std::thread::available_parallelism().map_or(2, |n| n.get()),
    );
    if std::env::var("CURRENT_LOG").is_ok() {
        println!("[export] {} {}", ffmpeg_path().display(), json!(args));
    }
    let mut slot = lock(job_slot());
    cancel_job(&mut slot);
    let mut child = ffmpeg()
        .args(&args)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;
    let stdin = child.stdin.take();
    let stderr = collect_stderr(&mut child);
    *slot = Some(Job {
        child,
        stdin,
        stderr,
        opts,
    });
    Ok(true)
}

/// One raw RGBA frame (called from the scheme handler; blocks while the encoder catches up).
pub fn export_frame(bytes: &[u8]) -> Res<String> {
    let mut slot = lock(job_slot());
    let Some(j) = slot.as_mut() else {
        return Err("Export was canceled.".into());
    };
    let expected = u64::from(j.opts.width)
        .checked_mul(u64::from(j.opts.height))
        .and_then(|pixels| pixels.checked_mul(4));
    if expected != Some(bytes.len() as u64) {
        return Err("Export frame dimensions do not match the encoder".into());
    }
    if let Ok(Some(_)) = j.child.try_wait() {
        let e = lock(&j.stderr).trim().to_string();
        return Err(if e.is_empty() {
            "The encoder stopped.".into()
        } else {
            e
        });
    }
    let Some(stdin) = j.stdin.as_mut() else {
        return Err("Export was canceled.".into());
    };
    stdin.write_all(bytes).map_err(|_| {
        let e = lock(&j.stderr).trim().to_string();
        if e.is_empty() {
            "The encoder stopped.".to_string()
        } else {
            e
        }
    })?;
    Ok("ok".into())
}

#[tauri::command]
pub async fn export_finish() -> Res<Value> {
    crate::decoder::clear();
    tauri::async_runtime::spawn_blocking(|| {
        crate::gpu::clear_export();
        let mut j = lock(job_slot())
            .take()
            .ok_or_else(|| "Export was canceled.".to_string())?;
        drop(j.stdin.take());
        let status = j.child.wait().map_err(err)?;
        std::thread::sleep(Duration::from_millis(30));
        if let Some(a) = &j.opts.audio_path {
            let _ = std::fs::remove_file(a);
        }
        if !status.success() {
            let e = lock(&j.stderr).trim().to_string();
            let tail: Vec<&str> = e.lines().rev().take(3).collect();
            let msg = tail.into_iter().rev().collect::<Vec<_>>().join("\n");
            return Err(if msg.is_empty() {
                format!("Encoder exited with code {}", status.code().unwrap_or(-1))
            } else {
                msg
            });
        }
        let size = std::fs::metadata(&j.opts.path).map_err(err)?.len();
        Ok(json!({ "path": j.opts.path, "size": size }))
    })
    .await
    .map_err(err)?
}

#[tauri::command]
pub async fn export_cancel() -> bool {
    crate::decoder::clear();
    cancel_job(&mut lock(job_slot()));
    let _ = tauri::async_runtime::spawn_blocking(crate::gpu::clear_export).await;
    true
}

// ---------- media proxies ----------

/// Decode a video's audio on the container's timeline, including silence
/// before an audio track that starts later than the picture.
pub fn timed_audio(body: &[u8]) -> Res<Vec<u8>> {
    let src: PathBuf = serde_json::from_slice(body).map_err(err)?;
    if !src.is_file() {
        return Err("Missing media file".into());
    }
    let output = ffmpeg()
        .args([
            "-nostdin",
            "-v",
            "error",
            "-protocol_whitelist",
            "file,pipe",
            "-threads",
            "1",
            "-copyts",
            "-start_at_zero",
            "-i",
        ])
        .arg(src)
        .args([
            "-map",
            "0:a:0",
            "-vn",
            "-af",
            "aresample=48000:async=1:first_pts=0",
            "-c:a",
            "pcm_s16le",
            "-f",
            "wav",
            "pipe:1",
        ])
        .stdin(Stdio::null())
        .output()
        .map_err(err)?;
    if !output.status.success() || output.stdout.is_empty() {
        return Err("No readable audio track".into());
    }
    Ok(output.stdout)
}

fn proxy_locks() -> &'static Mutex<HashMap<PathBuf, Arc<Mutex<()>>>> {
    static L: OnceLock<Mutex<HashMap<PathBuf, Arc<Mutex<()>>>>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(HashMap::new()))
}

// Downsample audio for the timeline without transferring an entire video
// through the webview. Keep left and right peaks even for out-of-phase audio.
fn waveform(mut input: impl std::io::Read) -> std::io::Result<Vec<f32>> {
    let mut peaks = Vec::new();
    let mut block = [0u8; 320 * 2 * 2]; // 20 ms at 16 kHz, stereo s16le
    loop {
        let mut used = 0;
        while used < block.len() {
            let n = input.read(&mut block[used..])?;
            if n == 0 {
                break;
            }
            used += n;
        }
        if used == 0 {
            break;
        }
        let peak = block[..used]
            .chunks_exact(2)
            .map(|s| i16::from_le_bytes([s[0], s[1]]).unsigned_abs())
            .max()
            .unwrap_or(0);
        peaks.push(f32::from(peak) / 32768.0);
        if used < block.len() {
            break;
        }
    }
    Ok(peaks)
}

#[tauri::command]
pub async fn media_waveform(src: String) -> Res<Vec<f32>> {
    static JOB: Mutex<()> = Mutex::new(());
    tauri::async_runtime::spawn_blocking(move || {
        if !Path::new(&src).is_file() {
            return Err("Missing media file".into());
        }
        let _job = lock(&JOB);
        let mut child = ffmpeg()
            .args([
                "-nostdin",
                "-v",
                "error",
                "-protocol_whitelist",
                "file,pipe",
                "-threads",
                "1",
                "-i",
            ])
            .arg(src)
            .args([
                "-map", "0:a:0", "-vn", "-t", "86400", "-ac", "2", "-ar", "16000", "-f", "s16le",
                "pipe:1",
            ])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(err)?;
        let result = waveform(child.stdout.take().unwrap());
        let status = child.wait().map_err(err)?;
        if !status.success() {
            return Err("No readable audio for this waveform".into());
        }
        result.map_err(err)
    })
    .await
    .map_err(err)?
}

#[test]
fn waveform_records_both_channels_and_partial_blocks() {
    let mut data = vec![0u8; 1284];
    data[2..4].copy_from_slice(&i16::MIN.to_le_bytes());
    data[1280..1282].copy_from_slice(&16384i16.to_le_bytes());
    assert_eq!(waveform(data.as_slice()).unwrap(), vec![1.0, 0.5]);
}

fn run_proxy(src: &str, tmp: &Path, with_audio: bool) -> Result<(), String> {
    let out = ffmpeg()
        .args(proxy_args(src, &tmp.to_string_lossy(), with_audio))
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("Could not start ffmpeg: {e}"))?;
    let big = std::fs::metadata(tmp)
        .map(|m| m.len() > 1000)
        .unwrap_or(false);
    if out.status.success() && big {
        return Ok(());
    }
    let e = String::from_utf8_lossy(&out.stderr);
    Err(e
        .trim()
        .lines()
        .last()
        .unwrap_or("Could not convert this file.")
        .to_string())
}

/// Files the engine cannot decode (AVI, MTS, odd codecs) become an H.264/AAC MP4 in the cache, once.
#[tauri::command]
pub async fn media_proxy(src: String) -> Res<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let meta = std::fs::metadata(&src).map_err(err)?;
        let mtime = meta
            .modified()
            .ok()
            .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |d| d.as_millis());
        let key = format!("{:016x}", fnv(&format!("{src}|{}|{mtime}", meta.len())));
        let out = paths::cache_dir().join(format!("proxy-{key}.mp4"));
        let gate = lock(proxy_locks()).entry(out.clone()).or_default().clone();
        let _turn = lock(&gate);
        if out.is_file() {
            return Ok(out.to_string_lossy().into_owned());
        }
        std::fs::create_dir_all(paths::cache_dir()).map_err(err)?;
        let tmp = out.with_extension("mp4.part");
        let r = run_proxy(&src, &tmp, true).or_else(|_| run_proxy(&src, &tmp, false));
        match r {
            Ok(()) => {
                std::fs::rename(&tmp, &out).map_err(err)?;
                Ok(out.to_string_lossy().into_owned())
            }
            Err(e) => {
                let _ = std::fs::remove_file(&tmp);
                Err(e)
            }
        }
    })
    .await
    .map_err(err)?
}

fn fnv(s: &str) -> u64 {
    s.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

// ---------- recordings ----------

/// Screen and webcam recordings go to ~/Videos/Current recordings. MediaRecorder's WebM has no
/// duration or seek index, so it is rewrapped (not re-encoded); microphone sound arrives as WAV.
pub fn save_recording(bytes: &[u8], name: &str, ext: &str) -> Res<String> {
    let dir = std::env::var("CURRENT_RECORDING_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| paths::videos_dir().join("Current recordings"));
    let dir = std::path::absolute(&dir).unwrap_or(dir);
    std::fs::create_dir_all(&dir).map_err(err)?;
    let name = paths::base_name(name);
    let ext = if ext.is_empty() { "webm" } else { ext };
    let mut out = dir.join(format!("{name}.{ext}"));
    let mut i = 2;
    while out.exists() {
        out = dir.join(format!("{name} ({i}).{ext}"));
        i += 1;
    }
    let rewrap = ext == "webm" || (ext == "mp4" && cfg!(target_os = "macos"));
    if !rewrap {
        std::fs::write(&out, bytes).map_err(err)?;
        return Ok(out.to_string_lossy().into_owned());
    }
    std::fs::create_dir_all(paths::cache_dir()).map_err(err)?;
    let raw = paths::cache_dir().join(format!(
        "rec-{}-{:x}.{ext}",
        chrono::Local::now().timestamp_millis(),
        fnv(&out.to_string_lossy()) & 0xfffff
    ));
    std::fs::write(&raw, bytes).map_err(err)?;
    let ok = remux(&raw, &out, bytes.len())
        && std::fs::metadata(&out)
            .map(|m| m.len() > 1000)
            .unwrap_or(false);
    if !ok {
        std::fs::copy(&raw, &out).map_err(err)?; // still playable, just without a seek index
    }
    let _ = std::fs::remove_file(&raw);
    Ok(out.to_string_lossy().into_owned())
}

fn remux(raw: &Path, out: &Path, size: usize) -> bool {
    let Ok(mut child) = ffmpeg()
        .args(remux_args(&raw.to_string_lossy(), &out.to_string_lossy()))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    else {
        return false;
    };
    let limit = Instant::now() + Duration::from_millis(30_000 + size as u64 / 20_000);
    loop {
        match child.try_wait() {
            Ok(Some(st)) => return st.success(),
            Ok(None) if Instant::now() < limit => std::thread::sleep(Duration::from_millis(40)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn opts(format: &str, quality: &str, audio: bool) -> ExportOpts {
        ExportOpts {
            path: "/o/out".into(),
            format: format.into(),
            width: 1920,
            height: 1080,
            fps: 30,
            quality: quality.into(),
            audio_path: audio.then(|| "/c/a.wav".into()),
        }
    }

    #[test]
    fn mp4_matches_encoder_js() {
        let a = export_args(&opts("mp4", "medium", true), 8).join(" ");
        assert_eq!(
            a,
            "-hide_banner -loglevel error -y -f rawvideo -pix_fmt rgba -s 1920x1080 -r 30 -i pipe:0 -i /c/a.wav -map 0:v:0 -map 1:a:0 -vf vflip,format=yuv420p -c:v libx264 -preset medium -crf 21 -g 60 -profile:v high -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart -f mp4 /o/out"
        );
    }

    #[test]
    fn webm_and_mov_and_mp3() {
        let w = export_args(&opts("webm", "high", false), 8).join(" ");
        assert!(
            w.contains("-cpu-used 2 -row-mt 1 -threads 7 -b:v 7465k -g 120"),
            "{w}"
        );
        assert!(!w.contains("-map 1:a:0") && w.ends_with("-f webm /o/out"));
        let m = export_args(&opts("mov", "low", true), 8).join(" ");
        assert!(m.contains("-preset veryfast -crf 26") && m.contains("-f mov /o/out"));
        let a = export_args(&opts("mp3", "medium", true), 8).join(" ");
        assert_eq!(
            a,
            "-hide_banner -loglevel error -y -i /c/a.wav -vn -c:a libmp3lame -b:a 256k -ar 48000 -ac 2 -f mp3 /o/out"
        );
    }

    #[test]
    fn proxy_and_remux() {
        let p = proxy_args("/s.avi", "/t.part", false).join(" ");
        assert!(p.contains("-an -movflags +faststart -f mp4 /t.part") && !p.contains("0:a:0?"));
        assert!(
            proxy_args("/s.avi", "/t.part", true)
                .join(" ")
                .contains("-map 0:a:0? ")
        );
        assert!(
            remux_args("/r.webm", "/o.mp4")
                .join(" ")
                .ends_with("-c copy -movflags +faststart -f mp4 /o.mp4")
        );
        assert!(
            remux_args("/r.webm", "/o.webm")
                .join(" ")
                .ends_with("-c copy -f webm /o.webm")
        );
    }
}
