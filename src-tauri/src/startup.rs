use std::{
    io::{Read, Write},
    net::TcpStream,
    path::Path,
    process::{Child, Command},
    thread,
    time::{Duration, Instant},
};

pub fn server_command(node: &Path, webapp: &Path) -> Command {
    let mut command = Command::new(dunce::simplified(node));
    // Node's entry-point realpath handling rejects some Windows verbatim paths.
    // Resolve the fixed entry relative to the explicitly selected working directory.
    command
        .arg("--max-old-space-size=384")
        .arg("--max-semi-space-size=8")
        .arg("server.js")
        .current_dir(dunce::simplified(webapp));
    configure_server(&mut command);
    command
}

pub fn configure_server(command: &mut Command) {
    // The packaged runtime must not inherit another application's Node preload paths.
    command.env_remove("NODE_OPTIONS").env_remove("NODE_PATH");
    command.env("NEXT_TELEMETRY_DISABLED", "1");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: Node is a background server.
    }
}

pub fn wait_for_server(
    origin: &str,
    mut child: Option<&mut Child>,
    timeout: Duration,
) -> Result<(), String> {
    let address = origin
        .strip_prefix("http://")
        .ok_or("Local server must use HTTP")?;
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Some(process) = child.as_deref_mut() {
            if let Some(status) = process.try_wait().map_err(|error| error.to_string())? {
                return Err(format!(
                    "Local Studio server exited during startup ({status})"
                ));
            }
        }
        if let Ok(mut stream) = TcpStream::connect(address) {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(3).min(deadline.saturating_duration_since(Instant::now())).max(Duration::from_millis(1))));
            let _ = stream.set_write_timeout(Some(Duration::from_millis(300)));
            let request =
                format!("HEAD /studio HTTP/1.1\r\nHost: {address}\r\nConnection: close\r\n\r\n");
            if stream.write_all(request.as_bytes()).is_ok() {
                let mut response = [0; 128];
                if let Ok(length) = stream.read(&mut response) {
                    let status = String::from_utf8_lossy(&response[..length]);
                    if status
                        .split_whitespace()
                        .nth(1)
                        .and_then(|s| s.parse::<u16>().ok())
                        .is_some_and(|code| (200..400).contains(&code))
                    {
                        return Ok(());
                    }
                }
            }
        }
        thread::sleep(Duration::from_millis(25));
    }
    Err("Timed out waiting for the local Drone Studio page".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    #[test]
    fn server_entry_is_relative_to_its_selected_directory() {
        let command = server_command(Path::new("node"), Path::new("Drone Studio/webapp"));
        assert_eq!(command.get_args().collect::<Vec<_>>(), ["--max-old-space-size=384", "--max-semi-space-size=8", "server.js"]);
        assert_eq!(
            command.get_current_dir(),
            Some(Path::new("Drone Studio/webapp"))
        );
    }

    #[cfg(windows)]
    #[test]
    fn node_does_not_receive_verbatim_drive_paths() {
        let command = server_command(
            Path::new(r"\\?\C:\Drone Studio\node\node.exe"),
            Path::new(r"\\?\C:\Drone Studio\webapp"),
        );
        assert_eq!(command.get_program(), r"C:\Drone Studio\node\node.exe");
        assert_eq!(
            command.get_current_dir(),
            Some(Path::new(r"C:\Drone Studio\webapp"))
        );
    }

    #[test]
    fn inherited_node_preloads_are_removed() {
        let mut command = Command::new("node");
        configure_server(&mut command);
        for key in ["NODE_OPTIONS", "NODE_PATH"] {
            assert!(command
                .get_envs()
                .any(|(name, value)| name == key && value.is_none()));
        }
    }

    #[test]
    fn waits_for_http_readiness_instead_of_an_open_socket() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            for status in ["503 Service Unavailable", "200 OK"] {
                let (mut stream, _) = listener.accept().unwrap();
                let mut request = [0; 512];
                let size = stream.read(&mut request).unwrap();
                assert!(request[..size].starts_with(b"HEAD /studio HTTP"));
                stream
                    .write_all(format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\n\r\n").as_bytes())
                    .unwrap();
            }
        });
        wait_for_server(&origin, None, Duration::from_secs(3)).unwrap();
        server.join().unwrap();
    }

    #[test]
    fn reports_a_crashed_child_without_waiting_for_the_full_timeout() {
        #[cfg(windows)]
        let mut child = Command::new("cmd").args(["/C", "exit 17"]).spawn().unwrap();
        #[cfg(not(windows))]
        let mut child = Command::new("sh").args(["-c", "exit 17"]).spawn().unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let before = Instant::now();
        let result = wait_for_server(&origin, Some(&mut child), Duration::from_secs(10));
        assert!(result.unwrap_err().contains("exited during startup"));
        assert!(before.elapsed() < Duration::from_secs(3));
        let _ = child.wait();
    }
}

/// Reuse the tray process without initializing GTK or another local server.
/// The private XDG runtime directory is per login and cleaned up on logout.
#[cfg(all(target_os = "linux", not(debug_assertions)))]
pub fn activation_listener(project: Option<&Path>) -> Option<std::os::unix::net::UnixListener> {
    use std::os::unix::net::{UnixListener, UnixStream};
    let dir = std::path::PathBuf::from(std::env::var_os("XDG_RUNTIME_DIR")?);
    let socket = dir.join("org.lukhamhan.drone-studio.rust.sock");
    let lock = std::fs::File::create(dir.join("org.lukhamhan.drone-studio.rust.lock")).ok()?;
    lock.lock().ok()?;
    if let Ok(mut stream) = UnixStream::connect(&socket) {
        if let Some(path) = project.and_then(Path::to_str) {
            stream.write_all(path.as_bytes()).ok()?;
        }
        std::process::exit(0);
    }
    let _ = std::fs::remove_file(&socket);
    UnixListener::bind(socket).ok()
}
