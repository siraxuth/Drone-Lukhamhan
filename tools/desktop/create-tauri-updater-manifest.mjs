import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [directory = 'tauri-release-assets', version, repository = 'siraxuth/Drone-Lukhamhan'] = process.argv.slice(2);
if (!version) throw new Error('Usage: node create-tauri-updater-manifest.mjs <directory> <version> [owner/repo]');

const platforms = {};
for (const name of readdirSync(directory)) {
  const match = name.match(/^drone-studio-tauri-(linux-x86_64|windows-x86_64|darwin-x86_64|darwin-aarch64)\.(?:tar\.gz|nsis\.zip|exe)$/);
  if (!match) continue;
  const signature = readFileSync(join(directory, `${name}.sig`), 'utf8').trim();
  if (!signature) throw new Error(`Empty updater signature: ${name}.sig`);
  platforms[match[1]] = {
    url: `https://github.com/${repository}/releases/latest/download/${name}`,
    signature,
  };
}

// Linux Tauri builds ship deb/rpm installers. The Linux desktop updater is
// provided by the Electron AppImage metadata (latest-linux.yml).
for (const target of ['windows-x86_64', 'darwin-x86_64', 'darwin-aarch64']) {
  if (!platforms[target]) throw new Error(`Missing signed updater artifact for ${target}`);
}

const manifest = {
  version,
  notes: `Drone Studio ${version}`,
  pub_date: new Date().toISOString(),
  platforms,
};
writeFileSync(join(directory, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
