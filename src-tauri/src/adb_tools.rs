use std::path::{Path, PathBuf};

#[cfg(windows)]
const FILES: [(&str, &str); 3] = [
    (
        "adb.exe",
        "bae5ce98846b19caa74a34900850caa8b21d01976932b2ad83baeb5de5651aee",
    ),
    (
        "AdbWinApi.dll",
        "ed20abfb8b423029a2278d3947c1a1235774afd1b0e0e08405591e6f1d237a49",
    ),
    (
        "AdbWinUsbApi.dll",
        "ac658211ac7991ce581f4f2efff86358abdca8eb1bc0f38d7686cbf4215f7c1f",
    ),
];

#[cfg(windows)]
pub fn executable(assets: &Path, data: &Path, repair: bool) -> Result<PathBuf, String> {
    use crate::fc_profile::digest;
    use std::fs;
    // Running the server in the user's private versioned directory keeps NSIS files unlocked.
    let dir = data.join("platform-tools-37.0.3");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for (name, hash) in FILES {
        let dest = dir.join(name);
        if fs::read(&dest).is_ok_and(|b| digest(&b) == hash) {
            continue;
        }
        let mut source = assets.join(name);
        if repair || !fs::read(&source).is_ok_and(|b| digest(&b) == hash) {
            source = assets.join(format!("{name}.repair"));
        }
        let bytes = fs::read(source).map_err(|_| format!("ไม่พบ {name} ในชุดซ่อม ADB"))?;
        if digest(&bytes) != hash {
            return Err(format!("ไฟล์ {name} เสียหาย ตรวจสอบตัวติดตั้ง"));
        }
        let tmp = dir.join(format!("{name}.tmp"));
        fs::write(&tmp, bytes)
            .and_then(|_| fs::rename(&tmp, &dest))
            .map_err(|e| format!("ซ่อม {name} ไม่สำเร็จ · {e}"))?;
    }
    Ok(dir.join("adb.exe"))
}

#[cfg(not(windows))]
pub fn executable(assets: &Path, _data: &Path, _repair: bool) -> Result<PathBuf, String> {
    let path = assets.join("adb");
    if cfg!(debug_assertions) && !path.exists() {
        return Ok("adb".into());
    }
    if !path.is_file() {
        return Err("ไม่พบ ADB ในชุดเครื่องมือ FC".into());
    }
    Ok(path)
}

#[cfg(windows)]
pub async fn usb_status() -> String {
    use std::{process::Stdio, time::Duration};
    use tokio::{process::Command, time::timeout};
    // List ports and problem codes without opening the port or changing a driver.
    let script = r#"[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
        $ErrorActionPreference = 'Stop'
        Get-CimInstance Win32_PnPEntity -Filter "Present = TRUE" |
          Where-Object { $_.PNPClass -eq 'Ports' -or $_.Name -match 'ADB|Android' -or
            ($_.PNPDeviceID -like 'USB\*' -and $_.ConfigManagerErrorCode -ne 0) } |
          Select-Object -First 12 | ForEach-Object {
            if ($_.ConfigManagerErrorCode -eq 0) { $_.Name + ' OK' }
            else { $_.Name + ' (Device Manager Code ' + $_.ConfigManagerErrorCode + ')' }
          }"#;
    let path = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_default())
        .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    let result = timeout(
        Duration::from_secs(12),
        Command::new(path)
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .stdin(Stdio::null())
            .creation_flags(0x0800_0000)
            .kill_on_drop(true)
            .output(),
    )
    .await;
    let Ok(Ok(response)) = result else {
        return "ตรวจ USB ไม่สำเร็จ เปิด Device Manager เพื่อตรวจพอร์ต".into();
    };
    let text = String::from_utf8_lossy(&response.stdout);
    if !response.status.success() {
        "ตรวจไดรเวอร์ไม่ได้ เปิด Device Manager เพื่อตรวจพอร์ต".into()
    } else if text.trim().is_empty() {
        "ไม่พบ ADB หรือ COM ตรวจสาย USB ข้อมูลและไดรเวอร์ใน Device Manager".into()
    } else {
        text.trim().replace("\r\n", " · ")
    }
}
