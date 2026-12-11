# Drone Studio Desktop

The desktop application uses Tauri/Rust. It packages Studio, Simulator, Docs, the Arduino CLI and pinned board libraries, plus the Studio Flight Controller tools. After installation, editing, compiling, servo tuning, and upload work offline. Internet is only needed for a new build or update check.

## Build

Build on the target operating system with Bun, Rust, and the platform's Tauri prerequisites installed:

```sh
bun install
bun run desktop:dev
bun run desktop:rust:build
```

The release workflow creates Linux x64 `.deb`/`.rpm` and portable `.tar.gz`, Windows x64 NSIS, and macOS Intel/Apple Silicon `.tar.gz` app bundles on native runners. Linux .deb/.rpm/AppImage, Windows NSIS and macOS updater packages are signed with the `TAURI_SIGNING_PRIVATE_KEY` GitHub Actions secret. The update manifest selects the matching installer type; each URL is pinned to its release version. The portable Linux archive now launches an AppImage so its updater replaces that file rather than invoking a Debian installer. The Linux archive still needs GTK 3, WebKitGTK 4.1, GLib, and libudev from the host system. On macOS, extract the archive and move the `.app` bundle into Applications. Keep the private key outside the repository and do not rotate it for existing installs; the matching public key is stored in `src-tauri/tauri.conf.json`.

Electron has been removed. Anyone still using an Electron build must install a Tauri installer once; the old updater cannot migrate the app in place. Existing `.droneproj` files can be opened in the new app. Drafts stored inside an old Electron install do not transfer automatically.

## App data and draft recovery

The app stores Studio profiles, code drafts, blocks, servo values, theme choices, keybindings, and recent project paths in Tauri's application data directory. Draft recovery is separate from a `.droneproj` file: it restores your latest work after relaunch but only changes the project file when you explicitly save it.

- Linux: `~/.local/share/org.lukhamhan.drone-studio.rust/`
- Windows: `%APPDATA%/org.lukhamhan.drone-studio.rust/`
- macOS: `~/Library/Application Support/org.lukhamhan.drone-studio.rust/`

The native tray can reopen Studio, Simulator, Docs, or one of the ten most recently opened project files. Closing the window hides it in the tray; choose **Quit Drone Studio** to exit.

## Editor and settings

Only the desktop Studio code tab uses Monaco Editor; the website editor remains unchanged. Monaco is packaged with the app, so C++ syntax highlighting, local command suggestions, Ctrl+D, Alt-click multi-cursor, and configurable shortcuts work offline. `drone.` and `pArduino->` suggestions are filtered by their receiver, and bare `delay` suggestions do not match unrelated identifiers such as `digitaldelay`.

Open **Settings** from the top bar to choose Dark, Light, or up to twelve custom themes; adjust editor size, wrapping, minimap, indentation, automatic update checks, and keybindings. Settings are saved on this computer. The File/Edit/View menus and update banner live in the desktop app bar.

## Toolchain and servo tuning

The desktop build provisions Arduino CLI, AVR core, IRremote, Android platform-tools, and the Studio FC resources into the installer. `tools/desktop/provision-arduino.mjs` pins Arduino CLI 1.6.0, AVR Boards 1.8.8, and IRremote 4.7.1. Rebuilding the installer is required to refresh those bundled versions.

The Servo tab supports PORT1–PORT6 and live serial tuning. The values can be inserted into mission C++ and exported with the project. Power the servo from a suitable external supply with shared ground; the USB cable is for board communication.

## Editor โปรเจกต์และ Parts

แพ็กเกจรุ่นนี้เพิ่ม clangd พร้อม headers ใน `resources/language`, รองรับ `.droneproj` แบบรวมโมเดล และมีหน้าแต่งโดรนในแอป รายละเอียดการใช้งาน การบิลด์ และ environment สำหรับซิงก์/วิเคราะห์บนเว็บอยู่ใน [WORKSPACE-UPGRADE.md](./WORKSPACE-UPGRADE.md)

## Startup diagnostics

The local Node server starts without a console window on Windows. The app waits for the local login page before opening its webview, and displays a native error message when setup fails. `local-server.log`, `local-server.previous.log`, `startup.json`, and `startup-error.log` are kept in the app data directory listed above. Logs contain local diagnostics; the application does not upload them automatically. The Windows release gate installs the actual NSIS package into a path containing spaces, starts it from another working directory, checks the local server, and compiles an Arduino sketch without opening a USB port.

Linux portable archives from 1.16.0 and earlier contained a Debian-marked binary. On distributions without `dpkg`, replace that old portable installation once with the 1.16.1 AppImage or its portable archive. Subsequent in-app updates use the signed AppImage payload.
