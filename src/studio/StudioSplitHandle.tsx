'use client';

import { useStudioLocale } from './studio-locale';

import { useEffect, useRef, useState, type RefObject } from 'react';

const storageKey = 'drone-studio:code-pane-percent';
const clamp = (value: number) => Math.max(29, Math.min(72, Math.round(value)));

export function StudioSplitHandle({ host }: { host: RefObject<HTMLDivElement | null> }) {
  const [size, setSize] = useState(64);
  const [sideBySide, setSideBySide] = useState(true);
  const current = useRef(64);

  function resize(value: number, save: boolean) {
    const next = clamp(value);
    current.current = next;
    host.current?.style.setProperty('--studio-code-pane', `${next}%`);
    setSize(next);
    if (save) try { localStorage.setItem(storageKey, String(next)); } catch { /* Keep the current layout. */ }
  }

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setSideBySide(media.matches);
    update();
    media.addEventListener('change', update);
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved >= 29 && saved <= 72) resize(saved, false);
    } catch { /* Use the default split. */ }
    return () => media.removeEventListener('change', update);
  }, [host]);

  const t = useStudioLocale();
  return <div role="separator" tabIndex={0} aria-label={t("ปรับขนาดพื้นที่โค้ดและสนาม", "Resize code and simulator panes")}
    aria-controls="studio-editor-pane studio-simulator-pane" aria-orientation={sideBySide ? 'vertical' : 'horizontal'}
    aria-valuemin={29} aria-valuemax={72} aria-valuenow={size}
    className="hidden min-h-2 min-w-2 touch-none select-none items-center justify-center bg-surface-2 text-muted-foreground outline-none hover:bg-primary/25 focus-visible:bg-primary/25 md:flex md:cursor-row-resize lg:cursor-col-resize"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
      const bounds = host.current?.getBoundingClientRect();
      if (!bounds) return;
      const fraction = sideBySide ? (event.clientX - bounds.left) / bounds.width : (event.clientY - bounds.top) / bounds.height;
      if (Number.isFinite(fraction)) resize(fraction * 100, false);
    }}
    onLostPointerCapture={() => resize(current.current, true)}
    onKeyDown={event => {
      const increase = event.key === (sideBySide ? 'ArrowRight' : 'ArrowDown');
      const decrease = event.key === (sideBySide ? 'ArrowLeft' : 'ArrowUp');
      if (increase || decrease || event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        resize(event.key === 'Home' ? 29 : event.key === 'End' ? 72 : current.current + (increase ? 2 : -2), true);
      }
    }}>
    <span className="h-0.5 w-6 rounded-full bg-current lg:h-6 lg:w-0.5" aria-hidden />
  </div>;
}
