import Link from 'next/link';
import { Box, Plane } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { scenarioSeeds } from '@/lib/scenario-seeds';
import { FieldPreview } from '@/scene/FieldPreview';

export function Field() {
  const { config } = scenarioSeeds.find(({ slug }) => slug === 'grid-hoops')!;
  return (
    <section id="field" data-pose="field" className="landing-container">
      <div className="field-layout">
        <div>
          <svg className="field-circuit" viewBox="0 0 300 66" fill="none" aria-hidden>
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${i * 22 + 4} ${i * 14 + 4})`}>
                <path data-draw pathLength="1" d="M0 29H64L84 9H149L158 0H242" stroke="currentColor" strokeWidth="1.6" />
                <circle cy="29" r="3" /><circle cx="242" r="4" />
              </g>
            ))}
          </svg>
          <h2 data-reveal-item className="font-display font-extrabold">
            <span data-practice>ซ้อมใน<br /><strong>สนามจำลอง</strong></span>
            <span data-competition>ลงสนาม<br /><strong>แข่งขันจริง</strong></span>
          </h2>
          <div data-reveal-item className="mt-6 flex flex-wrap gap-3">
            <Button size="lg" className="landing-primary h-12 px-5 text-base" render={<Link href="/simulator" />} nativeButton={false}><Plane aria-hidden /> ลองบินจำลอง</Button>
            <Button size="lg" variant="outline" className="h-12 px-5 text-base" render={<Link href="/field" />} nativeButton={false}><Box aria-hidden /> ดูสนาม 3 มิติ</Button>
          </div>
        </div>
        <figure className="min-w-0">
          <FieldPreview spec={{ pattern: config.pattern, objects: config.objects, visits: {} }} />
          <figcaption className="text-sm text-muted-foreground">
            <span data-practice>ภาพจากตัวจำลอง 3 มิติในเว็บ · ด่านลอดห่วง 4 ใบ</span>
            <span data-competition>สนามแข่งขัน 10 × 10 เมตร · ภารกิจปล่อยสัมภาระ</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
