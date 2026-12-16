import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { FlightIllustration } from '@/components/FlightIllustration';

const entries = [
  { kind: 'beginner', title: 'เริ่มจากศูนย์', description: 'เขียนโปรแกรมครั้งแรก แล้วลองสั่งโดรนบิน', href: '/docs/from-zero' },
  { kind: 'mission', title: 'โดรนมิชชั่น', description: 'รู้จักคำสั่งบินและลองทำภารกิจแรก', href: '/docs/code/first-flight' },
  { kind: 'lightshow', title: 'โดรนแปรอักษร', description: 'จัดตำแหน่งและสีไฟให้โดรนเป็นรูปใน Blender', href: '/docs/dronelightshow' },
] as const;

export function StartLinks() {
  return (
    <nav aria-label="เลือกเส้นทางเรียน" className="grid min-w-0 gap-2">
      {entries.map(({ kind, title, description, href }) => (
        <Link key={kind} href={href} data-flight-track={kind}
          className="flight-track grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 squircle-2xl border border-line p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:grid-cols-[5.75rem_minmax(0,1fr)_auto]">
          <div className="flight-track-art row-span-2 hidden sm:block"><FlightIllustration kind={kind} /></div>
          <span className="font-display text-lg font-bold text-foreground">{title}</span>
          <ArrowUpRight className="size-4 self-center text-current" aria-hidden />
          <span className="col-start-1 text-sm leading-relaxed text-muted-foreground sm:col-start-2">{description}</span>
        </Link>
      ))}
    </nav>
  );
}
