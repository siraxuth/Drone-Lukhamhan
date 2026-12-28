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
use crate::{
    fc_hashes::{CUSTOM, PILOTS},
    fc_profile::*,
};
const KNOWN: [&str; 4] = [
    "1aca4e43a89592825077af9ff30bcc851a52a90538cc26552c7ebba0da63a0a3",
    "c5612617e4943951f68b2486f0b78b2a626e3e7ba8d9135670c208be9ce8f49b",
    "213d71e2088b18d496335398522e13a5947b80a2a618b44528dde2a4fe8ee69f",
    STABLE,
];
struct Temporary(PathBuf);
impl Temporary {
    fn new() -> Self {
        Self(std::env::temp_dir().join(format!("studio-{}.bin", Uuid::new_v4())))
    }
}
impl Drop for Temporary {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}
fn io(e: std::io::Error) -> String {
    e.to_string()
}
fn valid_backup(id: &str) -> bool {
    id.ends_with(".bin")
        && id.len() < 96
        && id.starts_with(|v: char| v.is_ascii_digit())
        && id[..id.len() - 4]
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
}
fn verify_file(path: &Path, hash: &str) -> Result<(), String> {
    if digest(&std::fs::read(path).map_err(io)?) != hash {
        return Err("เครื่องมือ FC เสียหาย".into());
    }
    Ok(())
}
const STAGE: &str = "/tmp/studio-fc";

#[derive(Clone)]
pub struct FcManager {
    assets: PathBuf,
    backups: PathBuf,
    busy: Arc<Mutex<()>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FcStatus {
    pub serial: String,
    pub state: Option<String>,
    pub hash: String,
    pub profile: Option<FcProfile>,
    pub diagnostics: FcDiagnostics,
    pub capabilities: FcCapabilities,
    pub backups: Vec<String>,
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
    pub fn reserve(&self) -> Result<tokio::sync::OwnedMutexGuard<()>, String> {
        self.busy
            .clone()
            .try_lock_owned()
            .map_err(|_| "กำลังทำงานกับ Flight Controller".into())
    }

    pub fn new(assets: PathBuf, backups: PathBuf) -> Self {
        Self {
            assets,
            backups,
            busy: Arc::new(Mutex::new(())),
        }
    }

    fn folder(&self, serial: &str) -> PathBuf {
        self.backups.join(digest(serial.as_bytes()))
    }

    pub async fn tools(&self, repair: bool) -> Result<String, String> {
        let _guard = self.reserve()?;
        crate::adb_tools::executable(&self.assets, &self.backups, repair)?;
        let version = self.adb(&["version"], 10).await?;
        let summary = version.lines().take(2).collect::<Vec<_>>().join(" · ");
        #[cfg(windows)]
        let summary = format!("{summary} · {}", crate::adb_tools::usb_status().await);
        Ok(summary)
    }

    async fn shell(&self, serial: &str, command: &str) -> Result<String, String> {
        self.adb(&["-s", serial, "shell", command], 15).await
    }

    async fn check_safe(&self, serial: &str) -> Result<bool, String> {
        let path = self.assets.join("fc-check");
        verify_file(&path, crate::fc_hashes::CHECK)?;
        self.adb(
            &["-s", serial, "push", path_text(&path)?, "/tmp/studio-check"],
            20,
        )
        .await?;
        let result=self.shell(serial,"chmod 700 /tmp/studio-check && /tmp/studio-check $(pidof pilot) check; echo status=$?").await?;
        Ok(result.contains("FC is disarmed/upright/stable") && result.contains("status=0"))
    }

    async fn read_profile(&self, serial: &str, image: &[u8]) -> Result<Option<FcProfile>, String> {
        let hash = digest(image);
        let Some(i) = CUSTOM.iter().position(|v| *v == hash) else {
            return Ok(None);
        };
        let line = self.shell(serial, "cat /netPrivate/studio-v1").await?;
        FcProfile::from_settings(i, &line)
            .map(Some)
            .ok_or("อ่านค่าที่บันทึกบน FC ไม่ได้".into())
    }

    pub async fn status(&self) -> Result<FcStatus, String> {
        let _guard = self.reserve()?;
        let (serial, image, _) = self.inspect().await?;
        let hash = digest(&image);
        let state = identify(&image).map(str::to_owned);
        let proc=self.shell(&serial,"if pidof pilot >/dev/null; then echo PILOT; fi; if pidof flow >/dev/null; then echo FLOW; fi; echo END; tail -n 20 /tmp/rcsa-posreset.log 2>/dev/null || true").await?;
        let (running, events) = proc.split_once("END").unwrap_or((&proc, ""));
        let safe = state.is_some() && self.check_safe(&serial).await?;
        let diagnostics = FcDiagnostics {
            pilot: running.contains("PILOT"),
            flow: running.contains("FLOW"),
            safe,
            events: clip(events.trim(), 3000).into(),
        };
        let dir = self.folder(&serial);
        let mut backups = vec![];
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if valid_backup(&name) {
                    backups.push(name)
                }
            }
        }
        backups.sort_by(|a, b| b.cmp(a));
        let factory_backup = hash == STOCK_HASH || self.stock(&serial).is_ok();
        let capabilities = FcCapabilities {
            custom: state.is_some() && factory_backup && self.assets.join("custom.enc").is_file(),
            factory_backup,
            stable: hash == STABLE,
        };
        let profile = self.read_profile(&serial, &image).await.ok().flatten();
        Ok(FcStatus {
            serial,
            state,
            hash,
            profile,
            diagnostics,
            capabilities,
            backups,
        })
    }

    pub async fn log(&self, expected: &str) -> Result<Vec<u8>, String> {
        let _guard = self.reserve()?;
        let (serial, _) = self.connect().await?;
        if serial != expected {
            return Err("อุปกรณ์เปลี่ยน กรุณาตรวจใหม่".into());
        }
        let tmp = Temporary::new();
        self.adb(
            &["-s", &serial, "pull", "/mnt/log.bin", path_text(&tmp.0)?],
            90,
        )
        .await?;
        if std::fs::metadata(&tmp.0).map_err(io)?.len() > 16 * 1024 * 1024 {
            return Err("ไฟล์ Log ใหญ่เกิน 16 MB".into());
        }
        std::fs::read(&tmp.0).map_err(io)
    }

    fn stock(&self, serial: &str) -> Result<Vec<u8>, String> {
        for path in [
            self.folder(serial).join("stock.bin"),
            self.backups.join("stock.bin"),
        ] {
            if let Ok(data) = std::fs::read(path) {
                if digest(&data) == STOCK_HASH {
                    return Ok(data);
                }
            }
        }
        Err("ไม่พบสำเนาโรงงานที่ตรงรุ่น · นำเข้า stock.bin จากเครื่องที่เคยสำรองไว้".into())
    }

    pub async fn import_stock(&self, serial: &str, bytes: &[u8]) -> Result<(), String> {
        let _guard = self.reserve()?;
        if digest(bytes) != STOCK_HASH || self.connect().await?.0 != serial {
            return Err("ข้อมูลโรงงานหรือหมายเลขเครื่องไม่ตรง".into());
        }
        let dir = self.folder(serial);
        std::fs::create_dir_all(&dir).map_err(io)?;
        std::fs::write(dir.join("stock.bin"), bytes).map_err(io)
    }

    pub async fn flash(&self, app: AppHandle, plan: FcFlashPlan) -> Result<FcFlashResult, String> {
        let _guard = self.reserve()?;
        progress(&app, 5, "ตรวจรุ่นและอ่านเฟิร์มแวร์เดิม");
        let (serial, current, _) = self.inspect().await?;
        if serial != plan.serial || digest(&current) != plan.current_hash {
            return Err("ลำหรือเฟิร์มแวร์เปลี่ยนไป กรุณาตรวจใหม่".into());
        }
        let state = identify(&current).ok_or("ไม่รู้จักอิมเมจนี้ · ไม่เขียนทับ")?;
        let dir = self.folder(&serial);
        std::fs::create_dir_all(&dir).map_err(io)?;
        if state == "stock" {
            std::fs::write(dir.join("stock.bin"), &current).map_err(io)?
        }
        let previous = self.read_profile(&serial, &current).await.ok().flatten();
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis();
        let backup = dir.join(format!("{now}-{}-{}.bin", state, Uuid::new_v4().simple()));
        std::fs::write(&backup, &current).map_err(io)?;
        if std::fs::read(&backup).map_err(io)? != current {
            return Err("สำรองข้อมูลไม่ครบ".into());
        }
        if let Some(p) = &previous {
            std::fs::write(
                backup.with_extension("json"),
                serde_json::to_vec(p).map_err(|e| e.to_string())?,
            )
            .map_err(io)?
        }
        let done = |target: &str, changed: bool| FcFlashResult {
            state: target.into(),
            changed,
            backup: Some(backup.to_string_lossy().to_string()),
        };
        let mut desired = None;
        let next = match plan.action.as_str() {
            "backup" => return Ok(done(state, false)),
            "restore" => self.stock(&serial)?,
            "install" | "custom" => {
                let stock = self.stock(&serial)?;
                let custom = plan.action == "custom";
                let bytes = std::fs::read(self.assets.join(if custom {
                    "custom.enc"
                } else {
                    "studio.enc"
                }))
                .map_err(io)?;
                verify_signature(&bytes, custom)?;
                let clear = open_image(&bytes, &stock).ok_or("ยืนยันไฟล์เฟิร์มแวร์ไม่ได้")?;
                if custom {
                    let p = plan.profile.ok_or("เลือกโปรไฟล์ก่อน")?;
                    p.settings()?;
                    let image = reconstruct(&clear, p.index()).ok_or("ตรวจอิมเมจ Custom ไม่ผ่าน")?;
                    desired = Some(p);
                    image
                } else {
                    if digest(&clear) != STABLE {
                        return Err("อิมเมจ Stable ไม่ตรงต้นฉบับ".into());
                    }
                    clear
                }
            }
            "rollback" => {
                let id = plan
                    .backup_id
                    .filter(|id| valid_backup(id))
                    .ok_or("ชื่อสำรองไม่ถูกต้อง")?;
                let path = dir.join(id);
                let image = std::fs::read(&path).map_err(io)?;
                if identify(&image) == Some("custom") {
                    let p: FcProfile = serde_json::from_slice(
                        &std::fs::read(path.with_extension("json")).map_err(io)?,
                    )
                    .map_err(|e| e.to_string())?;
                    if digest(&image) != CUSTOM[p.index()] {
                        return Err("ค่าที่สำรองไม่ตรงอิมเมจ".into());
                    }
                    p.settings()?;
                    desired = Some(p);
                }
                image
            }
            _ => return Err("คำสั่งไม่ถูกต้อง".into()),
        };
        let target = identify(&next).ok_or("ไม่รองรับอิมเมจปลายทาง")?;
        if current == next && previous == desired {
            return Ok(done(target, false));
        }
        if !self.check_safe(&serial).await? {
            return Err("วางลำให้ราบและนิ่ง ปิดมอเตอร์ และตรวจเซนเซอร์ก่อนเขียน".into());
        }
        let temp = Temporary::new();
        let staged = &temp.0;
        std::fs::write(staged, &next).map_err(io)?;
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
        verify_file(
            &flasher,
            "1904ff0fce714ea4f640bf1e43a097723dd9ead292b56a8ac6229ba4d0385b41",
        )?;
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

        // A transport ACK is not sufficient to authorize an erase. Compare the staged bytes.
        let readback = Temporary::new();
        self.adb(
            &[
                "-s",
                &serial,
                "pull",
                &format!("{STAGE}/next"),
                path_text(&readback.0)?,
            ],
            120,
        )
        .await?;
        if std::fs::read(&readback.0).map_err(io)? != next {
            return Err("ไฟล์ที่ส่งไปไม่ครบ · ไม่เขียน".into());
        }
        if !self.check_safe(&serial).await? {
            return Err("สถานะลำเปลี่ยนไป · ไม่เขียน".into());
        }
        let boot = self
            .shell(&serial, "cat /proc/sys/kernel/random/boot_id")
            .await?;
        if boot.trim().is_empty() {
            return Err("ตรวจรอบการบูตไม่ได้".into());
        }
        if let Some(p) = &desired {
            let settings = p.settings()?;
            let cmd=format!("grep -q ' /netPrivate ' /proc/mounts && echo '{settings}' > /netPrivate/studio-v1.tmp && mv /netPrivate/studio-v1.tmp /netPrivate/studio-v1 && sync && cat /netPrivate/studio-v1");
            if self.shell(&serial, &cmd).await?.trim() != settings {
                return Err("เขียนค่าถาวรไม่สำเร็จ".into());
            }
        }
        progress(&app, 45, "กำลังเขียน · ห้ามถอดสายหรือปิดโดรน");
        let write = if current == next {
            "sync && reboot".to_owned()
        } else {
            format!("cd {STAGE} && (killall -q rcsa-autobuzzer posreset pilot flow; ./fcflash next write)")
        };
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
                Ok((found, data, _)) if found == serial && data == next => {
                    let Ok(after) = self
                        .shell(&serial, "cat /proc/sys/kernel/random/boot_id")
                        .await
                    else {
                        continue;
                    };
                    if after.trim().is_empty() || after.trim() == boot.trim() {
                        continue;
                    }
                    if self.read_profile(&serial, &data).await? != desired {
                        return Err("ค่าหลังบูตไม่ตรงกับที่เลือก".into());
                    }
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

    pub async fn low_alt(&self, action: &str, expected: &str) -> Result<FcLowAltResult, String> {
        let _guard = self
            .busy
            .clone()
            .try_lock_owned()
            .map_err(|_| "กำลังทำงานกับ Flight Controller อยู่")?;
        if !["check", "patch", "restore"].contains(&action) {
            return Err("คำสั่งไม่ถูกต้อง".into());
        }
        let (serial, persistent) = self.connect().await?;
        if serial != expected {
            return Err("กรุณาตรวจ FC ใหม่".into());
        }
        let patcher = self.assets.join("lowalt");
        verify_file(
            &patcher,
            "52f74cfa2cd53251da9f96e68a23845745c7f74c5c2ec4d8f57531b5c4b91879",
        )?;
        if action != "check" && !self.check_safe(&serial).await? {
            return Err("วางลำให้ราบและหยุดมอเตอร์ก่อน".into());
        }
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
        if devices.split_whitespace().any(|w| w == "unauthorized") {
            return Err("ADB ยังไม่ได้รับอนุญาต · ตรวจอุปกรณ์ที่ต่อ USB".into());
        }
        if devices.split_whitespace().any(|w| w == "offline") {
            return Err("FC Offline · ต่อสายข้อมูล USB ใหม่แล้วตรวจซ้ำ".into());
        }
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
                "ไม่พบ Flight Controller · ตรวจแบต สาย USB ข้อมูล และไดรเวอร์ ADB ใน Device Manager"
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
        let variant = PILOTS.iter().position(|v| *v == pilot_md5);
        let persistent = matches!(pilot_md5, PILOT_MD5_LOW_ALT | PILOT_MD5_POSHOLD)
            || variant.is_some_and(|i| i & 1 == 1);
        if variant.is_none() && pilot_md5 != PILOT_MD5_STOCK && !persistent {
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

    async fn adb(&self, args: &[&str], seconds: u64) -> Result<String, String> {
        let executable = crate::adb_tools::executable(&self.assets, &self.backups, false)?;
        let mut command = Command::new(dunce::simplified(&executable));
        command.args(args).stdin(Stdio::null()).kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let output = timeout(Duration::from_secs(seconds), command.output())
            .await
            .map_err(|_| format!("adb {} หมดเวลา", args.first().copied().unwrap_or("command")))?
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::NotFound {
                    "เปิด ADB ไม่ได้ · กดซ่อมเครื่องมือและตรวจ Windows Security".to_owned()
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
    if image.len() != ROOT_SIZE || !image.starts_with(b"hsqs") {
        return None;
    }
    let hash = digest(image);
    if hash == STOCK_HASH {
        Some("stock")
    } else if CUSTOM.contains(&hash.as_str()) {
        Some("custom")
    } else if KNOWN.contains(&hash.as_str()) {
        Some("studio")
    } else {
        None
    }
}

fn verify_signature(sealed: &[u8], custom: bool) -> Result<(), String> {
    use ring::signature::{UnparsedPublicKey, ECDSA_P256_SHA256_FIXED};
    #[derive(serde::Deserialize)]
    struct Release {
        key: Vec<u8>,
        signatures: std::collections::HashMap<String, Vec<u8>>,
    }
    let release: Release =
        serde_json::from_str(include_str!("../../src/studio/firmware-signatures.json"))
            .map_err(|_| "Invalid firmware signature manifest")?;
    let name = if custom { "custom" } else { "stable" };
    let sig = release.signatures.get(name).ok_or("Missing FC signature")?;
    UnparsedPublicKey::new(&ECDSA_P256_SHA256_FIXED, &release.key)
        .verify(sealed, sig)
        .map_err(|_| "ลายเซ็นเฟิร์มแวร์ FC ไม่ตรงกับรุ่นที่ติดตั้ง".to_owned())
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
    dunce::simplified(path)
        .to_str()
        .ok_or_else(|| "พาธไฟล์นี้ใช้กับ ADB ไม่ได้".into())
}

fn clip(text: &str, max: usize) -> &str {
    text.get(..text.floor_char_boundary(max)).unwrap_or(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_wrong_structure_and_paths() {
        assert!(identify(&vec![0; ROOT_SIZE]).is_none());
        assert!(identify(b"hsqs").is_none());
        assert!(!valid_backup("../1.bin"));
        assert!(!valid_backup("1/../../stock.bin"));
        assert!(valid_backup("123-custom-abcdef.bin"));
    }

    #[test]
    #[ignore = "requires DRONE_FC_STOCK pointing to a private factory backup"]
    fn verify_packaged_images() {
        let assets = Path::new(env!("CARGO_MANIFEST_DIR")).join("../desktop/fc");
        let stock = std::fs::read(std::env::var("DRONE_FC_STOCK").unwrap()).unwrap();
        assert_eq!(identify(&stock), Some("stock"));
        verify_file(&assets.join("fc-check"), crate::fc_hashes::CHECK).unwrap();
        let stable = std::fs::read(assets.join("studio.enc")).unwrap();
        verify_signature(&stable, false).unwrap();
        assert_eq!(digest(&open_image(&stable, &stock).unwrap()), STABLE);
        let mut sealed = std::fs::read(assets.join("custom.enc")).unwrap();
        verify_signature(&sealed, true).unwrap();
        let archive = open_image(&sealed, &stock).unwrap();
        for i in 0..8 {
            assert_eq!(identify(&reconstruct(&archive, i).unwrap()), Some("custom"));
        }
        assert!(reconstruct(&archive, 8).is_none());
        sealed[50] ^= 1;
        assert!(verify_signature(&sealed, true).is_err());
        assert!(open_image(&sealed, &stock).is_none());
    }
}
