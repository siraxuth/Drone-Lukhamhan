import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const version = process.argv[2];
if (!version) throw new Error('Pass the release version when signing Linux packages');
const root = 'src-tauri/target/release/bundle';
const files = [];
function walk(directory) {
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(deb|rpm|AppImage)$/.test(name)) files.push(path);
  }
}
walk(root);
for (const extension of ['deb','rpm','AppImage']) {
  const file = files.find(file => file.endsWith(`.${extension}`));
  if (!file) throw new Error(`Linux ${extension} package was not built`);
  if (existsSync(`${file}.sig`)) continue;
  const result = spawnSync(process.env.BUN_EXECUTABLE || 'bun', ['x','tauri','signer','sign','--app-version',version,file], { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw result.error ?? new Error(`Signing failed: ${file}`);
}
