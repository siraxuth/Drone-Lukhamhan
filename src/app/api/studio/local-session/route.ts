import { cookies } from 'next/headers';
import { createDeviceToken, localStudioCookie } from '@/lib/local-studio-session';

export const runtime = 'nodejs';

// Each native launch supplies a fresh ticket. No email or network service is involved.
export async function GET(request: Request) {
  const expected = process.env.DRONE_STUDIO_TICKET;
  const url = new URL(request.url);
  const host = request.headers.get('host');
  if (
    process.env.DRONE_STUDIO_LOCAL !== '1' ||
    !expected ||
    !host ||
    !/^127\.0\.0\.1:\d+$/.test(host) ||
    url.searchParams.get('ticket') !== expected
  )
    return new Response(null, { status: 404 });
  (await cookies()).set(localStudioCookie, createDeviceToken(), {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
  });
  return new Response(null, {
    status: 303,
    headers: {
      Location: '/studio',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
