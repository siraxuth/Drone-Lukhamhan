import { getLocalStudioSession } from './local-studio-session';

type Session = Awaited<ReturnType<typeof import('./auth').auth.api.getSession>>;

/** Desktop identity stays local; do not initialize OAuth, Prisma or Neon to open the app. */
export async function getSession(): Promise<Session> {
  if (process.env.DRONE_STUDIO_LOCAL === '1') return await getLocalStudioSession() as Session;
  const [{ auth }, { headers }] = await Promise.all([import('./auth'), import('next/headers')]);
  return auth.api.getSession({ headers: await headers() });
}
