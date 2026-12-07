import { chmod, copyFile, mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const releaseDir = join(process.cwd(), 'release');
const manifest = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8'));
const appImage = `Lukhamhan-Drone-Studio-${manifest.version}.AppImage`;
if (!(await readdir(releaseDir)).includes(appImage)) throw new Error(`Build the Linux AppImage for version ${manifest.version} before packaging the app installer.`);

const staging = await mkdtemp(join(tmpdir(), 'drone-studio-linux-installer-'));
const appDir = join(staging, 'drone-studio');
const output = join(releaseDir, 'drone-studio.tar.xz');

try {
  await mkdir(appDir);
  const executable = join(appDir, 'drone-studio');
  await copyFile(join(releaseDir, appImage), executable);
  await chmod(executable, 0o755);
  await copyFile(join(process.cwd(), 'src/app/icon.png'), join(appDir, 'drone-studio.png'));
  await writeFile(join(appDir, 'drone-studio.desktop'), [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Lukhamhan Drone Studio',
    'Comment=Studio, Simulator and Docs for Lukhamhan drone',
    'Exec=drone-studio',
    'Icon=drone-studio',
    'Terminal=false',
    'Categories=Education;Science;Development;',
    'StartupWMClass=drone-studio',
    '',
  ].join('\n'));

  const result = spawnSync('tar', ['-c', '-I', 'xz -T0 -0', '-f', output, '-C', staging, 'drone-studio'], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`tar failed with status ${result.status ?? 'unknown'}`);
  console.log(`Created app-install compatible archive: ${output}`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
