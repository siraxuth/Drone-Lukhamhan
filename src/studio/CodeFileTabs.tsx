'use client';

import { useRef, useState, useEffect } from 'react';
import { Braces, FileCode2, FileText, Microchip } from 'lucide-react';
import { moveFile } from './code-files';
import { useStudioLocale } from './studio-locale';

export function CodeFileIcon({ name }: { name: string }) {
  const [Icon, color] = name === 'Main.ino' ? [Microchip, 'text-teal-700 in-[[data-studio-chrome=dark]]:text-teal-300'] :
    name.endsWith('.ino') ? [FileCode2, 'text-cyan-700 in-[[data-studio-chrome=dark]]:text-cyan-300'] :
    name.endsWith('.cpp') ? [Braces, 'text-blue-600 in-[[data-studio-chrome=dark]]:text-blue-300'] :
    [FileText, 'text-violet-600 in-[[data-studio-chrome=dark]]:text-violet-300'];
  return <span aria-hidden className={'grid size-6 shrink-0 place-items-center rounded-md bg-current/10 ' + color}>
    <Icon className="size-4" strokeWidth={1.9} />
  </span>;
}

type Drop = { name: string; after: boolean };
type Props = {
  files: string[];
  active: string;
  select: (file: string) => void;
  reorder: (files: string[]) => void;
  rename: (file: string) => void;
  editable: (file: string) => boolean;
};

export function CodeFileTabs({ files, active, select, reorder, rename, editable }: Props) {
  const t = useStudioLocale();
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<{ name: string; x: number; target?: Drop; moved: boolean } | null>(null);
  const [marker, setMarker] = useState<Drop | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  function reset() {
    drag.current = null;
    setMarker(null);
  }
  return <div ref={list} data-studio-file-tabs role="tablist" aria-label={t('ไฟล์โค้ด', 'Code files')}
    className="flex min-w-0 flex-1 self-stretch overflow-x-auto [scrollbar-width:none]">
    {files.map((file, index) => <button key={file} data-file={file} type="button" role="tab" aria-selected={active === file}
      title={file + ' · ' + t('ลากเพื่อเรียง หรือ Alt + ← →', 'Drag to reorder or use Alt + ← →') +
        (editable(file) ? ' · F2 ' + t('เปลี่ยนชื่อ', 'Rename') : '')}
      className="relative flex min-h-9 shrink-0 cursor-default touch-pan-x select-none items-center gap-2 border-r border-line px-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary active:cursor-grabbing"
      onClick={e => {
        if (!suppressClick.current || !e.detail) select(file);
        suppressClick.current = false;
      }}
      onDoubleClick={() => { if (editable(file)) rename(file); }}
      onKeyDown={e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const target = files[index + step];
        if (!target) return;
        if (e.altKey) {
          reorder(moveFile(files, file, target, step === 1));
          const tab = e.currentTarget;
          requestAnimationFrame(() => { tab.focus(); tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
        } else {
          select(target);
          (list.current?.children[index + step] as HTMLElement)?.focus();
        }
      }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        suppressClick.current = false;
        if (e.pointerType === 'touch') return;
        drag.current = { name: file, x: e.clientX, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const start = drag.current;
        const host = list.current;
        if (!start || !host || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        if (!start.moved && Math.abs(e.clientX - start.x) < 5) return;
        start.moved = true;
        const bounds = host.getBoundingClientRect();
        if (e.clientX < bounds.left + 28) host.scrollLeft -= 20;
        if (e.clientX > bounds.right - 28) host.scrollLeft += 20;
        const x = Math.min(bounds.right - 1, Math.max(bounds.left + 1, e.clientX));
        const i = Array.from(host.children).findIndex(tab => tab.getBoundingClientRect().right >= x);
        if (i < 0) return;
        const rect = host.children[i].getBoundingClientRect();
        const target = { name: files[i], after: x >= rect.left + rect.width / 2 };
        start.target = target;
        setMarker(target);
      }}
      onPointerUp={() => {
        const start = drag.current;
        suppressClick.current = !!start?.moved;
        if (start?.target) reorder(moveFile(files, start.name, start.target.name, start.target.after));
        reset();
      }}
      onLostPointerCapture={reset} onPointerCancel={reset}>
      <CodeFileIcon name={file}/>{file}
      {marker?.name === file && <span aria-hidden className={'absolute inset-y-1 w-0.5 rounded-full bg-primary ' + (marker.after ? 'right-0' : 'left-0')} />}
    </button>)}
  </div>;
}
