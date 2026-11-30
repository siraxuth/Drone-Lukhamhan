import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { benchParts, equipment, handed, partFamily, partName } from '@/rescue/bench';

const workZones = [
  ['FRAME', 'SKID', 'ARM', 'GIMBAL', 'WINCH'],
  ['MOTOR', 'PROP', 'BATTERY', 'TOOLS'],
];

export const benchViewportClass =
  'relative isolate h-[clamp(10rem,30svh,20rem)] overflow-hidden squircle-3xl sm:squircle-panel lg:h-[clamp(20rem,50svh,32rem)]';

export function RescueBenchLayout({
  header,
  viewport,
  instructions,
  item,
  loading,
}: {
  header: ReactNode;
  viewport: ReactNode;
  instructions: ReactNode;
  item: (id: string) => ReactNode;
  loading?: boolean;
}) {
  return (
    <section
      aria-label={loading ? 'กำลังโหลดโต๊ะประกอบโดรนกู้ภัย' : 'โต๊ะประกอบโดรนกู้ภัย'}
      aria-busy={loading}
      className="min-w-0 squircle-2xl border border-line bg-surface-2"
    >
      <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
        {header}
      </header>
      <div className="grid min-w-0 items-start gap-x-3 px-2 pb-3 sm:px-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="sticky top-0 z-10 min-w-0 bg-surface-2 py-2 lg:col-start-2 lg:row-start-1 lg:top-12">
          {viewport}
          <div className="grid min-h-12 gap-2 px-1 pt-2">{instructions}</div>
        </div>
        {workZones.map((zone, i) => (
          <div
            key={i}
            className={
              'grid min-w-0 grid-cols-2 content-start gap-x-2 gap-y-2 py-2 lg:row-start-1 ' +
              (i === 0 ? 'lg:col-start-1' : 'lg:col-start-3')
            }
          >
            {zone.map((group) => {
              const ids =
                group === 'TOOLS'
                  ? ['SCREW']
                  : benchParts.filter((part) => partFamily(part.id) === group).map((part) => part.id);
              const title = equipment[group]?.name ?? 'สกรู';
              return (
                <section
                  key={group}
                  aria-label={title}
                  className={(ids.length > 1 ? 'col-span-2 ' : '') + 'min-w-0 border-t border-line pt-1'}
                >
                  <h3 className="text-xs font-bold text-muted-foreground">{title}</h3>
                  <div
                    className={
                      'grid gap-x-1 ' +
                      (ids.length >= 4
                        ? 'grid-cols-4 lg:grid-cols-2 xl:grid-cols-4'
                        : ids.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-1')
                    }
                  >
                    {ids.map(item)}
                  </div>
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

export function RescueBenchSkeleton() {
  return (
    <RescueBenchLayout
      loading
      header={
        <>
          <strong>โต๊ะประกอบ SAR 15</strong>
          <Skeleton className="h-4 w-16 motion-reduce:animate-none" />
          <Skeleton className="h-7 w-24 squircle-xl motion-reduce:animate-none" />
        </>
      }
      viewport={
        <div className={benchViewportClass}>
          <Skeleton className="size-full motion-reduce:animate-none" />
          <span role="status" className="sr-only">
            กำลังโหลดโต๊ะประกอบ
          </span>
        </div>
      }
      instructions={<Skeleton className="mt-0.5 h-4 w-3/4 motion-reduce:animate-none" />}
      item={(id) => (
        <div
          key={id}
          aria-hidden
          className="grid min-w-0 justify-items-center gap-0.5 p-1 text-center text-xs"
        >
          <Skeleton className="h-11 w-3/4 squircle-xl motion-reduce:animate-none sm:h-14" />
          <div className="relative w-full">
            <span className="invisible">{id === 'SCREW' ? 'สกรูยึด' : partName(id)}</span>
            <Skeleton className="absolute inset-x-[12%] top-1 h-2 motion-reduce:animate-none" />
          </div>
          {(handed(id) || id === 'SCREW') && (
            <small className="relative block w-1/2">
              <span className="invisible">0</span>
              <Skeleton className="absolute inset-x-0 top-0.5 h-2 motion-reduce:animate-none" />
            </small>
          )}
        </div>
      )}
    />
  );
}
