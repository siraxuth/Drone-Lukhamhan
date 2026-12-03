export function ViewportSkeleton() {
  return (
    <div data-viewport-skeleton role="status" className="absolute inset-0 z-30 grid place-items-center bg-canvas">
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 motion-safe:animate-pulse">
        <div className="flex gap-2">
          <span className="h-7 w-14 squircle-xl border border-line bg-surface" />
          <span className="h-7 w-24 squircle-xl border border-line bg-surface" />
        </div>
        <div className="absolute right-0 top-0 size-24 squircle-3xl border border-line bg-surface" />
        <div className="absolute bottom-0 left-0 h-7 w-32 squircle-xl border border-line bg-surface" />
        <div className="absolute inset-x-[18%] bottom-[22%] h-px bg-line" />
        <div className="absolute inset-x-[28%] bottom-[30%] h-px bg-line" />
      </div>
      <p className="px-4 text-center text-sm font-medium text-muted-foreground">กำลังเปิดฉาก 3 มิติ…</p>
    </div>
  );
}
