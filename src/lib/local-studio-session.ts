import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';

const cookieName = 'drone-studio-local-session';
const lifetimeMs = 30 * 24 * 60 * 60_000;
type Payload = { email: string; userId: string; issuedAt: number; expiresAt: number };

function sign(value: string) {
  const key = process.env.DRONE_STUDIO_LOCAL_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error('Local Studio key is unavailable');
  return createHmac('sha256', Buffer.from(key, 'hex')).update(value).digest('base64url');
}

export function createDeviceToken() {
  const issuedAt = Date.now();
  const body = Buffer.from(
    JSON.stringify({
      email: '',
      userId: 'device',
      issuedAt,
      expiresAt: issuedAt + lifetimeMs,
      launch: sign(process.env.DRONE_STUDIO_TICKET ?? 'dev'),
    }),
  ).toString('base64url');
  return body + '.' + sign(body);
}

export async function getLocalStudioSession() {
  if (process.env.DRONE_STUDIO_LOCAL !== '1') return null;
  const h = await headers();
  const host = h.get('host');
  if (
    !host ||
    !/^127\.0\.0\.1:\d+$/.test(host) ||
    (h.has('origin') && h.get('origin') !== 'http://' + host) ||
    h.get('sec-fetch-site') === 'cross-site'
  )
    return null;
  const token =
    process.env.NODE_ENV === 'development' && !process.env.DRONE_STUDIO_TICKET
      ? createDeviceToken()
      : (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra) return null;
  let expected: string;
  try {
    expected = sign(body);
  } catch {
    return null;
  }
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(signature);
  if (expectedBytes.length !== receivedBytes.length || !timingSafeEqual(expectedBytes, receivedBytes))
    return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Payload;
    if (
      payload.userId !== 'device' ||
      (payload as Payload & { launch?: string }).launch !== sign(process.env.DRONE_STUDIO_TICKET ?? 'dev') ||
      payload.expiresAt <= Date.now()
    )
      return null;
    const now = new Date();
    const expiresAt = new Date(payload.expiresAt);
    const user = {
      id: payload.userId,
      name: 'Drone Studio',
      email: payload.email,
      emailVerified: false,
      image: null,
      createdAt: now,
      updatedAt: now,
      role: 'MEMBER',
    };
    return {
      session: {
        id: payload.userId,
        token,
        userId: payload.userId,
        expiresAt,
        createdAt: new Date(payload.issuedAt),
        updatedAt: now,
        ipAddress: null,
        userAgent: null,
      },
      user,
    };
  } catch {
    return null;
  }
}

export const localStudioCookie = cookieName;

// The cookie only selects an existing workspace in this OS account. It never grants a session.
export async function desktopWorkspaceId() {
  const id = (await cookies()).get('drone-studio-workspace')?.value;
  return id && /^local-[a-f0-9]{24}$/.test(id) ? id : 'device';
}
