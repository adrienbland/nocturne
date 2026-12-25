//! Nocturne for Windows: a native shell around the user's own Nocturne server.
//!
//! - The server address is asked once (local page `setup/index.html`) and stored in the app config folder.
//! - The window shows the server; links to other sites open in the default browser, its own in a second window.
//! - A downloaded file goes to the usual folder, and a notification says so.
//! - Closing the window keeps Nocturne in the tray, so reminders keep coming (exams, deadlines, timer).
//! - The web part updates itself with every server deploy; this shell updates from signed GitHub releases.

use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex, time::Duration};
use tauri::{
    ipc::CapabilityBuilder,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{DownloadEvent, NewWindowResponse},
    AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

const SIX_HOURS: Duration = Duration::from_secs(6 * 3600);

#[derive(Default, Serialize, Deserialize)]
struct Settings {
    server: Option<String>,
}

/// The server currently shown (navigation outside it opens the browser).
struct Server(Mutex<Option<Url>>);

fn settings_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}

fn load_settings(app: &AppHandle) -> Settings {
    settings_file(app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_settings(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let path = settings_file(app).ok_or("no config folder")?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(path, serde_json::to_string_pretty(s).unwrap()).map_err(|e| e.to_string())
}

/// "nocturne.example.org" → "https://nocturne.example.org/". Only http(s).
fn parse_server(raw: &str) -> Option<Url> {
    let raw = raw.trim().trim_end_matches('/');
    if raw.is_empty() {
        return None;
    }
    let with_scheme = if raw.contains("://") { raw.to_string() } else { format!("https://{raw}") };
    let url = Url::parse(&with_scheme).ok()?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return None;
    }
    Url::parse(&format!("{}/", url.origin().ascii_serialization())).ok()
}

/// Lets pages of that server (and only them) use notifications and the few desktop commands.
fn allow_server(app: &AppHandle, url: &Url) {
    let pattern = format!("{}/*", url.origin().ascii_serialization());
    let cap = CapabilityBuilder::new(format!("server-{}", url.host_str().unwrap_or("x")))
        .remote(pattern)
        .window("main")
        .permission("core:default")
        .permission("notification:default")
        .permission("allow-check-updates")
        .permission("allow-desktop-info")
        .permission("allow-change-server");
    if let Err(e) = app.add_capability(cap) {
        eprintln!("capability: {e}");
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/* ── Commands ──────────────────────────────────────────────────── */

/// From the first-run page: remember the server and open it.
#[tauri::command]
fn set_server(app: AppHandle, url: String) -> Result<String, String> {
    let parsed = parse_server(&url).ok_or("Adresse invalide. Exemple : https://nocturne.mondomaine.fr")?;
    save_settings(&app, &Settings { server: Some(parsed.to_string()) })?;
    *app.state::<Server>().0.lock().unwrap() = Some(parsed.clone());
    allow_server(&app, &parsed);
    if let Some(w) = app.get_webview_window("main") {
        w.navigate(parsed.clone()).map_err(|e| e.to_string())?;
    }
    Ok(parsed.to_string())
}

/// Back to the first-run page (tray menu, or the web settings).
#[tauri::command]
fn change_server(app: AppHandle) {
    // The bundled page: http://tauri.localhost on Windows (WebView2), tauri://localhost elsewhere.
    let local = if cfg!(windows) { "http://tauri.localhost/index.html?change=1" } else { "tauri://localhost/index.html?change=1" };
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.navigate(Url::parse(local).unwrap());
        show_main(&app);
    }
}

#[derive(Serialize)]
struct DesktopInfo {
    version: String,
    autostart: bool,
}

#[tauri::command]
fn desktop_info(app: AppHandle) -> DesktopInfo {
    DesktopInfo {
        version: app.package_info().version.to_string(),
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
    }
}

#[tauri::command]
async fn check_updates(app: AppHandle) -> Result<String, String> {
    check_for_update(app, true).await
}

/* ── Updates ───────────────────────────────────────────────────── */

/// Looks for a newer signed release. `interactive`: also says "à jour" / errors (tray, settings).
async fn check_for_update(app: AppHandle, interactive: bool) -> Result<String, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let found = match updater.check().await {
        Ok(u) => u,
        Err(e) => {
            if interactive {
                app.dialog().message(format!("Impossible de vérifier les mises à jour.\n\n{e}")).title("Nocturne").show(|_| {});
            }
            return Err(e.to_string());
        }
    };
    let Some(update) = found else {
        if interactive {
            let v = app.package_info().version.to_string();
            app.dialog().message(format!("Nocturne {v} est à jour.")).title("Nocturne").show(|_| {});
        }
        return Ok("up-to-date".into());
    };
    let version = update.version.clone();
    let notes = update.body.clone().unwrap_or_default();
    let handle = app.clone();
    app.dialog()
        .message(format!(
            "La version {version} de Nocturne est disponible.{}\n\nL'installer maintenant ? Nocturne redémarrera.",
            if notes.is_empty() { String::new() } else { format!("\n\n{notes}") }
        ))
        .title("Mise à jour")
        .buttons(MessageDialogButtons::OkCancelCustom("Installer".into(), "Plus tard".into()))
        .show(move |ok| {
            if !ok {
                return;
            }
            tauri::async_runtime::spawn(async move {
                match update.download_and_install(|_, _| {}, || {}).await {
                    Ok(()) => handle.restart(),
                    Err(e) => {
                        handle.dialog().message(format!("La mise à jour a échoué.\n\n{e}")).title("Nocturne").show(|_| {});
                    }
                }
            });
        });
    Ok(version)
}

/* ── App ───────────────────────────────────────────────────────── */

pub fn run() {
    tauri::Builder::default()
        // First: a second launch just brings the window back.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .manage(Server(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![set_server, change_server, desktop_info, check_updates])
        .setup(|app| {
            let handle = app.handle().clone();
            let server = load_settings(&handle).server.as_deref().and_then(parse_server);
            if let Some(url) = &server {
                allow_server(&handle, url);
            }
            *app.state::<Server>().0.lock().unwrap() = server.clone();

            let start = match &server {
                Some(u) => WebviewUrl::External(u.clone()),
                None => WebviewUrl::App("index.html".into()),
            };
            let started_hidden = std::env::args().any(|a| a == "--hidden");
            let nav = handle.clone();
            let tabs = handle.clone();
            WebviewWindowBuilder::new(app, "main", start)
                .title("Nocturne")
                .inner_size(1280.0, 840.0)
                .min_inner_size(420.0, 560.0)
                .visible(!started_hidden)
                .on_navigation(move |url| {
                    let local = matches!(url.scheme(), "tauri" | "about" | "data" | "blob")
                        || matches!(url.host_str(), Some("tauri.localhost") | Some("localhost"));
                    let same = nav.state::<Server>().0.lock().unwrap().as_ref().is_some_and(|s| s.origin() == url.origin());
                    if local || same {
                        return true;
                    }
                    // Anything else (Moodle, Teams, obsidian://…) opens outside.
                    let _ = nav.opener().open_url(url.as_str(), None::<&str>);
                    false
                })
                // Without this, whatever asks for a new tab is dropped in silence.
                .on_new_window(move |url, _| {
                    let same = tabs.state::<Server>().0.lock().unwrap().as_ref().is_some_and(|s| s.origin() == url.origin());
                    if same || matches!(url.scheme(), "about" | "blob") {
                        return NewWindowResponse::Allow;
                    }
                    let _ = tabs.opener().open_url(url.as_str(), None::<&str>);
                    NewWindowResponse::Deny
                })
                .on_download(|webview, event| {
                    if let DownloadEvent::Finished { path, success, .. } = event {
                        let name = path.as_deref().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned());
                        let (title, body) = match (success, name) {
                            (true, Some(n)) => ("Fichier enregistré", format!("{n} est dans tes téléchargements.")),
                            (true, None) => ("Fichier enregistré", "Il est dans tes téléchargements.".into()),
                            _ => ("Téléchargement interrompu", "Le fichier n'a pas pu être enregistré.".into()),
                        };
                        let _ = webview.app_handle().notification().builder().title(title).body(body).show();
                    }
                    true
                })
                .build()?;

            // Tray: the app lives here when the window is closed.
            let autostart_on = handle.autolaunch().is_enabled().unwrap_or(false);
            let open = MenuItem::with_id(app, "open", "Ouvrir Nocturne", true, None::<&str>)?;
            let focus = MenuItem::with_id(app, "focus", "Lancer un sablier", true, None::<&str>)?;
            let updates = MenuItem::with_id(app, "updates", "Rechercher une mise à jour", true, None::<&str>)?;
            let autostart = CheckMenuItem::with_id(app, "autostart", "Lancer au démarrage de Windows", true, autostart_on, None::<&str>)?;
            let server_item = MenuItem::with_id(app, "server", "Changer de serveur…", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
            let sep = || PredefinedMenuItem::separator(app);
            let menu = Menu::with_items(app, &[&open, &focus, &sep()?, &updates, &autostart, &server_item, &sep()?, &quit])?;
            let autostart_item = autostart.clone();
            TrayIconBuilder::with_id("tray")
                .icon(app.default_window_icon().cloned().expect("app icon"))
                .tooltip("Nocturne")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "focus" => {
                        show_main(app);
                        if let Some(w) = app.get_webview_window("main") {
                            // The web app listens for this and opens the timer sheet.
                            let _ = w.eval("window.dispatchEvent(new CustomEvent('nocturne:focus'))");
                        }
                    }
                    "updates" => {
                        let h = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = check_for_update(h, true).await;
                        });
                    }
                    "autostart" => {
                        let al = app.autolaunch();
                        let on = al.is_enabled().unwrap_or(false);
                        let _ = if on { al.disable() } else { al.enable() };
                        let _ = autostart_item.set_checked(al.is_enabled().unwrap_or(false));
                    }
                    "server" => change_server(app.clone()),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;

            // First launch: start with Windows by default (the user can untick it in the tray).
            if load_settings(&handle).server.is_none() && !autostart_on {
                let _ = handle.autolaunch().enable();
                let _ = autostart.set_checked(true);
            }

            // Updates: shortly after start, then every 6 hours.
            let up = handle.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_secs(20)).await;
                loop {
                    let _ = check_for_update(up.clone(), false).await;
                    tokio::time::sleep(SIX_HOURS).await;
                }
            });

            if started_hidden {
                let _ = handle.notification().builder().title("Nocturne").body("Nocturne tourne en arrière-plan : tes rappels arriveront ici.").show();
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Close = hide to the tray (reminders keep working). "Quitter" in the tray really quits.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nocturne");
}
