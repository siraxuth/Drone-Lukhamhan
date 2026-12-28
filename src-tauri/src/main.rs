#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fc;
mod fc_hashes;
mod fc_profile;
mod adb_tools;
mod startup;
mod project_launch;
#[cfg(windows)]
mod windows_job;

use serde::Serialize;
use serialport::{DataBits, Parity, SerialPort, StopBits, UsbPortInfo};
use std::{
    collections::HashMap,
    io::{ErrorKind, Read, Write},
    net::TcpListener,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use uuid::Uuid;

struct DesktopState {
    origin: String,
    server: Mutex<Option<Child>>,
    ports: Mutex<HashMap<String, PortConnection>>,
    projects: ProjectState,
    web_storage: Mutex<HashMap<String, String>>,
    fc: fc::FcManager,
}

struct ProjectState {
    data_dir: PathBuf,
    recent: Mutex<Vec<PathBuf>>,
    pending: Mutex<Option<PendingProject>>,
}

#[derive(Clone, Serialize)]
struct PendingProject {
    id: String,
    path: String,
    text: String,
    binary: bool,
}

impl ProjectState {
    fn new(data_dir: PathBuf) -> Self {
        let recent_path = data_dir.join("recent-projects.json");
        let recent = std::fs::read_to_string(recent_path)
            .ok()
            .and_then(|text| serde_json::from_str::<Vec<PathBuf>>(&text).ok())
            .unwrap_or_default()
            .into_iter()
            .filter(|path| path.is_absolute() && path.is_file())
            .take(10)
            .collect();
        Self {
            data_dir,
            recent: Mutex::new(recent),
            pending: Mutex::new(None),
        }
    }

    fn remember(&self, path: PathBuf) -> Result<(), String> {
        let mut recent = self
            .recent
            .lock()
            .map_err(|_| "Recent projects are unavailable")?;
        recent.retain(|entry| entry != &path);
        recent.insert(0, path);
        recent.truncate(10);
        let json = serde_json::to_vec(&*recent).map_err(|error| error.to_string())?;
        let target = self.data_dir.join("recent-projects.json");
        let temporary = self.data_dir.join("recent-projects.json.tmp");
        std::fs::write(&temporary, json).map_err(|error| error.to_string())?;
        std::fs::rename(temporary, target).map_err(|error| error.to_string())
    }

    fn recent_paths(&self) -> Result<Vec<PathBuf>, String> {
        self.recent
            .lock()
            .map(|paths| {
                paths
                    .iter()
                    .filter(|path| path.is_file())
                    .cloned()
                    .collect()
            })
            .map_err(|_| "Recent projects are unavailable".to_owned())
    }
}

struct PortConnection {
    reader: Option<thread::JoinHandle<()>>,
    port: Arc<Mutex<Box<dyn SerialPort>>>,
    closed: Arc<AtomicBool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PortInfo {
    path: String,
    vendor_id: Option<String>,
    product_id: Option<String>,
    manufacturer: Option<String>,
    friendly_name: Option<String>,
}

fn server_origin(app: &tauri::AppHandle, ticket: &str) -> Result<(String, Option<Child>), Box<dyn std::error::Error>> {
    if cfg!(debug_assertions) {
        let origin = std::env::var("DRONE_STUDIO_RUST_DEV_URL")
            .unwrap_or_else(|_| "http://127.0.0.1:3100".to_string());
        startup::wait_for_server(&origin, None, Duration::from_secs(30))?;
        return Ok((origin, None));
    }

    let data_dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&data_dir)?;
    std::fs::write(
        data_dir.join("startup.json"),
        serde_json::to_vec(
            &serde_json::json!({"status":"starting","version":env!("CARGO_PKG_VERSION")}),
        )?,
    )?;
    let resources = dunce::simplified(&app.path().resource_dir()?).to_owned();
    let entry = resources.join("webapp").join("server.js");
    if !entry.is_file() {
        return Err(format!("Local Studio server is missing: {}", entry.display()).into());
    }
    let node = resources
        .join("node")
        .join(if cfg!(windows) { "node.exe" } else { "node" });
    if !node.is_file() {
        return Err(format!("Bundled Node runtime is missing: {}", node.display()).into());
    }
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    drop(listener);
    let origin = format!("http://127.0.0.1:{port}");

    let log_path = data_dir.join("local-server.log");
    if log_path.is_file() {
        let _ = std::fs::copy(&log_path, data_dir.join("local-server.previous.log"));
    }
    let log = std::fs::File::create(&log_path)?;
    let local_key = load_or_create_key(&data_dir.join("desktop-session.key"))?;
    let mut command = startup::server_command(&node, &resources.join("webapp"));
    command
        .env("NODE_ENV", "production")
        .env("NODE_COMPILE_CACHE", app.path().app_cache_dir()?.join("node-compile"))
        .env("HOSTNAME", "127.0.0.1")
        .env("PORT", port.to_string())
        .env("BETTER_AUTH_URL", &origin)
        .env("NEXT_PUBLIC_SITE_URL", &origin)
        .env("BETTER_AUTH_SECRET", &local_key)
        .env("DRONE_STUDIO_LOCAL", "1")
        .env("DRONE_STUDIO_TICKET", ticket)
        .env("DRONE_STUDIO_LOCAL_KEY", &local_key)
        .env(
            "DRONE_STUDIO_RESOURCES",
            resources.join("drone-studio-resources"),
        )
        .env("DRONE_STUDIO_USER_DATA", &data_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::from(log.try_clone()?))
        .stderr(Stdio::from(log));
    for name in [
        "DATABASE_URL",
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "STUDIO_FIRMWARE_KEY",
    ] {
        command.env_remove(name);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command.spawn()?;
    #[cfg(windows)]
    if let Err(error) = windows_job::attach(&child) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(error.into());
    }
    if let Err(error) = startup::wait_for_server(&origin, Some(&mut child), Duration::from_secs(45))
    {
        let _ = child.kill();
        let _ = child.wait();
        let log = std::fs::read_to_string(&log_path).unwrap_or_default();
        let tail = log
            .lines()
            .rev()
            .take(15)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n");
        return Err(format!("{error}\n{}\n{tail}", log_path.display()).into());
    }
    std::fs::write(
        data_dir.join("startup.json"),
        serde_json::to_vec(
            &serde_json::json!({"status":"server-ready","origin":origin,"version":env!("CARGO_PKG_VERSION")}),
        )?,
    )?;
    Ok((origin, Some(child)))
}

fn load_or_create_key(path: &PathBuf) -> Result<String, Box<dyn std::error::Error>> {
    if let Ok(existing) = std::fs::read_to_string(path) {
        let key = existing.trim();
        if key.len() == 64 && key.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return Ok(key.to_string());
        }
    }
    let key = Uuid::new_v4().simple().to_string() + &Uuid::new_v4().simple().to_string();
    std::fs::write(path, &key)?;
    Ok(key)
}

fn navigate(app: &AppHandle, route: &str) {
    if let Some(window) = app.get_webview_window("main") {
        if let Ok(mut url) = window.url() {
            url.set_path(route);
            url.set_query(None);
            url.set_fragment(None);
            let _ = window.navigate(url);
        }
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn assert_local_window(
    window: &WebviewWindow,
    state: &State<'_, DesktopState>,
) -> Result<(), String> {
    let origin = window
        .url()
        .map_err(|error| error.to_string())?
        .origin()
        .ascii_serialization();
    if origin != state.origin {
        return Err("This command is only available to the local Drone Studio window".into());
    }
    Ok(())
}

const WORKSPACE_SETTINGS_KEY: &str = "drone-studio:desktop-settings";

fn english_interface(storage: &HashMap<String, String>) -> bool {
    let language = storage
        .get(WORKSPACE_SETTINGS_KEY)
        .and_then(|settings| serde_json::from_str::<serde_json::Value>(settings).ok())
        .and_then(|settings| {
            settings
                .get("interfaceLanguage")?
                .as_str()
                .map(str::to_owned)
        });
    match language.as_deref() {
        Some("en") => true,
        Some("th") => false,
        _ => storage
            .get("drone-studio:block-language")
            .is_some_and(|value| value == "en"),
    }
}

fn create_tray_menu(
    app: &tauri::AppHandle,
    state: &DesktopState,
) -> tauri::Result<Menu<tauri::Wry>> {
    let english = state
        .web_storage
        .lock()
        .is_ok_and(|storage| english_interface(&storage));
    let label = |th, en| if english { en } else { th };
    let paths = state.projects.recent_paths().unwrap_or_default();
    let recent_items: Vec<MenuItem<tauri::Wry>> = paths
        .iter()
        .take(8)
        .enumerate()
        .map(|(index, path)| {
            let label = path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("Drone Studio project");
            MenuItem::with_id(app, format!("recent-{index}"), label, true, None::<&str>)
        })
        .collect::<tauri::Result<_>>()?;
    let mut tray_items: Vec<Box<dyn tauri::menu::IsMenuItem<tauri::Wry>>> = vec![
        Box::new(MenuItem::with_id(
            app,
            "show",
            label("แสดงหน้าต่าง", "Show window"),
            true,
            None::<&str>,
        )?),
        Box::new(MenuItem::with_id(
            app,
            "check-updates",
            label("ตรวจสอบอัปเดต", "Check for updates"),
            true,
            None::<&str>,
        )?),
        Box::new(PredefinedMenuItem::separator(app)?),
        Box::new(MenuItem::with_id(
            app,
            "tray-studio",
            "Studio",
            true,
            None::<&str>,
        )?),
        Box::new(MenuItem::with_id(
            app,
            "tray-simulator",
            label("สนามจำลอง", "Simulator"),
            true,
            None::<&str>,
        )?),
        Box::new(MenuItem::with_id(
            app,
            "tray-parts",
            label("แต่งโดรน", "Customize drone"),
            true,
            None::<&str>,
        )?),
        Box::new(MenuItem::with_id(
            app,
            "tray-docs",
            label("คู่มือ", "Documentation"),
            true,
            None::<&str>,
        )?),
    ];
    if !recent_items.is_empty() {
        tray_items.push(Box::new(PredefinedMenuItem::separator(app)?));
        let recent_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
            recent_items.iter().map(|item| item as _).collect();
        tray_items.push(Box::new(tauri::menu::Submenu::with_items(
            app,
            label("โปรเจกต์ล่าสุด", "Recent projects"),
            true,
            &recent_refs,
        )?));
    }
    tray_items.push(Box::new(PredefinedMenuItem::separator(app)?));
    tray_items.push(Box::new(MenuItem::with_id(
        app,
        "quit",
        label("ออกจาก Drone Studio", "Quit Drone Studio"),
        true,
        None::<&str>,
    )?));
    let refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        tray_items.iter().map(|item| item.as_ref()).collect();
    Menu::with_items(app, &refs)
}

fn refresh_tray_menu(app: &AppHandle, state: &DesktopState) {
    if let Some(tray) = app.tray_by_id("main-tray") {
        if let Ok(menu) = create_tray_menu(app, state) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

#[tauri::command]
fn open_account_link(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    code: String,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if code.len() != 10 || !code.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid account code".into());
    }
    let url = format!("https://drone.dekgp.com/studio/connect?code={code}");
    #[cfg(target_os = "linux")]
    let mut command = Command::new("xdg-open");
    #[cfg(target_os = "macos")]
    let mut command = Command::new("open");
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut cmd = Command::new("rundll32.exe");
        cmd.arg("url.dll,FileProtocolHandler");
        cmd
    };
    command.arg(url).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn list_ports(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
) -> Result<Vec<PortInfo>, String> {
    assert_local_window(&window, &state)?;
    serialport::available_ports()
        .map_err(|error| error.to_string())
        .map(|ports| {
            ports
                .into_iter()
                .map(|port| {
                    let (vendor_id, product_id, manufacturer, product) = match port.port_type {
                        serialport::SerialPortType::UsbPort(UsbPortInfo {
                            vid,
                            pid,
                            manufacturer,
                            product,
                            ..
                        }) => (
                            Some(format!("{vid:04x}")),
                            Some(format!("{pid:04x}")),
                            manufacturer,
                            product,
                        ),
                        _ => (None, None, None, None),
                    };
                    PortInfo {
                        path: port.port_name,
                        vendor_id,
                        product_id,
                        manufacturer,
                        friendly_name: product,
                    }
                })
                .collect()
        })
}

#[tauri::command]
fn open_port(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    path: String,
    baud_rate: u32,
    parity: Option<String>,
) -> Result<String, String> {
    assert_local_window(&window, &state)?;
    let available = serialport::available_ports().map_err(|error| error.to_string())?;
    if !available.iter().any(|port| port.port_name == path) {
        return Err("Choose a serial port from the detected devices first".into());
    }
    let parity = if parity.as_deref() == Some("even") {
        Parity::Even
    } else {
        Parity::None
    };
    let port = serialport::new(&path, baud_rate)
        .data_bits(DataBits::Eight)
        .stop_bits(StopBits::One)
        .parity(parity)
        .timeout(Duration::from_millis(40))
        .open()
        .map_err(|error| error.to_string())?;
    // A blocking read must not hold the mutex needed for writes or DTR/RTS.
    // Otherwise the read loop can starve reset/sync commands until the Nano's
    // bootloader window expires. The cloned handle reads the same device.
    let mut reader = port.try_clone().map_err(|error| error.to_string())?;
    let id = Uuid::new_v4().to_string();
    let port = Arc::new(Mutex::new(port));
    let closed = Arc::new(AtomicBool::new(false));
    let reader_id = id.clone();
    let reader_app = app.clone();
    let reader_closed = Arc::clone(&closed);
    let worker = thread::spawn(move || {
        let mut buffer = [0_u8; 1024];
        while !reader_closed.load(Ordering::Relaxed) {
            let result = reader.read(&mut buffer);
            match result {
                Ok(size) if size > 0 => {
                    let _ = reader_app.emit(
                        "studio:ports:data",
                        serde_json::json!({ "id": reader_id, "data": &buffer[..size] }),
                    );
                }
                Ok(_) => {}
                Err(error)
                    if matches!(
                        error.kind(),
                        ErrorKind::TimedOut | ErrorKind::WouldBlock | ErrorKind::Interrupted
                    ) => {}
                Err(error) => {
                    let _ = reader_app.emit(
                        "studio:ports:error",
                        serde_json::json!({ "id": reader_id, "message": error.to_string() }),
                    );
                    break;
                }
            }
        }
    });
    state
        .ports
        .lock()
        .map_err(|_| "Serial port registry is unavailable")?
        .insert(
            id.clone(),
            PortConnection {
                reader: Some(worker),
                port: Arc::clone(&port),
                closed: Arc::clone(&closed),
            },
        );
    Ok(id)
}

#[tauri::command]
fn write_port(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    id: String,
    data: Vec<u8>,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if data.len() > 4096 {
        return Err("Serial write is too large".into());
    }
    let ports = state
        .ports
        .lock()
        .map_err(|_| "Serial port registry is unavailable")?;
    let connection = ports.get(&id).ok_or("Serial port is not open")?;
    let result = connection
        .port
        .lock()
        .map_err(|_| "Serial port is unavailable")?
        .write_all(&data)
        .map_err(|error| error.to_string());
    result
}

#[tauri::command]
fn set_port_signals(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    id: String,
    data_terminal_ready: bool,
    request_to_send: bool,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    let ports = state
        .ports
        .lock()
        .map_err(|_| "Serial port registry is unavailable")?;
    let connection = ports.get(&id).ok_or("Serial port is not open")?;
    let mut port = connection
        .port
        .lock()
        .map_err(|_| "Serial port is unavailable")?;
    port.write_data_terminal_ready(data_terminal_ready)
        .map_err(|error| error.to_string())?;
    port.write_request_to_send(request_to_send)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn close_port(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    id: String,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if let Some(mut connection) = state
        .ports
        .lock()
        .map_err(|_| "Serial port registry is unavailable")?
        .remove(&id)
    {
        connection.closed.store(true, Ordering::Relaxed);
        if let Some(worker) = connection.reader.take() {
            worker.join().map_err(|_| "Serial reader failed to stop")?;
        }
    }
    Ok(())
}

#[tauri::command]
fn take_launch_project(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    launch: State<'_, project_launch::LaunchProject>,
) -> Result<Option<PathBuf>, String> {
    assert_local_window(&window, &state)?;
    let mut pending = launch.0.lock().map_err(|_| "Project state is unavailable")?;
    Ok(pending.take())
}

#[tauri::command]
fn read_project_file(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    path: PathBuf,
) -> Result<PendingProject, String> {
    assert_local_window(&window, &state)?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !path.is_absolute() || (!project_launch::is_project(&path) && extension != "json") {
        return Err("เลือกไฟล์ .drnx, .droneproj หรือ .json ก่อน".into());
    }
    let metadata = std::fs::metadata(&path).map_err(|error| error.to_string())?;
    if !metadata.is_file() || metadata.len() > 100 * 1024 * 1024 {
        return Err("ไฟล์โปรเจกต์ต้องมีขนาดไม่เกิน 100 MB".into());
    }
    let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
    let binary = bytes.starts_with(b"PK");
    let text = if binary {
        String::new()
    } else {
        String::from_utf8(bytes).map_err(|error| error.to_string())?
    };
    if text.len() > 6_000_000 {
        return Err("ไฟล์โปรเจกต์ต้องมีขนาดไม่เกิน 100 MB".into());
    }
    let pending = PendingProject {
        id: Uuid::new_v4().to_string(),
        path: path.to_string_lossy().to_string(),
        text,
        binary,
    };
    *state
        .projects
        .pending
        .lock()
        .map_err(|_| "Project state is unavailable")? = Some(pending.clone());
    Ok(pending)
}

#[tauri::command]
fn read_project_bytes(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    id: String,
) -> Result<tauri::ipc::Response, String> {
    assert_local_window(&window, &state)?;
    let pending = state
        .projects
        .pending
        .lock()
        .map_err(|_| "Project state unavailable")?;
    let project = pending
        .as_ref()
        .filter(|p| p.id == id)
        .ok_or("No pending project")?;
    let bytes = std::fs::read(&project.path).map_err(|e| e.to_string())?;
    if bytes.len() > 100 * 1024 * 1024 {
        return Err("Project is too large".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn save_project_bytes(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    let body = match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => bytes,
        _ => return Err("Binary project required".into()),
    };
    if body.len() < 4 || body.len() > 100 * 1024 * 1024 + 8192 {
        return Err("Project size is invalid".into());
    }
    let length = u32::from_le_bytes(body[..4].try_into().unwrap()) as usize;
    if length > 8192 || 4 + length > body.len() {
        return Err("Project path is invalid".into());
    }
    let path = PathBuf::from(std::str::from_utf8(&body[4..4 + length]).map_err(|e| e.to_string())?);
    if !path.is_absolute() || !project_launch::is_project(&path) {
        return Err("Choose a .drnx or .droneproj destination".into());
    }
    let temporary = path.with_extension(format!("{}.tmp", Uuid::new_v4()));
    std::fs::write(&temporary, &body[4 + length..]).map_err(|e| e.to_string())?;
    std::fs::rename(temporary, &path).map_err(|e| e.to_string())?;
    state.projects.remember(path)?;
    Ok(())
}

#[tauri::command]
fn complete_project_open(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    path: String,
    accepted: bool,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    let mut pending = state
        .projects
        .pending
        .lock()
        .map_err(|_| "Project state is unavailable")?;
    if let Some(project) = pending.take() {
        if project.path != path {
            *pending = Some(project);
            return Err("Project selection changed before it was opened".into());
        }
        if accepted {
            state.projects.remember(PathBuf::from(path))?;
            refresh_tray_menu(&app, &state);
        }
    }
    Ok(())
}

#[tauri::command]
fn save_project_file(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    path: PathBuf,
    text: String,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if !path.is_absolute() || !project_launch::is_project(&path) {
        return Err("บันทึกเป็นไฟล์ .drnx หรือ .droneproj เท่านั้น".into());
    }
    if text.len() > 6_000_000 {
        return Err("ไฟล์โปรเจกต์ต้องมีขนาดไม่เกิน 100 MB".into());
    }
    std::fs::write(&path, text.as_bytes()).map_err(|error| format!("บันทึกโปรเจกต์ไม่ได้: {error}"))?;
    state.projects.remember(path)?;
    refresh_tray_menu(&app, &state);
    Ok(())
}

#[tauri::command]
fn save_editor_theme(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    path: PathBuf,
    text: String,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    let valid_name = path
        .file_name()
        .and_then(|value| value.to_str())
        .is_some_and(|name| name.to_ascii_lowercase().ends_with(".drone-theme.json"));
    if !path.is_absolute() || !valid_name || text.len() > 32_768 {
        return Err("เลือกไฟล์ .drone-theme.json ที่มีขนาดไม่เกิน 32 KB".into());
    }
    let theme: serde_json::Value =
        serde_json::from_str(&text).map_err(|error| error.to_string())?;
    if theme["format"].as_str() != Some("drone-studio-editor-theme")
        || theme["version"].as_u64() != Some(1)
        || !theme["colors"].is_object()
    {
        return Err("ไฟล์ธีมไม่ถูกต้อง".into());
    }
    std::fs::write(path, text.as_bytes()).map_err(|error| format!("บันทึกธีมไม่ได้: {error}"))
}

#[tauri::command]
fn recent_projects(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
) -> Result<Vec<String>, String> {
    assert_local_window(&window, &state)?;
    let recent = state
        .projects
        .recent
        .lock()
        .map_err(|_| "Recent projects are unavailable")?;
    Ok(recent
        .iter()
        .filter(|path| path.is_file())
        .map(|path| path.to_string_lossy().to_string())
        .collect())
}

#[tauri::command]
fn clear_recent_projects(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    *state
        .projects
        .recent
        .lock()
        .map_err(|_| "Recent projects are unavailable")? = Vec::new();
    let path = state.projects.data_dir.join("recent-projects.json");
    std::fs::write(path, b"[]").map_err(|error| error.to_string())
}

#[tauri::command]
fn load_studio_storage(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
) -> Result<HashMap<String, String>, String> {
    assert_local_window(&window, &state)?;
    state
        .web_storage
        .lock()
        .map(|storage| storage.clone())
        .map_err(|_| "Studio storage is unavailable".to_owned())
}

#[tauri::command]
fn save_studio_storage_entry(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    key: String,
    value: String,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if !key.starts_with("drone-studio:") || key.len() > 180 || value.len() > 2_000_000 {
        return Err("Invalid local Studio storage entry".into());
    }
    let mut storage = state
        .web_storage
        .lock()
        .map_err(|_| "Studio storage is unavailable")?;
    let is_settings = key == WORKSPACE_SETTINGS_KEY;
    let was_english = is_settings && english_interface(&storage);
    storage.insert(key, value);
    let language_changed = is_settings && english_interface(&storage) != was_english;
    let bytes = serde_json::to_vec(&*storage).map_err(|error| error.to_string())?;
    if bytes.len() > 8_000_000 {
        return Err("Studio app data is full; remove old projects before saving more".into());
    }
    let target = state.projects.data_dir.join("studio-storage.json");
    let temporary = state.projects.data_dir.join("studio-storage.json.tmp");
    std::fs::write(&temporary, bytes).map_err(|error| error.to_string())?;
    std::fs::rename(temporary, target).map_err(|error| error.to_string())?;
    drop(storage);
    if language_changed {
        refresh_tray_menu(&app, &state);
    }
    Ok(())
}

#[tauri::command]
fn remove_studio_storage_entry(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    key: String,
) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if !key.starts_with("drone-studio:") || key.len() > 180 {
        return Err("Invalid local Studio storage entry".into());
    }
    let mut storage = state
        .web_storage
        .lock()
        .map_err(|_| "Studio storage is unavailable")?;
    storage.remove(&key);
    let bytes = serde_json::to_vec(&*storage).map_err(|error| error.to_string())?;
    let target = state.projects.data_dir.join("studio-storage.json");
    let temporary = state.projects.data_dir.join("studio-storage.json.tmp");
    std::fs::write(&temporary, bytes).map_err(|error| error.to_string())?;
    std::fs::rename(temporary, target).map_err(|error| error.to_string())
}

#[tauri::command]
async fn fc_tools(window:WebviewWindow,state:State<'_,DesktopState>,repair:bool)->Result<String,String>{
    assert_local_window(&window,&state)?;
    state.fc.tools(repair).await
}
#[tauri::command]
async fn fc_log(window:WebviewWindow,state:State<'_,DesktopState>,serial:String)->Result<tauri::ipc::Response,String>{
    assert_local_window(&window,&state)?;
    Ok(tauri::ipc::Response::new(state.fc.log(&serial).await?))
}
#[tauri::command]
async fn fc_import_stock(window:WebviewWindow,state:State<'_,DesktopState>,request:tauri::ipc::Request<'_>)->Result<(),String>{
    assert_local_window(&window,&state)?;
    let tauri::ipc::InvokeBody::Raw(raw)=request.body() else{return Err("Invalid backup".into())};
    let len=raw.len().checked_sub(fc_profile::ROOT_SIZE).filter(|&n|n>0 && n<=128).ok_or("Invalid size")?;
    let serial=std::str::from_utf8(&raw[..len]).map_err(|e|e.to_string())?;
    state.fc.import_stock(serial,&raw[len..]).await
}
#[tauri::command]
async fn fc_status(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
) -> Result<fc::FcStatus, String> {
    assert_local_window(&window, &state)?;
    state.fc.status().await
}

#[tauri::command]
async fn fc_flash(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    plan: fc_profile::FcFlashPlan,
) -> Result<fc::FcFlashResult, String> {
    assert_local_window(&window, &state)?;
    state.fc.flash(app, plan).await
}

#[tauri::command]
async fn fc_low_alt(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    action: String,
    serial: String,
) -> Result<fc::FcLowAltResult, String> {
    assert_local_window(&window, &state)?;
    state.fc.low_alt(&action,&serial).await
}

#[tauri::command]
fn prepare_update(window: WebviewWindow, state: State<'_, DesktopState>) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    let _guard = state.fc.reserve()?;
    let ports = state.ports.lock().map_err(|_| "Serial registry unavailable")?;
    if !ports.is_empty() { return Err("ปิดการเชื่อมต่อ USB ก่อนติดตั้งอัปเดต".into()); }
    #[cfg(windows)]
    {
        let mut server = state.server.lock().map_err(|_| "Server busy")?;
        windows_job::terminate().map_err(|e|e.to_string())?;
        if let Some(mut node) = server.take() { node.wait().map_err(|e| e.to_string())?; }
    }
    Ok(())
}

fn main() {
    let launch_path = std::env::current_dir().ok().and_then(|cwd| {
        std::env::args().skip(1).find_map(|arg| project_launch::from_argument(&arg, &cwd))
    });
    #[cfg(all(target_os = "linux", not(debug_assertions)))]
    let activation = startup::activation_listener(launch_path.as_deref());
    let builder = tauri::Builder::default()
        .manage(project_launch::LaunchProject(Mutex::new(launch_path)));
    #[cfg(windows)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        let path = args.iter().skip(1).find_map(|arg| {
            project_launch::from_argument(arg, std::path::Path::new(&cwd))
        });
        project_launch::activate(app, path);
    }));
    builder
        .register_uri_scheme_protocol("studio-loading", |_, _| {
            tauri::http::Response::builder()
                .header("Content-Type", "text/html; charset=utf-8")
                .body(include_bytes!("../webview/index.html").to_vec())
                .unwrap()
        })
        .setup(move |app| {
            #[cfg(all(target_os = "linux", not(debug_assertions)))]
            if let Some(listener) = activation {
                let handle = app.handle().clone();
                thread::spawn(move || {
                    for connection in listener.incoming() {
                        let Ok(stream) = connection else { break };
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                        let mut path = String::new();
                        if stream.take(8193).read_to_string(&mut path).is_ok() && path.len() <= 8192 {
                            project_launch::activate(&handle, Some(PathBuf::from(path)));
                        }
                    }
                });
            }
            let splash = WebviewWindowBuilder::new(
                app, "loading", WebviewUrl::External("studio-loading://localhost/".parse()?),
            )
            .title("Lukhamhan Drone Studio")
            .inner_size(420.0, 180.0)
            .center()
            .resizable(false)
            .closable(false)
            .build()?;
            let handle = app.handle().clone();
            thread::spawn(move || {
                let app = &handle;
                let result = (|| -> Result<(), Box<dyn std::error::Error>> {
                    let ticket = Uuid::new_v4().simple().to_string();
                    let (origin, server) = server_origin(app, &ticket).map_err(|error| error.to_string())?;
                    let app_data = app.path().app_data_dir()?;
                    std::fs::create_dir_all(&app_data)?;
                    let web_storage = std::fs::read(app_data.join("studio-storage.json"))
                        .ok()
                        .and_then(|bytes| {
                            serde_json::from_slice::<HashMap<String, String>>(&bytes).ok()
                        })
                        .unwrap_or_default()
                        .into_iter()
                        .filter(|(key, value)| {
                            key.starts_with("drone-studio:")
                                && key.len() <= 180
                                && value.len() <= 2_000_000
                        })
                        .collect();
                    let resources = app.path().resource_dir()?;
                    app.manage(DesktopState {
                        origin: origin.clone(),
                        server: Mutex::new(server),
                        ports: Mutex::new(HashMap::new()),
                        projects: ProjectState::new(app_data),
                        web_storage: Mutex::new(web_storage),
                        fc: fc::FcManager::new(
                            resources.join("drone-studio-resources").join("fc"),
                            app.path().app_data_dir()?.join("fc-backups"),
                        ),
                    });
                    let icon = Image::from_bytes(include_bytes!("../../src/app/icon.png"))?;
                    let tray_menu =
                        create_tray_menu(app, &app.state::<DesktopState>())?;
                    TrayIconBuilder::with_id("main-tray")
                        .icon(icon)
                        .tooltip("Lukhamhan Drone Studio")
                        .menu(&tray_menu)
                        .on_menu_event(|app, event| match event.id().as_ref() {
                            "studio" | "tray-studio" => navigate(app, "/studio"),
                            "simulator" | "tray-simulator" => navigate(app, "/simulator"),
                            "docs" | "tray-docs" => navigate(app, "/docs"),
                            "parts" | "tray-parts" => navigate(app, "/parts?mode=custom"),
                            "show" => {
                                if let Some(window) = app.get_webview_window("main") {
                                    let _ = window.show();
                                    let _ = window.set_focus();
                                }
                            }
                            "check-updates" => {
                                let _ = app.emit("studio:menu:check-updates", ());
                            }
                            id if id.starts_with("recent-") => {
                                if let Ok(index) = id.trim_start_matches("recent-").parse::<usize>() {
                                    if let Some(state) = app.try_state::<DesktopState>() {
                                        if let Ok(paths) = state.projects.recent_paths() {
                                            if let Some(path) = paths.get(index) {
                                                let _ = app.emit(
                                                    "studio:project:open-recent",
                                                    path.to_string_lossy().to_string(),
                                                );
                                            }
                                        }
                                    }
                                }
                            }
                            "quit" => app.exit(0),
                            _ => {}
                        })
                        .build(app)?;

                    let window = WebviewWindowBuilder::new(
                        app,
                        "main",
                        WebviewUrl::External(if cfg!(debug_assertions) { format!("{origin}/studio") }
                            else { format!("{origin}/api/studio/local-session?ticket={ticket}") }.parse()?),
                    )
                    .title("Lukhamhan Drone Studio")
                    .visible(false)
                    .on_page_load(|window, payload| {
                        if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                            if let Some(splash) = window.get_webview_window("loading") {
                                let _ = window.show();
                                let _ = window.set_focus();
                                let _ = splash.destroy();
                            }
                        }
                    })
                    .inner_size(1500.0, 960.0)
                    .min_inner_size(900.0, 650.0)
                    .on_navigation({
                        let expected_origin = origin.clone();
                        move |url| url.origin().ascii_serialization() == expected_origin
                    })
                    .build()?;
                    let close_window = window.clone();
                    window.on_window_event(move |event| {
                        if let WindowEvent::CloseRequested { api, .. } = event {
                            api.prevent_close();
                            let _ = close_window.emit("studio:window-active", false);
                            let _ = close_window.hide();
                        }
                        if let WindowEvent::Focused(focused) = event {
                            let _ = close_window.emit("studio:window-active", *focused);
                        }
                    });
                    std::fs::write(app.path().app_data_dir()?.join("startup.json"), serde_json::to_vec(&serde_json::json!({"status":"ready","origin":origin,"version":env!("CARGO_PKG_VERSION")}))?)?;
                    Ok(())
                })();
                if let Err(error) = result {
                    let message = format!("เปิด Drone Studio ไม่สำเร็จ\n\n{error}");
                    if let Ok(directory) = app.path().app_data_dir() {
                        let _ = std::fs::create_dir_all(&directory);
                        let _ = std::fs::write(directory.join("startup-error.log"), &message);
                        let _ = std::fs::write(directory.join("startup.json"), serde_json::json!({"status":"error","message":message,"version":env!("CARGO_PKG_VERSION")}).to_string());
                    }
                    let handle = app.clone();
                    let _ = splash.destroy();
                    app.dialog()
                        .message(message)
                        .title("Lukhamhan Drone Studio")
                        .kind(MessageDialogKind::Error)
                        .show(move |_| handle.exit(1));
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_ports,
            open_account_link,
            open_port,
            write_port,
            set_port_signals,
            close_port,
            take_launch_project,
            read_project_file,
            read_project_bytes,
            save_project_bytes,
            complete_project_open,
            save_project_file,
            save_editor_theme,
            recent_projects,
            clear_recent_projects,
            load_studio_storage,
            save_studio_storage_entry,
            remove_studio_storage_entry,
            prepare_update,
            fc_log,
            fc_tools,
            fc_import_stock,
            fc_status,
            fc_flash,
            fc_low_alt
        ])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .build(tauri::generate_context!())
        .expect("Failed to build Lukhamhan Drone Studio")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { ref urls } = event {
                let path = urls.iter().filter_map(|url| url.to_file_path().ok())
                    .find(|path| project_launch::is_project(path));
                project_launch::activate(app, path);
            }
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<DesktopState>() {
                    if let Ok(ports) = state.ports.lock() {
                        for connection in ports.values() {
                            connection.closed.store(true, Ordering::Relaxed);
                        }
                    }
                    if let Ok(mut server) = state.server.lock() {
                        if let Some(child) = server.as_mut() {
                            #[cfg(unix)]
                            {
                                let _ = Command::new("kill")
                                    .args(["-TERM", "--", &format!("-{}", child.id())])
                                    .status();
                            }
                            #[cfg(windows)]
                            {
                                use std::os::windows::process::CommandExt;
                                let _ = Command::new("taskkill")
                                    .creation_flags(0x0800_0000)
                                    .args(["/PID", &child.id().to_string(), "/T", "/F"])
                                    .status();
                            }
                            let _ = child.kill();
                            let _ = child.wait();
                        }
                    }
                }
            }
        });
}
