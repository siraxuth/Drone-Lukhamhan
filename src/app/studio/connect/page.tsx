import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import { DeviceApproval } from '@/drone/DeviceApproval';
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code = '' } = await searchParams;
  const session = await getSession();
  if (!session)
    redirect(
      '/login?next=' + encodeURIComponent('/studio/connect?code=' + code),
    );
  return <DeviceApproval code={code} email={session.user.email} />;
}
