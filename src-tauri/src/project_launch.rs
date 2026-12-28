use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
#[cfg(any(
    windows,
    target_os = "macos",
    all(target_os = "linux", not(debug_assertions))
))]
use tauri::{AppHandle, Emitter, Manager};

pub struct LaunchProject(pub Mutex<Option<PathBuf>>);

pub fn is_project(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| {
            ext.eq_ignore_ascii_case("drnx") || ext.eq_ignore_ascii_case("droneproj")
        })
}

pub fn from_argument(arg: &str, cwd: &Path) -> Option<PathBuf> {
    let path = if arg.starts_with("file:") {
        tauri::Url::parse(arg).ok()?.to_file_path().ok()?
    } else {
        if arg.starts_with('-') || arg.contains("://") {
            return None;
        }
        cwd.join(arg)
    };
    (path.is_absolute() && is_project(&path)).then_some(path)
}

#[cfg(any(
    windows,
    target_os = "macos",
    all(target_os = "linux", not(debug_assertions))
))]
pub fn activate(app: &AppHandle, path: Option<PathBuf>) {
    if let Some(path) = path.filter(|p| p.is_absolute() && is_project(p)) {
        if let Ok(mut pending) = app.state::<LaunchProject>().0.lock() {
            *pending = Some(path);
        }
        let _ = app.emit_to("main", "studio:project:launch", ());
    }
    if let Some(window) = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("loading"))
    {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn launch_only_registered_documents() {
        let cwd = std::env::current_dir().unwrap();
        for file in ["flight 01.drnx", "สนาม.DRONEPROJ", "abc.DRNX"] {
            let path = cwd.join(file);
            assert_eq!(from_argument(file, &cwd), Some(path.clone()));
            let url = tauri::Url::from_file_path(&path).unwrap();
            assert_eq!(from_argument(url.as_str(), &cwd), Some(path));
        }
        for other in [
            "--switch.drnx",
            "secret.json",
            "https://example.org/a.drnx",
            "a.drnx.exe",
        ] {
            assert_eq!(from_argument(other, &cwd), None);
        }
    }
}
