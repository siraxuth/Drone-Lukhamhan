import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { isAllowedEmail } from './school';

const cookieName = 'drone-studio-local-session';
const lifetimeMs = 30 * 24 * 60 * 60_000;
type Payload = { email: string; userId: string; issuedAt: number; expiresAt: number };

function sign(value: string) {
  const key = process.env.DRONE_STUDIO_LOCAL_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error('Local Studio key is unavailable');
  return createHmac('sha256', Buffer.from(key, 'hex')).update(value).digest('base64url');
}

export function createLocalStudioToken(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!isAllowedEmail(normalized)) throw new Error('ใช้ได้เฉพาะอีเมลโรงเรียน');
  const issuedAt = Date.now();
  const payload: Payload = {
    email: normalized,
    userId: `local-${createHash('sha256').update(normalized).digest('hex').slice(0, 24)}`,
    issuedAt,
    expiresAt: issuedAt + lifetimeMs,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export async function getLocalStudioSession() {
  if (process.env.DRONE_STUDIO_LOCAL !== '1') return null;
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra) return null;
  let expected: string;
  try { expected = sign(body); } catch { return null; }
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(signature);
  if (expectedBytes.length !== receivedBytes.length || !timingSafeEqual(expectedBytes, receivedBytes)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Payload;
    if (!payload.email || !isAllowedEmail(payload.email) || !payload.userId || payload.expiresAt <= Date.now()) return null;
    const now = new Date();
    const expiresAt = new Date(payload.expiresAt);
    const user = {
      id: payload.userId,
      name: payload.email.split('@')[0],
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
  } catch { return null; }
}

export const localStudioCookie = cookieName;
export const localStudioCookieLifetime = lifetimeMs / 1000;
