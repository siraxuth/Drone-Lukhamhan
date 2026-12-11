import { readFile as readExistingFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { spawn, spawnSync } from 'node:child_process';
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, readdir } from 'node:fs/promises';
import { join, dirname, resolve, relative, isAbsolute } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
export function languageTicket(secret, user) {
  const payload = Buffer.from(
    JSON.stringify({ user, expires: Date.now() + 60000, id: randomUUID() }),
  ).toString('base64url');
  return (
    payload +
    '.' +
    createHmac('sha256', secret).update(payload).digest('base64url')
  );
}
function verify(secret, token) {
  try {
    const [body, signature] = token.split('.');
    const expected = createHmac('sha256', secret).update(body).digest();
    const received = Buffer.from(signature, 'base64url');
    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    )
      return null;
    const value = JSON.parse(Buffer.from(body, 'base64url'));
    return value.expires > Date.now() ? value : null;
  } catch {
    return null;
  }
}
export function validSourcePath(name) {
  return (
    typeof name === 'string' &&
    name.length <= 180 &&
    !name.split('/').some((p) => !p || p === '.' || p === '..') &&
    !name.includes('\\') &&
    /^[\w./-]+\.(ino|cpp|hpp|h)$/.test(name)
  );
}
async function subdir(path) {
  const rows = await readdir(/* turbopackIgnore: true */ path, {
    withFileTypes: true,
  }).catch(() => []);
  return rows
    .filter((r) => r.isDirectory())
    .map((r) => join(path, r.name))
    .sort()
    .at(-1);
}
async function writeChanged(path, text) {
  if (
    (await readExistingFile(/* turbopackIgnore: true */ path, 'utf8').catch(
      () => null,
    )) !== text
  )
    await writeFile(path, text);
}
export async function prepareLanguageFiles(root, files, toolchain) {
  let bytes = 0;
  const names = Object.keys(files);
  if (names.length > 100) throw new Error('รองรับไม่เกิน 100 ไฟล์');
  for (const [name, source] of Object.entries(files)) {
    if (!validSourcePath(name) || typeof source !== 'string')
      throw new Error('ชื่อไฟล์ C++ ไม่ถูกต้อง');
    bytes += Buffer.byteLength(source);
    if (bytes > 5 * 1024 * 1024) throw new Error('ซอร์สรวมเกิน 5 MB');
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeChanged(path, source);
  }
  const data = join(/* turbopackIgnore: true */ toolchain, 'data');
  const avr = await subdir(join(data, 'packages/arduino/hardware/avr'));
  const gcc = await subdir(join(data, 'packages/arduino/tools/avr-gcc'));
  if (!avr || !gcc) throw new Error('ไม่พบ Arduino AVR core สำหรับวิเคราะห์');
  const includes = [
    join(avr, 'cores/arduino'),
    join(avr, 'variants/eightanaloginputs'),
    join(gcc, 'avr/include'),
  ];
  for (const libraryRoot of [
    join(toolchain, 'user/libraries'),
    join(toolchain, 'libraries'),
    join(avr, 'libraries'),
  ])
    for (const entry of await readdir(/* turbopackIgnore: true */ libraryRoot, {
      withFileTypes: true,
    }).catch(() => [])) {
      if (entry.isDirectory()) {
        includes.push(
          join(libraryRoot, entry.name),
          join(libraryRoot, entry.name, 'src'),
        );
      }
    }
  const commands = names
    .filter((n) => /\.(ino|cpp)$/.test(n))
    .map((name) => ({
      directory: root,
      file: join(root, name),
      arguments: [
        join(
          gcc,
          process.platform === 'win32' ? 'bin/avr-g++.exe' : 'bin/avr-g++',
        ),
        '-x',
        'c++',
        '-std=gnu++11',
        '--target=avr',
        '-mmcu=atmega328p',
        '-DF_CPU=16000000L',
        '-DARDUINO=10819',
        '-DARDUINO_AVR_NANO',
        '-DARDUINO_ARCH_AVR',
        '-Wno-unknown-attributes',
        '-Wno-ignored-attributes',
        // avr-g++ accepts these; clang's analysis of the same sources must not report them
        '-D__STDC_LIMIT_MACROS',
        '-D__STDC_CONSTANT_MACROS',
        '-Wno-macro-redefined',
        '-Wno-tautological-constant-out-of-range-compare',
        ...includes.flatMap((p) => ['-I', p]),
        '-I',
        root,
        ...(name.endsWith('.ino')
          ? [
              '-include',
              'Arduino.h',
              ...(files['DroneEasy.hpp']
                ? ['-include', join(root, 'DroneEasy.hpp')]
                : []),
              '-include',
              join(root, 'StudioAutoDeclarations.hpp'),
            ]
          : []),
        '-c',
        join(root, name),
      ],
    }));
  // config.hpp is a fragment that is only included after protocol.hpp; analyse it that way.
  if (files['config.hpp'] && files['protocol.hpp'] && commands.length) {
    const flags = commands[0].arguments;
    commands.push({
      directory: root,
      file: join(root, 'config.hpp'),
      arguments: [
        ...flags.slice(0, flags.indexOf('-c')).filter((a, i, all) => a !== '-include' && all[i - 1] !== '-include'),
        '-include',
        join(root, 'protocol.hpp'),
        '-c',
        join(root, 'config.hpp'),
      ],
    });
  }
  // Arduino sketches allow functions declared later. Do not inject these into C++ translation units.
  const declarations = Object.entries(files)
    .filter(([n]) => n.endsWith('.ino'))
    .flatMap(([, source]) =>
      [
        ...source.matchAll(
          /^\s*((?:void|bool|int|float|double|long|unsigned\s+long|uint\d+_t|int\d+_t)\s+[A-Za-z_]\w*\s*\([^{};]*\))\s*\{/gm,
        ),
      ].map((m) => m[1] + ';'),
    );
  await writeChanged(
    join(root, 'StudioAutoDeclarations.hpp'),
    '#pragma once\n#include <Arduino.h>\n' + declarations.join('\n'),
  );
  await writeChanged(
    join(root, 'compile_commands.json'),
    JSON.stringify(commands),
  );
  return { gcc, commands };
}
export async function startLanguageService({
  secret,
  host = '127.0.0.1',
  port = 0,
  toolchain,
  clangd = process.env.STUDIO_CLANGD || 'clangd',
  sandbox = false,
  maxSessions = 4,
  desktop = false,
}) {
  const http = createServer((req, res) => {
    res.writeHead(req.url === '/health' ? 200 : 404);
    res.end(req.url === '/health' ? 'ok' : 'not found');
  });
  const server = new WebSocketServer({
    server: http,
    maxPayload: 6 * 1024 * 1024,
  });
  const clients = new Set();
  const usedTickets = new Map();
  server.on('connection', (socket, request) => {
    const ticket = verify(
      secret,
      new URL(request.url, 'http://localhost').searchParams.get('ticket') || '',
    );
    for (const [id, expires] of usedTickets)
      if (expires < Date.now()) usedTickets.delete(id);
    if (
      !ticket ||
      usedTickets.has(ticket.id) ||
      clients.size >= maxSessions ||
      [...clients].filter((c) => c.user === ticket.user).length >= 2
    ) {
      socket.close(1008, 'ไม่มี session หรือ workspace กำลังเปิดอยู่');
      return;
    }
    usedTickets.set(ticket.id, ticket.expires);
    const client = { socket, user: ticket.user };
    clients.add(client);
    let process,
      root,
      buffer = Buffer.alloc(0),
      starting = false;
    let knownFiles = new Set();
    let chain = Promise.resolve();
    let closed = false;
    const notify = (kind, message) => {
      if (socket.readyState === 1)
        socket.send(JSON.stringify({ kind, message }));
    };
    let idle;
    const touch = () => {
      clearTimeout(idle);
      if (!desktop) idle = setTimeout(() => socket.close(1000, 'idle'), 300000);
    };
    touch();
    socket.on('message', (data) => {
      touch();
      chain = chain
        .then(async () => {
          const message = JSON.parse(data.toString());
          if (message.kind === 'open') {
            if (starting) throw new Error('workspace เปิดแล้ว');
            starting = true;
            root = await mkdtemp(join(tmpdir(), 'studio-cpp-'));
            const prepared = await prepareLanguageFiles(
              root,
              message.files,
              toolchain,
            );
            knownFiles = new Set(Object.keys(message.files));
            if (closed) {
              await rm(root, { recursive: true, force: true });
              return;
            }
            const args = [
              '--enable-config=0',
              '--background-index',
              desktop ? '-j=1' : '-j=2',
              ...(desktop ? ['--pch-storage=disk', '--background-index-priority=low', ...(globalThis.process.platform === 'linux' ? ['--malloc-trim'] : [])] : []),
              '--header-insertion=never',
              '--log=error',
              `--query-driver=${join(prepared.gcc, globalThis.process.platform === 'win32' ? 'bin/avr-g++.exe' : 'bin/avr-g++')}`,
              `--compile-commands-dir=${root}`,
            ];
            const env = {
              PATH: processEnvPath(), HOME: root, TMPDIR: root,
              ...(globalThis.process.platform === 'win32' ? {
                SystemRoot: globalThis.process.env.SystemRoot,
                TEMP: root, TMP: root,
              } : {}),
            };
            if (sandbox) {
              const languageRoot = isAbsolute(clangd)
                ? resolve(dirname(clangd), '..')
                : null;
              const binds = [
                '/usr',
                '/lib',
                '/lib64',
                toolchain,
                ...(languageRoot &&
                languageRoot !== '/' &&
                !languageRoot.startsWith('/usr')
                  ? [languageRoot]
                  : []),
              ].flatMap((path) => ['--ro-bind', path, path]);
              process = spawn(
                'bwrap',
                [
                  '--die-with-parent',
                  '--unshare-all',
                  '--clearenv',
                  '--setenv',
                  'PATH',
                  '/usr/bin:/bin',
                  '--setenv',
                  'HOME',
                  root,
                  ...binds,
                  '--tmpfs',
                  '/tmp',
                  '--bind',
                  root,
                  root,
                  '--proc',
                  '/proc',
                  '--dev',
                  '/dev',
                  '--chdir',
                  root,
                  clangd,
                  ...args,
                ],
                { stdio: ['pipe', 'pipe', 'pipe'], env },
              );
            } else
              process = spawn(/* turbopackIgnore: true */ clangd, args, {
                cwd: root,
                stdio: ['pipe', 'pipe', 'pipe'],
                windowsHide: true,
                env,
              });
            client.process = process;
            process.stdout.on('data', (chunk) => {
              buffer = Buffer.concat([buffer, chunk]);
              while (true) {
                const end = buffer.indexOf('\r\n\r\n');
                if (end < 0) break;
                const length = Number(
                  /Content-Length:\s*(\d+)/i.exec(
                    buffer.subarray(0, end).toString(),
                  )?.[1],
                );
                if (!Number.isFinite(length) || length > 16 * 1024 * 1024) {
                  socket.close(1011);
                  break;
                }
                if (buffer.length < end + 4 + length) break;
                const raw = buffer
                  .subarray(end + 4, end + 4 + length)
                  .toString();
                buffer = buffer.subarray(end + 4 + length);
                if (socket.readyState === 1)
                  socket.send(
                    JSON.stringify(mapUris(JSON.parse(raw), root, false)),
                  );
              }
            });
            process.stderr.on('data', (chunk) => {
              client.lastError = chunk.toString().slice(-400);
            });
            process.on('error', (error) => notify('error', error.message));
            process.on('exit', () => {
              notify('error', client.lastError || 'clangd หยุดทำงาน');
              socket.close(1011);
            });
            notify('ready', root);
            return;
          }
          if (!process || !root) throw new Error('workspace ยังไม่พร้อม');
          if (message.kind === 'files') {
            await prepareLanguageFiles(root, message.files, toolchain);
            for (const name of knownFiles)
              if (!(name in message.files) && validSourcePath(name))
                await rm(join(root, name), { force: true });
            knownFiles = new Set(Object.keys(message.files));
            return;
          }
          // Only standard language requests, not arbitrary shell/build commands.
          if (message.method === 'studio/readFile') {
            const virtual = 'file:///workspace/';
            const inWorkspace = message.params.uri.startsWith(virtual);
            const name = inWorkspace
              ? decodeURIComponent(message.params.uri.slice(virtual.length))
              : '';
            if (inWorkspace && !validSourcePath(name))
              throw new Error('ชื่อไฟล์ไม่ถูกต้อง');
            const path = inWorkspace
              ? join(root, name)
              : fileURLToPath(message.params.uri);
            const outside = relative(resolve(toolchain), path);
            if (
              (!inWorkspace &&
                (outside.startsWith('..') || isAbsolute(outside))) ||
              !/\.(h|hpp|inc)$/.test(path)
            )
              throw new Error('ไฟล์อยู่นอกโปรเจกต์หรือ toolchain');
            const { readFile } = await import('node:fs/promises');
            const text = await readFile(path, 'utf8');
            socket.send(
              JSON.stringify({
                jsonrpc: '2.0',
                id: message.id,
                result: { text },
              }),
            );
            return;
          }
          if (message.method === 'workspace/executeCommand')
            throw new Error('ไม่อนุญาต executeCommand');
          const raw = Buffer.from(JSON.stringify(mapUris(message, root, true)));
          process.stdin.write(`Content-Length: ${raw.length}\r\n\r\n`);
          process.stdin.write(raw);
        })
        .catch((error) => notify('error', error.message));
    });
    socket.on('close', () => {
      closed = true;
      clearTimeout(idle);
      clients.delete(client);
      process?.kill();
      if (root) void rm(root, { recursive: true, force: true });
    });
  });
  await new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, host, resolve);
  });
  const shutdown = () => {
    globalThis.process.off('SIGTERM', shutdown);
    globalThis.process.off('SIGINT', shutdown);
    for (const client of clients) {
      client.process?.kill();
      client.socket.close();
    }
    server.close();
    http.close();
  };
  globalThis.process.once('SIGTERM', shutdown);
  globalThis.process.once('SIGINT', shutdown);
  return { port: http.address().port, shutdown };
}
function bwrapWorks() {
  if (process.env.STUDIO_LSP_SANDBOX === '0') return false;
  const probe = spawnSync('bwrap', ['--die-with-parent', '--unshare-all', '--ro-bind', '/usr', '/usr', '--ro-bind', '/lib', '/lib', '--ro-bind-try', '/lib64', '/lib64', '--proc', '/proc', '--dev', '/dev', '/usr/bin/true'], { timeout: 5000 });
  if (probe.status === 0) return true;
  console.warn('bwrap unavailable here, running clangd inside the container only:', String(probe.stderr || probe.error || '').trim());
  return false;
}
function processEnvPath() {
  return globalThis.process.env.PATH || '/usr/bin:/bin';
}
if (
  globalThis.process.argv[1] &&
  resolve(globalThis.process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const secret = process.env.STUDIO_LSP_SECRET;
  if (!secret) throw new Error('STUDIO_LSP_SECRET is required');
  await startLanguageService({
    secret,
    host: '0.0.0.0',
    port: Number(process.env.PORT || 3101),
    toolchain: process.env.STUDIO_TOOLCHAIN_ROOT || '/opt/arduino',
    // Docker/Podman block the namespaces bwrap needs; the read-only, non-root,
    // memory/pid-limited container is then the sandbox.
    sandbox: bwrapWorks(),
    maxSessions: Number(process.env.STUDIO_LSP_MAX_SESSIONS || 4),
  });
}

function mapUris(value, root, toReal) {
  const virtual = 'file:///workspace';
  const actual = pathToFileURL(root).href.replace(/\/$/, '');
  const remap = (text) =>
    toReal
      ? text === virtual || text.startsWith(virtual + '/')
        ? actual + text.slice(virtual.length)
        : text
      : text === actual || text.startsWith(actual + '/')
        ? virtual + text.slice(actual.length)
        : text;
  if (Array.isArray(value)) return value.map((v) => mapUris(v, root, toReal));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        remap(key),
        typeof v === 'string' &&
        [
          'uri',
          'targetUri',
          'rootUri',
          'oldUri',
          'newUri',
          'scopeUri',
        ].includes(key)
          ? remap(v)
          : mapUris(v, root, toReal),
      ]),
    );
  return value;
}
