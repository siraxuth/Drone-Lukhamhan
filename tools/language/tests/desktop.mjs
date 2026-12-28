import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import WebSocket from 'ws';
import { validateBundledModels } from '../../desktop/test-models.mjs';
const root = resolve(process.env.DRONE_TEST_WEBAPP || '.next/standalone');
const data = await mkdtemp(join(tmpdir(), 'studio-desktop-probe-'));
const key = randomBytes(32).toString('hex');
let child;
let origin;
let cookie;
let errorLog = '';
const stop = async () => {
  if (!child) return;
  if (child.exitCode !== null || child.signalCode !== null) {
    child = undefined;
    return;
  }
  const running = child;
  child = undefined;
  const exited = once(running, 'exit');
  const signal = name => {
    try {
      if (process.platform === 'win32') running.kill(name);
      else process.kill(-running.pid, name);
    } catch (error) { if (error.code !== 'ESRCH') throw error; }
  };
  signal('SIGTERM');
  const timer = setTimeout(() => signal('SIGKILL'), 3000);
  await exited;
  clearTimeout(timer);
  signal('SIGKILL');
};
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{void stop().finally(()=>rm(data,{recursive:true,force:true})).finally(()=>process.exit(143));});
async function start() {
  const reserved = createServer();
  reserved.listen(0, '127.0.0.1');
  await once(reserved, 'listening');
  const port = reserved.address().port;
  await new Promise((r) => reserved.close(r));
  origin = `http://127.0.0.1:${port}`;
  child = spawn(process.env.DRONE_TEST_NODE || process.execPath, ['--max-old-space-size=384', '--max-semi-space-size=8', join(root, 'server.js')], {
    cwd: root,
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOSTNAME: '127.0.0.1',
      PORT: String(port),
      DRONE_STUDIO_LOCAL: '1',
      DRONE_STUDIO_LOCAL_KEY: key,
      DRONE_STUDIO_TICKET: key.slice(0,32),
      DRONE_STUDIO_RESOURCES: resolve(process.env.DRONE_TEST_RESOURCES || '.desktop-resources'),
      DRONE_STUDIO_USER_DATA: data,
      BETTER_AUTH_URL: origin,
      NEXT_PUBLIC_SITE_URL: origin,
      BETTER_AUTH_SECRET: key,
      NEXT_TELEMETRY_DISABLED: '1',
      DATABASE_URL: 'postgresql://offline:offline@no-database.invalid/offline',
      STUDIO_ARDUINO_CLI: 'not-a-system-compiler',
      STUDIO_ARDUINO_CONFIG: 'not-a-system-config',
      NEXT_PUBLIC_STUDIO_LSP_URL: 'wss://no-gateway.invalid',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.on('data', (b) => {
    errorLog += b.toString().slice(-2000);
  });
  const deadline = Date.now() + 20000;
  while (true) {
    try {
      await fetch(origin + '/api/studio/local-workspace');
      break;
    } catch {
      if (Date.now() > deadline)
        throw new Error('Standalone did not start: ' + errorLog);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const unauthorized = await fetch(origin + '/api/studio/firmware/source');
  if (unauthorized.status !== 401) throw new Error('Missing desktop session accepted');
  const invalid = await fetch(origin + '/api/studio/local-session?ticket=invalid', {redirect:'manual'});
  if (invalid.status !== 404) throw new Error('Invalid launch ticket accepted');
  const login = await fetch(origin + '/api/studio/local-session?ticket=' + key.slice(0,32), {redirect:'manual'});
  if (login.status !== 303 || login.headers.get('location') !== '/studio') throw new Error('Local launch failed');
  cookie = login.headers.get('set-cookie').split(';')[0];
}
async function request(path, init = {}) {
  return fetch(origin + path, {
    ...init,
    headers: { Cookie: cookie, Origin: origin, ...init.headers },
  });
}
try {
  await validateBundledModels(join(root, 'public'));
  await start();
  const studio = await request('/studio');
  if (!studio.ok || !(await studio.text()).includes('data-studio-shell'))
    throw new Error('Studio did not render its workspace shell');
  for (const path of ['/simulator', '/docs', '/docs/code/first-flight', '/blockly/sprites.svg', '/blockly/handopen.cur', '/downloads/drone_sanam5/protocol.cpp', '/rescue/decoders/draco/draco_wasm_wrapper.js', '/rescue/decoders/draco/draco_decoder.wasm', '/models/drone-landing.glb', '/models/accessories.glb']) {
    const response = await request(path);
    if (!response.ok || !new URL(response.url).pathname.startsWith(path)) throw new Error('Local page/asset failed: ' + path + ' ' + response.status);
    await response.arrayBuffer();
  }
  const lesson = await request('/docs/dronelightshow/install-blender');
  if (!lesson.ok || !(await lesson.text()).includes('/desktop-docs/lettering/blender-download.webp')) throw new Error('Docs used remote lesson media');
  for (const path of ['/desktop-docs/lettering/blender-download.webp', '/desktop-docs/lettering/collections-startup-poster.webp']) {
    const asset = await request(path, { method: 'HEAD' });
    if (!asset.ok || Number(asset.headers.get('content-length')) <= 0) throw new Error('Offline lesson media is missing: ' + path);
  }
  const simulatorSaved = await request('/api/simulator/workspace', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'offline-probe', drafts: { 'offline-probe': '// offline-simulator-durable-proof' }, style: 'any', editorMode: 'blocks', blockPrograms: {} }),
  });
  if (!simulatorSaved.ok) throw new Error('Simulator did not save without a database');
  const compile = await request('/api/studio/firmware', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceKind: 'cpp', config: {},
      source: '#include "Custom.hpp"\n#include <math.h>\nvoid setup(){drone.beginDefault();for(int i=0;i<3;i++){int r=127.5*(sin(i*.01)+1);drone.ledColor(PORT5,r,255,0);delay(10);}customServo();}\nvoid loop(){drone.onKeyTap(Arduino::KEY_1,key1,key1Double);drone.poll();} void key1(){drone.ledColor(PORT5,0,255,0);} void key1Double(){drone.ledClear(PORT5);}',
      firmwareSource: { 'Custom.hpp': '#pragma once\ninline void customServo(){drone.servoRelease(PORT1,1520);}\n' },
    }),
  });
  const compiled = await compile.json();
  if (!compile.ok || !compiled.hex?.startsWith(':') || !compiled.logs?.some(line => line.includes('Sketch uses')))
    throw new Error('Desktop compiler failed: ' + JSON.stringify(compiled));
  if (compiled.logs.some(line => /Downloading|Error initializing instance|read-only file system/i.test(line)))
    throw new Error('Compiler tried to repair or download its offline toolchain: ' + compiled.logs.join('\n'));
  const invalid = await request('/api/studio/firmware', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sourceKind: 'cpp', config: {}, source: 'void setup(){this_is_not_valid_cpp;} void loop(){}' }),
  });
  const rejected = await invalid.json();
  if (invalid.ok || !rejected.logs?.some(line => line.includes('this_is_not_valid_cpp')) || rejected.hex)
    throw new Error('Desktop compiler did not report actual C++ diagnostics');
  console.log('Desktop compile-only API passed: bundled Arduino CLI, multi-file C++, LED/math/servo, real compiler diagnostics; no serial port used.');
  const bytes = Buffer.alloc(134);
  bytes.writeUInt32LE(1, 80);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const saved = await request('/api/studio/local-workspace?asset=' + hash, {
    method: 'PUT',
    headers: { 'X-Asset-Type': 'stl', 'X-Asset-Name': 'probe.stl' },
    body: bytes,
  });
  if (!saved.ok)
    throw new Error(
      'Asset save failed: ' + saved.status + ' ' + (await saved.text()),
    );
  const blueprint = {
    version: 1,
    id: 'probe-drone',
    name: 'Probe',
    revision: 0,
    modules: [],
    profile: 'physical',
    drag: 0.12,
    motorResponseMs: 80,
  };
  const project = { id: 'probe-project', name: 'Probe', blueprint };
  const projectSaved = await request('/api/studio/local-workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(project),
  });
  if (!projectSaved.ok) throw new Error('Project save failed');
  const session = await request('/api/studio/language/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const payload = await session.json();
  if (!session.ok) throw new Error('Language session failed: ' + payload.error);
  if (new URL(payload.url).hostname !== '127.0.0.1') throw new Error('Desktop language service used a remote gateway');
  const ws = new WebSocket(payload.url);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Packaged clangd did not become ready')),
      15000,
    );
    ws.on('error', reject);
    ws.on('open', () =>
      ws.send(
        JSON.stringify({
          kind: 'open',
          files: {
            ...payload.runtimeFiles,
            'Main.ino':
              'void setup(){drone.beginDefault();}\nvoid loop(){drone.poll();}\n',
          },
        }),
      ),
    );
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.kind === 'ready') {
        ws.send(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
              processId: null,
              rootUri: 'file:///workspace',
              capabilities: {},
            },
          }),
        );
      }
      if (m.kind === 'error') {
        clearTimeout(timer);
        reject(new Error(m.message));
      }
      if (m.id === 1) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  ws.close();
  const first = origin;
  await stop();
  await start();
  if (origin === first) throw new Error('The test must use a new desktop port');
  const restored = await request('/api/studio/local-workspace?asset=' + hash);
  if (
    !restored.ok ||
    createHash('sha256')
      .update(Buffer.from(await restored.arrayBuffer()))
      .digest('hex') !== hash
  )
    throw new Error('Asset did not survive port change');
  const projects = await (await request('/api/studio/local-workspace')).json();
  if (!projects.some((p) => p.id === project.id))
    throw new Error('Project did not survive port change');
  const restoredSimulator = await request('/simulator');
  if (!restoredSimulator.ok || !(await restoredSimulator.text()).includes('offline-simulator-durable-proof'))
    throw new Error('Simulator draft did not survive local server restart');
  const denied = await fetch(origin + '/api/studio/local-workspace', {
    headers: { Cookie: cookie, Origin: 'https://other.example' },
  });
  if (denied.status !== 404)
    throw new Error('Cross-origin desktop access was not denied');
  if (/read-only file system|EROFS|Failed to update prerender cache/i.test(errorLog))
    throw new Error('Desktop wrote to its read-only installation: ' + errorLog);
  console.log(
    'Packaged desktop API passed: local session, model/project persistence across port changes, clangd startup and origin isolation.',
  );
} catch (error) {
  console.error(errorLog.slice(-6000));
  throw error;
} finally {
  await stop();
  await rm(data, { recursive: true, force: true });
}
