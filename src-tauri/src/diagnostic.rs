use std::fs;
use tauri::Manager;

// The pen test pad supplies aggregate sample counts.
#[tauri::command]
pub fn record_pen_check(app: tauri::AppHandle, report: String) -> Result<(), String> {
    if report.len() > 1024 {
        return Err("Invalid report size".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("pen-check.json"), report).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn enable_pen_input(window: tauri::WebviewWindow) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        extern "C" {
            fn atelier_install_pen_input(web: *mut std::ffi::c_void, position_on_tablet: bool);
        }
        static INITIAL_WINDOW: std::sync::atomic::AtomicBool =
            std::sync::atomic::AtomicBool::new(true);
        let first = INITIAL_WINDOW.swap(false, std::sync::atomic::Ordering::Relaxed);
        let position_on_tablet = first
            && !window
                .path()
                .app_config_dir()
                .map_err(|e| e.to_string())?
                .join(tauri_plugin_window_state::DEFAULT_FILENAME)
                .exists();
        // with_webview runs on the platform UI thread and supplies the live WKWebView.
        window
            .with_webview(move |web| unsafe {
                atelier_install_pen_input(web.inner(), position_on_tablet)
            })
            .map_err(|e| e.to_string())?;
        Ok(true)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
        Ok(false)
    }
}
