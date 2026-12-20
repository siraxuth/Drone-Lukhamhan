import { Pencil, FlightSketch } from './FlightInk';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

const steps = [
  { t: 'อ่านบทแรก', d: 'เริ่มจากโดรนลอยได้ยังไง ใช้เวลาไม่กี่นาที', href: '/docs' },
  { t: 'ลองบินในจอ', d: 'พิมพ์คำสั่งแล้วดูโดรนบินในสนามจำลอง', href: '/simulator' },
  { t: 'ซ้อมวางตำแหน่ง', d: 'ลากโดรนไปวางในสนาม 3 มิติ ฝึกเล็งเป้า', href: '/field' },
  { t: 'ลงสนามจริง', d: 'มาซ้อมกับพี่ๆ ชมรม แล้วไปแข่งด้วยกัน', href: '/login' },
];

export function Steps() {
  return (
    <section id="join" data-pose="simulator" className="landing-container py-24 sm:py-32">
      <div data-reveal-group className="journal-route">
        <div>
          <h2 data-reveal-item className="font-display text-4xl font-extrabold text-balance sm:text-6xl">เริ่มบิน<span className="ink-word">ไปด้วยกัน<Pencil kind="sign" /></span></h2>
          <div data-reveal-item className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" className="landing-primary h-12 px-7 text-base" render={<Link href="/docs" />} nativeButton={false}>เริ่มเรียนเลย</Button>
          </div>
          <FlightSketch />
        </div>
        <ol className="flight-steps">
          {steps.map((s, i) => (
            <li key={s.t} data-reveal-item>
              <Link href={s.href} className="group flex items-center gap-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue">
                <span className="step-number font-mono">{String(i + 1).padStart(2, '0')}</span>
                <span><span className="block font-display text-2xl font-bold">{s.t}</span><span className="block text-muted-foreground">{s.d}</span></span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
