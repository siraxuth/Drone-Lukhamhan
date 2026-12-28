import { getSession } from '@/lib/session';
import { isAllowedEmail } from '@/lib/school';

export async function GET() {
  const session = await getSession();
  if (!session || (process.env.DRONE_STUDIO_LOCAL !== '1' && !isAllowedEmail(session.user.email))) return new Response(null, { status: 401 });
  const expires = Date.now() + 24 * 60 * 60_000;
  return Response.json({ expires, user: session.user.id }, { headers: { 'Cache-Control': 'no-store' } });
}
