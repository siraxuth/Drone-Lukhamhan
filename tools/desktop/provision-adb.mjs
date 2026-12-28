import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { unzipSync } from 'fflate';

const win = process.platform === 'win32';
const archive = win
  ? 'platform-tools_r37.0.3-win.zip'
  : process.platform === 'darwin'
    ? 'platform-tools-latest-darwin.zip'
    : process.platform === 'linux'
      ? 'platform-tools-latest-linux.zip'
      : null;
if (!archive) throw new Error('Unsupported Android platform-tools host');
const directory = '.desktop-resources/fc';
mkdirSync(directory, { recursive: true });
const response = await fetch(`https://dl.google.com/android/repository/${archive}`);
if (!response.ok) throw new Error(`Could not download Android platform-tools (${response.status})`);
const data = new Uint8Array(await response.arrayBuffer());
if (
  win &&
  createHash('sha256').update(data).digest('hex') !==
    '89d108360a3bf2924d3bea837239edaccc22fd6ff5befd3787c4348a9fe4f09d'
)
  throw new Error('Windows platform-tools 37.0.3 checksum mismatch');
const files = unzipSync(data);
const names = win ? ['adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll'] : ['adb'];
for (const name of names) {
  const bytes = files[`platform-tools/${name}`];
  if (!bytes?.length) throw new Error(`Missing platform-tools/${name}`);
  writeFileSync(`${directory}/${name}`, bytes);
  if (win) writeFileSync(`${directory}/${name}.repair`, bytes);
  else chmodSync(`${directory}/${name}`, 0o755);
}
const notice = files['platform-tools/NOTICE.txt'] ?? files['platform-tools/source.properties'];
if (notice) writeFileSync(`${directory}/ANDROID-PLATFORM-TOOLS-NOTICE.txt`, notice);
const probe = spawnSync(resolve(directory, names[0]), ['version'], {
  encoding: 'utf8',
  windowsHide: true,
  timeout: 10000,
});
if (probe.status !== 0 || !probe.stdout.includes('Android Debug Bridge'))
  throw new Error(`Bundled adb failed: ${probe.error ?? probe.stderr}`);
console.log(probe.stdout.trim());
