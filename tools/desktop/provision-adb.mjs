import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { gunzipSync, unzipSync } from 'fflate';

const platform = process.platform;
const archive = platform === 'win32' ? 'platform-tools-latest-windows.zip'
  : platform === 'darwin' ? 'platform-tools-latest-darwin.zip'
    : platform === 'linux' ? 'platform-tools-latest-linux.zip' : null;
if (!archive) throw new Error(`Android platform-tools are not available for ${platform}`);

const directory = '.desktop-resources/fc';
mkdirSync(directory, { recursive: true });
const response = await fetch(`https://dl.google.com/android/repository/${archive}`);
if (!response.ok) throw new Error(`Could not download Android platform-tools (${response.status})`);
const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
const executable = platform === 'win32' ? 'adb.exe' : 'adb';
const binary = files[`platform-tools/${executable}`];
if (!binary?.length) throw new Error('Android platform-tools archive did not contain adb');
writeFileSync(`${directory}/${executable}`, binary);
if (platform !== 'win32') chmodSync(`${directory}/${executable}`, 0o755);
const notice = files['platform-tools/NOTICE.txt'] ?? files['platform-tools/source.properties'];
if (notice) writeFileSync(`${directory}/ANDROID-PLATFORM-TOOLS-NOTICE.txt`, notice);
console.log(`Prepared bundled adb from the official Google ${platform} platform-tools archive.`);
