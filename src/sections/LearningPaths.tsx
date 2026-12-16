import Link from 'next/link';
import { ArrowUpRight, Gamepad2, Plane, Sparkles, Trophy } from 'lucide-react';
import { FlightIllustration } from '@/components/FlightIllustration';

const tracks = [
  { kind: 'mission', icon: Plane, title: 'โดรนมิชชั่น', description: 'เขียนโค้ดสั่งโดรนบิน แล้วทำภารกิจในสนาม', href: '/docs' },
  { kind: 'lightshow', icon: Sparkles, title: 'โดรนแปรอักษร', description: 'จัดตำแหน่งและสีไฟให้โดรนรวมกันเป็นรูป', href: '/docs/dronelightshow' },
  { kind: 'simulator', icon: Gamepad2, title: 'ลองบินจำลอง', description: 'ลองคำสั่งบินในสนามจำลอง แล้วดูผลบนจอ', href: '/simulator' },
  { kind: 'showcase', icon: Trophy, title: 'ผลงานชมรม', description: 'ดูผลงานและกิจกรรมที่รุ่นพี่ลงมือทำ', href: '/#showcase' },
] as const;

export function LearningPaths() {
  return (
    <section id="about" aria-labelledby="landing-paths" className="landing-container py-12 sm:py-16">
      <div className="flex items-center justify-between gap-6">
        <h2 id="landing-paths" data-reveal-item className="font-display text-3xl font-extrabold sm:text-5xl">อยากลองอะไร?</h2>
        <svg className="path-section-rule hidden h-8 w-full max-w-xs text-brand-blue sm:block" viewBox="0 0 320 32" fill="none" aria-hidden="true" focusable="false">
          <path d="M1 16h75l9-10h70l18 20h48l9-10h87" stroke="currentColor" opacity=".45" />
          <path d="M0 16h67m173 0h73" stroke="currentColor" strokeDasharray="2 7" strokeLinecap="round" />
          <circle cx="85" cy="6" r="4" fill="var(--club-aqua)" />
          <circle cx="173" cy="26" r="4" fill="var(--brand-red)" />
          <path d="m310 10 7 6-7 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <div className="mt-8 grid gap-x-5 gap-y-7 sm:grid-cols-2 xl:grid-cols-4">
        {tracks.map(({ kind, icon: Icon, title, description, href }) => (
          <Link key={kind} href={href} data-flight-track={kind} data-reveal-item
            className="flight-track landing-path-card relative flex min-w-0 flex-col squircle-3xl border p-4 sm:p-5">
            <span className="path-card-icon grid size-10 place-items-center squircle-xl" aria-hidden="true">
              <Icon className="size-5" />
            </span>
            <svg className="path-card-detail pointer-events-none absolute end-3 top-3 h-16 w-24" viewBox="0 0 96 64"
              fill="none" aria-hidden="true" focusable="false">
              <path d="M0 3h59a34 34 0 0 1 34 34v26M28 12h31a25 25 0 0 1 25 25v12"
                stroke="currentColor" strokeWidth="1" opacity=".45" />
              <path d="M67 20c0 5 2 7 7 7-5 0-7 2-7 7 0-5-2-7-7-7 5 0 7-2 7-7Z" fill="currentColor" />
              <circle cx="52" cy="14" r="1.5" fill="currentColor" opacity=".7" />
              <circle cx="79" cy="40" r="1" fill="currentColor" opacity=".5" />
            </svg>
            <div className="path-card-art flight-track-art relative my-2 w-full overflow-hidden">
              <FlightIllustration kind={kind} />
            </div>
            <h3 className="flex items-center justify-between gap-2 font-display text-2xl font-extrabold text-foreground">
              {title} <ArrowUpRight className="path-card-arrow size-5 shrink-0" aria-hidden />
            </h3>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">{description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
