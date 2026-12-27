use tauri_plugin_fs::FsExt;

/// Let the editor reopen a project from its Recent list. Only .atera files can be allowed this way:
/// every other path has to come from a file dialog.
#[tauri::command]
fn allow_project(app: tauri::AppHandle, path: std::path::PathBuf) -> Result<(), String> {
    if path.extension().and_then(|e| e.to_str()) != Some("atera") {
        return Err("not an Atera project".into());
    }
    app.fs_scope().allow_file(&path).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![allow_project])
        .run(tauri::generate_context!())
        .expect("error while running Atera");
}
