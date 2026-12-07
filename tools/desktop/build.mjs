import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const bun = process.env.BUN_EXECUTABLE || (process.platform === 'win32' ? 'bun.exe' : 'bun');
const run = (args, env = process.env) => {
  const result = spawnSync(bun, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(['x', 'prisma', 'generate']);
run(['x', 'fumadocs-mdx']);
run(['tools/desktop/provision-arduino.mjs']);
run(['x', 'next', 'build'], { ...process.env, BUILD_STANDALONE: '1' });

const standalone = '.next/standalone';
mkdirSync(`${standalone}/.next/static`, { recursive: true });
cpSync('public', `${standalone}/public`, { recursive: true, force: true });
cpSync('.next/static', `${standalone}/.next/static`, { recursive: true, force: true });
// The website download API may trace local installer files; never nest old AppImages
// and their archives inside the next desktop build.
rmSync(`${standalone}/release`, { recursive: true, force: true });
mkdirSync('.desktop-resources/firmware', { recursive: true });
cpSync('firmware/studio.avr.aes', '.desktop-resources/firmware/studio.avr.aes', { force: true });
cpSync('src/app/icon.png', '.desktop-resources/icon.png', { force: true });
console.log('Prepared standalone app and offline Arduino toolchain for the desktop package.');
