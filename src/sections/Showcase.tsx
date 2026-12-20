import { Pencil } from './FlightInk';
import Link from 'next/link';
import { getWorks, type Work } from '@/lib/works';
import { ShowcaseRail } from './ShowcaseRail';
import { ShowcaseCard } from './ShowcaseCard';

const when = (w: Work) => (w.sample ? 'ตัวอย่าง' : w.year ? `ปี ${w.year}` : '');

export async function Showcase() {
  const works = await getWorks(12);
  return (
    <section id="showcase" data-pose="showcase" className="py-24 sm:py-32">
      <div className="landing-container">
        <div data-reveal-group className="album">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div data-reveal-item>
              <h2 className="font-display text-4xl font-extrabold sm:text-6xl">ผลงาน<span className="ink-word">ชมรม<Pencil kind="tick" /></span></h2>
              <p className="mt-2 text-lg text-muted-foreground">เลือกผลงานเพื่อดูภาพและเรื่องราวจากสนามแข่ง</p>
            </div>
            <Link data-reveal-item href="/works" className="inline-flex min-h-11 shrink-0 items-center px-1 text-base font-semibold text-brand-blue hover:underline">ดูทั้งหมด</Link>
          </div>
          <div className="mt-8">
            <ShowcaseRail>
              {works.map((w, i) => <ShowcaseCard key={w.id} id={w.id} title={w.title} summary={w.summary} image={w.image} year={when(w)} location={w.location} n={i + 1} />)}
            </ShowcaseRail>
          </div>
        </div>
      </div>
    </section>
  );
}
