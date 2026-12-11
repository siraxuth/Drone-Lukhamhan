import { expect, test } from 'bun:test';
import { lstat, mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { prepareLocalToolchain } from '../../src/studio/local-toolchain';

test('read-only installer indexes are expanded once into writable app data, without copying packages', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-offline-tools-'));
  try {
    const userData = join(root, 'profile');
    async function installer(name) {
      const resources = join(root, name);
      const arduino = join(resources, 'arduino');
      await mkdir(join(arduino, 'data/packages'), { recursive: true });
      await writeFile(join(arduino, 'data/packages/probe.txt'), name);
      for (const file of ['package_index.json', 'package_index.json.sig']) await writeFile(join(arduino, 'data', file), name);
      await writeFile(join(arduino, 'library_index.json.sig'), name);
      await writeFile(join(arduino, 'library_index.json.gz'), gzipSync(JSON.stringify({ version: name })));
      await writeFile(join(arduino, 'toolchain.json'), name);
      return resources;
    }
    const first = await installer('mount-one');
    const paths = await Promise.all(Array.from({ length: 4 }, () => prepareLocalToolchain(first, userData)));
    expect(new Set(paths).size).toBe(1);
    const data = paths[0];
    expect(JSON.parse(await readFile(join(data, 'library_index.json'), 'utf8'))).toEqual({ version: 'mount-one' });
    if (process.platform === 'win32') expect((await lstat(join(data, 'packages'))).isSymbolicLink()).toBe(false);
    else expect(await realpath(join(data, 'packages'))).toBe(await realpath(join(first, 'arduino/data/packages')));
    expect(await readFile(join(data, 'packages/probe.txt'), 'utf8')).toBe('mount-one');
    expect(await readFile(join(first, 'arduino/data/library_index.json'), 'utf8').catch(() => null)).toBeNull();
    await writeFile(join(data, 'writable-probe'), 'ok');

    // An AppImage gets a different resource mount on the next launch/update.
    const second = await installer('mount-two');
    expect(await prepareLocalToolchain(second, userData)).toBe(data);
    if (process.platform !== 'win32') expect(await realpath(join(data, 'packages'))).toBe(await realpath(join(second, 'arduino/data/packages')));
    expect(await readFile(join(data, 'packages/probe.txt'), 'utf8')).toBe('mount-two');
    expect(JSON.parse(await readFile(join(data, 'library_index.json'), 'utf8'))).toEqual({ version: 'mount-two' });
  } finally { await rm(root, { recursive: true, force: true }); }
});
