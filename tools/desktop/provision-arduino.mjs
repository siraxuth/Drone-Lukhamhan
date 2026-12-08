import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = resolve('.desktop-resources/arduino');
const cliVersion = '1.6.0';
const avrVersion = '1.8.8';
const irremoteVersion = '4.7.1';
const manifest = join(root, 'toolchain.json');
const platformLabels = {
  linux: { x64: 'Linux_64bit', arm64: 'Linux_ARM64', arm: 'Linux_ARMv7' },
  darwin: { x64: 'macOS_64bit', arm64: 'macOS_ARM64' },
  win32: { x64: 'Windows_64bit', arm64: 'Windows_ARM64', ia32: 'Windows_32bit' },
};
const label = platformLabels[process.platform]?.[process.arch];
if (!label) throw new Error(`Arduino CLI ${cliVersion} does not provide a binary for ${process.platform}/${process.arch}`);
const suffix = process.platform === 'win32' ? '.zip' : '.tar.gz';
const assetName = `arduino-cli_${cliVersion}_${label}${suffix}`;
const expectedManifest = `${cliVersion}\n${avrVersion}\n${irremoteVersion}\n${process.platform}\n${process.arch}\nlibrary-index-v1`;
if (existsSync(manifest) && readFileSync(manifest, 'utf8') === expectedManifest) {
  console.log(`Arduino toolchain already provisioned: CLI ${cliVersion}, AVR ${avrVersion}, IRremote ${irremoteVersion}.`);
  process.exit(0);
}

const downloadRoot = resolve('.desktop-cache/arduino-downloads');
const cliRoot = join(root, 'bin');
const data = join(root, 'data');
const user = join(root, 'user');
const downloads = join(root, 'downloads');
rmSync(root, { recursive: true, force: true });
mkdirSync(cliRoot, { recursive: true });
mkdirSync(downloadRoot, { recursive: true });
for (const directory of [data, user, downloads]) mkdirSync(directory, { recursive: true });

const api = `https://api.github.com/repos/arduino/arduino-cli/releases/tags/v${cliVersion}`;
const releaseResponse = await fetch(api, {
  headers: {
    'User-Agent': 'Lukhamhan-Drone-Studio-Builder',
    ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}),
  },
  signal: AbortSignal.timeout(30_000),
});
if (!releaseResponse.ok) throw new Error(`Arduino CLI release lookup failed (${releaseResponse.status})`);
const release = await releaseResponse.json();
const checksumAsset = release.assets.find(asset => asset.name === `${cliVersion}-checksums.txt`);
const binaryAsset = release.assets.find(asset => asset.name === assetName);
if (!checksumAsset || !binaryAsset) throw new Error(`Official Arduino CLI release is missing ${assetName}`);
const checksumResponse = await fetch(checksumAsset.browser_download_url, { signal: AbortSignal.timeout(30_000) });
if (!checksumResponse.ok) throw new Error('Arduino CLI checksum download failed');
const checksums = await checksumResponse.text();
const checksumLine = checksums.split(/\r?\n/).find(line => line.trim().endsWith(assetName));
const expectedHash = checksumLine?.trim().split(/\s+/)[0];
if (!expectedHash || !/^[a-f0-9]{64}$/i.test(expectedHash)) throw new Error(`No SHA-256 checksum for ${assetName}`);

const archivePath = join(downloadRoot, assetName);
const binaryResponse = await fetch(binaryAsset.browser_download_url, { signal: AbortSignal.timeout(300_000) });
if (!binaryResponse.ok) throw new Error(`Arduino CLI download failed (${binaryResponse.status})`);
const archive = Buffer.from(await binaryResponse.arrayBuffer());
const actualHash = createHash('sha256').update(archive).digest('hex');
if (actualHash.toLowerCase() !== expectedHash.toLowerCase()) throw new Error('Arduino CLI archive SHA-256 did not match the signed release checksum');
writeFileSync(archivePath, archive);

if (process.platform === 'win32') {
  const extracted = spawnSync('tar', ['-xf', archivePath, '-C', cliRoot], { stdio: 'inherit', windowsHide: true });
  if (extracted.status !== 0) throw new Error('Could not extract the Arduino CLI archive');
} else {
  const extracted = spawnSync('tar', ['-xzf', archivePath, '-C', cliRoot], { stdio: 'inherit' });
  if (extracted.status !== 0) throw new Error('Could not extract the Arduino CLI archive (tar is required to build the installer)');
}
const executable = join(cliRoot, process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
if (!existsSync(executable)) throw new Error('Arduino CLI binary was not found in the official archive');
if (process.platform !== 'win32') chmodSync(executable, 0o755);

const yamlPath = join(root, 'arduino-cli.yaml');
const yamlString = value => JSON.stringify(value);
writeFileSync(yamlPath, [
  'directories:',
  `  data: ${yamlString(data)}`,
  `  user: ${yamlString(user)}`,
  `  downloads: ${yamlString(downloads)}`,
  '',
].join('\n'));
const cli = (...args) => {
  console.log(`arduino-cli ${args.join(' ')}`);
  const result = spawnSync(executable, ['--config-file', yamlPath, ...args], { stdio: 'inherit', timeout: 20 * 60_000, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`arduino-cli ${args[0]} failed with exit code ${result.status}`);
};

cli('core', 'update-index');
cli('core', 'install', `arduino:avr@${avrVersion}`);
cli('lib', 'update-index');
cli('lib', 'install', `IRremote@${irremoteVersion}`);
cli('core', 'list');
cli('lib', 'list');
// Keep a compressed library index outside the read-only Arduino data directory.
// The desktop app expands it into writable user data on first launch.
writeFileSync(join(root, 'library_index.json.gz'), gzipSync(readFileSync(join(data, 'library_index.json'))));
copyFileSync(join(data, 'library_index.json.sig'), join(root, 'library_index.json.sig'));
rmSync(join(data, 'library_index.json'), { force: true });
rmSync(join(data, 'library_index.json.sig'), { force: true });
rmSync(join(downloads, 'packages'), { recursive: true, force: true });
rmSync(join(downloads, 'libraries'), { recursive: true, force: true });
writeFileSync(manifest, expectedManifest);
rmSync(archivePath, { force: true });
console.log('Offline Arduino toolchain is ready for packaging.');
