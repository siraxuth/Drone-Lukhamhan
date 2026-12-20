'use client';

import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FlightIllustration } from '@/components/FlightIllustration';
import { useStoryHeight } from '@/scene/useStoryHeight';
import { scenes } from './content';
import { StoryArt } from './StoryArt';

/**
 * เวทีเดียวจาก Hero ไปจนจบ "โดรนบินได้ยังไง?"
 * - section สูง N หน้าจอ ข้างในมีเวที sticky เต็มจอ 1 อัน → ผู้ใช้เลื่อนแต่หน้าจอไม่เลื่อนตาม
 * - ช่วงแรกเป็น Hero แล้วค่อยๆ เปลี่ยนเป็นเรื่องที่ 1-7: ภาพเส้น SVG วาดรอบโดรน 3 มิติ
 * - ท่าของโดรนในแต่ละช่วงมาจาก div ว่าง [data-pose] ที่วางเรียงตามช่วงเลื่อน (Drone3D อ่านตำแหน่งจากตรงนี้)
 */
const N = scenes.length + 1; // ช่วงที่ 0 = Hero

export function Stage({ children }: { children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const initialHash = useRef<string | null>(null);
  const [seg, setSeg] = useState(0);
  const height = useStoryHeight();
  const animated = height > 0;

  useEffect(() => {
    initialHash.current = window.location.hash.slice(1);
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!animated || !el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const span = r.height - height;
      const p = span > 0 ? Math.min(0.9999, Math.max(0, -r.top / span)) : 0;
      const next = Math.floor(p * N);
      setSeg((s) => (s === next ? s : next));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    // A deep link may have scrolled to the short server-rendered layout before hydration.
    if (initialHash.current) {
      const target = document.getElementById(initialHash.current);
      initialHash.current = null;
      target?.scrollIntoView({ behavior: 'instant' });
    }
    update();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    return () => {
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [animated, height]);

  const hero = seg === 0;
  const step = Math.max(0, seg - 1);
  // แต่ละช่วงสูง (N-1)/N หน้าจอ และขยับลง 0.5 จอ เพราะ Drone3D เทียบกับ "กึ่งกลางจอ"
  const slice = (N - 1) * height / N;

  return (
    <section ref={root} data-scroll-story={animated || undefined} aria-label="โดรนบินได้ยังไง"
      className="relative" style={animated ? { height: N * height } : undefined}>
      {animated && (
        <>
          {['hero', ...scenes.map((s) => s.id)].map((pose, i) => (
            <div key={pose} data-pose={pose} aria-hidden className="pointer-events-none absolute inset-x-0" style={{ top: slice * i + height / 2, height: slice }} />
          ))}

          <span id="how" aria-hidden className="absolute inset-x-0" style={{ top: slice + 2 }} />
        </>
      )}
      <div className={animated ? 'sticky top-0 overflow-hidden' : undefined} style={animated ? { height } : undefined}>
        <div className={animated ? 'stage-layer absolute inset-0' : undefined}
          data-on={animated ? hero : undefined} data-from="up" aria-hidden={animated && !hero} inert={animated && !hero}>
          {children}
        </div>
        {animated && (
          <div className="stage-layer absolute inset-0" data-on={!hero} data-from="down" aria-hidden={hero} inert={hero}>
            <div className="landing-container grid h-full grid-rows-[minmax(0,1fr)_auto] gap-2 pb-6 pt-20 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:grid-rows-1 lg:gap-6 lg:pb-8 lg:pt-24">
              {/* ภาพ: มือถืออยู่บน · จอใหญ่อยู่ขวา · โดรน 3 มิติ (วาดโดย SceneLayer ด้านหลัง) มาอยู่กึ่งกลางกล่องนี้ แล้ว SVG วาดรอบตัวมัน */}
              <div className="story-art pointer-events-none order-1 flex min-h-0 items-center justify-center lg:order-2" aria-hidden>
                <div data-drone-slot className="relative aspect-[6/5] max-h-full w-full lg:max-w-[60rem]">
                  <div className="scene-poster pointer-events-none absolute inset-[24%]" />
                  <div className="relative size-full"><StoryArt step={scenes[step].id} /></div>
                </div>
              </div>

              <div className="order-2 flex min-w-0 flex-col justify-end lg:order-1 lg:justify-center">
                <h2 className="text-lg font-medium text-muted-foreground">โดรนบินได้ยังไง?</h2>
                <div className="relative mt-3 story-copy">
                  {scenes.map((s, i) => (
                    <article key={s.id} aria-hidden={i !== step} data-state={i === step ? 'on' : i < step ? 'past' : 'next'} className="story-panel">
                      <div className="flex min-w-0 items-center gap-2.5 text-base">
                        <span className="shrink-0 font-mono font-semibold">{String(i + 1).padStart(2, '0')}<span className="text-muted-foreground"> / {String(scenes.length).padStart(2, '0')}</span></span>
                        {s.term && <span className="min-w-0 truncate squircle-xl bg-muted px-2.5 py-0.5 text-muted-foreground">{s.term}</span>}
                      </div>
                      <h3 className="mt-2 font-display text-[1.6rem] font-extrabold leading-[1.2] text-balance sm:text-4xl lg:text-5xl">{s.short}</h3>
                      <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">{s.body}</p>
                      {s.formula && <p className="mt-3 border-l-2 border-brand-blue pl-4 text-base font-medium sm:mt-4 sm:text-lg">{s.formula}</p>}
                    </article>
                  ))}
                </div>
                <Link href="/docs/start/how-a-drone-flies" className="mt-4 inline-flex min-h-11 w-fit items-center gap-1.5 squircle-xl text-base font-medium text-brand-blue underline-offset-4 hover:underline">อ่านอธิบายเต็มๆ <ArrowUpRight className="size-4" aria-hidden /></Link>
                <ol className="mt-3 flex gap-1.5" aria-label="ความคืบหน้า">
                  {scenes.map((s, i) => (
                    <li key={s.id} className="h-0.5 flex-1 bg-line">
                      <span className="block h-full origin-left bg-foreground transition-transform duration-500" style={{ transform: `scaleX(${i <= step ? 1 : 0})` }} />
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>
      {!animated && (
        <div id="how" className="landing-container relative isolate scroll-mt-24 py-12">
          <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)]">
            <div>
              <h2 className="font-display text-3xl font-extrabold sm:text-4xl">โดรนบินได้ยังไง?</h2>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                ใบพัดดันอากาศลงจนโดรนลอยขึ้น พอปรับความเร็วของแต่ละใบ โดรนก็เปลี่ยนทิศทางได้
              </p>
              <Link href="/docs/start/how-a-drone-flies" className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-brand-blue">
                อ่านบทเรียนเรื่องการบิน <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </div>
            <div className="mx-auto w-full max-w-xs text-brand-blue"><FlightIllustration kind="beginner" /></div>
          </div>
          <div className="lesson-index">
            {scenes.map((scene, index) => (
              <details key={scene.id}>
                <summary>{index + 1}. {scene.short} · {scene.term}</summary>
                <p>{scene.body}</p>
                {scene.formula && <p className="font-semibold">{scene.formula}</p>}
              </details>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
