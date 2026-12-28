import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Header } from '@/sections/Header';
import { SimulatorApp } from '@/flight/SimulatorApp';
import { getScenarios } from '@/lib/scenario-data';
import { JsonLd } from '@/components/JsonLd';
import { simulatorSchema } from '@/lib/schema';
import { shareMetadata } from '@/lib/og';
import { desktopWorkspaceId } from '@/lib/local-studio-session';
import { getSession } from '@/lib/session';
import { readWorkspace } from '@/flight/workspace';
import { readLocalSimulatorWorkspace } from '@/lib/local-simulator-workspace';

export const revalidate = 60;
const title = 'ตัวจำลองการบินโดรน 3 มิติ';
const description = 'ฝึกเขียนโค้ดสั่งโดรนในสนาม 3 มิติ พร้อมโจทย์ลอดห่วง บินผ่านจุด และลงจอด';
export const metadata: Metadata = { title, alternates: { canonical: '/simulator' }, description, ...shareMetadata({ title, description, path: '/simulator' }) };

export default async function Page() {
  const scenarios = await getScenarios();
  const session = await getSession();
  const desktop = process.env.DRONE_STUDIO_LOCAL === '1';
  const saved = !session ? null : desktop
    ? { data: await readLocalSimulatorWorkspace(await desktopWorkspaceId()) }
    : await (await import('@/lib/db')).db.simulatorWorkspace.findUnique({ where: { userId: session.user.id }, select: { data: true } });
  const workspace = readWorkspace(saved?.data);
  return (
    <>
      {!desktop && <><Header /><JsonLd data={simulatorSchema()} /></>}
      <Suspense fallback={<div className="p-24 text-center text-muted-foreground">กำลังโหลด…</div>}>
        <SimulatorApp scenarios={scenarios} initialWorkspace={workspace} signedIn={!!session} desktop={desktop} />
      </Suspense>
    </>
  );
}
