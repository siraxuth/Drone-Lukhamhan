import { readFile, mkdir, writeFile, chmod, access } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { spawnSync } from 'node:child_process';
const releases = JSON.parse(
  await readFile(
    new URL('../language/clangd-releases.json', import.meta.url),
    'utf8',
  ),
);
const target = releases[process.platform];
if (!target) throw new Error('clangd platform is not supported');
const root = '.desktop-resources/language';
const executable = join(
  root,
  'bin',
  process.platform === 'win32' ? 'clangd.exe' : 'clangd',
);
let cached = false;
try {
  cached = (await readFile(join(root, 'version'), 'utf8')) === releases.version;
  await access(executable);
} catch {
  cached = false;
}
if (!cached) {
  const url = `https://github.com/clangd/clangd/releases/download/${releases.version}/${target.file}`;
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Could not download clangd: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== target.sha256)
    throw new Error('clangd archive checksum mismatch');
  const files = unzipSync(bytes);
  for (const [name, data] of Object.entries(files)) {
    if (!data.length) continue;
    const relative = name.split('/').slice(1).join('/');
    if (!relative || relative.includes('..')) continue;
    const path = join(root, relative);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, data);
    if (relative.startsWith('bin/') && process.platform !== 'win32')
      await chmod(path, 0o755);
  }
  await writeFile(join(root, 'version'), releases.version);
}
const probe = spawnSync(executable, ['--version'], { encoding: 'utf8' });
if (
  probe.error ||
  probe.status !== 0 ||
  !probe.stdout.includes(releases.version)
)
  throw new Error(
    'Bundled clangd cannot run on this platform: ' +
      (probe.error?.message ?? probe.stderr),
  );
await mkdir('public/language', { recursive: true });
for (const [source, destination] of [
  [
    'node_modules/@vscode/tree-sitter-wasm/wasm/tree-sitter-cpp.wasm',
    'public/language/tree-sitter-cpp.wasm',
  ],
  [
    'node_modules/web-tree-sitter/web-tree-sitter.wasm',
    'public/language/web-tree-sitter.wasm',
  ],
]) {
  await writeFile(destination, await readFile(source));
}
for (const [source, destination] of [
  [
    'node_modules/web-tree-sitter/LICENSE',
    'public/language/LICENSE-web-tree-sitter.txt',
  ],
  [
    'node_modules/@vscode/tree-sitter-wasm/LICENSE',
    'public/language/LICENSE-tree-sitter-cpp.txt',
  ],
])
  await writeFile(destination, await readFile(source));
await writeFile(
  join(root, 'LLVM-NOTICE.txt'),
  `clangd ${releases.version}\nhttps://github.com/clangd/clangd\nLicensed under Apache-2.0 WITH LLVM-exception. See LICENSE files included in this directory.\n`,
);
console.log(
  `Bundled clangd ${releases.version} with headers and license notices.`,
);
