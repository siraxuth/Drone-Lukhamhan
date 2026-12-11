import { readHex } from './serial';

export type CompilationArtifact = { job: string; hex: string; logs: string[] };

export class StudioCompileError extends Error {
  constructor(message: string, readonly logs: string[] = []) {
    super(message);
    this.name = 'StudioCompileError';
  }
}

/** Both the website and the desktop's local server expose this compiler endpoint. */
export async function compileStudioJob(job: string, request: typeof fetch = fetch): Promise<CompilationArtifact> {
  const response = await request('/api/studio/firmware', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: job,
  });
  let result: { hex?: unknown; logs?: unknown; error?: unknown };
  try {
    result = await response.json();
    if (!result || typeof result !== 'object') throw new Error('Invalid compiler response');
  } catch {
    throw new StudioCompileError(`ไม่ได้รับผลคอมไพล์ที่ถูกต้อง (HTTP ${response.status}) · ตรวจการเชื่อมต่อและเข้าสู่ระบบอีกครั้ง`);
  }
  const logs = Array.isArray(result.logs) ? result.logs.filter((line): line is string => typeof line === 'string') : [];
  if (!response.ok) throw new StudioCompileError(typeof result.error === 'string' ? result.error : 'คอมไพล์ไม่สำเร็จ', logs);
  if (typeof result.hex !== 'string') throw new StudioCompileError('คอมไพเลอร์ไม่ส่งไฟล์ HEX กลับมา', logs);
  try { readHex(result.hex); }
  catch (error) { throw new StudioCompileError((error as Error).message, logs); }
  return { job, hex: result.hex, logs: [...logs, 'คอมไพล์สำเร็จ · Arduino Nano · ATmega328P'] };
}
