#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use serialport::{DataBits, Parity, SerialPort, StopBits, UsbPortInfo};
use std::{
    collections::HashMap,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use uuid::Uuid;

struct DesktopState {
    origin: String,
    server: Mutex<Option<Child>>,
    ports: Mutex<HashMap<String, PortConnection>>,
}

struct PortConnection {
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

fn server_origin(app: &tauri::App) -> Result<(String, Option<Child>), Box<dyn std::error::Error>> {
    if cfg!(debug_assertions) {
        let origin = std::env::var("DRONE_STUDIO_RUST_DEV_URL")
            .unwrap_or_else(|_| "http://127.0.0.1:3100".to_string());
        wait_for_server(&origin)?;
        return Ok((origin, None));
    }

    let resources = app.path().resource_dir()?;
    let entry = resources.join("webapp").join("server.js");
    if !entry.is_file() {
        return Err(format!("Local Studio server is missing: {}", entry.display()).into());
    }
    let node = resources.join("node").join(if cfg!(windows) { "node.exe" } else { "node" });
    if !node.is_file() {
        return Err(format!("Bundled Node runtime is missing: {}", node.display()).into());
    }
    let listener = TcpListener::bind("127.0.0.1:0")?;
    let port = listener.local_addr()?.port();
    drop(listener);
    let origin = format!("http://127.0.0.1:{port}");

    let data_dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&data_dir)?;
    let local_key = load_or_create_key(&data_dir.join("desktop-session.key"))?;
    let mut command = Command::new(node);
    command.arg(entry)
        .current_dir(resources.join("webapp"))
        .env("NODE_ENV", "production")
        .env("HOSTNAME", "127.0.0.1")
        .env("PORT", port.to_string())
        .env("BETTER_AUTH_URL", &origin)
        .env("NEXT_PUBLIC_SITE_URL", &origin)
        .env("BETTER_AUTH_SECRET", &local_key)
        .env("DRONE_STUDIO_LOCAL", "1")
        .env("DRONE_STUDIO_LOCAL_KEY", &local_key)
        .env("DRONE_STUDIO_RESOURCES", resources.join("drone-studio-resources"))
        .env("DRONE_STUDIO_USER_DATA", &data_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for name in ["DATABASE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "STUDIO_FIRMWARE_KEY"] {
        command.env_remove(name);
    }
    let child = command.spawn()?;
    wait_for_server(&origin)?;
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

fn wait_for_server(origin: &str) -> Result<(), Box<dyn std::error::Error>> {
    let address = origin.trim_start_matches("http://");
    let deadline = Instant::now() + Duration::from_secs(30);
    while Instant::now() < deadline {
        if TcpStream::connect(address).is_ok() { return Ok(()); }
        thread::sleep(Duration::from_millis(80));
    }
    Err("Timed out waiting for the local Drone Studio server".into())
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

fn assert_local_window(window: &WebviewWindow, state: &State<'_, DesktopState>) -> Result<(), String> {
    let origin = window.url().map_err(|error| error.to_string())?.origin().ascii_serialization();
    if origin != state.origin { return Err("This command is only available to the local Drone Studio window".into()); }
    Ok(())
}

fn create_app_menu(app: &tauri::App) -> tauri::Result<Menu<tauri::Wry>> {
    let pages = tauri::menu::Submenu::with_items(app, "Drone Studio", true, &[
        &MenuItem::with_id(app, "studio", "Studio", true, None::<&str>)?,
        &MenuItem::with_id(app, "simulator", "Simulator", true, None::<&str>)?,
        &MenuItem::with_id(app, "docs", "คู่มือ", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "quit", "ออกจาก Drone Studio", true, None::<&str>)?,
    ])?;
    let edit = tauri::menu::Submenu::with_items(app, "Edit", true, &[
        &PredefinedMenuItem::undo(app, None)?,
        &PredefinedMenuItem::redo(app, None)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::cut(app, None)?,
        &PredefinedMenuItem::copy(app, None)?,
        &PredefinedMenuItem::paste(app, None)?,
        &PredefinedMenuItem::select_all(app, None)?,
    ])?;
    Menu::with_items(app, &[&pages, &edit])
}

#[tauri::command]
fn list_ports(window: WebviewWindow, state: State<'_, DesktopState>) -> Result<Vec<PortInfo>, String> {
    assert_local_window(&window, &state)?;
    serialport::available_ports().map_err(|error| error.to_string()).map(|ports| ports.into_iter().map(|port| {
        let (vendor_id, product_id, manufacturer, product) = match port.port_type {
            serialport::SerialPortType::UsbPort(UsbPortInfo { vid, pid, manufacturer, product, .. }) =>
                (Some(format!("{vid:04x}")), Some(format!("{pid:04x}")), manufacturer, product),
            _ => (None, None, None, None),
        };
        PortInfo { path: port.port_name, vendor_id, product_id, manufacturer, friendly_name: product }
    }).collect())
}

#[tauri::command]
fn open_port(app: AppHandle, window: WebviewWindow, state: State<'_, DesktopState>, path: String, baud_rate: u32, parity: Option<String>) -> Result<String, String> {
    assert_local_window(&window, &state)?;
    let available = serialport::available_ports().map_err(|error| error.to_string())?;
    if !available.iter().any(|port| port.port_name == path) {
        return Err("Choose a serial port from the detected devices first".into());
    }
    let parity = if parity.as_deref() == Some("even") { Parity::Even } else { Parity::None };
    let port = serialport::new(&path, baud_rate).data_bits(DataBits::Eight).stop_bits(StopBits::One).parity(parity).timeout(Duration::from_millis(40)).open().map_err(|error| error.to_string())?;
    let id = Uuid::new_v4().to_string();
    let port = Arc::new(Mutex::new(port));
    let closed = Arc::new(AtomicBool::new(false));
    state.ports.lock().map_err(|_| "Serial port registry is unavailable")?.insert(id.clone(), PortConnection { port: Arc::clone(&port), closed: Arc::clone(&closed) });
    let reader_id = id.clone();
    let reader_app = app.clone();
    thread::spawn(move || {
        let mut buffer = [0_u8; 1024];
        while !closed.load(Ordering::Relaxed) {
            let result = port.lock().map_err(|_| "Serial port is unavailable".to_string()).and_then(|mut port| {
                port.read(&mut buffer).map_err(|error| error.to_string())
            });
            match result {
                Ok(size) if size > 0 => { let _ = reader_app.emit("studio:ports:data", serde_json::json!({ "id": reader_id, "data": &buffer[..size] })); }
                Ok(_) => {}
                Err(message) if message.contains("timed out") || message.contains("WouldBlock") => {}
                Err(message) => {
                    let _ = reader_app.emit("studio:ports:error", serde_json::json!({ "id": reader_id, "message": message }));
                    break;
                }
            }
        }
    });
    Ok(id)
}

#[tauri::command]
fn write_port(window: WebviewWindow, state: State<'_, DesktopState>, id: String, data: Vec<u8>) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if data.len() > 4096 { return Err("Serial write is too large".into()); }
    let ports = state.ports.lock().map_err(|_| "Serial port registry is unavailable")?;
    let connection = ports.get(&id).ok_or("Serial port is not open")?;
    let result = connection.port.lock().map_err(|_| "Serial port is unavailable")?.write_all(&data).map_err(|error| error.to_string());
    result
}

#[tauri::command]
fn set_port_signals(window: WebviewWindow, state: State<'_, DesktopState>, id: String, data_terminal_ready: bool, request_to_send: bool) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    let ports = state.ports.lock().map_err(|_| "Serial port registry is unavailable")?;
    let connection = ports.get(&id).ok_or("Serial port is not open")?;
    let mut port = connection.port.lock().map_err(|_| "Serial port is unavailable")?;
    port.write_data_terminal_ready(data_terminal_ready).map_err(|error| error.to_string())?;
    port.write_request_to_send(request_to_send).map_err(|error| error.to_string())
}

#[tauri::command]
fn close_port(window: WebviewWindow, state: State<'_, DesktopState>, id: String) -> Result<(), String> {
    assert_local_window(&window, &state)?;
    if let Some(connection) = state.ports.lock().map_err(|_| "Serial port registry is unavailable")?.remove(&id) {
        connection.closed.store(true, Ordering::Relaxed);
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let (origin, server) = server_origin(app).map_err(|error| error.to_string())?;
            app.manage(DesktopState { origin: origin.clone(), server: Mutex::new(server), ports: Mutex::new(HashMap::new()) });
            app.set_menu(create_app_menu(app)?)?;
            let icon = Image::from_bytes(include_bytes!("../../src/app/icon.png"))?;
            let tray_menu = Menu::with_items(app, &[
                &MenuItem::with_id(app, "show", "แสดงหน้าต่าง", true, None::<&str>)?,
                &PredefinedMenuItem::separator(app)?,
                &MenuItem::with_id(app, "tray-studio", "Studio", true, None::<&str>)?,
                &MenuItem::with_id(app, "tray-simulator", "Simulator", true, None::<&str>)?,
                &MenuItem::with_id(app, "tray-docs", "คู่มือ", true, None::<&str>)?,
                &PredefinedMenuItem::separator(app)?,
                &MenuItem::with_id(app, "quit", "ออกจาก Drone Studio", true, None::<&str>)?,
            ])?;
            TrayIconBuilder::new().icon(icon).tooltip("Lukhamhan Drone Studio").menu(&tray_menu).on_menu_event(|app, event| {
                match event.id().as_ref() {
                    "studio" | "tray-studio" => navigate(app, "/studio"),
                    "simulator" | "tray-simulator" => navigate(app, "/simulator"),
                    "docs" | "tray-docs" => navigate(app, "/docs"),
                    "show" => { if let Some(window) = app.get_webview_window("main") { let _ = window.show(); let _ = window.set_focus(); } },
                    "quit" => app.exit(0),
                    _ => {}
                }
            }).build(app)?;

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(format!("{origin}/studio").parse()?))
                .title("Lukhamhan Drone Studio")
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
                    let _ = close_window.hide();
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list_ports, open_port, write_port, set_port_signals, close_port])
        .build(tauri::generate_context!())
        .expect("Failed to build Lukhamhan Drone Studio")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<DesktopState>() {
                    if let Ok(ports) = state.ports.lock() {
                        for connection in ports.values() { connection.closed.store(true, Ordering::Relaxed); }
                    }
                    if let Ok(mut server) = state.server.lock() {
                        if let Some(child) = server.as_mut() { let _ = child.kill(); }
                    }
                }
            }
        });
}
