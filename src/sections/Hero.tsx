import { PaperEdge } from './FlightInk';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function HeroBackdrop() {
  return (
    <div id="flight-top" data-hero-backdrop aria-hidden="true" className="landing-backdrop pointer-events-none absolute inset-x-0 top-0 overflow-hidden">
      <div data-depth=".08" className="sky-plate" />
      <div data-depth=".23" className="cloud-plate cirrus" />
      <div data-depth=".40" className="cloud-plate cumulus" />
      <div data-depth=".52" className="valley-plate" />
      <div data-depth="1" className="grass-plate" />
      <svg className="sky-sparks" data-depth=".32" viewBox="0 0 1600 1000" preserveAspectRatio="none">
        {[[943,328],[1097,339],[1022,192],[847,457],[1458,172]].map(([x,y],i) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <path fill="currentColor" style={{ animationDelay: i * .6 + 's' }}
              d="M0 -18Q1 -1 16 0Q1 1 0 18Q-1 1 -16 0Q-1 -1 0 -18" />
          </g>
        ))}
      </svg>
      <PaperEdge cut="deckle" />
    </div>
  );
}

export function Hero() {
  return (
    <section aria-labelledby="landing-title" className="landing-hero landing-container relative">
      <div className="landing-hero-copy">
        <p className="school-name" data-hero-intro="school">โรงเรียนลือคำหาญวารินชำราบ</p>
        <h1 id="landing-title" className="font-display font-extrabold">
          <span data-hero-intro="title" className="block">ชมรมโดรน</span>
          <span data-hero-intro="name" className="relative block w-fit">ลือคำหาญฯ<span className="ink-period" aria-hidden /></span>
        </h1>
        <p data-hero-intro="description" className="hero-description">เรียนรู้ว่าโดรนบินยังไง ลองเขียนโค้ดสั่งบินในสนามจำลอง หรือจัดไฟเป็นรูปบนท้องฟ้า</p>
        <div data-hero-intro="actions" data-tour="hero-cta" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button size="lg" className="landing-primary h-12 px-6 text-base" render={<Link href="/docs" />} nativeButton={false}>
            เริ่มเรียน <ArrowRight data-icon="inline-end" aria-hidden />
          </Button>
          <Link href="/simulator" className="inline-flex min-h-11 items-center gap-2 font-bold hover:underline">
            <Play className="size-4" fill="currentColor" aria-hidden /> ลองบินจำลอง
          </Link>
        </div>
      </div>
      <div aria-hidden="true" className="scene-poster landing-hero-poster pointer-events-none absolute" />
      <Link href="#how" className="hero-scroll inline-flex min-h-11 items-center gap-2 font-semibold">
        <ArrowDown className="size-4" aria-hidden /> ดูว่าโดรนบินยังไง
      </Link>
    </section>
  );
}
