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

Desktop starts directly in the OS account's workspace. A single legacy email workspace opens automatically. With multiple previous workspaces, use **Legacy workspace** in Studio. The original folders remain separate. School sign-in on the website and optional cloud linking are unchanged.

## Firmware Studio 1.25

Open **Tools → Remote and firmware** for the original ready-made workflow, or **Tools → Firmware Studio** for customization. Switching views keeps the current draft. Installing Studio Stable or Factory from Ready-made sends only the chosen FC image. Nano uploads continue to use the current project. Remove all propellers before connecting a board. A combined JSON profile describes the three devices. Select each device, confirm its port or serial number, then apply separately. The applied list reports results for this session. A preset changes the draft immediately. Review the differences and use Undo before saving a project if necessary.

- **FC** — Connect one supported RCSA EDU or Ghost II by USB, then select **Check FC**. **Check ADB and USB** reports the bundled tool version and Windows device errors. **Repair ADB** uses the checksum-verified installer copies. Code 28 in Device Manager requires a suitable driver. A COM port alone cannot substitute for the FC ADB interface.
- **Factory** needs a matching factory image. Studio saves it on first reading a factory image for backup or installation. For an already modified drone, import a previously saved matching factory image under Backups. A verified legacy stock.bin is also accepted. The signed **Studio Stable** payload is unchanged. **Custom** selects one of eight known images by altitude, takeoff X/Y capture and height-command X/Y capture. The on-board helper reads the other settings from `/netPrivate/studio-v1`. Temporary altitude changes expire at reboot.
- The per-serial folder under `fc-backups` holds image backups and Custom settings sidecars. Preserve the folder together. Unknown images cannot be overwritten. If verification fails, keep the FC powered and reconnect the same unit before attempting recovery. Flow indicates process presence. The separate safe-state check reads the disarm flag, attitude validity, roll, pitch and optical-flow velocities. No direct PID, motor-frequency or IMU writes are available.
- **Nano** — Changes update the project source. Compare shows changed lines and opens the file in the editor. Save the project to preserve it outside the local draft. If a hand-edited expression conflicts with a controlled literal, resolve it in the editor first. Per-port angles and pulse limits affect degree commands when per-port calibration is enabled. Grab, release and lift values generate commands when inserted into a mission. Remote button mappings use existing handlers. Bootloader speed selection stops retrying once transfer starts.
- **E01** — With the switch off and USB connected, select install or restore. The application backs up the remote before erasing changed code pages. It preserves settings page 47 and compares the result against the expected full image.
- Use **Update now** to save the local draft, download the signed update and restart. If code changes or a hardware operation starts during download, finish editing or close the connection, then choose **Install and restart**. This does not overwrite an existing project file.

### Release checks

1. Run the Desktop installed smoke test workflow with baseline `v1.24.1`. Repeat on clean Windows 10 and 11 machines. Verify offline startup, a legacy project, ADB and DLL repair, wrong/missing drivers, occupied ports, old bundled Node shutdown, unrelated Node survival and automatic restart.
2. Run `bun test --timeout 90000 ./tests/studio*.test.ts ./tools/desktop/*.test.js`. Use the provisioned AVR toolchain for emulator tests. With a private factory backup, run `DRONE_FC_STOCK=/private/stock.bin cargo test --manifest-path src-tauri/Cargo.toml -- --include-ignored`.
3. On a bench with propellers removed, verify all eight FC images, disarmed/upright gating, calibration, flip recovery and return to Stable. Check readback with both Nano bootloaders and E01 calibration preservation. Simulate corrupt images and disconnections without disconnecting live hardware during an erase. Require controlled flight tests before certifying any preset, including Competition.

### Firmware maintenance

Build the variants from the unmodified private Stable rootfs with `python tools/fc/build_custom.py STABLE OUTPUT --squashfs-tools DIRECTORY`. Package with `node tools/fc/pack-custom.cjs OUTPUT FACTORY UNSQUASHFS`. Keep all raw images private. After changing reviewed encrypted payloads, run `node tools/studio/sign-firmware.mjs` once and review the resulting manifest alongside the files. The signing tool creates a fresh P-256 key for that set and never stores the private key. The public key and signatures are pinned in the application, whose updater has its own release signature. AES-GCM protects packaged data at rest. An offline client can still expose code at runtime, and supported Nano source remains editable and exportable.

## Editor and settings

Studio uses the same Monaco code editor on desktop and the website. Monaco, its worker and Blockly media are packaged locally, so C++ syntax highlighting, command suggestions, Ctrl+D, Alt-click multi-cursor, and configurable shortcuts work offline. `drone.` and `pArduino->` suggestions are filtered by their receiver, and bare `delay` suggestions do not match unrelated identifiers such as `digitaldelay`.

Open **Settings** from the top bar to choose Dark, Light, or up to twelve custom themes; adjust editor size, wrapping, minimap, indentation, automatic update checks, and keybindings. Settings are saved on this computer. The File/Edit/View menus and update banner live in the desktop app bar.

## Toolchain and servo tuning

The desktop build provisions Arduino CLI, AVR core, IRremote, Android platform-tools, and the Studio FC resources into the installer. `tools/desktop/provision-arduino.mjs` pins Arduino CLI 1.6.0, AVR Boards 1.8.8, and IRremote 4.7.1. Rebuilding the installer is required to refresh those bundled versions.

The Servo tab supports PORT1–PORT6 and live serial tuning. The values can be inserted into mission C++ and exported with the project. Power the servo from a suitable external supply with shared ground; the USB cable is for board communication.

## Editor โปรเจกต์และ Parts

แพ็กเกจรุ่นนี้เพิ่ม clangd พร้อม headers ใน `resources/language`, รองรับ `.droneproj` แบบรวมโมเดล และมีหน้าแต่งโดรนในแอป รายละเอียดการใช้งาน การบิลด์ และ environment สำหรับซิงก์/วิเคราะห์บนเว็บอยู่ใน [WORKSPACE-UPGRADE.md](./WORKSPACE-UPGRADE.md)

## Startup diagnostics

The local Node server starts without a console window on Windows. The app waits for the local Studio server and opens its webview with a fresh launch ticket. A native error appears if setup fails. `local-server.log`, `local-server.previous.log`, `startup.json`, and `startup-error.log` are kept in the app data directory listed above. Logs contain local diagnostics; the application does not upload them automatically. The Windows release gate installs the actual NSIS package into a path containing spaces, starts it from another working directory, checks the local server, and compiles an Arduino sketch without opening a USB port.

Linux portable archives from 1.16.0 and earlier contained a Debian-marked binary. On distributions without `dpkg`, replace that old portable installation once with the 1.16.1 AppImage or its portable archive. Subsequent in-app updates use the signed AppImage payload.

## Local analysis and memory

All drone GLBs use the bundled Draco decoder at `/rescue/decoders/draco/`, including preloads and Docs demos. Runtime models and accessory geometry are retained in the installer. The offline gate decodes every compressed primitive in the five bundled drone/accessory models and checks the decoder's local HTTP paths.

Desktop starts its bundled clangd on loopback when Code is opened. It does not use the website's language gateway, OAuth, or a database. The local school-email profile works without an internet connection. The readiness banner is hidden; editor underlines, hover, completion, definitions and project-wide rename remain available.

clangd keeps the active file open, stores precompiled headers on disk and uses one worker with a low-priority background project index. Unchanged file snapshots are not resent. After 30 seconds in the background or tray, analysis stops and releases its process; returning to the window reconnects automatically. Closing the workspace also disposes its cached Monaco tab models. In a Linux measurement of the same nine-file project, clangd RSS fell from approximately 96 MiB to 51 MiB; this measures clangd, not the entire app or its WebView/GPU memory.

The local Node server uses a 384 MiB old-generation heap limit and does not retain Next's default page cache in memory. Desktop Docs render on demand without writing generated pages into the read-only installer. The servo model renders when its inputs or camera change rather than continuously when idle.

Lesson images, video posters and clips are bundled under `public/desktop-docs`; their SHA-256 hashes are pinned in `tools/desktop/docs-media.json`. CI downloads their checksum-pinned archive from the `studio-assets-v1` GitHub prerelease because the original CDN blocks hosted runners. To update those lessons, run `bun tools/desktop/provision-docs-media.mjs --refresh`, publish a new versioned media archive, and update its URL/hash in that script. Installation and playback do not contact the CDN. Links to third-party websites and downloading application updates still use the internet.

Packaging keeps Nano/ATmega328P compiler libraries, Arduino core/headers, IRremote, clangd and its builtin headers. Unused AVR multilibs and host sanitizer runtimes are excluded. On first compile, the app expands bundled indexes into writable `arduino-runtime/data` in the app data directory and links the installed packages there. Windows uses real directories with file hard links because Arduino CLI cannot reliably follow junctions; packages are copied when linking is unavailable or crosses disks. It never needs to download a library index or install another SDK to compile a bundled Nano project.

After `bun run desktop:build`, run `python3 tools/desktop/test-offline-linux.py` on Linux. The test creates isolated network/mount namespaces, enables loopback only and makes the app/resources read-only. It checks local sign-in, Studio, Simulator, Docs, Blockly media, Nano compilation, compiler errors, clangd, and project persistence. No serial port is opened. The release workflow runs this gate again against the extracted final AppImage, in addition to installing and starting the real Windows package. Turbopack module alias links are materialized before bundling because Tauri resource collection omits symbolic links.

## Arduino sketch export

The Arduino project (.ino) menu downloads a ZIP containing the complete sketch folder, not an isolated .ino. The primary file matches its folder name (for example `My_Drone/My_Drone.ino`), starts with `#include "DroneEasy.hpp"`, and is accompanied by the board .cpp/.hpp files, Servo.ino, backward-compatible entry points and current configuration values. ZIP/TAR.gz/TAR.xz use the same project layout. Extract the whole folder and open its primary .ino in Arduino IDE; select Arduino Nano / ATmega328P (Old Bootloader). Wire is supplied by Arduino AVR Boards.

Studio uses Arduino CLI's native .ino preprocessing and prototype generation. It does not inject a virtual #line before user code. Existing headerless snippets are still supported, with diagnostic line numbers mapped back to their original text. Release checks compile the actual starter and the downloaded complete Arduino project using plain Arduino CLI and an empty user library directory.

Live servo targets are throttled at approximately 100 ms while dragging. Only one command awaits a reply at a time; intermediate positions are replaced by the latest target rather than queued. Leaving the Servo tab, disconnecting, or a failed command stops the stream. A Nano acknowledgement confirms receipt of the requested pulse; the displayed angle is calculated from the configured pulse range, not measured by a position sensor. Without a live connection the slider is explicitly labelled as a 3D preview.

Studio checks `!PING2` / `!READY2` before live tuning. Legacy code can answer `!READY` and `!OK` without calling the PWM service; it must pass through the existing automatic compile/upload flow. Known old saved board files regain the missing polling hooks when loaded or imported, with a local source backup. The same repair is used for compilation and Arduino project exports, preserving mission code and other custom changes.

## C++ preview on the Nano emulator

In Studio Desktop, open the 3D simulator from the Code tab. Sketches outside the basic parser are compiled automatically after editing pauses. The desktop server uses the bundled avr-g++ toolchain (GNU C++11, ATmega328P) and executes the result in AVR8js. The preview uses a simulated DroneEasy interface. It never flashes the board.

The emulator runs setup and one pass of loop to discover key handlers. Each single or double tap starts from the same initialized memory snapshot. After a handler returns, the emulator ends that key’s trace. Virtual delays run without waiting for wall time. The field plays the recorded commands after emulation.

The preview models height from commanded targets. It cannot feed live physics, USB events, cancellation, or arbitrary sensor readings back into a running sketch. It does not load custom firmware, peripheral drivers, or third-party Arduino libraries. Only commands supported by the field renderer have a visible effect. Each execution phase has a 24 million instruction budget, with a 150 second virtual timeline and a 3,000 step trace limit. Errors for one key are reported separately when other keys complete.

Run `bun test tests/studio-preview.test.ts` with the desktop Arduino resources provisioned to exercise compilation and emulation.
