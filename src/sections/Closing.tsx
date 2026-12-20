import { PaperEdge } from './FlightInk';
import { StarField } from './StarField';
import Image from 'next/image';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Makers } from '@/sections/Makers';
import { SiteFooter } from '@/sections/SiteFooter';

export function Closing() {
  return (
    <>
      <section data-pose="closing" className="landing-closing relative overflow-hidden text-center">
        <div className="grounds absolute" aria-hidden />
        <StarField orbit />
        <div data-reveal-group>
          <Image data-reveal-item src="/brand/logo.webp" alt="" width={160} height={160} className="mx-auto size-20 squircle-3xl" />
          <div className="closing-flight relative" aria-hidden="true">
            <svg className="landing-closing-art pointer-events-none absolute inset-x-0 top-0 h-full w-full" viewBox="0 0 1440 420"
              preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false">
              <path d="M-55 353c370 0 348-219 582-219m389 8c226 2 290 189 577 189" stroke="var(--brand-blue)" strokeDasharray="2 11" strokeWidth="2" strokeLinecap="round" />
              <path d="M-68 386c328-6 381-157 516-187m543 12c144 24 240 160 479 147" stroke="var(--pencil)" />
              <circle cx="349" cy="177" r="4" fill="var(--brand-blue)" />
              <circle cx="1074" cy="182" r="5" fill="var(--brand-red)" />
              <path d="M162 225v26m-13-13h26m1078-41v26m-13-13h26" stroke="var(--brand-blue)" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <div data-closing-slot className="scene-poster mx-auto h-full" />
          </div>
          <h2 data-reveal-item className="flight-message px-4 font-display font-extrabold">บินไปด้วยกัน<span>ให้ไกลกว่าดวงดาว</span></h2>
          <p data-reveal-item className="mt-5 px-4 text-base text-muted-foreground sm:text-lg">ชมรมโดรน โรงเรียนลือคำหาญวารินชำราบ</p>
          <div data-reveal-item className="mt-10 flex flex-wrap justify-center gap-3">
            <Button size="lg" className="landing-primary h-12 px-7 text-base" render={<Link href="/docs" />} nativeButton={false}>เริ่มเรียน</Button>
            <Button size="lg" variant="outline" className="h-12 px-7 text-base" render={<Link href="/simulator" />} nativeButton={false}>ลองบินจำลอง</Button>
          </div>
        </div>
        <PaperEdge cut="deckle" flip />
      </section>
      <Makers />
      <SiteFooter landing />
    </>
  );
}
