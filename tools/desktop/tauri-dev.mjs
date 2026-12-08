import { spawn } from 'node:child_process';

const bun = process.env.BUN_EXECUTABLE || (process.platform === 'win32' ? 'bun.exe' : 'bun');
const child = spawn(bun, ['run', 'dev'], {
  cwd: process.cwd(),
  env: { ...process.env, DRONE_STUDIO_LOCAL: '1', HOSTNAME: '127.0.0.1', PORT: '3100' },
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); else process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
