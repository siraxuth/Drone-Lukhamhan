import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Clapperboard, Palette, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LIGHTSHOW_LION_IMAGE } from '@/lib/dronelightshow-media';

const points = [
  { icon: Clapperboard, tone: 'blue', title: 'ดูคลิปแล้วทำตาม', body: '12 บทเรียน ตั้งแต่ติดตั้ง Blender จนถึงส่งไฟล์โชว์' },
  { icon: Palette, tone: 'red', title: 'วางจุดและเปลี่ยนสี', body: 'ใช้โดรนหนึ่งลำแทนหนึ่งจุดแสง จัดเป็นรูปแล้วกำหนดจังหวะเปลี่ยนสี' },
  { icon: ShieldCheck, tone: 'aqua', title: 'ตรวจเส้นทางก่อนบิน', body: 'เช็กว่าโดรนบินใกล้กันเกินไป สูงเกินไป หรือเร็วเกินค่าที่ตั้งไว้หรือเปล่า' },
] as const;

export function Lettering() {
  return (
    <section id="lettering" className="landing-lightshow landing-container scroll-mt-24 py-16 sm:py-24" data-pose="lettering" aria-labelledby="lettering-heading">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] lg:gap-12">
        <div>
          <h2 id="lettering-heading" data-reveal-item className="font-display text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">
            โดรน<span className="text-brand-red">แปรอักษร</span>
          </h2>
          <p data-reveal-item className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
            ลองจัดจุดแสงให้เป็นตัวอักษรหรือรูปทรง แล้วทำให้ทั้งภาพเปลี่ยนสีได้ทีละจังหวะใน Blender 4.5 LTS
          </p>
          <div data-reveal-item className="mt-6 flex flex-wrap gap-3">
            <Button size="lg" className="landing-primary h-12 px-5 text-base" render={<Link href="/docs/dronelightshow" />} nativeButton={false}>
              เริ่มเรียนโดรนแปรอักษร <ArrowRight data-icon="inline-end" aria-hidden />
            </Button>
            <Button size="lg" variant="outline" className="h-12 px-5 text-base" render={<Link href="/docs/dronelightshow/heart-demo" />} nativeButton={false}>
              ลองทำรูปหัวใจ
            </Button>
          </div>
        </div>

        <Link href="/docs/dronelightshow" data-reveal-item className="lightshow-preview group block min-w-0 squircle-panel border border-line p-3 sm:p-4">
          <figure>
            <div className="lightshow-preview-media relative isolate grid place-items-center overflow-hidden squircle-2xl">
              <svg viewBox="0 0 620 440" className="pointer-events-none absolute inset-0 -z-10 size-full text-brand-blue"
                aria-hidden="true" focusable="false" fill="none">
                <path d="M12 70V20h50m496 0h50v50M12 370v50h50m496 0h50v-50" stroke="currentColor" strokeWidth="2" opacity=".44" />
                <path d="M508 334c45-2 78-22 101-50m-84 72c43-2 72-21 84-31M26 110c18-31 41-50 77-60" stroke="currentColor" strokeDasharray="3 7" strokeLinecap="round" opacity=".72" />
                <path d="M571 52v34m-17-17h34m-32 192v22m-11-11h22m-520 91v22m-11-11h22" stroke="var(--brand-red)" strokeWidth="2" strokeLinecap="round" />
                <circle cx="577" cy="131" r="5" fill="var(--club-amber)" />
                <circle cx="548" cy="112" r="3" fill="var(--club-violet)" />
                <circle cx="581" cy="302" r="4" fill="var(--club-aqua)" />
              </svg>
              <Image
                src={LIGHTSHOW_LION_IMAGE}
                alt="หน้าจอ Blender แสดงจุดแสงสีต่าง ๆ เรียงเป็นรูปสิงโตและตัวเลข 2569"
                width={743}
                height={528}
                sizes="(min-width: 1280px) 40rem, (min-width: 1024px) 52vw, 95vw"
                className="h-auto w-full motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.025]"
                unoptimized
              />
            </div>
            <figcaption className="flex items-center justify-between gap-3 px-2 pb-1 pt-3 text-sm font-semibold sm:text-base">
              <span>ตัวอย่างงานชมรมใน Blender</span>
              <ArrowUpRight className="size-5 shrink-0 text-brand-red" aria-hidden />
            </figcaption>
          </figure>
        </Link>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {points.map(({ icon: Icon, tone, title, body }) => (
          <Card key={title} data-reveal-item data-lesson-feature={tone} className="lesson-feature min-w-0 squircle-3xl">
            <CardHeader className="gap-3">
              <div className="lesson-feature-icon grid size-11 place-items-center squircle-xl border border-line">
                <Icon className="size-5" aria-hidden />
              </div>
              <CardTitle><h3 className="font-display text-xl font-bold">{title}</h3></CardTitle>
            </CardHeader>
            <CardContent>
              <CardDescription className="text-base leading-relaxed">{body}</CardDescription>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
