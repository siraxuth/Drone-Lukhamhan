# Drone Studio Desktop

The desktop installers package Studio, Simulator, Docs, the encrypted firmware bundle, Arduino CLI 1.6.0, Arduino AVR Boards 1.8.8, and IRremote 4.7.1. The installer provisions the toolchain for its target OS during the build. Once installed, Studio can compile, tune a connected servo, and upload while the computer is offline.

## Build an installer

Build on each target operating system with Bun installed. The first desktop build downloads the official Arduino CLI release and its SHA-256 checksum, installs the pinned AVR core and IRremote library into the package resources, then builds the app.

```sh
bun install
bun run desktop:linux    # AppImage and app-installable tar.xz for Linux x64
bun run desktop:linux:packages  # optional deb and rpm packages
bun run desktop:windows  # Windows x64 NSIS installer (.exe)
bun run desktop:macos    # macOS installer (.dmg) and update archive (.zip)
```

The first build needs internet access to obtain the signed Arduino CLI release, AVR core, and IRremote. The packaged application does not download libraries or require Arduino IDE, Arduino CLI, a database, Google OAuth, or an application `.env` at first launch. Build on the target OS. The release workflow produces Windows x64, macOS Intel, and macOS Apple Silicon packages on native runners. Windows users run the `.exe` installer; Mac users open the `.dmg` and drag Drone Studio to Applications. Unsigned macOS builds may require Control-click → Open on first launch.

The Linux build also creates `release/drone-studio.tar.xz`. It contains the executable AppImage, desktop launcher, and icon, so the local `app` installer can install it with `app install release/drone-studio.tar.xz`. Studio's **Linux · install with app install** download serves this installer; the TAR.XZ project export is only mission source and downloads as `drone-studio-project.tar.xz`. When deploying the website, set `DRONE_STUDIO_INSTALLER_URL` to the hosted `drone-studio.tar.xz` URL because the release artifact is not committed to the repository. The download endpoint supports range requests for resumable large downloads.

## Rust desktop build

The Tauri desktop shell is written in Rust and bundles the local Studio web app plus its Node runtime. Native USB serial, tray/menu, project file access, updater verification, and FC/ADB operations run through Rust commands. The Studio UI itself is still the existing Next.js app; it has not been rewritten as a Rust UI.

```sh
bun run desktop:rust:dev
bun run desktop:rust:build
```

The Tauri build packages the offline Arduino toolchain, Google Android platform-tools (`adb`), and the Studio FC resources for the build OS. It produces native installers and signed updater archives. The GitHub release workflow builds Linux x64, Windows x64, macOS Intel, and Apple Silicon on native runners. Tauri auto-update uses the `TAURI_SIGNING_PRIVATE_KEY` GitHub Actions secret; keep the private signing key outside the repository and do not rotate it after users receive signed builds. Its matching public key is stored in `src-tauri/tauri.conf.json`.

The Tauri installer has its own app identifier and update channel, separate from the existing Electron installer. Existing Electron installations do not convert themselves to Tauri through the updater; users must install the Tauri package once.

Packaged desktop builds check GitHub Releases at startup and every six hours while the app is open. The system tray and Studio show when a version is ready to download or install. The release workflow attaches updater metadata before publishing. For the Electron package, updating an AppImage requires write access to its location; use the package manager to update `.deb` or `.rpm` installations.

## Desktop navigation and tray

Simulator in the app has a nav bar with Studio and Docs. The tray and the native app menu can also open any of these pages. Closing the window hides it when the tray is available. Use **Quit Drone Studio** in the menu to exit.

Open or save a `.droneproj` from Studio’s **File** menu. The tray remembers the last ten project paths on that computer and can reopen them from **Recent projects**. A project file can also be opened from Studio on the website.

Native update notifications depend on system settings. macOS requires a signed application for notifications, and the Linux desktop must support a tray to show its icon. The app menu displays update status and recent projects in either case.

## First launch and offline sign-in

Studio opens a local sign-in form. Enter a school-domain email address to create a local profile on that computer. The profile and its signed session stay in the app's user-data directory; sign-in does not call Google or a database. Programs, configs, and servo calibration are stored in that profile. The local sign-in checks the configured school domain and is intended for a trusted, single-user desktop installation.

The app runs the bundled Arduino CLI and preinstalled AVR core directly from its installer, keeping only the writable download cache in the operating system's user-data directory. This avoids a large first-launch toolchain copy. It then starts its local web server on an available loopback port. No separate server, environment file, or library installation is needed.

User data directories:

- Linux: `~/.config/Lukhamhan Drone Studio/`
- Windows: `%APPDATA%/Lukhamhan Drone Studio/`
- macOS: `~/Library/Application Support/Lukhamhan Drone Studio/`

## Servo tuning and upload

The servo tab shows the supplied SG90/A1/A2/A3 STL models and can send live pulse-width commands to any of PORT1–PORT6 through the selected USB serial port. Press “Connect board”; if the selected Nano does not have the live-tuning service, Studio compiles and uploads the current Studio firmware, then reconnects automatically. The slider sends live commands without a mission key. Disconnect the tuner before uploading another sketch because both operations use the same serial port. Servo power must come from a suitable external supply with a shared ground; the board USB port is used for communication.

The same slider values can be inserted into the mission C++ and exported with the Arduino sketch. The editable Firmware C++ tab is available beside mission C++ and Blocks after school-email local sign-in. Changes are stored per local Studio profile and included in compile/upload; use “Restore this file” to return a file to the packaged source.

## Building offline installers without another developer setup

The toolchain provisioning script is repeatable and skips downloads when the matching versions already exist in `.desktop-resources/arduino/`. Its package versions are pinned in `tools/desktop/provision-arduino.mjs`. To refresh a toolchain, remove `.desktop-resources/arduino/toolchain.json` and rebuild the installer.
