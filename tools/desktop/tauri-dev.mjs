import { spawn } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';

const bun = process.env.BUN_EXECUTABLE || (process.platform === 'win32' ? 'bun.exe' : 'bun');
const data = resolve('.desktop-cache/dev-user-data');
mkdirSync(data, { recursive: true });
const keyPath = join(data, 'desktop-session.key');
if (!existsSync(keyPath)) writeFileSync(keyPath, randomBytes(32).toString('hex'), { mode: 0o600 });
const child = spawn(bun, ['run', 'dev'], {
  cwd: process.cwd(),
  env: {
    ...process.env, DRONE_STUDIO_LOCAL: '1', HOSTNAME: '127.0.0.1', PORT: '3100',
    DRONE_STUDIO_LOCAL_KEY: readFileSync(keyPath, 'utf8'),
    DRONE_STUDIO_RESOURCES: resolve('.desktop-resources'),
    DRONE_STUDIO_USER_DATA: data,
    NEXT_TELEMETRY_DISABLED: '1',
  },
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
