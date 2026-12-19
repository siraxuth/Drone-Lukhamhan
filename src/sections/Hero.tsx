import { StarField } from './StarField';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function HeroBackdrop() {
  return (
    <div id="flight-top" data-hero-backdrop aria-hidden="true" className="landing-backdrop pointer-events-none absolute inset-x-0 top-0 z-0 h-svh overflow-hidden">
      <div data-parallax="field" className="landing-field-image absolute inset-0" />
      <div data-parallax="clouds" className="landing-clouds absolute" />
      <StarField orbit />
      <svg data-parallax="signals" className="landing-signal-detail absolute inset-0 size-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" focusable="false">
        <g stroke="currentColor">
          <circle cx="1108" cy="414" r="211" strokeDasharray="1 15" strokeLinecap="round" />
          <path d="M1108 184v18m0 425v19m-231-232h18m427 0h18M967 229l9 12m270 350 9 12" strokeWidth="2" opacity=".72" />
          <path d="M706 201h48l16 17h65m446 411h-69l-16 17h-78M785 631v18m-9-9h18m-87-330v14m-7-7h14m603-95v12m-6-6h12" />
          <path d="M708 352c29-27 64-49 105-65m-76 84c18-16 38-29 59-39m522 206c-22 20-45 38-71 52m85-30c-16 14-32 26-50 37" opacity=".64" />
        </g>
        <g className="landing-signal-glints">
          <path d="M899 212v34m-17-17h34m337 440v26m-13-13h26" stroke="var(--club-amber)" strokeWidth="2" strokeLinecap="round" />
          <path d="M756 550v22m-11-11h22m544-249v30m-15-15h30" stroke="var(--brand-red)" strokeWidth="2" strokeLinecap="round" />
          <path d="M956 153q3 11 14 14-11 3-14 14-3-11-14-14 11-3 14-14Zm336 396q2 8 10 10-8 2-10 10-2-8-10-10 8-2 10-10ZM823 432q2 7 9 9-7 2-9 9-2-7-9-9 7-2 9-9Z" fill="currentColor" opacity=".74" />
          <circle cx="835" cy="218" r="3" fill="var(--club-aqua)" />
          <circle cx="1212" cy="629" r="3.5" fill="var(--club-amber)" />
          <circle cx="1281" cy="629" r="4" fill="var(--club-aqua)" />
          <circle cx="714" cy="483" r="3" fill="currentColor" />
          <circle cx="1357" cy="500" r="2.5" fill="currentColor" />
        </g>
      </svg>
      <svg data-parallax="route" className="landing-route absolute inset-0 size-full" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none" focusable="false">
        <path d="M602 672c194 26 402-13 574-106 123-66 135-153 73-235-42-54-131-78-238-76" stroke="currentColor" strokeWidth="2.5" strokeDasharray="2 12" strokeLinecap="round" className="landing-route-dashes" />
        <path d="M797 700c216-15 396-93 497-208" stroke="currentColor" strokeWidth="1" opacity=".5" />
        <circle cx="1178" cy="565" r="5" fill="currentColor" />
        <circle cx="1011" cy="255" r="15" stroke="currentColor" strokeWidth="2" />
        <circle cx="1011" cy="255" r="4" fill="var(--brand-red)" />
      </svg>
      <div data-parallax="pilots" className="landing-pilots absolute">
        <Image src="/landing/pilots.webp" alt="" fill loading="eager" sizes="(max-width: 899px) 58vw, 35vw" />
      </div>

      <svg className="landing-paper-edge absolute inset-x-0 bottom-0 w-full" viewBox="0 0 1440 55" preserveAspectRatio="none">
        <path fill="currentColor" d="M0 14l43 6 18-3 77 11 32-4 24 3 64-8 39 5 21-2 57 12 72-4 15 3 83-12 16 4 75-8 36 6 58-3 47 8 87-12 39 4 21-5 68 9 39-3 34 6 96-12 39 3 25-5 76 11 33-4 66 9 45-5 55 3V56H0Z" />
      </svg>
    </div>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="landing-title" className="landing-hero landing-container relative grid min-h-svh items-center pb-10">
      <div className="landing-hero-copy relative z-10 max-w-[34rem]">
        <p data-hero-intro="school" className="mb-3 text-sm font-bold text-brand-blue sm:text-base">โรงเรียนลือคำหาญวารินชำราบ</p>
        <h1 id="landing-title" className="font-display text-[clamp(2.6rem,6.8vw,6.2rem)] font-extrabold leading-[1.12] tracking-[-0.025em]">
          <span data-hero-intro="title" className="block">ชมรมโดรน</span>
          <span data-hero-intro="name" className="relative block w-fit text-brand-blue">ลือคำหาญฯ<svg aria-hidden="true" viewBox="0 0 400 18" className="absolute inset-x-0 top-full w-full">
              <path fill="var(--journal-sun)" d="M1 14Q162 -9 396 9L367 12Q193 5 4 18Z" />
            </svg></span>
        </h1>
        <p data-hero-intro="description" className="mt-4 max-w-md text-base leading-relaxed text-foreground sm:mt-5 sm:text-xl">
          เรียนรู้ว่าโดรนบินยังไง ลองเขียนโค้ดสั่งบินในสนามจำลอง หรือจัดไฟเป็นรูปบนท้องฟ้า
        </p>
        <div data-hero-intro="actions" data-tour="hero-cta" className="mt-5 flex flex-wrap gap-3 sm:mt-7">
          <Button size="lg" className="landing-primary h-12 px-5 text-base" render={<Link href="/docs" />} nativeButton={false}>
            เริ่มเรียน <ArrowRight data-icon="inline-end" aria-hidden />
          </Button>
          <Button size="lg" variant="outline" className="h-12 bg-canvas px-5 text-base" render={<Link href="/simulator" />} nativeButton={false}>
            <Play data-icon="inline-start" aria-hidden /> ลองบินจำลอง
          </Button>
        </div>
        <Link href="#how" data-hero-intro="actions" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-brand-blue underline-offset-4 hover:underline">
          ดูว่าโดรนบินยังไง <ArrowDown className="size-4" aria-hidden />
        </Link>
      </div>
      <div aria-hidden="true" className="scene-poster landing-hero-poster pointer-events-none absolute" />
    </section>
  );
}
