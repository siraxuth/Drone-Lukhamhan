import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, MapPin, Plane } from 'lucide-react';

type Props = { id: string; title: string; summary: string; image: string | null; year: string; location: string; n: number };

export function ShowcaseCard({ id, title, summary, image, year, location, n }: Props) {
  return (
    <Link
      href={`/works/${id}`}
      draggable={false}
      data-reveal-item
      className="group flex work-entry shrink-0 snap-start flex-col transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue"
    >
      <div className="relative aspect-video overflow-hidden squircle-md bg-emphasis">
        {image ? (
          <Image src={image} alt="" fill sizes="(min-width: 768px) 23rem, 76vw" draggable={false} className="object-cover transition-transform duration-700 group-hover:scale-105" />
        ) : (
          <div className="grid size-full place-items-center text-white/50" aria-hidden><Plane className="size-10" strokeWidth={1.25} /></div>
        )}
        <span className="absolute left-2.5 top-2.5 squircle-xl bg-emphasis px-2.5 py-0.5 font-mono text-base font-semibold text-emphasis-foreground">{String(n).padStart(2, '0')}</span>
        {n === 1 && <span className="absolute right-2.5 top-2.5 squircle-xl bg-surface px-2.5 py-0.5 text-base font-semibold text-foreground">เด่น</span>}
      </div>
      <div className="flex flex-1 flex-col px-1 pb-1 pt-4">
        <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          {year && <span className="shrink-0 squircle-xl bg-surface-2 px-2 py-0.5 font-medium text-foreground">{year}</span>}
          {location && (
            <span className="flex min-w-0 items-center gap-1" title={location}>
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{location}</span>
            </span>
          )}
        </div>
        <h3 className="mt-2 line-clamp-2 font-display text-xl font-extrabold leading-snug group-hover:text-brand-blue">{title}</h3>
        <p className="mt-2 line-clamp-2 text-base text-muted-foreground">{summary}</p>
        <span className="mt-auto inline-flex min-h-11 items-center gap-1 pt-3 text-base font-semibold text-brand-blue">ดูรายละเอียด <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden /></span>
      </div>
    </Link>
  );
}
