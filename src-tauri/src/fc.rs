use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::Arc,
    time::Duration,
};
use tauri::{AppHandle, Emitter};
use tokio::{process::Command, sync::Mutex, time::timeout};
use uuid::Uuid;

const PILOT_MD5_STOCK: &str = "0939df3168f03e440859714e3f9b3527";
const PILOT_MD5_LOW_ALT: &str = "f346c7878b11d1c4717f1441d27b1f40";
const PILOT_MD5_POSHOLD: &str = "42f574574826f2c124bf767ad163216f";
const STOCK_HASH: &str = "2db814386222c82a5ff9dcc07d560f26769098e2f2abc277de6ba6fdcb34ee5e";
const STUDIO_HASH_PREFIXES: [&str; 3] =
    ["91bd6ba4207339db", "1aca4e43a8959282", "c5612617e4943951"];
// Exact images backed up from FC 20080411 and rebuilt with native XY rebase hooks.
const STUDIO_IMAGE_HASHES: [&str; 2] = [
    "213d71e2088b18d496335398522e13a5947b80a2a618b44528dde2a4fe8ee69f",
    "92220819146463db80e8b3e01162e50aafd5b3b72bd1184f79885bda25c745e5",
];
const STAGE: &str = "/tmp/studio-fc";

#[derive(Clone)]
pub struct FcManager {
    assets: PathBuf,
    backups: PathBuf,
    busy: Arc<Mutex<()>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FcStatus {
    pub serial: String,
    pub state: Option<String>,
}

#[derive(Serialize)]
pub struct FcFlashResult {
    pub state: String,
    pub changed: bool,
    pub backup: Option<String>,
}

#[derive(Serialize)]
pub struct FcLowAltResult {
    pub state: String,
    pub persistent: bool,
}

impl FcManager {
    pub fn new(assets: PathBuf, backups: PathBuf) -> Self {
        Self {
            assets,
            backups,
            busy: Arc::new(Mutex::new(())),
        }
    }

    pub async fn status(&self) -> Result<FcStatus, String> {
        let _guard = self
            .busy
            .clone()
            .try_lock_owned()
            .map_err(|_| "กำลังทำงานกับ Flight Controller อยู่")?;
        let (serial, image, _) = self.inspect().await?;
        Ok(FcStatus {
            serial,
            state: identify(&image).map(str::to_owned),
        })
    }

    pub async fn flash(&self, app: AppHandle, action: &str) -> Result<FcFlashResult, String> {
        let _guard = self
            .busy
            .clone()
            .try_lock_owned()
            .map_err(|_| "กำลังทำงานกับ Flight Controller อยู่")?;
        let target = match action {
            "install" => "studio",
            "restore" => "stock",
            _ => return Err("คำสั่งไม่ถูกต้อง".into()),
        };
        progress(&app, 5, "ตรวจรุ่นและอ่านเฟิร์มแวร์เดิม");
        let (serial, current, _) = self.inspect().await?;
        let current_state = identify(&current).ok_or("เฟิร์มแวร์บนลำนี้ไม่ตรงกับรุ่นที่รู้จัก · ไม่เขียนทับ")?;
        if current_state == target && target == "stock" {
            return Ok(FcFlashResult {
                state: target.to_owned(),
                changed: false,
                backup: None,
            });
        }

        tokio::fs::create_dir_all(&self.backups)
            .await
            .map_err(|error| error.to_string())?;
        let backup = self
            .backups
            .join(format!("fc-{serial}-{}.bin", chrono_free_stamp()));
        let next = self.prepare(target, &current).await?;
        if current_state == target && current == next {
            return Ok(FcFlashResult {
                state: target.to_owned(),
                changed: false,
                backup: None,
            });
        }
        tokio::fs::write(&backup, &current)
            .await
            .map_err(|error| error.to_string())?;
        let staged = std::env::temp_dir().join(format!("studio-fc-{}-next.bin", Uuid::new_v4()));
        tokio::fs::write(&staged, &next)
            .await
            .map_err(|error| error.to_string())?;

        progress(&app, 25, "ส่งไฟล์เข้าแรมของ FC");
        self.adb(
            &[
                "-s",
                &serial,
                "shell",
                &format!("rm -rf {STAGE}; mkdir -p {STAGE}"),
            ],
            30,
        )
        .await?;
        let flasher = self.assets.join("fcflash");
        self.adb(
            &[
                "-s",
                &serial,
                "push",
                &path_text(&flasher)?,
                &format!("{STAGE}/fcflash"),
            ],
            30,
        )
        .await?;
        let push_result = self
            .adb(
                &[
                    "-s",
                    &serial,
                    "push",
                    &path_text(&staged)?,
                    &format!("{STAGE}/next"),
                ],
                120,
            )
            .await;
        let _ = tokio::fs::remove_file(&staged).await;
        push_result?;
        let check = self
            .adb(
                &[
                    "-s",
                    &serial,
                    "shell",
                    &format!("cd {STAGE} && chmod 700 fcflash && ./fcflash next"),
                ],
                120,
            )
            .await?;
        if !check.contains("CHECK-OK") {
            return Err(format!("ตรวจก่อนเขียนไม่ผ่าน: {}", clip(&check, 100)));
        }

        progress(&app, 45, "กำลังเขียน · ห้ามถอดสายหรือปิดโดรน");
        let write =
            format!("cd {STAGE} && killall -q rcsa-autobuzzer pilot flow; ./fcflash next write");
        let output = self
            .adb(&["-s", &serial, "shell", &write], 300)
            .await
            .unwrap_or_else(|error| error);
        if output.contains("FAIL") {
            return Err(format!(
                "เขียนไม่สำเร็จ อย่าปิดโดรน · {}",
                output
                    .lines()
                    .find(|line| line.contains("FAIL"))
                    .unwrap_or("FAIL")
            ));
        }

        progress(&app, 70, "รอโดรนบูตใหม่และตรวจซ้ำ");
        let mut last_error = "ยังตรวจเฟิร์มแวร์หลังบูตไม่ได้".to_owned();
        for _ in 0..20 {
            tokio::time::sleep(Duration::from_secs(3)).await;
            match self.inspect().await {
                Ok((_, data, _)) if identify(&data) == Some(target) => {
                    progress(&app, 100, "เสร็จแล้ว");
                    return Ok(FcFlashResult {
                        state: target.to_owned(),
                        changed: true,
                        backup: Some(backup.to_string_lossy().to_string()),
                    });
                }
                Ok(_) => last_error = "อ่านกลับแล้วเฟิร์มแวร์ไม่ตรง · อย่าปิดโดรน".to_owned(),
                Err(error) => last_error = error,
            }
        }
        Err(last_error)
    }

    pub async fn low_alt(&self, action: &str) -> Result<FcLowAltResult, String> {
        let _guard = self
            .busy
            .clone()
            .try_lock_owned()
            .map_err(|_| "กำลังทำงานกับ Flight Controller อยู่")?;
        if !["check", "patch", "restore"].contains(&action) {
            return Err("คำสั่งไม่ถูกต้อง".into());
        }
        let (serial, persistent) = self.connect().await?;
        let patcher = self.assets.join("lowalt");
        self.adb(
            &[
                "-s",
                &serial,
                "push",
                &path_text(&patcher)?,
                "/tmp/studio-lowalt",
            ],
            30,
        )
        .await?;
        let run = |arg: &str| {
            format!(
                "chmod 700 /tmp/studio-lowalt; /tmp/studio-lowalt $(pidof pilot) {arg} </dev/null"
            )
        };
        if action != "check" {
            let output = self
                .adb(
                    &[
                        "-s",
                        &serial,
                        "shell",
                        &run(if action == "restore" { "restore" } else { "" }),
                    ],
                    30,
                )
                .await?;
            if output.contains("FAILED")
                || output.contains("REFUSED")
                || output.matches("OK ").count() != 2
            {
                return Err(format!("แพตช์ไม่สำเร็จ: {}", clip(&output, 120)));
            }
        }
        let output = self
            .adb(&["-s", &serial, "shell", &run("check")], 30)
            .await?;
        let state = output
            .lines()
            .find_map(|line| line.strip_prefix("STATE "))
            .ok_or("อ่านสถานะจาก FC ไม่ได้")?;
        if !["low", "stock", "partial"].contains(&state) {
            return Err("สถานะ FC ไม่ถูกต้อง".into());
        }
        Ok(FcLowAltResult {
            state: state.to_owned(),
            persistent,
        })
    }

    async fn connect(&self) -> Result<(String, bool), String> {
        let devices = self.adb(&["devices"], 30).await?;
        let connected: Vec<String> = devices
            .lines()
            .skip(1)
            .filter_map(|line| {
                let mut parts = line.split_whitespace();
                let serial = parts.next()?;
                (parts.next()? == "device").then(|| serial.to_owned())
            })
            .collect();
        if connected.len() != 1 {
            return Err(if connected.is_empty() {
                "ไม่พบ Flight Controller · เสียบสาย USB ของ FC และเปิดแบตโดรน"
            } else {
                "พบอุปกรณ์ ADB หลายตัว · เหลือไว้เฉพาะโดรนลำเดียว"
            }
            .into());
        }
        let serial = connected.into_iter().next().unwrap();
        let md5 = self
            .adb(&["-s", &serial, "shell", "md5sum /img_app/pilot/pilot"], 30)
            .await?;
        let pilot_md5 = md5.split_whitespace().next().unwrap_or_default();
        let persistent = matches!(pilot_md5, PILOT_MD5_LOW_ALT | PILOT_MD5_POSHOLD);
        if pilot_md5 != PILOT_MD5_STOCK && !persistent {
            return Err("โปรแกรมบินบนลำนี้เป็นคนละรุ่น · ไม่เขียนเฟิร์มแวร์".into());
        }
        Ok((serial, persistent))
    }

    async fn inspect(&self) -> Result<(String, Vec<u8>, Option<String>), String> {
        let (serial, _) = self.connect().await?;
        let cmdline = self
            .adb(&["-s", &serial, "shell", "cat /proc/cmdline"], 30)
            .await?;
        if !cmdline.contains("root=/dev/mtdblock2") {
            return Err("ลำนี้บูตจากพาร์ทิชันอื่น · ไม่เขียนเฟิร์มแวร์".into());
        }
        let temp_dir = std::env::temp_dir().join(format!("studio-fc-{}", Uuid::new_v4()));
        tokio::fs::create_dir_all(&temp_dir)
            .await
            .map_err(|error| error.to_string())?;
        let file = temp_dir.join("mtd2.bin");
        let pull = self
            .adb(
                &["-s", &serial, "pull", "/dev/mtd2ro", &path_text(&file)?],
                120,
            )
            .await;
        let data = if pull.is_ok() {
            tokio::fs::read(&file)
                .await
                .map_err(|error| error.to_string())
        } else {
            Err(pull.unwrap_err())
        };
        let _ = tokio::fs::remove_dir_all(&temp_dir).await;
        Ok((serial, data?, None))
    }

    async fn prepare(&self, target: &str, current: &[u8]) -> Result<Vec<u8>, String> {
        let stock_path = self.backups.join("stock.bin");
        if identify(current) == Some("stock") {
            tokio::fs::create_dir_all(&self.backups)
                .await
                .map_err(|error| error.to_string())?;
            tokio::fs::write(&stock_path, current)
                .await
                .map_err(|error| error.to_string())?;
        }
        let stock = tokio::fs::read(&stock_path)
            .await
            .map_err(|_| "ไม่มีสำเนาเฟิร์มแวร์โรงงานในเครื่องนี้ · ต่อโดรนที่ยังเป็นค่าโรงงานก่อน".to_owned())?;
        if identify(&stock) != Some("stock") {
            return Err("สำเนาเฟิร์มแวร์โรงงานเสียหาย".into());
        }
        let image = if target == "stock" {
            stock
        } else {
            let sealed = tokio::fs::read(self.assets.join("studio.enc"))
                .await
                .map_err(|_| "ไฟล์เฟิร์มแวร์ในแอปเสียหาย".to_owned())?;
            open_image(&sealed, &stock).ok_or("ไฟล์เฟิร์มแวร์ในแอปเสียหาย")?
        };
        if identify(&image) != Some(target) {
            return Err("ไฟล์เฟิร์มแวร์ในแอปเสียหาย".into());
        }
        Ok(image)
    }

    async fn adb(&self, args: &[&str], seconds: u64) -> Result<String, String> {
        let bundled = self
            .assets
            .join(if cfg!(windows) { "adb.exe" } else { "adb" });
        let executable = std::env::var_os("ADB")
            .or_else(|| bundled.is_file().then(|| bundled.as_os_str().to_owned()))
            .unwrap_or_else(|| "adb".into());
        let mut command = Command::new(executable);
        command.args(args).stdin(Stdio::null()).kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let output = timeout(Duration::from_secs(seconds), command.output())
            .await
            .map_err(|_| format!("adb {} หมดเวลา", args.first().copied().unwrap_or("command")))?
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::NotFound {
                    "ไม่พบ adb ที่มากับแอป · ติดตั้ง Drone Studio ใหม่".to_owned()
                } else {
                    error.to_string()
                }
            })?;
        let stdout = String::from_utf8_lossy(&output.stdout).to_string();
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!(
                "adb {} ไม่สำเร็จ: {}",
                args.first().copied().unwrap_or("command"),
                clip(stderr.trim(), 200)
            ));
        }
        Ok(stdout)
    }
}

fn progress(app: &AppHandle, percent: u8, step: &str) {
    let _ = app.emit(
        "studio:fc:progress",
        serde_json::json!({ "percent": percent, "step": step }),
    );
}

fn identify(image: &[u8]) -> Option<&'static str> {
    let digest = format!("{:x}", Sha256::digest(image));
    if digest == STOCK_HASH {
        Some("stock")
    } else if STUDIO_HASH_PREFIXES
        .iter()
        .any(|prefix| digest.starts_with(prefix))
        || STUDIO_IMAGE_HASHES.contains(&digest.as_str())
    {
        Some("studio")
    } else {
        None
    }
}

fn open_image(sealed: &[u8], stock: &[u8]) -> Option<Vec<u8>> {
    if sealed.len() < 28 {
        return None;
    }
    let mut hasher = Sha256::new();
    hasher.update(b"lukhamhan-fc-image-v1");
    hasher.update(stock);
    let key = hasher.finalize();
    let cipher = Aes256Gcm::new_from_slice(&key).ok()?;
    cipher
        .decrypt(Nonce::from_slice(&sealed[..12]), &sealed[12..])
        .ok()
}

fn path_text(path: &Path) -> Result<&str, String> {
    path.to_str().ok_or_else(|| "พาธไฟล์นี้ใช้กับ ADB ไม่ได้".into())
}

fn clip(text: &str, max: usize) -> &str {
    text.get(..text.floor_char_boundary(max)).unwrap_or(text)
}

fn chrono_free_stamp() -> String {
    Uuid::new_v4().simple().to_string()
}
