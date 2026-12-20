import { Pencil } from './FlightInk';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

const tracks = [
  { kind: 'mission', title: 'โดรนมิชชั่น', description: 'เขียนโค้ดสั่งโดรนบิน แล้วทำภารกิจในสนาม', href: '/docs' },
  { kind: 'lightshow', title: 'โดรนแปรอักษร', description: 'จัดตำแหน่งและสีไฟให้โดรนรวมกันเป็นรูป', href: '/docs/dronelightshow' },
  { kind: 'simulator', title: 'ลองบินจำลอง', description: 'ลองคำสั่งบินในสนามจำลอง แล้วดูผลบนจอ', href: '/simulator' },
  { kind: 'showcase', title: 'ผลงานชมรม', description: 'ดูผลงานและกิจกรรมที่รุ่นพี่ลงมือทำ', href: '/#showcase' },
] as const;

export function LearningPaths() {
  return (
    <section id="about" aria-labelledby="landing-paths" className="landing-container py-12 sm:py-16">
      <h2 id="landing-paths" data-reveal-item className="font-display font-extrabold">อยากลอง<span className="ink-word">อะไร?<Pencil kind="loop" /></span></h2>
      <div className="journal-choices">
        {tracks.map(({ kind, title, description, href }) => (
          <Link key={kind} href={href} data-flight-track={kind} data-reveal-item>
            <h3 className="flex items-center justify-between gap-1 font-display font-extrabold">
              {title}<ArrowUpRight className="size-5 shrink-0" aria-hidden />
            </h3>
            <p>{description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
