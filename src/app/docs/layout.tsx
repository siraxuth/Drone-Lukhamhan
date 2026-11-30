import { Logo } from '@/components/brand/Logo';
import { ScrollTop } from '@/components/docs/ScrollTop';
import { Tour } from '@/components/Tour';
import { source } from '@/lib/source';
import { docsTour } from '@/lib/tours';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';

/** บทเรียน 2 ชุดสลับกันที่หัว sidebar (ชุดหลังอยู่ใต้ /docs/dronelightshow จึงเรียงไว้ท้ายเพื่อให้ชนะเมื่อพาธตรงทั้งคู่) */
const tabs = [
  { title: 'โดรนมิชชั่น', description: 'เขียนโค้ดสั่งโดรนบินภารกิจ', url: '/docs' },
  { title: 'โดรนแปรอักษร', description: 'ออกแบบโชว์โดรนด้วย Blender', url: '/docs/dronelightshow' },
];

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <DocsLayout tree={source.getPageTree()} nav={{ title: <Logo /> }} sidebar={{ tabs }}>
      <ScrollTop />
      <Tour id="docs" steps={docsTour} />
      {children}
    </DocsLayout>
  );
}
