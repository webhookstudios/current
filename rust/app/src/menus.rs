//! macOS menus. The page describes its menus as data (`menu_set_app`); this builds the system menu
//! bar and right-click menus from it, as the original's setAppMenu and menu:popup did.

use std::sync::Mutex;
use std::sync::mpsc::{Sender, channel};
use std::time::Duration;

use serde::Deserialize;
use tauri::menu::{
    CheckMenuItemBuilder, IsMenuItem, Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem,
    Submenu, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewWindow};

#[derive(Deserialize, Clone, Default)]
pub struct Item {
    pub id: Option<u32>,
    pub label: Option<String>,
    pub kbd: Option<String>,
    pub enabled: Option<bool>,
    pub edit: Option<String>,
    pub checked: Option<bool>,
    pub sep: Option<bool>,
}

#[derive(Deserialize, Clone)]
pub struct PageMenu {
    pub label: String,
    pub items: Vec<Item>,
}

/// The waiting right-click menu, if one is open.
#[derive(Default)]
pub struct Popup(pub Mutex<Option<Sender<Option<u32>>>>);

/// The page's shortcut text as an accelerator, or None when it has no ⌘ or ⌥: a plain key in the
/// menu would be taken from the editor and from text boxes.
fn accel(kbd: &str) -> Option<String> {
    let k = kbd.split(" / ").next()?.trim();
    if !(k.contains("Ctrl+") || k.contains("Alt+")) {
        return None;
    }
    let k = k.replace("Ctrl+", "CmdOrCtrl+");
    let k = match k.rsplit_once('+') {
        Some((mods, "Del" | "Delete")) => format!("{mods}+Backspace"),
        _ => k,
    };
    Some(k)
}

fn build_items<R: Runtime>(
    app: &AppHandle<R>,
    items: &[Item],
    prefix: &str,
) -> tauri::Result<Vec<Box<dyn IsMenuItem<R>>>> {
    let mut out: Vec<Box<dyn IsMenuItem<R>>> = Vec::new();
    for it in items {
        if it.sep == Some(true) {
            out.push(Box::new(PredefinedMenuItem::separator(app)?));
            continue;
        }
        let label = it.label.clone().unwrap_or_default();
        if let Some(op) = &it.edit {
            // Page-defined Edit actions have two destinations. The page knows
            // whether focus is in text or on the timeline. Keep the startup
            // menu native until it has registered the handlers.
            if let Some(id) = it.id {
                let mut item = MenuItemBuilder::with_id(format!("edit:{op}:{id}"), &label);
                if let Some(key) = it.kbd.as_deref().and_then(accel) {
                    item = item.accelerator(key);
                }
                out.push(Box::new(item.build(app)?));
                continue;
            }
            let l = Some(label.as_str());
            let p = match op.as_str() {
                "undo" => PredefinedMenuItem::undo(app, l)?,
                "redo" => PredefinedMenuItem::redo(app, l)?,
                "cut" => PredefinedMenuItem::cut(app, l)?,
                "copy" => PredefinedMenuItem::copy(app, l)?,
                "paste" => PredefinedMenuItem::paste(app, l)?,
                _ => PredefinedMenuItem::select_all(app, l)?,
            };
            out.push(Box::new(p));
            continue;
        }
        let id = format!("{prefix}{}", it.id.unwrap_or(0));
        let enabled = it.enabled != Some(false);
        let a = it.kbd.as_deref().and_then(accel);
        if it.checked == Some(true) {
            let mut b = CheckMenuItemBuilder::with_id(id.clone(), &label)
                .checked(true)
                .enabled(enabled);
            if let Some(a) = &a {
                b = b.accelerator(a);
            }
            out.push(Box::new(b.build(app).or_else(|_| {
                CheckMenuItemBuilder::with_id(id, &label)
                    .checked(true)
                    .enabled(enabled)
                    .build(app)
            })?));
        } else {
            let mut b = MenuItemBuilder::with_id(id.clone(), &label).enabled(enabled);
            if let Some(a) = &a {
                b = b.accelerator(a);
            }
            out.push(Box::new(b.build(app).or_else(|_| {
                MenuItemBuilder::with_id(id, &label)
                    .enabled(enabled)
                    .build(app)
            })?));
        }
    }
    Ok(out)
}

fn submenu<R: Runtime>(
    app: &AppHandle<R>,
    label: &str,
    items: Vec<Box<dyn IsMenuItem<R>>>,
) -> tauri::Result<Submenu<R>> {
    let refs: Vec<&dyn IsMenuItem<R>> = items.iter().map(|b| b.as_ref()).collect();
    SubmenuBuilder::new(app, label).items(&refs).build()
}

/// The menu bar. With `page` None: a basic bar (app, Edit, Window) until the page sends its menus.
pub fn set_app_menu<R: Runtime>(
    app: &AppHandle<R>,
    page: Option<&[PageMenu]>,
) -> tauri::Result<()> {
    let help = page.and_then(|p| p.iter().find(|m| m.label == "Help"));
    let about = help.and_then(|h| {
        h.items
            .iter()
            .find(|i| i.label.as_deref().is_some_and(|l| l.starts_with("About")))
    });
    let name = "Current";
    let mut app_items: Vec<Box<dyn IsMenuItem<R>>> = Vec::new();
    match about {
        Some(a) => app_items.push(Box::new(
            MenuItemBuilder::with_id(
                format!("run:{}", a.id.unwrap_or(0)),
                a.label.clone().unwrap_or_default(),
            )
            .build(app)?,
        )),
        None => app_items.push(Box::new(PredefinedMenuItem::about(
            app,
            Some(&format!("About {name}")),
            None,
        )?)),
    }
    app_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    app_items.push(Box::new(
        MenuItemBuilder::with_id("settings", "Settings…")
            .accelerator("CmdOrCtrl+,")
            .build(app)?,
    ));
    app_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    app_items.push(Box::new(PredefinedMenuItem::services(app, None)?));
    app_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    app_items.push(Box::new(PredefinedMenuItem::hide(app, None)?));
    app_items.push(Box::new(PredefinedMenuItem::hide_others(app, None)?));
    app_items.push(Box::new(PredefinedMenuItem::show_all(app, None)?));
    app_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    app_items.push(Box::new(PredefinedMenuItem::quit(app, None)?));

    let mut menu = MenuBuilder::new(app).item(&submenu(app, name, app_items)?);
    match page {
        Some(p) => {
            for m in p.iter().filter(|m| m.label != "Help") {
                menu = menu.item(&submenu(
                    app,
                    &m.label,
                    build_items(app, &m.items, "run:")?,
                )?);
            }
        }
        None => {
            let edit: Vec<Item> = ["undo", "redo", "cut", "copy", "paste", "selectAll"]
                .iter()
                .map(|op| Item {
                    label: Some(match *op {
                        "selectAll" => "Select All".into(),
                        o => format!("{}{}", o[..1].to_uppercase(), &o[1..]),
                    }),
                    edit: Some((*op).into()),
                    ..Item::default()
                })
                .collect();
            menu = menu.item(&submenu(app, "Edit", build_items(app, &edit, "run:")?)?);
        }
    }
    let window: Vec<Box<dyn IsMenuItem<R>>> = vec![
        Box::new(PredefinedMenuItem::minimize(app, None)?),
        Box::new(PredefinedMenuItem::maximize(app, Some("Zoom"))?),
        Box::new(PredefinedMenuItem::separator(app)?),
        Box::new(PredefinedMenuItem::close_window(app, None)?),
    ];
    menu = menu.item(&submenu(app, "Window", window)?);
    if let Some(h) = help {
        let rest: Vec<Item> = h
            .items
            .iter()
            .filter(|i| !i.label.as_deref().is_some_and(|l| l.starts_with("About")))
            .cloned()
            .collect();
        menu = menu.item(&submenu(app, "Help", build_items(app, &rest, "run:")?)?);
    }
    app.set_menu(menu.build()?)?;
    Ok(())
}

/// Menu clicks: page items go back to the page by id; Settings opens the page's settings.
pub fn on_event<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(n) = id.strip_prefix("run:") {
        let _ = app.emit("menu:run", n.parse::<u32>().unwrap_or(0));
    } else if let Some((op, index)) = id.strip_prefix("edit:").and_then(|s| s.split_once(':'))
        && let Ok(index) = index.parse::<u32>()
    {
        let _ = app.emit("menu:edit", (op, index));
    } else if id == "settings" {
        let _ = app.emit("menu:settings", ());
    } else if let Some(n) = id.strip_prefix("pop:")
        && let Some(tx) = app
            .state::<Popup>()
            .0
            .lock()
            .ok()
            .and_then(|mut g| g.take())
    {
        {
            let _ = tx.send(n.parse().ok());
        }
    }
}

#[tauri::command]
pub async fn menu_set_app<R: Runtime>(
    app: AppHandle<R>,
    menus: Vec<PageMenu>,
) -> Result<(), String> {
    if cfg!(target_os = "macos") {
        let a = app.clone();
        app.run_on_main_thread(move || {
            if let Err(e) = set_app_menu(&a, Some(&menus)) {
                eprintln!("menu: {e}");
            }
        })
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// A right-click menu: resolves with the chosen item's id, or null when it closes without one.
#[tauri::command]
pub async fn menu_popup<R: Runtime>(
    app: AppHandle<R>,
    window: WebviewWindow<R>,
    items: Vec<Item>,
) -> Result<Option<u32>, String> {
    let (tx, rx) = channel();
    if let Ok(mut g) = app.state::<Popup>().0.lock() {
        *g = Some(tx.clone());
    }
    {
        // built and shown before any await: menu items are not Send
        let built = build_items(&app, &items, "pop:").map_err(|e| e.to_string())?;
        let refs: Vec<&dyn IsMenuItem<R>> = built.iter().map(|b| b.as_ref()).collect();
        let menu = Menu::with_items(&app, &refs).map_err(|e| e.to_string())?;
        window.popup_menu(&menu).map_err(|e| e.to_string())?;
    }
    // macOS returns from popup_menu once the menu closes; a choice arrives as a menu event just after.
    let wait = if cfg!(target_os = "macos") {
        Duration::from_millis(250)
    } else {
        Duration::from_secs(120)
    };
    let chosen = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(wait).ok().flatten())
        .await
        .unwrap_or(None);
    if let Ok(mut g) = app.state::<Popup>().0.lock() {
        *g = None;
    }
    drop(tx);
    Ok(chosen)
}

/// Send text operations through AppKit's responder chain on the main thread.
/// This preserves native clipboard and undo handling in WKWebView text fields.
#[tauri::command]
pub fn menu_edit_text<R: Runtime>(app: AppHandle<R>, op: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2::{
            class, msg_send,
            runtime::{AnyObject, Bool},
            sel,
        };
        let action = match op.as_str() {
            "undo" => sel!(undo:),
            "redo" => sel!(redo:),
            "cut" => sel!(cut:),
            "copy" => sel!(copy:),
            "paste" => sel!(paste:),
            "selectAll" => sel!(selectAll:),
            _ => return Err("Unknown edit operation".into()),
        };
        app.run_on_main_thread(move || {
            // SAFETY: NSApplication is live on this thread. Nil target uses
            // the first responder, and all selectors above take one sender.
            unsafe {
                let ns_app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
                let nil = std::ptr::null_mut::<AnyObject>();
                let _: Bool = msg_send![ns_app, sendAction: action, to: nil, from: nil];
            }
        })
        .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, op);
        Err("AppKit menu unavailable".into())
    }
}
