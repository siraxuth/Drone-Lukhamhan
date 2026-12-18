import Link from 'next/link';
import { getWorks, type Work } from '@/lib/works';
import { ShowcaseRail } from './ShowcaseRail';
import { ShowcaseCard } from './ShowcaseCard';

const when = (w: Work) => (w.sample ? 'ตัวอย่าง' : w.year ? `ปี ${w.year}` : '');

export async function Showcase() {
  const works = await getWorks(12);
  return (
    <section id="showcase" data-pose="showcase" className="py-24 sm:py-32">
      {/* container ครอบทั้งส่วน: หัวข้อ + แถวการ์ด · การ์ดเลื่อนอยู่ในกรอบ และเลือนหายที่ขอบซ้าย-ขวาของกรอบ */}
      <div className="landing-container">
        <div data-reveal-group className="album overflow-hidden p-5 sm:p-10">
          <div className="flex items-end justify-between gap-4">
            <div data-reveal-item>
              <h2 className="font-display text-4xl font-extrabold tracking-tight sm:text-6xl">ผลงาน<span>ชมรม</span></h2>
              <p className="mt-2 text-lg text-muted-foreground">เลือกผลงานเพื่อดูภาพและเรื่องราวจากสนามแข่ง</p>
            </div>
            <svg className="album-flight" viewBox="0 0 460 106" fill="none" aria-hidden="true" focusable="false">
              <path data-album-route pathLength="1" d="M5 83C111 89 199 63 194 28C190 1 152 11 162 44C179 98 339 66 425 23"
                stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M4 92Q107 101 159 73M240 85Q312 85 412 41" stroke="currentColor" strokeDasharray="3 8" strokeLinecap="round" strokeWidth="2" />
              <g fill="var(--flight-red)">
                <path d="M405 17L452 8L420 44L422 25Z" />
                <circle cx="7" cy="83" r="5" />
              </g>
            </svg>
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
