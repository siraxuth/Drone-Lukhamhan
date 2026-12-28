import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pruneRuntime, verifyRuntime } from './runtime-files.mjs';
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
// Node handles Windows directory junction removal; Bun's unlink differs here.
const modules = spawnSync('node', ['tools/desktop/materialize-modules.mjs', `${standalone}/.next/node_modules`], { stdio: 'inherit' });
if (modules.error || modules.status !== 0) throw modules.error ?? new Error('Could not materialize standalone module aliases');
mkdirSync(`${standalone}/.next/static`, { recursive: true });
const publicRoot = join(standalone, 'public');
rmSync(publicRoot, { recursive: true, force: true });
mkdirSync(publicRoot, {recursive:true});
for (const name of ['arduino','blockly','brand','desktop-docs','docs','downloads','field','language','models','rescue','studio','studio-worker.js']) {
  cpSync(join('public',name), join(publicRoot,name), { recursive:true, force:true,
    filter: source => !/\.(mp4|map|mdx?)$/i.test(source) });
}
cpSync('.next/static', `${standalone}/.next/static`, { recursive: true, force: true });
// Ship only what the app runs: build inputs traced by the compiler, previous installers and
// the assets of website-only pages stay out of the installer.
for (const path of [
  'desktop/fc', 'release', 'src', 'video', 'reverse-engineering', 'assets', 'tools', 'vercel.json', 'components.json',
  'public/about', 'public/landing', 'public/learn', 'public/parts-previews',
  'public/models/competitor.glb',
  'public/models/reference-imu.glb', 'public/models/reference-range.glb',
  '.next/server/app/admin', '.next/server/app/learn', '.next/server/app/battle', '.next/server/app/works',
]) rmSync(`${standalone}/${path}`, { recursive: true, force: true });
rmSync(`${standalone}/node_modules/@img`, { recursive: true, force: true });
mkdirSync('.desktop-resources/firmware', { recursive: true });
cpSync('firmware/studio.avr.aes', '.desktop-resources/firmware/studio.avr.aes', { force: true });
mkdirSync('.desktop-resources/fc', { recursive: true });
for (const file of ['studio.enc', 'custom.enc', 'fc-check', 'fcflash', 'lowalt']) {
  cpSync(join('desktop/fc', file), join('.desktop-resources/fc', file), { force: true });
}
cpSync('src/app/icon.png', '.desktop-resources/icon.png', { force: true });
const nodeRuntime = spawnSync('node', ['-p', 'process.execPath'], { encoding: 'utf8' });
if (nodeRuntime.status !== 0 || !nodeRuntime.stdout.trim()) throw new Error('Could not find the Node runtime used for the desktop sidecar.');
const sidecarDirectory = '.tauri-resources/node';
mkdirSync(sidecarDirectory, { recursive: true });
cpSync(nodeRuntime.stdout.trim(), join(sidecarDirectory, process.platform === 'win32' ? 'node.exe' : 'node'), { force: true });
for (const root of [standalone,'.desktop-resources','.tauri-resources/node']) {
  const {files,bytes} = pruneRuntime(root,root === standalone);
  verifyRuntime(root);
  console.log(`Removed ${files} non-runtime files from ${root} (${(bytes/1048576).toFixed(2)} MiB).`);
}
console.log('Prepared standalone app and offline Arduino toolchain for the desktop package.');
