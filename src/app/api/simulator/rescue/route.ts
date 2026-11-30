import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { mergeCareer, careerEvent, type CareerEvent } from '@/rescue/career';

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return Response.json({}, { status: 401 });
  const userId = session.user.id;
  const body = await request.json().catch(() => null);
  if (body?.userId !== userId) return Response.json({}, { status: 403 });
  const batch = careerEvent.array().max(256).safeParse(body.events);
  if (!batch.success) return Response.json({}, { status: 400 });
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
