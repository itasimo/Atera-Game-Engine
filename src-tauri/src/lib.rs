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

/// Where the MCP server is: next to the program, or in a folder above it (when Atera runs from its repository).
/// A path chosen by hand is only checked.
#[tauri::command]
fn mcp_server(path: Option<String>) -> Option<String> {
    if let Some(p) = path.filter(|p| !p.trim().is_empty()) {
        let p = std::path::PathBuf::from(p.trim());
        return (p.ends_with("mcp/server.mjs") && p.is_file()).then(|| p.to_string_lossy().into_owned());
    }
    let exe = std::env::current_exe().ok()?;
    exe.ancestors().skip(1).map(|d| d.join("mcp").join("server.mjs")).find(|p| p.is_file()).map(|p| p.to_string_lossy().into_owned())
}

/// The version of Node.js on this computer, such as "v24.1.0".
#[tauri::command]
async fn node_version() -> Option<String> {
    let mut c = std::process::Command::new("node");
    c.arg("--version");
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000); // no console window
    let out = c.output().ok().filter(|o| o.status.success())?;
    Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![allow_project, mcp_server, node_version])
        .run(tauri::generate_context!())
        .expect("error while running Atera");
}
