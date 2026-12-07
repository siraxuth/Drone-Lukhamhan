import { cookies } from 'next/headers';
import { ALLOWED_DOMAIN, isAllowedEmail } from '@/lib/school';
import { createLocalStudioToken, localStudioCookie, localStudioCookieLifetime } from '@/lib/local-studio-session';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (process.env.DRONE_STUDIO_LOCAL !== '1') return new Response(null, { status: 404 });
  try {
    const body = await request.json() as { email?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!isAllowedEmail(email)) return Response.json({ error: `กรอกอีเมลโรงเรียน @${ALLOWED_DOMAIN}` }, { status: 400 });
    const token = createLocalStudioToken(email);
    (await cookies()).set(localStudioCookie, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      maxAge: localStudioCookieLifetime,
    });
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'เข้าสู่ระบบในเครื่องไม่สำเร็จ' }, { status: 400 });
  }
}

export async function DELETE() {
  if (process.env.DRONE_STUDIO_LOCAL !== '1') return new Response(null, { status: 404 });
  (await cookies()).delete(localStudioCookie);
  return new Response(null, { status: 204 });
}
