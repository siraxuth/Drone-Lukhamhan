import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [directory = 'tauri-release-assets', version, repository = 'siraxuth/Drone-Lukhamhan'] = process.argv.slice(2);
if (!version) throw new Error('Usage: node create-tauri-updater-manifest.mjs <directory> <version> [owner/repo]');

const files = readdirSync(directory);
const platforms = {};
const artifacts = [
  ['linux-x86_64-deb', 'linux-x86_64', ['deb']],
  ['linux-x86_64-rpm', 'linux-x86_64', ['rpm']],
  ['linux-x86_64', 'linux-x86_64', ['AppImage']],
  ['windows-x86_64', 'windows-x86_64', ['exe', 'nsis.zip']],
  ['darwin-x86_64', 'darwin-x86_64', ['tar.gz']],
  ['darwin-aarch64', 'darwin-aarch64', ['tar.gz']],
];
for (const [platform, target, extensions] of artifacts) {
  const name = extensions.map(ext => `drone-studio-tauri-${target}.${ext}`).find(name => files.includes(name));
  if (!name || !existsSync(join(directory, `${name}.sig`))) throw new Error(`Missing signed updater artifact for ${platform}`);
  const signature = readFileSync(join(directory, `${name}.sig`), 'utf8').trim();
  if (!signature) throw new Error(`Empty updater signature: ${name}.sig`);
  platforms[platform] = {
    // Pin the bytes to this version: a cached manifest must never fetch a newer binary.
    url: `https://github.com/${repository}/releases/download/v${version}/${name}`,
    signature,
  };
}
platforms['linux-x86_64-appimage'] = platforms['linux-x86_64'];
platforms['windows-x86_64-nsis'] = platforms['windows-x86_64'];

const manifest = { version, notes: `Drone Studio ${version}`, pub_date: new Date().toISOString(), platforms };
writeFileSync(join(directory, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
