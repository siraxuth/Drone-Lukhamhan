import { Check, Lightbulb } from 'lucide-react';

export function LessonMascot({ mood = 'idle' }: { mood?: 'idle' | 'hint' | 'ready' }) {
  return <span aria-hidden="true" data-mascot={mood}
    className="relative grid size-10 shrink-0 place-items-center squircle-xl border border-line bg-surface-2 text-brand-blue">
    <span className="absolute inset-x-1 top-2 flex justify-between">
      <span className="h-0.5 w-2.5 squircle-xl bg-current" />
      <span className="h-0.5 w-2.5 squircle-xl bg-current" />
    </span>
    <span className="absolute inset-x-2 top-2.5 h-2 border-x border-current" />
    <span className="relative mt-1 flex h-4 w-6 items-center justify-center gap-1.5 squircle-xl border border-current bg-surface">
      <span className="size-1 squircle-xl bg-current" />
      <span className="size-1 squircle-xl bg-current" />
    </span>
    {mood !== 'idle' && <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center squircle-xl bg-emphasis text-emphasis-foreground">
      {mood === 'ready' ? <Check size={10} /> : <Lightbulb size={10} />}
    </span>}
  </span>;
}
