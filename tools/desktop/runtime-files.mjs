import { lstatSync, readdirSync, rmSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const nonRuntime =
  /^(?:\.env(?:\..*)?|\.git(?:hub|ignore|attributes)?|\.vscode|\.idea|\.DS_Store|__tests__|__mocks__|tests?|specs?|examples?|fixtures?|benchmarks?|coverage|CHANGELOG(?:\..*)?|README(?:\..*)?|tsconfig.*\.json|(?:package-lock|bun\.lockb?|yarn\.lock|pnpm-lock\.yaml))$/i;
const sourceOnly =
  /(?:\.(?:mdx?|map|nft\.json|tsbuildinfo|test|spec|sc|step|stp|blend|bak|log|pem|pfx|key)|\.(?:spec|test)\.[cm]?[jt]sx?|\.d\.[cm]?ts)$/i;
export function pruneRuntime(root, web = false) {
  let bytes = 0,
    files = 0;
  function walk(path, discard = false) {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const name = entry.name;
      const full = join(path, name);
      const remove =
        discard ||
        nonRuntime.test(name) ||
        sourceOnly.test(name) ||
        (web &&
          path === root &&
          !['.next', 'server.js', 'desktop', 'node_modules', 'package.json', 'public'].includes(name));
      if (entry.isSymbolicLink()) {
        if (remove) rmSync(full, { force: true });
        continue;
      }
      if (entry.isDirectory()) {
        walk(full, remove);
        if (remove) rmSync(full, { recursive: true, force: true });
      } else if (remove) {
        // Keep third-party legal notices even when distributed as markdown.
        if (!discard && /^(license|licence|notice|copying|copyright)([-.].*)?\.md$/i.test(name)) {
          renameSync(full, full + '.txt');
          continue;
        }
        bytes += lstatSync(full).size;
        files++;
        rmSync(full, { force: true });
      }
    }
  }
  if (web) {
    // The desktop proxy accepts these pages only. Drop sibling HTML, RSC,
    // segment directories and client manifests for the website routes.
    const app = join(root, '.next/server/app');
    if (existsSync(app)) {
      for (const file of readdirSync(app)) {
        if (
          !/^(?:_global-error|_not-found|\(auth\)|docs|studio|simulator|api|icon|apple-icon|manifest)(?:\.|$)/.test(
            file,
          )
        )
          rmSync(join(app, file), { recursive: true, force: true });
      }
    }
    for (const file of [
      '.next/server/app/api/img',
      '.next/server/app/api/media',
      '.next/server/app/api/upload',
      'node_modules/next/dist/experimental/testmode',
    ]) {
      rmSync(join(root, file), { recursive: true, force: true });
    }
  }
  if (existsSync(root)) walk(root);
  return { bytes, files };
}

// Fail the release even when a later build step reintroduces excluded files.
export function verifyRuntime(root) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (nonRuntime.test(entry.name) || sourceOnly.test(entry.name)) {
      throw new Error(`Unexpected development file in desktop package: ${full}`);
    }
    if (entry.isDirectory()) verifyRuntime(full);
  }
}
