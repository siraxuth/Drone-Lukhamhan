import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSession } from './auth';
import { isAllowedEmail } from './school';
import { db } from './db';
function key() {
  if (!process.env.BETTER_AUTH_SECRET)
    throw new Error('Missing authentication secret');
  return process.env.BETTER_AUTH_SECRET;
}
export function deviceToken(link: {
  id: string;
  secretHash: string;
  userId: string | null;
}) {
  return (
    link.id +
    '.' +
    createHmac('sha256', key())
      .update(link.id + ':' + link.secretHash + ':' + link.userId)
      .digest('base64url')
  );
}
export async function studioCloudUser(
  request: Request,
): Promise<{ id: string } | null> {
  const bearer = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (bearer) {
    const id = bearer.split('.')[0];
    const link = await db.studioDeviceLink.findUnique({ where: { id } });
    if (!link?.userId || link.expiresAt.getTime() < Date.now()) return null;
    const expected = Buffer.from(deviceToken(link)),
      provided = Buffer.from(bearer);
    if (
      expected.length !== provided.length ||
      !timingSafeEqual(expected, provided)
    )
      return null;
    const user = await db.user.findUnique({
      where: { id: link.userId },
      select: { id: true, email: true },
    });
    return user && isAllowedEmail(user.email) ? { id: user.id } : null;
  }
  const session = await getSession();
  return session && isAllowedEmail(session.user.email)
    ? { id: session.user.id }
    : null;
}
export function cloudCors(request: Request, response: Response) {
  const origin = request.headers.get('origin');
  if (origin && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Vary', 'Origin');
    response.headers.set(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type',
    );
    response.headers.set(
      'Access-Control-Allow-Methods',
      'GET, PUT, POST, OPTIONS',
    );
  }
  return response;
}
