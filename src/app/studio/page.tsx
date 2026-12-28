import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { isAllowedEmail } from '@/lib/school';
import { Studio } from '@/studio/Studio';

export const metadata: Metadata = { title: 'Drone Studio', robots: { index: false, follow: false } };

export default async function StudioPage() {
  const session = await getSession();
  if (!session || (process.env.DRONE_STUDIO_LOCAL !== '1' && !isAllowedEmail(session.user.email))) redirect('/login?next=%2Fstudio');
  return <Studio key={session.user.id} user={session.user.id} desktop={process.env.DRONE_STUDIO_LOCAL === '1'} />;
}
