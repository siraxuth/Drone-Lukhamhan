import { chmodSync, copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const [platform, target, output = 'tauri-release-assets'] = process.argv.slice(2);
if (!platform || !target) throw new Error('Usage: node prepare-tauri-release-assets.mjs <platform> <target> [output]');

const bundleRoot = 'src-tauri/target/release/bundle';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const files = [];
function walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
}
walk(bundleRoot);

const updaterPattern = platform === 'windows' ? /\.(?:nsis\.zip|exe)$/i : /\.app\.tar\.gz$/i;
const updater = platform === 'windows'
  ? files.find(path => /\.nsis\.zip$/i.test(path) && basename(path).includes(`_${version}_`)) ?? files.find(path => /\.exe$/i.test(path) && basename(path).includes(`_${version}_`))
  : files.find(path => updaterPattern.test(path));

mkdirSync(output, { recursive: true });

if (platform === 'linux') {
  for (const extension of ['deb', 'rpm', 'AppImage']) {
    const installer = files.find(path => path.endsWith(`.${extension}`));
    if (!installer || !files.includes(`${installer}.sig`)) throw new Error(`Signed Linux .${extension} installer missing`);
    for (const name of [basename(installer), `drone-studio-tauri-${target}.${extension}`]) {
      copyFileSync(installer, join(output, name));
      copyFileSync(`${installer}.sig`, join(output, `${name}.sig`));
    }
  }
  const appImage = join(output, `drone-studio-tauri-${target}.AppImage`);
  chmodSync(appImage, 0o755);
  const portableDirectory = 'drone-studio-linux-x86_64-portable';
  const portableRoot = join(output, portableDirectory);
  mkdirSync(portableRoot, { recursive: true });
  copyFileSync(appImage, join(portableRoot, 'DroneStudio.AppImage'));
  chmodSync(join(portableRoot, 'DroneStudio.AppImage'), 0o755);
  writeFileSync(join(portableRoot, 'run.sh'), '#!/bin/sh\nset -eu\nROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nif [ ! -r /dev/fuse ] || [ ! -w /dev/fuse ]; then export APPIMAGE_EXTRACT_AND_RUN=1; fi\nexec "$ROOT/DroneStudio.AppImage" "$@"\n');
  chmodSync(join(portableRoot, 'run.sh'), 0o755);
  writeFileSync(join(portableRoot, 'README.txt'), 'Lukhamhan Drone Studio portable Linux x86_64\n\nRun ./run.sh or DroneStudio.AppImage. Updates replace this AppImage after signature verification. The launcher can run without FUSE by extracting the image.\n');
  const portableArchive = join(output, `drone-studio-tauri-${target}.tar.gz`);
  const archive = spawnSync('tar', ['-czf', portableArchive, '-C', output, portableDirectory], { stdio: 'inherit' });
  if (archive.error || archive.status !== 0) throw archive.error ?? new Error('Could not create the portable Linux .tar.gz');
  console.log(`Prepared ${target} signed .deb/.rpm/AppImage installers and portable .tar.gz.`);
  process.exit(0);
}

if (!updater || !files.includes(`${updater}.sig`)) {
  throw new Error(`Signed Tauri update bundle missing for ${platform}: ${updater ?? 'no archive found'}`);
}

const suffix = platform === 'windows' ? (updater.toLowerCase().endsWith('.nsis.zip') ? 'nsis.zip' : 'exe') : 'tar.gz';
const signedName = `drone-studio-tauri-${target}.${suffix}`;
copyFileSync(updater, join(output, signedName));
copyFileSync(`${updater}.sig`, join(output, `${signedName}.sig`));
if (platform === 'windows' && updater.toLowerCase().endsWith('.exe')) {
  copyFileSync(updater, join(output, 'Lukhamhan-Drone-Studio-Windows-x64.exe'));
}
if (platform === 'macos') {
  const arch = target === 'darwin-aarch64' ? 'arm64' : 'x64';
  copyFileSync(updater, join(output, `Lukhamhan-Drone-Studio-macOS-${arch}.tar.gz`));
}

for (const path of files) {
  if (path === updater || path === `${updater}.sig` || path.endsWith('.sig')) continue;
  if (basename(path).includes(`_${version}_`) && /\.(AppImage|deb|rpm|exe|dmg|zip)$/i.test(path)) {
    copyFileSync(path, join(output, basename(path)));
    if (platform === 'windows' && /\.exe$/i.test(path)) copyFileSync(path, join(output, 'Lukhamhan-Drone-Studio-Windows-x64.exe'));
  }
}
console.log(`Prepared ${target} updater and installer files.`);
