import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pruneRuntime, verifyRuntime } from './runtime-files.mjs';

test('only runtime files, required headers and notices survive staging', () => {
  const root = mkdtempSync(join(tmpdir(), 'runtime-check-'));
  const keep = [
    'server.js',
    'node_modules/demo/package.json',
    '.next/server/app/studio/page.js',
    'public/language/tree-sitter-cpp.wasm',
    'node_modules/demo/src/index.js',
  ];
  const omit = [
    '.env.local',
    'node_modules/demo/.env.production',
    'node_modules/demo/foo.spec.js',
    'node_modules/demo/tests/data.js',
    'node_modules/demo/README.md',
    'src/secret.ts',
    'public/demo.sc',
    '.next/server/a.js.map',
  ];
  try {
    for (const name of [...keep, ...omit, 'node_modules/demo/LICENSE.md']) {
      const file = join(root, name);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'test');
    }
    assert.throws(() => verifyRuntime(root), /Unexpected development file/);
    pruneRuntime(root, true);
    verifyRuntime(root);
    for (const name of omit) assert.ok(!existsSync(join(root, name)), name);
    for (const name of [...keep, 'node_modules/demo/LICENSE.md.txt'])
      assert.ok(existsSync(join(root, name)), name);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
