import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, cp, lstat, mkdir, readFile, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

let prepared: { key: string; value: Promise<string> } | undefined;

/** Arduino reads immutable packages from the installer and writes indexes/cache to app data. */
export function prepareLocalToolchain(resources: string, userData: string): Promise<string> {
  const root = resolve(resources, 'arduino');
  const data = resolve(userData, 'arduino-runtime', 'data');
  const key = JSON.stringify([root, data]);
  if (prepared?.key === key) return prepared.value;
  const value = initialize(root, data).catch(error => {
    if (prepared?.key === key) prepared = undefined;
    throw error;
  });
  prepared = { key, value };
  return value;
}

async function initialize(root: string, data: string) {
  const version = await readFile(join(root, 'toolchain.json'), 'utf8');
  await mkdir(data, { recursive: true });
  const packages = join(data, 'packages');
  const bundled = join(root, 'data', 'packages');
  const info = await lstat(packages).catch(() => null);
  const prior = await readFile(join(data, 'toolchain.json'), 'utf8').catch(() => '');
  if (!info || info.isSymbolicLink()) {
    if (await readlink(packages).catch(() => '') !== bundled) {
      if (info) await rm(packages, { force: true });
      try {
        // Junctions do not require Windows Developer Mode or administrator access.
        await symlink(bundled, packages, process.platform === 'win32' ? 'junction' : 'dir');
      } catch (error) {
        if (!['EPERM', 'ENOTSUP', 'EINVAL'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
        await cp(bundled, packages, { recursive: true });
      }
    }
  } else if (prior !== version) {
    // Filesystems without directory links keep a managed copy, refreshed on upgrade.
    await rm(packages, { recursive: true, force: true });
    await cp(bundled, packages, { recursive: true });
  }
  for (const name of ['package_index.json', 'package_index.json.sig', 'library_index.json.sig']) {
    const source = name.startsWith('library_') ? join(root, name) : join(root, 'data', name);
    if (prior !== version || !await lstat(join(data, name)).catch(() => null)) await copyFile(source, join(data, name));
  }
  const index = join(data, 'library_index.json');
  if (prior !== version || !await lstat(index).catch(() => null)) {
    const temporary = index + '.tmp';
    try {
      await pipeline(createReadStream(join(root, 'library_index.json.gz')), createGunzip(), createWriteStream(temporary));
      await rename(temporary, index);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  await writeFile(join(data, 'toolchain.json'), version);
  return data;
}
