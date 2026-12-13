export const installerAssets = {
  linux: { filename: 'drone-studio-tauri-linux-x86_64.deb', env: 'DRONE_STUDIO_INSTALLER_URL', suffix: '.deb' },
  'linux-appimage': { filename: 'drone-studio-tauri-linux-x86_64.AppImage', env: 'DRONE_STUDIO_LINUX_APPIMAGE_INSTALLER_URL', suffix: '.AppImage' },
  'linux-rpm': { filename: 'drone-studio-tauri-linux-x86_64.rpm', env: 'DRONE_STUDIO_LINUX_RPM_INSTALLER_URL', suffix: '.rpm' },
  'linux-tar-gz': { filename: 'drone-studio-tauri-linux-x86_64.tar.gz', env: 'DRONE_STUDIO_LINUX_TAR_GZ_INSTALLER_URL', suffix: '.tar.gz' },
  windows: { filename: 'Lukhamhan-Drone-Studio-Windows-x64.exe', env: 'DRONE_STUDIO_WINDOWS_INSTALLER_URL', suffix: '.exe' },
  'macos-arm64': { filename: 'Lukhamhan-Drone-Studio-macOS-arm64.tar.gz', env: 'DRONE_STUDIO_MACOS_ARM64_INSTALLER_URL', suffix: '.tar.gz' },
  'macos-x64': { filename: 'Lukhamhan-Drone-Studio-macOS-x64.tar.gz', env: 'DRONE_STUDIO_MACOS_X64_INSTALLER_URL', suffix: '.tar.gz' },
} as const;

export type InstallerPlatform = keyof typeof installerAssets;
const releaseBase = 'https://github.com/siraxuth/Drone-Lukhamhan/releases/latest/download';

export function resolveInstallerUrl(platform: InstallerPlatform, env: Readonly<Record<string, string | undefined>> = process.env): string {
  const asset = installerAssets[platform];
  const configured = env[asset.env];
  const url = configured || `${releaseBase}/${asset.filename}`;
  let parsed: URL;
  try { parsed = new URL(url); }
  catch { throw new Error(`${asset.env} must be a valid HTTPS URL`); }
  if (parsed.protocol !== 'https:') throw new Error(`${asset.env} must use HTTPS`);
  if (!parsed.pathname.toLowerCase().endsWith(asset.suffix.toLowerCase())) {
    throw new Error(`${asset.env} must point to a ${asset.suffix} installer`);
  }
  return parsed.toString();
}
