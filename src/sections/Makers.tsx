import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { MakerPhoto } from '@/components/MakerPhoto';

export function Makers() {
  return (
    <aside id="makers" aria-label="คนทำเว็บนี้" className="landing-container pb-16">
      <Link href="/team" data-reveal-item aria-label="คนทำเว็บนี้" className="maker-link group">
        <div className="maker-photo relative overflow-hidden squircle-md">
          <MakerPhoto src="/landing/maker-presentation.webp" alt="ผู้จัดทำเว็บสวมเสื้อชมรมโดรนสีน้ำเงิน ยืนข้างจอแสดงผล" position="27% 24%" sizes="(min-width: 1344px) 79rem, 100vw" priority={false} />
        </div>
        <div className="text-foreground">
          <p className="font-display text-[clamp(1.8rem,4.3vw,3.75rem)] font-extrabold leading-tight">
            เบื้องหลังเว็บ<br />ชมรมโดรน
          </p>
          <div className="mt-4 flex items-center gap-3">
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
