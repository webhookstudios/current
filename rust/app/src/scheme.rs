//! The `current://` scheme (ADR-014): one same-origin source for the editor page, its modules and
//! the person's media, served from their real paths with byte ranges for video seeking.

use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;

use tauri::http::{Request, Response, StatusCode, header};

/// The URL path is the file's absolute path, percent-encoded (`current://localhost/Users/…`).
fn path_of(req: &Request<Vec<u8>>) -> PathBuf {
    let raw = req.uri().path();
    let decoded = percent_encoding::percent_decode_str(raw)
        .decode_utf8_lossy()
        .into_owned();
    // Windows: `/C:/Users/…` → `C:/Users/…`
    #[cfg(windows)]
    let decoded = decoded
        .strip_prefix('/')
        .map(str::to_owned)
        .unwrap_or(decoded);
    PathBuf::from(decoded)
}

fn plain(status: StatusCode, text: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain")
        .body(text.as_bytes().to_vec())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

/// `bytes=a-b`, `bytes=a-` or `bytes=-n` for a file of `len` bytes.
fn parse_range(h: &str, len: u64) -> Option<(u64, u64)> {
    let spec = h.strip_prefix("bytes=")?.split(',').next()?.trim();
    let (a, b) = spec.split_once('-')?;
    let (start, end) = match (a.trim(), b.trim()) {
        ("", n) => {
            let n: u64 = n.parse().ok()?;
            (len.saturating_sub(n), len.checked_sub(1)?)
        }
        (s, "") => (s.parse().ok()?, len.checked_sub(1)?),
        (s, e) => (
            s.parse().ok()?,
            e.parse::<u64>().ok()?.min(len.checked_sub(1)?),
        ),
    };
    (start <= end && start < len).then_some((start, end))
}

/// Binary calls from the page (ADR-014): POST `/__native/<call>`, the bytes as the body. Tauri's own
/// binary IPC channel is not reachable from a `current://` page, and its fallback is far too slow
/// for media-sized data.
fn native_call(req: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let call = req.uri().path().trim_start_matches("/__native/");
    let query = req.uri().query().unwrap_or("");
    let arg = |k: &str| {
        query
            .split('&')
            .find_map(|kv| kv.strip_prefix(&format!("{k}=")))
            .map(|v| {
                percent_encoding::percent_decode_str(v)
                    .decode_utf8_lossy()
                    .into_owned()
            })
            .unwrap_or_default()
    };
    if call == "decode-frame" {
        return match crate::decoder::frame(req.body()) {
            Ok(bytes) => Response::builder()
                .header(header::CONTENT_TYPE, "application/octet-stream")
                .header(header::CACHE_CONTROL, "no-store")
                .body(bytes)
                .unwrap(),
            Err(e) => plain(StatusCode::INTERNAL_SERVER_ERROR, &e),
        };
    }
    if call == "decode-timed-audio" {
        return match crate::encoder::timed_audio(req.body()) {
            Ok(bytes) => Response::builder()
                .header(header::CONTENT_TYPE, "application/octet-stream")
                .header(header::CACHE_CONTROL, "no-store")
                .body(bytes)
                .unwrap(),
            Err(e) => plain(StatusCode::UNPROCESSABLE_ENTITY, &e),
        };
    }
    if call == "export-gpu-ready" {
        return if crate::gpu::hardware_available() {
            plain(StatusCode::OK, "ok")
        } else {
            plain(StatusCode::SERVICE_UNAVAILABLE, "Hardware GPU unavailable")
        };
    }
    if matches!(call, "export-gpu-frame" | "preview-gpu-frame") {
        use crate::gpu::ExportError;
        let result = if call == "preview-gpu-frame" {
            crate::gpu::preview(req.body())
        } else {
            crate::gpu::export(req.body())
        };
        return match result {
            Ok(bytes) => Response::builder()
                .header(header::CONTENT_TYPE, "application/octet-stream")
                .header(header::CACHE_CONTROL, "no-store")
                .body(bytes)
                .unwrap(),
            Err(ExportError::Failed(e)) => plain(StatusCode::INTERNAL_SERVER_ERROR, &e),
            Err(ExportError::Unavailable(e)) => plain(StatusCode::SERVICE_UNAVAILABLE, &e),
            Err(ExportError::Unsupported(e)) => plain(StatusCode::UNPROCESSABLE_ENTITY, &e),
        };
    }
    if call == "gpu-grade" {
        let value = |key: &str| arg(key).parse::<f32>().unwrap_or(0.0);
        return match crate::gpu::grade_rgba(
            req.body(),
            value("exposure"),
            value("brightness"),
            value("contrast"),
        ) {
            Ok(bytes) => Response::builder()
                .header(header::CONTENT_TYPE, "application/octet-stream")
                .header(header::CACHE_CONTROL, "no-store")
                .body(bytes)
                .unwrap(),
            Err(e) => plain(StatusCode::INTERNAL_SERVER_ERROR, &e),
        };
    }
    let result = match call {
        "decode-close" => crate::decoder::close(arg("id")),
        "cache-write" => crate::commands::cache_write(&arg("name"), req.body()),
        "voiceover-save" => crate::commands::save_voiceover(req.body()),
        "export-audio" => crate::encoder::export_audio(req.body()),
        "export-frame" => crate::encoder::export_frame(req.body()),
        "recording-save" => crate::encoder::save_recording(req.body(), &arg("name"), &arg("ext")),
        _ => Err(format!("unknown call {call}")),
    };
    match result {
        Ok(text) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(text.into_bytes())
            .unwrap_or_else(|_| Response::new(Vec::new())),
        Err(e) => plain(StatusCode::INTERNAL_SERVER_ERROR, &e),
    }
}

pub fn handle(req: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let help = match req.uri().path() {
        "/__help/quick-start" => Some(include_str!("../../../docs/quick-start.md")),
        "/__help/release-notes" => Some(include_str!("../../../RELEASE-NOTES.md")),
        "/__help/film-and-vector-ink" => Some(include_str!("../../../docs/film-and-vector-ink.md")),
        _ => None,
    };
    if let Some(document) = help {
        return plain(StatusCode::OK, document);
    }
    if req.uri().path().starts_with("/__native/") {
        return native_call(req);
    }
    let path = path_of(req);
    let Ok(mut file) = File::open(&path) else {
        return plain(StatusCode::NOT_FOUND, "not found");
    };
    let len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let mime = mime_guess::from_path(&path).first_or_octet_stream();
    let mime = match path.extension().and_then(|e| e.to_str()) {
        Some("js" | "mjs") => "text/javascript".to_string(),
        _ => mime.essence_str().to_string(),
    };
    let base = Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "no-cache");

    if let Some(range) = req
        .headers()
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
    {
        let Some((start, end)) = parse_range(range, len) else {
            return Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{len}"))
                .body(Vec::new())
                .unwrap_or_else(|_| Response::new(Vec::new()));
        };
        let mut buf = vec![0; (end - start + 1) as usize];
        if file.seek(SeekFrom::Start(start)).is_err() || file.read_exact(&mut buf).is_err() {
            return plain(StatusCode::INTERNAL_SERVER_ERROR, "read failed");
        }
        return base
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{len}"))
            .body(buf)
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }
    let mut buf = Vec::with_capacity(len as usize);
    if file.read_to_end(&mut buf).is_err() {
        return plain(StatusCode::INTERNAL_SERVER_ERROR, "read failed");
    }
    base.status(StatusCode::OK)
        .body(buf)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

#[cfg(test)]
mod tests {
    use super::parse_range;

    #[test]
    fn ranges() {
        assert_eq!(parse_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_range("bytes=900-", 1000), Some((900, 999)));
        assert_eq!(parse_range("bytes=-100", 1000), Some((900, 999)));
        assert_eq!(parse_range("bytes=990-2000", 1000), Some((990, 999)));
        assert_eq!(parse_range("bytes=1000-", 1000), None);
        assert_eq!(parse_range("bytes=5-1", 1000), None);
    }
}
