fn main() {
    // Our own commands get permissions ("allow-set-server"…), granted per page in capabilities.
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["set_server", "change_server", "desktop_info", "check_updates"])),
    )
    .expect("tauri build");
}
