import Image from 'next/image';
import Link from 'next/link';
import { Box, Plane } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function Field() {
  return (
    <section id="field" data-pose="field" className="landing-container py-24 sm:py-32">
      <div data-reveal-group className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] lg:gap-12">
        <div>
          <h2 data-reveal-item className="font-display text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">ซ้อมใน<br /><span>สนามจำลอง</span></h2>
          <div data-reveal-item className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" className="landing-primary h-12 px-6 text-base" render={<Link href="/simulator" />} nativeButton={false}><Plane className="size-5" aria-hidden /> ลองบินจำลอง</Button>
            <Button size="lg" variant="outline" className="h-12 px-6 text-base" render={<Link href="/field" />} nativeButton={false}><Box className="size-5" aria-hidden /> ดูสนาม 3 มิติ</Button>
          </div>
        </div>
        <figure data-reveal-item className="landing-panel min-w-0 squircle-panel border border-line p-2.5 sm:p-3">
          <Image
            src="/landing/simulator-3d.webp"
            alt="มุมเฉียงในตัวจำลอง 3 มิติ เห็นโดรน แท่นสีเขียว และห่วงฝึกบินสี่ช่อง"
            width={2400}
            height={1500}
            sizes="(min-width: 1440px) 45rem, (min-width: 1024px) 58vw, 95vw"
            className="h-auto w-full squircle-2xl"
          />
          <figcaption className="px-2 pb-1 pt-3 text-sm text-muted-foreground">
            ภาพจากตัวจำลอง 3 มิติในเว็บ · ด่านลอดห่วง 4 ใบ
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
