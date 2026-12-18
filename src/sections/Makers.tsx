import { StarField } from './StarField';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { MakerPhoto } from '@/components/MakerPhoto';

export function Makers() {
  return (
    <aside id="makers" aria-label="คนทำเว็บนี้" className="landing-container pb-16">
      <Link href="/team" data-reveal-item aria-label="คนทำเว็บนี้" className="group relative isolate flex min-h-96 items-end justify-end overflow-hidden squircle-3xl border border-line landing-panel p-5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-blue sm:min-h-[clamp(20rem,34vw,27rem)] sm:p-10">
        <div className="absolute inset-0 -z-10 mask-[linear-gradient(160deg,black_30%,transparent_72%)] sm:mask-[linear-gradient(110deg,black_33%,transparent_70%)]">
          <MakerPhoto src="/landing/maker-presentation.webp" alt="ผู้จัดทำเว็บสวมเสื้อชมรมโดรนสีน้ำเงิน ยืนข้างจอแสดงผล" position="27% 24%" sizes="(min-width: 1344px) 79rem, 100vw" priority={false} />
        </div>
        <StarField />
        <div className="relative text-right text-foreground sm:text-left">
          <p className="font-display text-[clamp(1.8rem,4.3vw,3.75rem)] font-extrabold leading-tight tracking-tight">
            เบื้องหลังเว็บ<br />ชมรมโดรน
          </p>
          <div className="mt-4 flex items-center justify-end gap-3 sm:justify-start">
            <span className="font-bold">คนทำเว็บนี้</span>
            <span className="grid size-11 place-items-center squircle-xl bg-emphasis text-emphasis-foreground">
              <ArrowRight aria-hidden className="size-5 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>
      </Link>
    </aside>
  );
}
