import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';


const entries = [
  { kind: 'beginner', title: 'เริ่มจากศูนย์', description: 'เขียนโค้ดให้โดรนบินเป็นสี่เหลี่ยม', href: '/docs/from-zero' },
  { kind: 'mission', title: 'โดรนมิชชั่น', description: 'สั่งโดรนบินไปปล่อยบอลแล้วลงจอด', href: '/docs/code/first-flight' },
  { kind: 'lightshow', title: 'โดรนแปรอักษร', description: 'จัดจุดไฟเป็นรูปใน Blender', href: '/docs/dronelightshow' },
] as const;

export function StartLinks() {
  return (
    <nav aria-label="เลือกเส้นทางเรียน" className="lesson-paths">
      {entries.map(({ kind, title, description, href }) => (
        <Link key={kind} href={href} data-flight-track={kind} className="squircle-2xl">
          <span aria-hidden="true" className="lesson-art" />
          <span>
            <strong>{title}</strong>
            <span>{description}</span>
          </span>
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      ))}
    </nav>
  );
}
