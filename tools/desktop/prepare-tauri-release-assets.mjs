import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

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

const updaterPattern = platform === 'linux' ? /\.AppImage\.tar\.gz$/i
  : platform === 'windows' ? /\.(?:nsis\.zip|exe)$/i
    : /\.app\.tar\.gz$/i;
const updater = platform === 'windows'
  ? files.find(path => /\.nsis\.zip$/i.test(path)) ?? files.find(path => /\.exe$/i.test(path))
  : files.find(path => updaterPattern.test(path));

mkdirSync(output, { recursive: true });

// Linux AppImage bundling currently fails in GitHub Actions' linuxdeploy stage.
// The Linux release still includes the Electron AppImage updater; Tauri Linux
// packages ship as deb/rpm and use no Tauri-specific updater archive.
if (platform === 'linux' && !updater) {
  const installers = files.filter(path => basename(path).includes(`_${version}_`) && /\.(deb|rpm)$/i.test(path));
  if (!installers.length) throw new Error('Tauri Linux .deb/.rpm installer missing');
  for (const path of installers) copyFileSync(path, join(output, basename(path)));
  console.log(`Prepared ${target} .deb/.rpm installers (Linux updates use Electron metadata).`);
  process.exit(0);
}

if (!updater || !files.includes(`${updater}.sig`)) {
  throw new Error(`Signed Tauri update bundle missing for ${platform}: ${updater ?? 'no archive found'}`);
}

const suffix = platform === 'windows' ? (updater.toLowerCase().endsWith('.nsis.zip') ? 'nsis.zip' : 'exe') : 'tar.gz';
const signedName = `drone-studio-tauri-${target}.${suffix}`;
copyFileSync(updater, join(output, signedName));
copyFileSync(`${updater}.sig`, join(output, `${signedName}.sig`));

for (const path of files) {
  if (path === updater || path === `${updater}.sig` || path.endsWith('.sig')) continue;
  if (basename(path).includes(`_${version}_`) && /\.(AppImage|deb|rpm|exe|dmg|zip)$/i.test(path)) {
    copyFileSync(path, join(output, basename(path)));
  }
}
console.log(`Prepared ${target} updater and installer files.`);
