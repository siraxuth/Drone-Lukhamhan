import { getSession } from '@/lib/session';
import { mergeCareer, careerEvent, type CareerEvent } from '@/rescue/career';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({}, { status: 401 });
  const userId = session.user.id;
  const body = await request.json().catch(() => null);
  if (body?.userId !== userId) return Response.json({}, { status: 403 });
  const batch = careerEvent.array().max(256).safeParse(body.events);
  if (!batch.success) return Response.json({}, { status: 400 });
  if (process.env.DRONE_STUDIO_LOCAL === '1') {
    const base = process.env.DRONE_STUDIO_USER_DATA || tmpdir();
    const directory = join(base, 'simulator-rescue');
    await mkdir(directory, { recursive: true });
    const filename = `${createHash('sha256').update(userId).digest('hex')}.json`;
    const path = join(directory, filename);
    let events: CareerEvent[] = [];
    let declined: string[] = [];
    try {
      const saved = JSON.parse(await readFile(path, 'utf8')) as { events?: unknown; declined?: unknown };
      const priorEvents = careerEvent.array().safeParse(saved.events);
      if (priorEvents.success) events = priorEvents.data;
      if (Array.isArray(saved.declined)) declined = saved.declined.filter((id): id is string => typeof id === 'string');
    } catch { /* First run or a missing local save. */ }
    const result = mergeCareer(events, declined, batch.data);
    await writeFile(path, JSON.stringify({ events: result.events, declined: result.declined }), { mode: 0o600 });
    return Response.json({ events: result.events, rejected: result.rejected });
  }
  const { db } = await import('@/lib/db');
  const result = await db.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO "RescueCareer" ("userId") VALUES (${userId}) ON CONFLICT DO NOTHING`;
    const [row] = await tx.$queryRaw<
      { events: CareerEvent[]; declined: string[] }[]
    >`SELECT events, declined FROM "RescueCareer" WHERE "userId" = ${userId} FOR UPDATE`;
    const { events, declined, rejected } = mergeCareer(row.events, row.declined, batch.data);
    if (batch.data.length) await tx.rescueCareer.update({ where: { userId }, data: { events, declined } });
    return { events, rejected };
  });
  return Response.json(result);
}
