import { StarField } from './StarField';
import { LightFormation } from './LightFormation';
import { Pencil } from './FlightInk';
import Link from 'next/link';
import { ArrowRight, Heart, Clapperboard, Palette, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';

const points = [
  { icon: Clapperboard, tone: 'blue', title: 'ดูคลิปแล้วทำตาม', body: '12 บทเรียน ตั้งแต่ติดตั้ง Blender จนถึงส่งไฟล์โชว์' },
  { icon: Palette, tone: 'red', title: 'วางจุดและเปลี่ยนสี', body: 'ใช้โดรนหนึ่งลำแทนหนึ่งจุดแสง จัดเป็นรูปแล้วกำหนดจังหวะเปลี่ยนสี' },
  { icon: ShieldCheck, tone: 'aqua', title: 'ตรวจเส้นทางก่อนบิน', body: 'เช็กว่าโดรนบินใกล้กันเกินไป สูงเกินไป หรือเร็วเกินค่าที่ตั้งไว้หรือเปล่า' },
] as const;

export function Lettering() {
  return (
    <section id="lettering" className="landing-lightshow landing-container scroll-mt-24 py-16 sm:py-24" data-pose="dronelightshow" aria-labelledby="lettering-heading">
      <StarField />
      <div className="show-scroll">
        <div className="show-stage">
          <div className="show-copy">
            <h2 id="lettering-heading" data-reveal-item className="font-display text-4xl font-extrabold text-balance sm:text-6xl">
              โดรน<span>แปรอักษร<Pencil kind="sign" /></span>
            </h2>
            <p data-reveal-item className="mt-4 max-w-xl text-lg leading-relaxed text-muted-foreground">
              ลองจัดจุดแสงให้เป็นตัวอักษรหรือรูปทรง แล้วทำให้ทั้งภาพเปลี่ยนสีได้ทีละจังหวะใน Blender 4.5 LTS
            </p>
            <div data-reveal-item className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
              <Button size="lg" className="landing-primary h-12 px-5 text-base" render={<Link href="/docs/dronelightshow" />} nativeButton={false}>
                เริ่มเรียนโดรนแปรอักษร <ArrowRight data-icon="inline-end" aria-hidden />
              </Button>
              <Link href="/docs/dronelightshow/heart-demo" className="show-heart">
                <Heart size={19} aria-hidden /> ลองทำรูปหัวใจ
              </Link>
            </div>
          </div>
          <LightFormation />
        </div>
      </div>

      <div className="night-notes">
        {points.map(({ icon: Icon, tone, title, body }) => (
          <article key={title} data-reveal-item data-lesson-feature={tone}>
            <Icon aria-hidden />
            <h3 className="font-display text-xl font-bold">{title}</h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
