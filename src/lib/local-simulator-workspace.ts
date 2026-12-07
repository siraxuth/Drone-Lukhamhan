import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

function workspacePath(userId: string) {
  const base = process.env.DRONE_STUDIO_USER_DATA || tmpdir();
  const filename = `${createHash('sha256').update(userId).digest('hex')}.json`;
  return join(base, 'simulator-workspaces', filename);
}

export async function readLocalSimulatorWorkspace(userId: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(workspacePath(userId), 'utf8'));
  } catch {
    return null;
  }
}

export async function writeLocalSimulatorWorkspace(userId: string, data: unknown) {
  const path = workspacePath(userId);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data), { mode: 0o600 });
}
