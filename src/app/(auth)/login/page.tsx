import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { ALLOWED_DOMAIN, devPasswordLogin, googleConfigured } from '@/lib/school';
import { LoginForm } from './LoginForm';

/** ปลายทางหลังล็อกอิน: รับเฉพาะเส้นทางในเว็บ (กัน open redirect) */
const safeNext = (n?: string) => (typeof n === 'string' && /^\/(?![\/\\])/.test(n) && !/[\r\n\t]/.test(n) ? n : '/learn');

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const q = await searchParams;
  const next = process.env.DRONE_STUDIO_LOCAL === '1' ? '/studio' : safeNext(q.next);
  if (await getSession()) redirect(next);
  if (process.env.DRONE_STUDIO_LOCAL === '1') return <main className="p-8">เปิด Drone Studio จากไอคอนแอปเพื่อเริ่มเซสชันใหม่</main>;
  return <LoginForm next={next} error={q.error} domain={ALLOWED_DOMAIN} googleReady={googleConfigured()} devPassword={devPasswordLogin()} />;
}
