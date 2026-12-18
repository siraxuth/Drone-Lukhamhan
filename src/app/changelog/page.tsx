import './timeline.css';
import { ReleaseTimeline } from './ReleaseTimeline';
import type { Metadata } from 'next';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Header } from '@/sections/Header';
import { SiteFooter } from '@/sections/SiteFooter';
import { getReleases } from '@/lib/changelog';
import { SITE } from '@/lib/site';
import { shareMetadata } from '@/lib/og';

const title = 'บันทึกเวอร์ชันและการเปลี่ยนแปลงเว็บไซต์ชมรมโดรน';
const description = `อ่านรายการฟีเจอร์ใหม่ การปรับปรุง และการแก้ไขในแต่ละเวอร์ชันของเว็บ ${SITE.name}`;
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/changelog' },
  ...shareMetadata({ title, description, path: '/changelog' }),
};

export default function ChangelogPage() {
  const releases = getReleases();
  return (
    <>
      <Header />
      <Breadcrumbs items={[{ label: 'บันทึกการเปลี่ยนแปลง' }]} />
      <main className="release-log mx-auto max-w-[84rem] px-4 pb-16 pt-4 sm:px-6 xl:px-10">
        {releases.length ? <ReleaseTimeline releases={releases} /> : <h1>ยังไม่มีบันทึกเวอร์ชัน</h1>}
      </main>
      <SiteFooter />
    </>
  );
}
