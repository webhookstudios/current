//! OS permission status and settings for the editor's recording controls.
#[tauri::command]
pub fn media_access(kind: String) -> Result<&'static str, String> {
    #[cfg(target_os = "macos")]
    return mac::status(&kind);
    #[cfg(not(target_os = "macos"))]
    match kind.as_str() {
        "camera" | "microphone" | "screen" => Ok("not-determined"),
        _ => Err("Unknown recording device".into()),
    }
}

#[tauri::command]
pub fn open_privacy(kind: String) -> Result<(), String> {
    let pane = match kind.as_str() {
        "camera" => "Camera",
        "microphone" => "Microphone",
        "screen" => "ScreenCapture",
        _ => return Err("Unknown recording device".into()),
    };
    #[cfg(target_os = "macos")]
    return std::process::Command::new("/usr/bin/open")
        .arg(format!(
            "x-apple.systempreferences:com.apple.preference.security?Privacy_{pane}"
        ))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string());
    #[cfg(not(target_os = "macos"))]
    Err(format!(
        "{pane} permissions are managed by the system picker"
    ))
}

#[cfg(target_os = "macos")]
mod mac {
    use objc2::{class, msg_send, runtime::AnyObject};

    #[link(name = "AVFoundation", kind = "framework")]
    unsafe extern "C" {
        static AVMediaTypeAudio: *const AnyObject;
        static AVMediaTypeVideo: *const AnyObject;
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGPreflightScreenCaptureAccess() -> bool;
        fn CGRequestScreenCaptureAccess() -> bool;
    }

    pub fn status(kind: &str) -> Result<&'static str, String> {
        // SAFETY: AVFoundation owns the NSString constants. The class method
        // returns AVAuthorizationStatus (NSInteger) and does not retain input.
        let code: isize = unsafe {
            let ty = match kind {
                "camera" => AVMediaTypeVideo,
                "microphone" => AVMediaTypeAudio,
                "screen" => {
                    return Ok(
                        if CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() {
                            "granted"
                        } else {
                            "denied"
                        },
                    );
                }
                _ => return Err("Unknown recording device".into()),
            };
            msg_send![class!(AVCaptureDevice), authorizationStatusForMediaType: ty]
        };
        Ok(match code {
            0 => "not-determined",
            1 => "restricted",
            3 => "granted",
            _ => "denied",
        })
    }
}

#[cfg(target_os = "linux")]
pub fn configure(w: &tauri::WebviewWindow, mocks: bool) -> tauri::Result<()> {
    use gtk::prelude::{Cast, DialogExt, GtkWindowExt, WidgetExt};
    use webkit2gtk::{
        PermissionRequestExt, SecurityManagerExt, SettingsExt, UserMediaPermissionRequest,
        UserMediaPermissionRequestExt, WebContextExt, WebViewExt,
    };
    w.with_webview(move |webview| {
        let view = webview.inner();
        if let Some(manager) = view.context().and_then(|c| c.security_manager()) {
            manager.register_uri_scheme_as_secure("current");
        }
        if let Some(settings) = WebViewExt::settings(&view) {
            settings.set_enable_media_stream(true);
            settings.set_enable_mock_capture_devices(mocks);
        }
        view.connect_permission_request(move |view, req| {
            let Some(media) = req.downcast_ref::<UserMediaPermissionRequest>() else {
                return false;
            };
            if !view
                .uri()
                .is_some_and(|url| url.starts_with("current://localhost/"))
            {
                req.deny();
                return true;
            }
            let devices = match (media.is_for_audio_device(), media.is_for_video_device()) {
                (true, true) => "camera and microphone",
                (true, false) => "microphone",
                (false, true) => "camera",
                _ => "screen",
            };
            if mocks && devices != "screen" {
                req.allow();
                return true;
            }
            let parent = view
                .toplevel()
                .and_then(|w| w.downcast::<gtk::Window>().ok());
            let dialog = gtk::MessageDialog::new(
                parent.as_ref(),
                gtk::DialogFlags::MODAL,
                gtk::MessageType::Question,
                gtk::ButtonsType::YesNo,
                &format!("Allow Current to record your {devices}?"),
            );
            dialog.set_default_response(gtk::ResponseType::No);
            let request = req.clone();
            dialog.connect_response(move |d, response| {
                if response == gtk::ResponseType::Yes {
                    request.allow()
                } else {
                    request.deny()
                }
                d.close();
            });
            dialog.show_all();
            true
        });
    })
}
