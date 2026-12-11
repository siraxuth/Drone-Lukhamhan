import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const script = resolve('tools/desktop/create-tauri-updater-manifest.mjs');
function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-updater-'));
  try {
    for (const name of ['linux-x86_64.deb','linux-x86_64.rpm','linux-x86_64.AppImage','windows-x86_64.exe','darwin-x86_64.tar.gz','darwin-aarch64.tar.gz']) {
      writeFileSync(join(dir, `drone-studio-tauri-${name}`), name);
      writeFileSync(join(dir, `drone-studio-tauri-${name}.sig`), `signature-of-${name}`);
    }
    run(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('every installed bundle gets its own signed update and version-pinned URL', () => fixture(dir => {
  const result = spawnSync(process.execPath, [script, dir, '1.16.1'], { encoding: 'utf8' });
  expect(result.status).toBe(0);
  const manifest = JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf8'));
  for (const [key, extension] of [['linux-x86_64-deb','deb'],['linux-x86_64-rpm','rpm'],['linux-x86_64','AppImage'],['linux-x86_64-appimage','AppImage']]) {
    expect(manifest.platforms[key].url).toBe(`https://github.com/siraxuth/Drone-Lukhamhan/releases/download/v1.16.1/drone-studio-tauri-linux-x86_64.${extension}`);
    expect(manifest.platforms[key].signature).toBe(`signature-of-linux-x86_64.${extension}`);
  }
  expect(manifest.platforms['windows-x86_64-nsis']).toEqual(manifest.platforms['windows-x86_64']);
  expect(manifest.platforms['darwin-aarch64']).toBeDefined();
  expect(manifest.platforms['darwin-x86_64']).toBeDefined();
}));

test('Linux cannot silently disappear from a release manifest', () => fixture(dir => {
  rmSync(join(dir, 'drone-studio-tauri-linux-x86_64.deb.sig'));
  const result = spawnSync(process.execPath, [script, dir, '1.16.1'], { encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('linux-x86_64-deb');
}));

test('the portable tar.gz is never treated as an AppImage update payload', () => fixture(dir => {
  rmSync(join(dir, 'drone-studio-tauri-linux-x86_64.AppImage'));
  writeFileSync(join(dir, 'drone-studio-tauri-linux-x86_64.tar.gz'), 'portable archive');
  const result = spawnSync(process.execPath, [script, dir, '1.16.1'], { encoding: 'utf8' });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('linux-x86_64');
}));

test('Linux packaging retains all signatures and ships a portable AppImage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-linux-package-'));
  try {
    const bundle = join(dir, 'src-tauri/target/release/bundle');
    mkdirSync(bundle, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.16.1' }));
    for (const ext of ['deb','rpm','AppImage']) {
      writeFileSync(join(bundle, `Studio_1.16.1.${ext}`), `payload-${ext}`);
      writeFileSync(join(bundle, `Studio_1.16.1.${ext}.sig`), `signed-${ext}`);
    }
    const output = join(dir, 'assets');
    const result = spawnSync(process.execPath, [resolve('tools/desktop/prepare-tauri-release-assets.mjs'), 'linux', 'linux-x86_64', output], { cwd: dir, encoding: 'utf8' });
    expect(result.status).toBe(0);
    for (const ext of ['deb','rpm','AppImage']) expect(readFileSync(join(output, `drone-studio-tauri-linux-x86_64.${ext}.sig`), 'utf8')).toBe(`signed-${ext}`);
    const appImage = join(output, 'drone-studio-linux-x86_64-portable/DroneStudio.AppImage');
    expect(readFileSync(appImage, 'utf8')).toBe('payload-AppImage');
    if (process.platform !== 'win32') expect(statSync(appImage).mode & 0o111).not.toBe(0);
    const archive = spawnSync('tar', ['-tzf',join(output, 'drone-studio-tauri-linux-x86_64.tar.gz')], { encoding: 'utf8' });
    expect(archive.status).toBe(0);
    expect(archive.stdout).toContain('DroneStudio.AppImage');
    expect(archive.stdout).toContain('run.sh');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Windows release packaging ignores installers from a cached older version', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-windows-package-'));
  try {
    const bundle = join(dir, 'src-tauri/target/release/bundle/nsis');
    mkdirSync(bundle, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '1.16.1' }));
    for (const version of ['1.16.0','1.16.1']) {
      writeFileSync(join(bundle, `Studio_${version}_x64-setup.exe`), version);
      writeFileSync(join(bundle, `Studio_${version}_x64-setup.exe.sig`), `signed-${version}`);
    }
    const output = join(dir, 'assets');
    const result = spawnSync(process.execPath, [resolve('tools/desktop/prepare-tauri-release-assets.mjs'), 'windows', 'windows-x86_64', output], { cwd: dir, encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(readFileSync(join(output, 'drone-studio-tauri-windows-x86_64.exe'), 'utf8')).toBe('1.16.1');
    expect(readFileSync(join(output, 'drone-studio-tauri-windows-x86_64.exe.sig'), 'utf8')).toBe('signed-1.16.1');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
