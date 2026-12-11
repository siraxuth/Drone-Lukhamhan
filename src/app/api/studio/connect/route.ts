import { createHash, randomBytes } from 'node:crypto';
import { db } from '@/lib/db';
import { getSession } from '@/lib/session';
import { isAllowedEmail } from '@/lib/school';
import { cloudCors, deviceToken } from '@/lib/studio-cloud-auth';
export const runtime = 'nodejs';
const attempts = new Map<string, { count: number; until: number }>();
export function OPTIONS(request: Request) {
  return cloudCors(request, new Response(null, { status: 204 }));
}
export async function POST(request: Request) {
  const reply = (body: unknown, status = 200) =>
    cloudCors(
      request,
      Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } }),
    );
  try {
    const ip =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for') ||
      'local';
    for (const [key, value] of attempts)
      if (value.until < Date.now()) attempts.delete(key);
    const limit = attempts.get(ip) ?? { count: 0, until: Date.now() + 60000 };
    limit.count++;
    attempts.set(ip, limit);
    if (limit.count > 60) return reply({ error: 'ลองใหม่อีกครั้งในหนึ่งนาที' }, 429);
    const body = await request.json();
    if (body.action === 'start') {
      const secret = randomBytes(32).toString('hex');
      const code = randomBytes(5).toString('hex').toUpperCase();
      const link = await db.studioDeviceLink.create({
        data: {
          code,
          secretHash: createHash('sha256').update(secret).digest('hex'),
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      return reply({
        id: link.id,
        code,
        secret,
        url: new URL(
          '/studio/connect?code=' + code,
          process.env.NEXT_PUBLIC_SITE_URL || request.url,
        ).href,
      });
    }
    if (body.action === 'poll') {
      if (typeof body.id !== 'string' || typeof body.secret !== 'string')
        return reply({ error: 'คำขอไม่ถูกต้อง' }, 400);
      const link = await db.studioDeviceLink.findUnique({
        where: { id: body.id },
      });
      if (
        !link ||
        link.expiresAt.getTime() < Date.now() ||
        createHash('sha256').update(body.secret).digest('hex') !==
          link.secretHash
      )
        return reply({ error: 'หมดเวลาหรือรหัสไม่ตรง' }, 403);
      return reply(
        link.userId ? { token: deviceToken(link) } : { pending: true },
      );
    }
    if (body.action === 'approve') {
      const session = await getSession();
      if (!session || !isAllowedEmail(session.user.email))
        return reply({ error: 'เข้าสู่ระบบด้วยบัญชีโรงเรียนก่อน' }, 401);
      if (typeof body.code !== 'string')
        return reply({ error: 'รหัสไม่ถูกต้อง' }, 400);
      const changed = await db.studioDeviceLink.updateMany({
        where: { code: body.code, userId: null, expiresAt: { gt: new Date() } },
        data: {
          userId: session.user.id,
          expiresAt: new Date(Date.now() + 30 * 86400000),
        },
      });
      return changed.count
        ? reply({ ok: true })
        : reply({ error: 'รหัสหมดอายุหรืออนุมัติไปแล้ว' }, 400);
    }
    return reply({ error: 'คำสั่งไม่ถูกต้อง' }, 400);
  } catch {
    return reply(
      { error: 'บริการเชื่อมบัญชียังไม่พร้อม · ตรวจ migration ของ Studio' },
      503,
    );
  }
}
