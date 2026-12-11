import { getSession } from '@/lib/session';
import { isAllowedEmail } from '@/lib/school';
import { buildFirmwareResult } from '@/studio/build';
import type { StudioConfig } from '@/studio/catalog';
import { maxSourceLength, parseProgram, readConfig } from '@/studio/program';

export const runtime = 'nodejs';
export const maxDuration = 90;
let compiling = false;
const compileAttempts = new Map<string, number[]>();

function compileClientKey(request: Request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')
    || 'local';
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || !isAllowedEmail(session.user.email)) return Response.json({ error: 'กรุณาเข้าสู่ระบบด้วยอีเมลโรงเรียน' }, { status: 401 });
  const now = Date.now();
  const key = compileClientKey(request);
  const recent = (compileAttempts.get(key) ?? []).filter(timestamp => now - timestamp < 60_000);
  if (recent.length >= 12) return Response.json({ error: 'คอมไพล์ถี่เกินไป · รอสักครู่แล้วลองใหม่' }, { status: 429 });
  recent.push(now);
  compileAttempts.set(key, recent);
  if (compileAttempts.size > 500) {
    for (const [client, timestamps] of compileAttempts) {
      if (!timestamps.some(timestamp => now - timestamp < 60_000)) compileAttempts.delete(client);
    }
  }
  if (compiling) return Response.json({ error: 'มีงานคอมไพล์อยู่ ลองอีกครั้งเมื่อเสร็จ' }, { status: 429 });

  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'ไม่พบข้อมูลโปรแกรม' }, { status: 400 });
  const decoder = new TextDecoder();
  let text = '';
  let length = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    length += chunk.value.byteLength;
    if (length > 6_000_000) {
      await reader.cancel();
      return Response.json({ error: 'ข้อมูลโปรแกรมมีขนาดใหญ่เกินไป' }, { status: 413 });
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  text += decoder.decode();
  let program: Parameters<typeof buildFirmwareResult>[0];
  let config: StudioConfig, firmwareSource: Record<string, string> | undefined;
  try {
    const body = JSON.parse(text);
    if (body.servoTuningOnly === true) program = [];
    else {
      if (typeof body.source !== 'string' || !body.source.trim() || body.source.length > maxSourceLength) throw new Error('ข้อมูลโปรแกรมไม่ถูกต้อง');
      if (body.sourceKind === 'cpp') program = { source: body.source };
      else {
        program = parseProgram(body.source);
        if (!program.some(mission => mission.steps.length || mission.setupSteps?.length)) throw new Error('เพิ่มคำสั่งอย่างน้อยหนึ่งคำสั่งก่อนคอมไพล์');
      }
    }
    config = readConfig(body.config);
    if (body.firmwareSource !== undefined) {
      if (!body.firmwareSource || typeof body.firmwareSource !== 'object' || Array.isArray(body.firmwareSource)) throw new Error('ซอร์สเฟิร์มแวร์ไม่ถูกต้อง');
      firmwareSource = body.firmwareSource as Record<string, string>;
    }
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'ข้อมูลโปรแกรมไม่ถูกต้อง' }, { status: 400 });
  }

  if (compiling) return Response.json({ error: 'มีงานคอมไพล์อยู่ ลองอีกครั้งเมื่อเสร็จ' }, { status: 429 });
  compiling = true;
  try {
    const build = await buildFirmwareResult(program, config, firmwareSource, session.user.id);
    return Response.json(build, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Studio firmware build failed', error);
    const failure = error as Error & { logs?: string[] };
    return Response.json({ error: 'คอมไพล์ไม่สำเร็จ · ตรวจข้อความคอมไพล์ด้านล่าง', logs: failure.logs ?? [failure.message] }, { status: 503 });
  } finally {
    compiling = false;
  }
}
