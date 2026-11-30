import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, MapPin, Plane } from 'lucide-react';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { JsonLd } from '@/components/JsonLd';
import { shareMetadata } from '@/lib/og';
import { abs } from '@/lib/site';
import { getWorks } from '@/lib/works';
import { Header } from '@/sections/Header';
import { SiteFooter } from '@/sections/SiteFooter';
import { about, milestones } from './content';

const title = `${about.title} โรงเรียน${about.school}`;
const description = about.introduction;
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/about' },
  ...shareMetadata({ title, description, path: '/about' }),
};
export const revalidate = 60;

const dateFormat = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Bangkok',
});
const yearFormat = new Intl.DateTimeFormat('th-TH', { year: 'numeric', timeZone: 'Asia/Bangkok' });
const jumpStyle =
  'inline-flex min-h-11 items-center gap-2 squircle-xl px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue';

export default async function AboutPage() {
  const timeline = [...milestones].sort((a, b) => a.date.localeCompare(b.date));
  const yearStarts = timeline.filter(
    (entry, index) => entry.date.slice(0, 4) !== timeline[index - 1]?.date.slice(0, 4),
  );
  const works = (await getWorks()).filter((work) => !work.sample);

  return (
    <>
      <Header />
      <Breadcrumbs items={[{ label: 'เกี่ยวกับชมรม' }]} />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'AboutPage',
          name: title,
          url: abs('/about'),
          inLanguage: 'th-TH',
          about: { '@id': abs('/#org') },
          isPartOf: { '@id': abs('/#site') },
        }}
      />

      <main className="mx-auto grid max-w-[84rem] grid-cols-1 gap-14 px-4 pb-24 pt-4 sm:px-6 lg:gap-16 xl:px-10">
        <section
          className="grid min-w-0 gap-2 squircle-panel border border-line bg-surface p-2 md:grid-cols-[minmax(0,.94fr)_minmax(0,1.06fr)] md:items-center"
          aria-labelledby="club-title"
        >
          <div className="flex min-w-0 flex-col gap-5 px-5 py-6 sm:px-7 lg:gap-6 lg:px-9 lg:py-9 xl:px-11">
            <p className="flex items-center gap-2 text-sm font-semibold text-brand-blue">
              <MapPin className="size-4 shrink-0" aria-hidden />
              {about.location}
            </p>
            <div>
              <h1 id="club-title" className="font-display font-extrabold tracking-tight">
                <span className="block whitespace-nowrap text-[clamp(2.125rem,5.5vw,4.5rem)] leading-[1.12]">
                  {about.title}
                </span>
                <span className="mt-2 block text-balance text-[clamp(1.25rem,2.5vw,2.15rem)] leading-tight">
                  {about.school}
                </span>
              </h1>
              <p className="mt-4 max-w-lg text-base leading-7 text-muted-foreground xl:text-lg xl:leading-8">
                {about.introduction}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href="#timeline" className={`${jumpStyle} bg-emphasis px-4 text-emphasis-foreground`}>
                ดูไทม์ไลน์ <ArrowDown className="size-4" aria-hidden />
              </a>
              <Link href="/works" className={`${jumpStyle} border border-line hover:bg-surface-2`}>
                ผลงานชมรม <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>
          <figure className="min-w-0 overflow-hidden squircle-3xl bg-surface-2">
            <div className="relative aspect-[4/3] sm:aspect-video md:aspect-[4/3] lg:aspect-[3/2]">
              <Image
                src={about.cover.src}
                alt={about.cover.alt}
                fill
                preload
                sizes="(min-width: 1344px) 42rem, (min-width: 768px) 53vw, 100vw"
                className="object-cover object-[50%_35%]"
              />
            </div>
            <figcaption className="border-t border-line px-4 py-3 text-sm text-muted-foreground sm:px-5">
              {about.cover.caption}
            </figcaption>
          </figure>
        </section>

        <section
          id="timeline"
          className="grid scroll-mt-24 gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.15fr)] lg:gap-12"
          aria-labelledby="timeline-title"
        >
          <div className="lg:sticky lg:top-24 lg:self-start">
            <h2
              id="timeline-title"
              className="font-display text-[clamp(2.3rem,4vw,4rem)] font-extrabold leading-tight tracking-tight"
            >
              ไทม์ไลน์ชมรม
            </h2>
            <p className="mt-3 max-w-xs text-base leading-7 text-muted-foreground">
              จากพื้นฐานหุ่นยนต์ไปถึงสนามแข่งโดรน งานแปรอักษร และการนำผลงานไปจัดแสดงที่ฮ่องกง
            </p>
            <nav aria-label="ข้ามไปตามปี" className="mt-5">
              <ul className="flex flex-wrap gap-1 lg:grid">
                {yearStarts.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className={`${jumpStyle} text-muted-foreground hover:bg-surface-2 hover:text-foreground`}
                    >
                      <span aria-hidden className="size-1.5 shrink-0 squircle-xl bg-brand-blue" />
                      {yearFormat.format(new Date(item.date))}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>

          <ol className="min-w-0 border-s border-line">
            {timeline.map((item) => (
              <li
                key={item.id}
                id={item.id}
                className="relative scroll-mt-24 pb-8 ps-5 last:pb-0 sm:ps-9"
              >
                <span
                  aria-hidden
                  className="absolute -start-1.5 top-4 size-3 squircle-xl border-2 border-canvas bg-brand-blue"
                />
                <article className="group grid gap-3 border-t border-line pb-2 pt-3">
                  <time dateTime={item.date} className="font-mono text-sm font-bold text-brand-blue">
                    {item.dateLabel ??
                      (item.date.length === 4 ? yearFormat : dateFormat).format(new Date(item.date))}
                  </time>
                  <h3 className="font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
                    {item.title}
                  </h3>
                  <p className="max-w-xl text-base leading-7 text-muted-foreground">
                    {item.description}
                  </p>
                  {item.image && (
                    <figure className="mt-1 max-w-xl overflow-hidden squircle-2xl border border-line bg-surface-2">
                      <Image
                        src={item.image.src}
                        alt={item.image.alt}
                        width={item.image.width}
                        height={item.image.height}
                        unoptimized={
                          item.image.src.startsWith('https://') &&
                          !item.image.src.startsWith('https://cdn.dekgp.com/')
                        }
                        sizes="(min-width: 640px) 36rem, 100vw"
                        className="block h-auto w-full"
                      />
                      {item.image.credit && (
                        <figcaption className="border-t border-line px-3 py-2 text-sm text-muted-foreground">
                          ภาพจาก {item.image.credit}
                        </figcaption>
                      )}
                    </figure>
                  )}
                  {item.links && (
                    <ul className="-ms-3 flex flex-wrap gap-x-2">
                      {item.links.map((link) => (
                        <li key={link.href}>
                          <Link
                            href={link.href}
                            className={`${jumpStyle} text-brand-blue hover:bg-brand-blue/10`}
                          >
                            {link.label}
                            <ArrowUpRight className="size-4 shrink-0" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              </li>
            ))}
          </ol>
        </section>

        {works.length > 0 && (
          <section aria-labelledby="club-works" className="border-t border-line pt-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="club-works"
                className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl"
              >
                ผลงานและกิจกรรม
              </h2>
              <Link href="/works" className={`${jumpStyle} text-brand-blue hover:bg-brand-blue/10`}>
                ดูผลงานทั้งหมด
                <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </div>
            <ul className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {works.map((work) => {
                const image = work.image || work.images.find(Boolean);
                return (
                  <li key={work.id} className="flex min-w-0">
                    <Link
                      href={`/works/${work.id}`}
                      className="group flex w-full min-w-0 flex-col squircle-3xl border border-line bg-surface p-2.5 transition-colors hover:border-foreground/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
                    >
                      <div className="relative aspect-video overflow-hidden squircle-2xl bg-surface-2">
                        {image ? (
                          <Image
                            src={image}
                            alt=""
                            fill
                            sizes="(min-width: 1344px) 25rem, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                            className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="grid size-full place-items-center text-muted-foreground">
                            <Plane className="size-10" strokeWidth={1.25} aria-hidden />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 items-start justify-between gap-3 px-3 pb-4 pt-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-bold leading-snug group-hover:text-brand-blue">
                            {work.title}
                          </h3>
                          {(work.year || work.location) && (
                            <p className="mt-1 text-sm text-muted-foreground">
                              {[work.year, work.location].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        <ArrowUpRight
                          aria-hidden
                          className="mt-0.5 size-5 shrink-0 text-muted-foreground group-hover:text-brand-blue"
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
