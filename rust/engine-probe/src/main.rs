//! Stage 1 (ADR-007): load Current's editor engine in this platform's webview, run its checks
//! (web features, shaders, title drawing, offline audio, the music engine) and print the report.

use std::sync::atomic::{AtomicI32, Ordering};

static FAILED: AtomicI32 = AtomicI32::new(-1);

#[tauri::command]
fn report(app: tauri::AppHandle, json: String, failed: i32) {
    println!("{json}");
    FAILED.store(failed, Ordering::SeqCst);
    app.exit(0);
}

fn main() {
    let run = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![report])
        .run(tauri::generate_context!());
    if let Err(e) = run {
        eprintln!("the probe window could not start: {e}");
        std::process::exit(2);
    }
    std::process::exit(match FAILED.load(Ordering::SeqCst) { 0 => 0, -1 => 3, _ => 1 });
}
