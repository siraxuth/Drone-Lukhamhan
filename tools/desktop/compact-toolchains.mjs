import { existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

export function toolchainBytes(root) {
  const info = lstatSync(root);
  if (info.isSymbolicLink()) return 0;
  return info.isDirectory() ? readdirSync(root).reduce((n, name) => n + toolchainBytes(join(root, name)), 0) : info.size;
}

export function compactToolchains(resources) {
  const before = toolchainBytes(resources);
  const arduino = join(resources, 'arduino');
  // A compile/debug run may have recreated the uncompressed index in the build cache.
  if (!existsSync(join(arduino, 'library_index.json.gz'))) throw new Error('Bundled library index is missing');
  for (const name of ['library_index.json', 'library_index.json.sig', 'tmp'])
    rmSync(join(arduino, 'data', name), { recursive: true, force: true });

  const tools = join(arduino, 'data/packages/arduino/tools/avr-gcc');
  for (const version of readdirSync(tools)) {
    const gcc = join(tools, version);
    const executable = join(gcc, 'bin', process.platform === 'win32' ? 'avr-g++.exe' : 'avr-g++');
    const query = args => {
      const result = spawnSync(executable, args, { encoding: 'utf8', windowsHide: true });
      if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr);
      return result.stdout.trim();
    };
    const selected = query(['-mmcu=atmega328p', '-print-multi-directory']);
    if (!/^[\w/-]+$/.test(selected) || selected.includes('..')) throw new Error('Invalid Nano multilib directory');
    const unused = query(['-print-multi-lib']).split(/\r?\n/).map(line => line.split(';')[0])
      .filter(name => name !== '.' && name !== selected && !selected.startsWith(name + '/'));
    const libraries = join(gcc, 'lib/gcc/avr');
    // The installed C/C++ compiler does not build GCC plugins or run its self-tests.
    for (const v of readdirSync(libraries))
      rmSync(join(libraries,v,'plugin/include'), { recursive:true, force:true });
    for (const base of [join(gcc, 'avr/lib'), ...readdirSync(libraries).map(name => join(libraries, name))]) {
      for (const name of unused) {
        if (!/^[\w/-]+$/.test(name) || name.includes('..')) throw new Error('Invalid AVR multilib directory');
        rmSync(join(base, name), { recursive: true, force: true });
      }
    }
  }
  const clang = join(resources, 'language/lib/clang');
  for (const version of readdirSync(clang)) {
    // clangd needs builtin headers, not sanitizer/linker runtimes for host programs.
    rmSync(join(clang, version, 'lib'), { recursive: true, force: true });
  }
  if (process.platform === 'linux') {
    const executable = join(resources, 'language/bin/clangd');
    const stripped = spawnSync('strip', ['--strip-unneeded', executable]);
    if (stripped.status !== 0) throw new Error('Could not strip Linux clangd debug symbols');
    if (spawnSync(executable, ['--version']).status !== 0) throw new Error('Packaged clangd failed startup');
  }
  return { before, after: toolchainBytes(resources) };
}
