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
  ? files.find(path => /\.nsis\.zip$/i.test(path)) ?? files.find(path => /\.exe$/i.test(path))
  : files.find(path => updaterPattern.test(path));

mkdirSync(output, { recursive: true });

if (platform === 'linux') {
  const installers = files.filter(path => /\.(deb|rpm)$/i.test(path));
  if (!installers.length) throw new Error('Tauri Linux .deb/.rpm installers missing');
  for (const path of installers) {
    copyFileSync(path, join(output, basename(path)));
    if (/\.deb$/i.test(path)) copyFileSync(path, join(output, 'drone-studio-tauri-linux-x86_64.deb'));
    if (/\.rpm$/i.test(path)) copyFileSync(path, join(output, 'drone-studio-tauri-linux-x86_64.rpm'));
  }
  const deb = installers.find(path => /\.deb$/i.test(path));
  if (!deb) throw new Error('Tauri Linux .deb is required to create the portable .tar.gz');
  const portableDirectory = 'drone-studio-linux-x86_64-portable';
  const portableRoot = join(output, portableDirectory);
  const extract = spawnSync('dpkg-deb', ['-x', deb, portableRoot], { stdio: 'inherit' });
  if (extract.error || extract.status !== 0) throw extract.error ?? new Error('Could not unpack the Linux .deb for the portable archive');
  writeFileSync(join(portableRoot, 'run.sh'), '#!/bin/sh\nset -eu\nROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\nexec "$ROOT/usr/bin/lukhamhan-drone-studio" "$@"\n');
  chmodSync(join(portableRoot, 'run.sh'), 0o755);
  writeFileSync(join(portableRoot, 'README.txt'), 'Lukhamhan Drone Studio portable Linux x86_64 bundle\n\nRun ./run.sh. This bundle includes the application and offline Arduino resources. Linux system libraries are still required: GTK 3, WebKitGTK 4.1, GLib, and libudev. Debian/Ubuntu users can install the regular .deb instead.\n');
  const portableArchive = join(output, 'drone-studio-tauri-linux-x86_64.tar.gz');
  const archive = spawnSync('tar', ['-czf', portableArchive, '-C', output, portableDirectory], { stdio: 'inherit' });
  if (archive.error || archive.status !== 0) throw archive.error ?? new Error('Could not create the portable Linux .tar.gz');
  console.log(`Prepared ${target} .deb/.rpm installers and portable .tar.gz.`);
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

for (const path of files) {
  if (path === updater || path === `${updater}.sig` || path.endsWith('.sig')) continue;
  if (basename(path).includes(`_${version}_`) && /\.(AppImage|deb|rpm|exe|dmg|zip)$/i.test(path)) {
    copyFileSync(path, join(output, basename(path)));
    if (platform === 'windows' && /\.exe$/i.test(path)) copyFileSync(path, join(output, 'Lukhamhan-Drone-Studio-Windows-x64.exe'));
    if (platform === 'macos' && /\.dmg$/i.test(path)) {
      const arch = target === 'darwin-aarch64' ? 'arm64' : 'x64';
      copyFileSync(path, join(output, `Lukhamhan-Drone-Studio-macOS-${arch}.dmg`));
    }
  }
}
console.log(`Prepared ${target} updater and installer files.`);
