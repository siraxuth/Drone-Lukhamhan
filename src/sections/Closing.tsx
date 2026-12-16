import Image from 'next/image';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Makers } from '@/sections/Makers';
import { SiteFooter } from '@/sections/SiteFooter';

export function Closing() {
  return (
    <>
      <section data-pose="closing" className="landing-closing relative isolate py-32 text-center sm:py-44">
        <svg className="landing-closing-art pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-full w-full" viewBox="0 0 1440 420"
          preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true" focusable="false">
          <path d="M-55 353c370 0 348-219 582-219m389 8c226 2 290 189 577 189" stroke="var(--brand-blue)" strokeDasharray="2 11" strokeWidth="2" strokeLinecap="round" />
          <path d="M-68 386c328-6 381-157 516-187m543 12c144 24 240 160 479 147" stroke="var(--club-violet)" />
          <circle cx="349" cy="177" r="4" fill="var(--brand-blue)" />
          <circle cx="1074" cy="182" r="5" fill="var(--brand-red)" />
          <path d="M162 225v26m-13-13h26m1078-41v26m-13-13h26" stroke="var(--club-aqua)" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div data-reveal-group className="landing-container">
          <Image data-reveal-item src="/brand/logo.webp" alt="" width={160} height={160} className="mx-auto mb-6 size-28 squircle-3xl" />
          <h2 data-reveal-item className="mx-auto max-w-3xl font-display text-4xl font-extrabold tracking-tight text-balance sm:text-6xl">ชมรมโดรน โรงเรียนลือคำหาญวารินชำราบ</h2>
          <div data-reveal-item className="mt-10 flex flex-wrap justify-center gap-3">
            <Button size="lg" className="landing-primary h-12 px-7 text-base" render={<Link href="/docs" />} nativeButton={false}>เริ่มเรียน</Button>
            <Button size="lg" variant="outline" className="h-12 px-7 text-base" render={<Link href="/simulator" />} nativeButton={false}>ลองบินจำลอง</Button>
          </div>
        </div>
      </section>
      <Makers />
      <SiteFooter />
    </>
  );
}
