import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { about } from '@/app/about/content';

const highlights = [
  {
    id: 'robotics-roots',
    date: 'ก่อนปี 2568',
    title: 'เริ่มจากทีมแข่งหุ่นยนต์',
    text: 'ทักษะประกอบและเขียนโปรแกรมจากสนามหุ่นยนต์กลายเป็นพื้นฐานของทีมโดรน',
  },
  {
    id: 'first-drones',
    date: 'ราวปี 2568',
    title: 'ได้โดรนชุดแรก',
    text: 'หลังการอบรม โรงเรียนซื้อ LiteBee Ghost II ให้นักเรียนฝึกบินและเขียนโค้ดทำภารกิจ',
  },
  {
    id: 'young-pilot-2568-win',
    date: '2568–2569',
    title: 'คว้ารางวัลหนูน้อยจ้าวเวหา',
    text: 'ทีมได้ทั้งชนะเลิศและรองชนะเลิศในประเภทปีกหมุนประลองปัญญา',
  },
  {
    id: 'drone-learning-center',
    date: '6 พ.ย. 2569',
    title: 'เปิดศูนย์การเรียนรู้โดรน',
    text: 'โรงเรียนเปิดพื้นที่ให้นักเรียนเรียนรู้และฝึกปฏิบัติด้านโดรนที่อาคารโสตทัศนศึกษา',
  },
] as const;

export function ClubTimeline() {
  return (
    <section
      id="club-timeline"
      aria-labelledby="club-timeline-title"
      className="landing-container scroll-mt-24 py-14 sm:py-20"
    >
      <div className="grid grid-cols-1 gap-y-6 squircle-panel border border-line landing-panel p-4 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-x-8 xl:gap-x-12 xl:p-10">
        <h2
          id="club-timeline-title"
          data-reveal-item
          className="px-1 font-display text-[clamp(2rem,6vw,4.5rem)] font-extrabold leading-[1.13] tracking-tight lg:col-start-1 lg:row-start-1"
        >
          เส้นทางของ
          <span className="block text-brand-blue">ชมรมโดรน</span>
        </h2>

        <figure data-reveal-item className="relative min-w-0 self-center squircle-3xl border border-line bg-surface/75 p-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 sm:p-3">
          <div className="group relative aspect-[16/10] overflow-hidden squircle-2xl lg:aspect-[4/3]">
            <Image
              src={about.cover.src}
              alt={about.cover.alt}
              fill
              sizes="(min-width: 1344px) 36rem, (min-width: 1024px) 48vw, 100vw"
              className="object-cover object-[50%_32%] motion-safe:transition-transform motion-safe:duration-700 motion-safe:group-hover:scale-[1.035]"
            />
            <div aria-hidden className="pointer-events-none absolute inset-3 flex flex-col justify-between sm:inset-4">
              <div className="flex justify-between">
                <span className="size-4 border-s-2 border-t-2 border-canvas/90" />
                <span className="size-4 border-e-2 border-t-2 border-canvas/90" />
              </div>
              <div className="flex justify-between">
                <span className="size-4 border-s-2 border-b-2 border-canvas/90" />
                <span className="size-4 border-e-2 border-b-2 border-canvas/90" />
              </div>
            </div>
          </div>
          <figcaption className="px-2 pb-1 pt-3 text-sm text-muted-foreground sm:px-3">
            {about.cover.caption}
          </figcaption>
        </figure>

        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <ol className="ms-2 border-s border-brand-blue/35">
            {highlights.map((entry) => (
              <li key={entry.id} data-reveal-item className="relative ps-3 sm:ps-4">
                <span
                  aria-hidden
                  className="absolute -start-[5px] top-[1.1rem] size-[9px] rotate-45 border border-surface bg-brand-blue sm:top-[1.25rem]"
                />
                <Link
                  href={`/about#${entry.id}`}
                  className="group grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 squircle-xl px-2 py-2.5 hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:py-3"
                >
                  <span className="col-span-2 whitespace-nowrap pt-0.5 font-mono text-xs font-semibold text-brand-blue sm:col-span-1 sm:text-sm">
                    {entry.date}
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-extrabold leading-snug group-hover:text-brand-blue">
                      {entry.title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{entry.text}</p>
                  </div>
                  <ArrowUpRight
                    className="mt-1 size-4 text-muted-foreground group-hover:text-brand-blue motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ol>

          <Link
            href="/about#timeline"
            className="group mt-5 inline-flex min-h-11 items-center gap-3 squircle-xl bg-emphasis px-4 text-sm font-semibold text-emphasis-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
          >
            ดูไทม์ไลน์ฉบับเต็ม
            <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
