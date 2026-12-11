import { cpSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { compactToolchains } from './compact-toolchains.mjs';

const bun = process.env.BUN_EXECUTABLE || (process.platform === 'win32' ? 'bun.exe' : 'bun');
const run = (args, env = process.env) => {
  const result = spawnSync(bun, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(['x', 'prisma', 'generate']);
run(['tools/prepare-local-assets.mjs']);
run(['tools/desktop/provision-docs-media.mjs']);
run(['x', 'fumadocs-mdx']);
run(['tools/desktop/provision-arduino.mjs']);
// The stock AVR core includes obsolete WiFi Shield ELF images. linuxdeploy
// crashes while parsing those foreign, big-endian binaries; Nano builds never
// use them. Keep the core, bootloaders, compiler and libraries intact.
rmSync('.desktop-resources/arduino/data/packages/arduino/hardware/avr/1.8.8/firmwares/wifishield', { recursive: true, force: true });
run(['tools/desktop/provision-adb.mjs']);
run(['tools/desktop/provision-clangd.mjs']);
const compact = compactToolchains('.desktop-resources');
console.log(`Offline tools: ${(compact.before / 1048576).toFixed(1)} → ${(compact.after / 1048576).toFixed(1)} MiB (Nano compiler and clangd headers retained).`);
// Never retain files traced by an older build in a new installer.
rmSync('.next/standalone', { recursive: true, force: true });
run(['x', 'next', 'build'], { ...process.env, BUILD_STANDALONE: '1', DRONE_STUDIO_DESKTOP_BUILD: '1' });

const standalone = '.next/standalone';
for (const name of readdirSync(standalone)) {
  if (name === '.env' || name.startsWith('.env.')) rmSync(join(standalone, name), { force: true });
}
const prismaRuntimeDirectory = `${standalone}/.next/node_modules/@prisma`;
try {
  for (const name of readdirSync(prismaRuntimeDirectory)) {
    if (!name.startsWith('client-')) continue;
    const entry = join(prismaRuntimeDirectory, name);
    if (!lstatSync(entry).isSymbolicLink()) continue;
    const runtimeSource = realpathSync(entry);
    try {
      unlinkSync(entry);
    } catch (error) {
      if (process.platform !== 'win32') throw error;
      const removal = spawnSync('node', ['-e', "require('node:fs').rmSync(process.argv[1], { recursive: true, force: true })", entry]);
      if (removal.error || removal.status !== 0) throw removal.error ?? error;
    }
    cpSync(runtimeSource, entry, { recursive: true });
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
mkdirSync(`${standalone}/.next/static`, { recursive: true });
cpSync('public', `${standalone}/public`, { recursive: true, force: true });
cpSync('.next/static', `${standalone}/.next/static`, { recursive: true, force: true });
// Ship only what the app runs: build inputs traced by the compiler, previous installers and
// the assets of website-only pages stay out of the installer.
for (const path of [
  'release', 'src', 'video', 'reverse-engineering', 'assets', 'tools', 'vercel.json', 'components.json',
  'public/about', 'public/landing', 'public/learn', 'public/parts-previews',
  'public/models/competitor.glb', 'public/models/drone-landing.glb', 'public/models/drone-landing-lite.glb',
  'public/models/reference-imu.glb', 'public/models/reference-range.glb', 'public/models/accessories.glb',
  '.next/server/app/admin', '.next/server/app/learn', '.next/server/app/battle', '.next/server/app/works',
]) rmSync(`${standalone}/${path}`, { recursive: true, force: true });
rmSync(`${standalone}/node_modules/@img`, { recursive: true, force: true });
mkdirSync('.desktop-resources/firmware', { recursive: true });
cpSync('firmware/studio.avr.aes', '.desktop-resources/firmware/studio.avr.aes', { force: true });
mkdirSync('.desktop-resources/fc', { recursive: true });
for (const file of ['studio.enc', 'fcflash', 'lowalt']) {
  cpSync(join('desktop/fc', file), join('.desktop-resources/fc', file), { force: true });
}
cpSync('src/app/icon.png', '.desktop-resources/icon.png', { force: true });
const nodeRuntime = spawnSync('node', ['-p', 'process.execPath'], { encoding: 'utf8' });
if (nodeRuntime.status !== 0 || !nodeRuntime.stdout.trim()) throw new Error('Could not find the Node runtime used for the desktop sidecar.');
const sidecarDirectory = '.tauri-resources/node';
mkdirSync(sidecarDirectory, { recursive: true });
cpSync(nodeRuntime.stdout.trim(), join(sidecarDirectory, process.platform === 'win32' ? 'node.exe' : 'node'), { force: true });
console.log('Prepared standalone app and offline Arduino toolchain for the desktop package.');
