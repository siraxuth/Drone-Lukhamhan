import { cpSync, lstatSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Tauri resource globs omit symlinks, including Turbopack's hashed module aliases. */
export function materializeModules(directory) {
  for (const name of readdirSync(directory)) {
    const entry = join(directory, name);
    const info = lstatSync(entry);
    if (info.isSymbolicLink()) {
      const source = realpathSync(entry);
      rmSync(entry, { recursive: true, force: true });
      cpSync(source, entry, { recursive: true, dereference: true });
    } else if (info.isDirectory()) materializeModules(entry);
  }
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '')).href) materializeModules(process.argv[2]);
