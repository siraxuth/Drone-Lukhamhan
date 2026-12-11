import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, cp, link, lstat, mkdir, readFile, readdir, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises';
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
  let info = await lstat(packages).catch(() => null);
  const prior = await readFile(join(data, 'toolchain.json'), 'utf8').catch(() => '');
  if (process.platform === 'win32') {
    // Arduino CLI's Go package scanner cannot traverse Windows junctions reliably.
    if (info?.isSymbolicLink()) {
      await rm(packages, { force: true });
      info = null;
    }
    if (!info || prior !== version) {
      await rm(packages, { recursive: true, force: true });
      await materializePackages(bundled, packages);
    }
  } else if (!info || info.isSymbolicLink()) {
    if (await readlink(packages).catch(() => '') !== bundled) {
      if (info) await rm(packages, { force: true });
      try {
        await symlink(bundled, packages, 'dir');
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

async function materializePackages(source: string, target: string): Promise<void> {
  await mkdir(target, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) await materializePackages(from, to);
    else if (entry.isSymbolicLink()) await cp(from, to, { recursive: true, dereference: true });
    else {
      try { await link(from, to); }
      catch (error) {
        if (!['EXDEV', 'EPERM', 'ENOTSUP', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
        await copyFile(from, to);
      }
    }
  }
}
