mod diagnostic;
mod files;
#[tauri::command]
fn calibration_requested() -> bool {
    std::env::args().any(|arg| arg == "--calibrate-pen")
}
#[tauri::command]
fn update_configured() -> bool {
    option_env!("ATELIER_UPDATER_PUBLIC_KEY").is_some_and(|key| !key.trim().is_empty())
}

fn main() {
    let mut app = tauri::Builder::default();
    if let Some(key) =
        option_env!("ATELIER_UPDATER_PUBLIC_KEY").filter(|key| !key.trim().is_empty())
    {
        app = app.plugin(tauri_plugin_updater::Builder::new().pubkey(key).build());
    }
    app.plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            calibration_requested,
            update_configured,
            files::write_document,
            files::reveal_document,
            files::open_help,
            diagnostic::record_pen_check,
            diagnostic::enable_pen_input
        ])
        .run(tauri::generate_context!())
        .expect("could not start Atelier");
}
