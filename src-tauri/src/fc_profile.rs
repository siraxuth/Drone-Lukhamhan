use crate::fc_hashes::CUSTOM;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const ROOT_SIZE: usize = 0x25c000;
pub const STABLE: &str = "92220819146463db80e8b3e01162e50aafd5b3b72bd1184f79885bda25c745e5";

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FcProfile {
    pub low: bool,
    pub takeoff_xy: bool,
    pub height_xy: bool,
    pub calibration: bool,
    pub recovery: bool,
    pub buzzer: bool,
    pub log_resets: bool,
    pub log_events: bool,
    pub stable_ms: u32,
    pub timeout_ms: u32,
}

impl FcProfile {
    pub fn index(&self) -> usize {
        self.low as usize | (self.takeoff_xy as usize) << 1 | (self.height_xy as usize) << 2
    }
    pub fn settings(&self) -> Result<String, String> {
        if !(2500..=5000).contains(&self.stable_ms)
            || self.stable_ms % 500 != 0
            || !(10000..=30000).contains(&self.timeout_ms)
            || self.timeout_ms % 1000 != 0
        {
            return Err("เวลารอ FC ไม่อยู่ในช่วงที่รองรับ".into());
        }
        let flags = self.calibration as u8
            | (self.recovery as u8) << 1
            | (self.buzzer as u8) << 2
            | (self.log_resets as u8) << 3
            | (self.log_events as u8) << 4;
        Ok(format!("{} {} {}", flags, self.stable_ms, self.timeout_ms))
    }
    pub fn from_settings(index: usize, line: &str) -> Option<Self> {
        let mut parts = line.split_whitespace();
        let flags = parts.next()?.parse::<u8>().ok()?;
        let profile = Self {
            low: index & 1 != 0,
            takeoff_xy: index & 2 != 0,
            height_xy: index & 4 != 0,
            calibration: flags & 1 != 0,
            recovery: flags & 2 != 0,
            buzzer: flags & 4 != 0,
            log_resets: flags & 8 != 0,
            log_events: flags & 16 != 0,
            stable_ms: parts.next()?.parse().ok()?,
            timeout_ms: parts.next()?.parse().ok()?,
        };
        (profile.settings().ok()? == line.trim()).then_some(profile)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FcFlashPlan {
    pub serial: String,
    pub current_hash: String,
    pub action: String,
    pub profile: Option<FcProfile>,
    pub backup_id: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FcCapabilities {
    pub custom: bool,
    pub factory_backup: bool,
    pub stable: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FcDiagnostics {
    pub pilot: bool,
    pub flow: bool,
    pub safe: bool,
    pub events: String,
}

pub fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

pub fn reconstruct(archive: &[u8], index: usize) -> Option<Vec<u8>> {
    const COUNT: usize = ROOT_SIZE / 4096;
    let hash = CUSTOM.get(index)?;
    let mut image = Vec::with_capacity(ROOT_SIZE);
    for n in 0..COUNT {
        let at = (index * COUNT + n) * 2;
        let id = u16::from_le_bytes(archive.get(at..at + 2)?.try_into().ok()?) as usize;
        let start = COUNT * 8 * 2 + id * 4096;
        image.extend_from_slice(archive.get(start..start + 4096)?);
    }
    (image.starts_with(b"hsqs") && digest(&image) == *hash).then_some(image)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn settings_round_trip() {
        for i in 0..8 {
            for f in 0..32 {
                let line = format!("{f} 2500 30000");
                let p = FcProfile::from_settings(i, &line).unwrap();
                assert_eq!(p.index(), i);
                assert_eq!(p.settings().unwrap(), line);
            }
        }
        for line in [
            "31 1 30000",
            "31 2500 30001",
            "63 2500 30000",
            "31 2500 30000;reboot",
        ] {
            assert!(FcProfile::from_settings(0, line).is_none());
        }
        assert!(reconstruct(&[], 1).is_none());
    }
}
