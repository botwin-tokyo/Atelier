use std::{io::Write, path::Path};
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_fs::FsExt;

#[tauri::command]
pub fn write_document(app: tauri::AppHandle, request: Request<'_>) -> Result<(), String> {
    let encoded = request
        .headers()
        .get("x-atelier-path")
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing destination")?;
    let decoded = percent_encoding::percent_decode_str(encoded)
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    let path = Path::new(decoded.as_ref());
    if !path.is_absolute() || !app.fs_scope().is_allowed(path) {
        return Err("Choose a destination in the file dialog.".into());
    }
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected file bytes.".into());
    };
    let parent = path.parent().ok_or("Missing destination folder")?;
    let mut staged = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    staged
        .write_all(bytes)
        .and_then(|_| staged.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    staged.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn reveal_document(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let file = Path::new(&path);
    if !file.is_absolute() || !app.fs_scope().is_allowed(file) {
        return Err("Open this file before revealing it.".into());
    }
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open")
        .arg("-R")
        .arg(file)
        .spawn();
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("explorer.exe")
        .arg(format!("/select,{}", path))
        .spawn();
    #[cfg(target_os = "linux")]
    let result = std::process::Command::new("xdg-open")
        .arg(file.parent().unwrap_or(file))
        .spawn();
    result.map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_help(kind: String) -> Result<(), String> {
    let endpoint = match kind.as_str() {
        "guide" => "blob/HEAD/README.md#drawing-guide",
        "issue" => "issues/new",
        "releases" => "releases",
        _ => return Err("Unknown help destination".into()),
    };
    let repository = option_env!("ATELIER_PUBLIC_REPOSITORY")
        .filter(|repo| !repo.is_empty())
        .ok_or("No public repository configured.")?;
    let url = format!("https://github.com/{repository}/{endpoint}");
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("open").arg(url).spawn();
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("rundll32.exe")
        .arg("url.dll,FileProtocolHandler")
        .arg(url)
        .spawn();
    #[cfg(target_os = "linux")]
    let result = std::process::Command::new("xdg-open").arg(url).spawn();
    result.map(|_| ()).map_err(|e| e.to_string())
}
