//! Current - Rust: the Current video editor as a Tauri app (ADR-001). This replaces Electron's main
//! process (main.js and preload.js); the editor page in src/ runs unchanged, reached through the
//! `current://` scheme (ADR-014) and the `window.native` shim in native.js.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod assistant;
mod captions;
mod commands;
mod connector;
mod decoder;
mod encoder;
mod gpu;
mod local_models;
mod media_access;
mod menus;
mod paths;
mod providers;
mod scheme;
mod selftest;
mod shared_theme;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::webview::PageLoadEvent;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

/// How the app was started: `--selftest=<file.js>` runs a test module in the page (as Current does).
pub struct Launch {
    pub selftest: Option<PathBuf>,
}

/// Set once the person has confirmed closing (or there was nothing to save).
pub struct AllowClose(pub AtomicBool);

/// The URL for a file through the `current://` scheme (ADR-014).
pub fn scheme_url(path: &std::path::Path) -> String {
    let p = path.to_string_lossy().replace('\\', "/");
    let enc: String = p
        .split('/')
        .map(|s| {
            percent_encoding::utf8_percent_encode(s, percent_encoding::NON_ALPHANUMERIC).to_string()
        })
        .collect::<Vec<_>>()
        .join("/");
    let enc = if enc.starts_with('/') {
        enc
    } else {
        format!("/{enc}")
    };
    if cfg!(windows) {
        format!("http://current.localhost{enc}")
    } else {
        format!("current://localhost{enc}")
    }
}

/// WebKitGTK plays video through GStreamer, and the VA-API H.264 decoder (`vah264dec`) makes seeks
/// into a clip's first group of pictures fail ("Invalid frame num"), so the editor cannot show an
/// exact frame. The software decoder is used instead; `CURRENT_HW_DECODE=1` keeps the VA-API one.
/// Software-decoded frames reach a canvas or WebGL texture as empty pictures unless WebKit's DMABUF
/// renderer is off, so that is turned off too (unless the person set it themselves).
#[cfg(target_os = "linux")]
fn prefer_software_h264() {
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        // SAFETY: first thing in main, before any other thread exists.
        unsafe { std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1") };
    }
    if std::env::var_os("CURRENT_HW_DECODE").is_some() {
        return;
    }
    let rank = match std::env::var("GST_PLUGIN_FEATURE_RANK") {
        Ok(r) if !r.is_empty() => format!("{r},vah264dec:0"),
        _ => "vah264dec:0".to_string(),
    };
    // SAFETY: first thing in main, before any other thread exists.
    unsafe { std::env::set_var("GST_PLUGIN_FEATURE_RANK", rank) };
}

fn main() {
    if std::env::args().any(|a| a == "--mcp-bridge") {
        connector::run_bridge();
        return;
    }
    #[cfg(target_os = "linux")]
    prefer_software_h264();
    let args: Vec<String> = std::env::args().collect();
    let selftest = args
        .iter()
        .find_map(|a| a.strip_prefix("--selftest="))
        .map(|f| std::path::absolute(f).unwrap_or_else(|_| PathBuf::from(f)));
    let _ = std::fs::create_dir_all(paths::cache_dir());

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Launch { selftest })
        .manage(AllowClose(AtomicBool::new(false)))
        .manage(menus::Popup::default())
        .register_asynchronous_uri_scheme_protocol("current", |_ctx, req, responder| {
            if matches!(req.uri().path(), "/__native/decode-frame" | "/__native/decode-timed-audio" | "/__native/export-gpu-frame" | "/__native/preview-gpu-frame" | "/__native/export-gpu-ready" | "/__native/gpu-grade") {
                tauri::async_runtime::spawn_blocking(move || responder.respond(scheme::handle(&req)));
            } else {
                responder.respond(scheme::handle(&req));
            }
        })
        .on_menu_event(|app, e| menus::on_event(app, e.id().as_ref()))
        .invoke_handler(tauri::generate_handler![
            commands::dialog_import_media,
            media_access::media_access,
            media_access::open_privacy,
            commands::dialog_open_project,
            commands::dialog_relink_media,
            commands::dialog_save_project,
            commands::dialog_export_path,
            commands::dialog_choose_image,
            commands::dialog_message,
            commands::brand_load,
            commands::brand_save,
            commands::fs_read_text,
            commands::fs_write_text,
            commands::fs_read_binary,
            commands::fs_exists,
            commands::fs_stat,
            commands::fs_cache_write,
            commands::fs_cache_path,
            commands::voiceover_save,
            encoder::gst_check,
            providers::assistant_services,
            assistant::assistant_result,
            assistant::assistant_ready,
            assistant::assistant_key_status,
            assistant::assistant_save_key,
            assistant::assistant_remove_key,
            assistant::assistant_panel_send,
            assistant::assistant_panel_stop,
            assistant::assistant_panel_reset,
            assistant::selftest_fake_claude,
            assistant::selftest_fake_claude_requests,
            connector::assistant_get,
            connector::assistant_set,
            connector::assistant_save_bundle,
            connector::selftest_bridge,
            local_models::local_status,
            local_models::local_pull,
            local_models::local_cancel,
            local_models::local_remove,
            captions::captions_status,
            captions::captions_download,
            captions::captions_transcribe,
            captions::captions_cancel,
            encoder::export_start,
            encoder::export_finish,
            encoder::export_cancel,
            encoder::media_proxy,
            encoder::media_waveform,
            commands::shell_show_item,
            commands::shell_open_export,
            commands::shell_open_external,
            shared_theme::theme_state,
            shared_theme::theme_save,
            shared_theme::theme_open_grove,
            commands::app_info,
            commands::win_set_title,
            commands::win_minimize,
            commands::win_restore,
            commands::recovery_write,
            commands::recovery_read,
            commands::recovery_remove,
            commands::recovery_list,
            commands::recent_list,
            commands::recent_add,
            commands::recent_remove,
            menus::menu_edit_text,
            menus::menu_set_app,
            menus::menu_popup,
            selftest::selftest_log,
            selftest::selftest_done,
            selftest::selftest_capture,
            selftest::selftest_write_text,
            close_now,
        ])
        .setup(|app| {
            let index = paths::app_root().join("src").join("index.html");
            let url = scheme_url(&index).parse().map_err(|e| format!("bad page URL: {e}"))?;
            let selftest = app.state::<Launch>().selftest.clone();
            let shim = include_str!("native.js")
                .replace("@@SCHEME@@", if cfg!(windows) { "http://current.localhost" } else { "current://localhost" })
                .replace("@@SELFTEST@@", if selftest.is_some() { "true" } else { "false" });
            let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol(url))
                .title("Current")
                .inner_size(1600.0, 960.0)
                .min_inner_size(1100.0, 700.0)
                .theme(Some(tauri::Theme::Dark))
                .initialization_script(&shim)
                .on_page_load(move |w, p| {
                    if std::env::var("CURRENT_DEBUG").is_ok() {
                        eprintln!("[shell] page {:?} {}", p.event(), p.url());
                        let _ = w.eval("document.title = 'tauri:' + typeof window.__TAURI__ + ' native:' + typeof window.native; setTimeout(() => { try { window.__TAURI__.core.invoke('selftest_log', { text: 'probe: ' + document.title + ' scripts:' + document.scripts.length }); } catch (e) { } }, 500)");
                    }
                    if p.event() == PageLoadEvent::Finished
                        && let Some(file) = &selftest
                    {
                        selftest::start(&w, file);
                    }
                });
            #[cfg(target_os = "macos")]
            {
                use tauri::window::{Effect, EffectState, EffectsBuilder};
                b = b
                    .title_bar_style(tauri::TitleBarStyle::Overlay)
                    .hidden_title(true)
                    .traffic_light_position(tauri::LogicalPosition::new(16.0, 22.0))
                    .transparent(true)
                    .effects(EffectsBuilder::new().effect(Effect::Sidebar).state(EffectState::FollowsWindowActiveState).build());
                menus::set_app_menu(app.handle(), None)?;
            }
            #[cfg(not(target_os = "macos"))]
            {
                b = b.background_color(tauri::window::Color(0x15, 0x16, 0x1a, 0xff));
            }
            let w = b.build()?;
            #[cfg(target_os = "linux")]
            media_access::configure(&w, app.state::<Launch>().selftest.is_some() && std::env::args().any(|s|s=="--use-fake-device-for-media-stream"))?;
            let handle = app.handle().clone();
            w.on_window_event(move |e| {
                if let tauri::WindowEvent::CloseRequested { api, .. } = e
                    && !handle.state::<AllowClose>().0.load(Ordering::SeqCst)
                {
                    // the page asks about unsaved changes, then calls close_now
                    api.prevent_close();
                    let _ = handle.emit("app:close-requested", ());
                }
            });
            connector::init(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                decoder::clear();
                connector::shutdown();
            }
        }),
        Err(e) => {
            eprintln!("Current could not start: {e}");
            std::process::exit(2);
        }
    }
}

/// Close the window for real (after the unsaved-changes question).
#[tauri::command]
async fn close_now(
    window: tauri::WebviewWindow,
    allow: tauri::State<'_, AllowClose>,
) -> Result<(), String> {
    allow.0.store(true, Ordering::SeqCst);
    window.close().map_err(|e| e.to_string())
}
