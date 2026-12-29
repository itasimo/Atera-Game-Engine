use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::Manager;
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

const KEPT: usize = 10;

/// The folder with the earlier versions of a project: one for each path.
fn versions_dir(app: &tauri::AppHandle, path: &Path) -> Result<PathBuf, String> {
    // FNV-1a: the same in every version of the program, which the hasher of the standard library is not
    let id = path.to_string_lossy().to_lowercase().bytes().fold(0xcbf2_9ce4_8422_2325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100_0000_01b3));
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("versions").join(format!("{id:016x}")))
}

/// The saved versions, as milliseconds since 1970, from the newest.
fn versions_in(dir: &Path) -> Vec<u64> {
    let mut all: Vec<u64> = std::fs::read_dir(dir).into_iter().flatten().flatten()
        .filter_map(|e| e.file_name().to_str()?.strip_suffix(".atera")?.parse().ok()).collect();
    all.sort_unstable_by(|a, b| b.cmp(a));
    all
}

/// Write all of it in a second file, then put that in the place of the first: a crash never leaves half a project.
fn write_whole(path: &Path, text: &str) -> std::io::Result<()> {
    let mut name = path.as_os_str().to_owned();
    name.push(".new");
    let temp = PathBuf::from(name);
    let done = std::fs::File::create(&temp).and_then(|mut f| { f.write_all(text.as_bytes())?; f.sync_all() }).and_then(|_| std::fs::rename(&temp, path));
    if done.is_err() { let _ = std::fs::remove_file(&temp); }
    done
}

/// Keep what the file has now among the earlier versions, at most one every `gap` milliseconds.
fn keep_version(dir: &Path, path: &Path, now: u64, gap: u64) -> std::io::Result<()> {
    if !path.is_file() || versions_in(dir).first().is_some_and(|last| now.saturating_sub(*last) < gap) { return Ok(()); }
    std::fs::create_dir_all(dir)?;
    std::fs::copy(path, dir.join(format!("{now}.atera")))?;
    for old in versions_in(dir).into_iter().skip(KEPT) { let _ = std::fs::remove_file(dir.join(format!("{old}.atera"))); }
    Ok(())
}

fn allowed(app: &tauri::AppHandle, path: &Path) -> Result<(), String> {
    if path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("atera")) && app.fs_scope().is_allowed(path) { Ok(()) } else { Err("this file was not chosen in a dialog".into()) }
}

#[tauri::command]
async fn save_project(app: tauri::AppHandle, path: PathBuf, text: String) -> Result<(), String> {
    allowed(&app, &path)?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    // no room for a copy is not a reason not to save
    if let Ok(dir) = versions_dir(&app, &path) { let _ = keep_version(&dir, &path, now, 120_000); }
    write_whole(&path, &text).map_err(|e| e.to_string())
}

#[tauri::command]
async fn project_versions(app: tauri::AppHandle, path: PathBuf) -> Result<Vec<u64>, String> {
    allowed(&app, &path)?;
    Ok(versions_in(&versions_dir(&app, &path)?))
}

#[tauri::command]
async fn read_version(app: tauri::AppHandle, path: PathBuf, at: u64) -> Result<String, String> {
    allowed(&app, &path)?;
    std::fs::read_to_string(versions_dir(&app, &path)?.join(format!("{at}.atera"))).map_err(|e| e.to_string())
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
        .invoke_handler(tauri::generate_handler![allow_project, save_project, project_versions, read_version, mcp_server, node_version])
        .run(tauri::generate_context!())
        .expect("error while running Atera");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_is_replaced_whole_and_ten_earlier_ones_are_kept() {
        let dir = std::env::temp_dir().join(format!("atera-test-{}", std::process::id()));
        let (file, kept) = (dir.join("a.atera"), dir.join("versions"));
        std::fs::create_dir_all(&dir).unwrap();
        for i in 0..14u64 {
            keep_version(&kept, &file, 1_000_000 * (i + 1), 120_000).unwrap();
            write_whole(&file, &format!("v{i}")).unwrap();
        }
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "v13");
        let all = versions_in(&kept);
        assert_eq!(all.len(), KEPT);
        assert_eq!(std::fs::read_to_string(kept.join(format!("{}.atera", all[0]))).unwrap(), "v12");
        keep_version(&kept, &file, 14_000_001, 120_000).unwrap(); // too soon after the last one
        assert_eq!(versions_in(&kept).len(), KEPT);
        assert!(!dir.join("a.atera.new").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
