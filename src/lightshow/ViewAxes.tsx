'use client';

import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import type { CameraNudge, View } from './Viewport';

const faces = [
  { label: 'X', name: 'มุมขวา', view: 'side', color: 'bg-red-600 text-white' },
  { label: '−X', name: 'มุมซ้าย', view: 'left', color: 'bg-surface text-red-600 dark:text-red-300' },
  { label: 'Y', name: 'มุมหลัง', view: 'back', color: 'bg-emerald-700 text-white' },
  { label: '−Y', name: 'มุมหน้า', view: 'front', color: 'bg-surface text-emerald-800 dark:text-emerald-300' },
  { label: 'Z', name: 'มุมบน', view: 'top', color: 'bg-blue-600 text-white' },
  { label: '−Z', name: 'มุมล่าง', view: 'bottom', color: 'bg-surface text-blue-700 dark:text-blue-300' },
] as const;

export type AxisProjection = { x: number; y: number; depth: number };
export const worldDirections = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

const arrows: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
};

export function ViewAxes({ projection, onView, onDragStart, onRotate, onDragEnd, onNudge }: {
  projection: AxisProjection[];
  onView: (view: View) => void;
  onDragStart: () => void;
  onRotate: (x: number, y: number) => void;
  onDragEnd: () => void;
  onNudge: (action: CameraNudge) => void;
}) {
  const instructions = useId();
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || pointer.current || (event.target as HTMLElement).closest('button')) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    onDragStart();
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const delta = arrows[event.key];
    const zoom = event.key === '+' || event.key === '=' ? 1 : event.key === '-' ? -1 : null;
    if (delta) onNudge({ mode: event.shiftKey ? 'pan' : 'rotate', x: delta[0], y: delta[1] });
    else if (zoom) onNudge({ mode: 'zoom', direction: zoom });
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div className="absolute right-2 top-2 size-25 cursor-grab touch-none select-none squircle-3xl border border-line bg-surface/95 focus-visible:outline-2 focus-visible:outline-brand-blue active:cursor-grabbing"
      role="group" tabIndex={0} aria-label="ตัวชี้แกนมุมมอง" aria-describedby={instructions} title="ลากรอบแกนหรือใช้ปุ่มลูกศรเพื่อหมุนฉาก"
      onPointerDown={start} onKeyDown={navigate}
      onPointerMove={event => {
        const previous = pointer.current;
        if (!previous || previous.id !== event.pointerId) return;
        onRotate(event.clientX - previous.x, event.clientY - previous.y);
        pointer.current = { id: previous.id, x: event.clientX, y: event.clientY };
      }}
      onLostPointerCapture={event => {
        if (pointer.current?.id !== event.pointerId) return;
        pointer.current = null;
        onDragEnd();
      }}>
      <p id={instructions} className="sr-only">ลากพื้นที่ว่างรอบปุ่มแกนหรือใช้ลูกศรเพื่อหมุนกล้อง กด Shift พร้อมลูกศรเพื่อเลื่อนฉาก กดบวกหรือลบเพื่อซูม</p>
      {faces.map((face, i) => {
        const { x, y, depth } = projection[i];
        const dx = x * 34, dy = -y * 34;
        return <div key={face.label} className="pointer-events-none absolute inset-0" style={{ zIndex: Math.round((depth + 1) * 10) + i + 1 }}>
          {i % 2 === 0 && <span aria-hidden className="absolute left-1/2 top-1/2 h-px origin-left bg-current opacity-40"
            style={{ width: Math.hypot(dx, dy), transform: `rotate(${Math.atan2(dy, dx)}rad)` }} />}
          <button type="button" aria-label={face.name + ' (' + face.label + ')'} title={face.name + ' (' + face.label + ')'}
            className={'pointer-events-auto absolute left-1/2 top-1/2 grid size-6 place-items-center rounded-full border border-line font-mono text-[10px] font-bold shadow-sm hover:ring-2 hover:ring-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:outline-none ' + face.color}
            style={{ transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`, opacity: depth < -.5 ? .72 : 1 }}
            onClick={() => onView(face.view)}>{face.label}</button>
        </div>;
      })}
    </div>
  );
}
