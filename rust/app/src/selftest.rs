//! Self-tests: `current --selftest=tests/<name>.js` loads the editor, imports the test module into
//! the page and exits with its result, as Current's Electron build does. The page's console is
//! mirrored to stdout so `[test] …` lines can be read.

use std::path::Path;

use tauri::{AppHandle, Runtime, WebviewWindow};

pub fn start<R: Runtime>(w: &WebviewWindow<R>, file: &Path) {
    let url = crate::scheme_url(file);
    let js = format!(
        "window.__currentSelftest = true; setTimeout(() => import({url:?}).then(() => 0, (e) => {{ console.error('SELFTEST LOAD', e && (e.stack || e)); window.native.selftestDone(1); }}), 1500);"
    );
    if let Err(e) = w.eval(&js) {
        eprintln!("selftest: {e}");
    }
}

#[tauri::command]
pub fn selftest_log(text: String) {
    println!("[page] {text}");
}

#[tauri::command]
pub fn selftest_done<R: Runtime>(app: AppHandle<R>, code: i32) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(200));
        app.exit(code);
    });
}

/// Electron's capturePage has no Tauri equivalent yet: the screenshot is skipped, not faked.
#[tauri::command]
pub fn selftest_capture(file: String) -> bool {
    println!("[shell] screenshot skipped (not available in Current - Rust yet): {file}");
    true
}

#[tauri::command]
pub fn selftest_write_text(file: String, text: String) -> Result<bool, String> {
    std::fs::write(&file, text).map_err(|e| e.to_string())?;
    Ok(true)
}
