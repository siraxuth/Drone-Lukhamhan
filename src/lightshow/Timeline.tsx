'use client';

import { ChevronLeft, ChevronRight, Diamond, Pause, Play, SkipBack, SkipForward, Trash2, Copy, ClipboardPaste, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { markerId, prepareTimelineRetiming, retimedFrame, type TimelineKey, type TimelineTiming } from './timeline-keys';
import { channels, colorFadeStart, firstFrame, frameLimit, ledOff, type Channel, type Interpolation, type ShowObject, type ShowProject } from './project';

export const control = 'inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 squircle-xl border border-line bg-surface px-2.5 text-xs font-semibold hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-blue disabled:cursor-not-allowed disabled:opacity-40';
export const field = 'w-full min-w-0 squircle-xl border border-line bg-canvas px-2 py-1.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-brand-blue';
export const channelLabels: Record<Channel, string> = { position: 'ตำแหน่ง', rotation: 'การหมุน', scale: 'ขนาด', color: 'สี LED' };

const displayNumber = (value: number) => Math.round(value * 1000) / 1000;

export function NumberField({ label, value, onValue, min, max, step = 1, readOnly = false, normalize, coach }: { label: string; value: number; onValue: (v: number) => void | false; min?: number; max?: number; step?: number | 'any'; readOnly?: boolean; normalize?: (v: number) => number; coach?: string }) {
  const displayValue = displayNumber(value);
  return <label data-coach={coach} className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">{label}<input aria-label={label} key={readOnly ? 'live' : value} type="number" inputMode="decimal" className={field}
    value={readOnly ? displayValue : undefined} defaultValue={readOnly ? undefined : displayValue} readOnly={readOnly} min={min} max={max} step={step}
    onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    onBlur={event => {
      if (readOnly) return;
      const next = event.currentTarget.valueAsNumber;
      if (!Number.isFinite(next)) event.currentTarget.value = String(displayValue);
      else {
        const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, step === 1 ? Math.round(next) : next));
        const committed = normalize ? normalize(clamped) : clamped;
        event.currentTarget.value = String(committed);
        if (committed !== (normalize ? displayValue : value) && onValue(committed) === false) {
          event.currentTarget.value = String(displayValue);
        }
      }
    }} /></label>;
}

export function FrameTimeField({ label, frame, start, end, fps, onFrame, coach }: {
  label: string; frame: number; start: number; end: number; fps: number; onFrame: (frame: number) => void; coach?: string;
}) {
  const toFrame = (seconds: number) => Math.round(seconds * fps) + start;
  const toSeconds = (value: number) => (value - start) / fps;
  return <NumberField coach={coach} label={label} value={toSeconds(frame)} min={0} max={displayNumber(toSeconds(end))} step="any"
    normalize={seconds => displayNumber(toSeconds(toFrame(seconds)))} onValue={seconds => onFrame(toFrame(seconds))} />;
}

type KeyboardMove = {
  objects: ReadonlySet<string>; keys: TimelineKey[]; anchor: TimelineKey; copy: boolean; pivot?: number; value: number; input: string;
};
export type TimelineShortcuts = {
  active: () => boolean;
  handle: (event: KeyboardEvent) => boolean;
};

type TimelineProps = {
  shortcuts: RefObject<TimelineShortcuts | null>;
  project: ShowProject; object?: ShowObject; selection: ReadonlySet<string>; frame: number; playing: boolean; mode: Interpolation;
  keyOwner?: string;
  heartMoveFrames?: readonly number[];
  channel: Channel; canPaste: boolean; children?: ReactNode;
  onFrame: (frame: number) => void; onPlay: () => void; onMode: (mode: Interpolation) => void;
  onChannel: (channel: Channel) => void; onSettings: (part: Partial<ShowProject>) => void;
  onSelectObject: (id: string) => void;
  onKeyframe: () => void; onCopy: () => void; onPaste: () => void; onDelete: (marks: readonly TimelineKey[]) => void; onDeleteAll: () => void;
  onMove: (marks: readonly TimelineKey[], timing: TimelineTiming, anchor: TimelineKey, copy?: boolean) => boolean | { blockedFrame: number };
};

export function Timeline(p: TimelineProps) {
  const { fps, start, end } = p.project;
  const [frameWindow, setFrameWindow] = useState<{ start: number; span: number } | null>(null);
  const span = Math.min(frameWindow?.span ?? end - start, end - start);
  const visibleStart = Math.max(start, Math.min(end - span, frameWindow?.start ?? start));
  const visibleEnd = visibleStart + span;
  const available = Math.max(1, span);
  const zoomed = span < end - start;
  const followPlayhead = useEffectEvent((frame: number) => {
    if (zoomed && (frame < visibleStart || frame > visibleEnd)) {
      setFrameWindow({ start: frame - Math.floor(span / 2), span });
    }
  });
  useEffect(() => { followPlayhead(p.frame); }, [p.frame]);
  const selected = useMemo(() => p.project.objects.filter(object => p.selection.has(object.id)), [p.project.objects, p.selection]);
  const visibleChannels = channels.filter(channel => selected.some(object =>
    channel === 'color' ? object.kind === 'drone' : channel !== 'scale' || object.kind !== 'bone'));
  const frameKeys = useMemo(() => {
    const tracks = new Map<Channel, number[]>();
    for (const channel of channels) {
      const frames = new Set<number>();
      for (const object of selected) for (const key of object.keys[channel]) frames.add(key.frame);
      tracks.set(channel, [...frames]);
    }
    return tracks;
  }, [selected]);
  const ledNames = useMemo(() => {
    const namesByFrame = new Map<number, string[]>();
    for (const object of selected) {
      if (object.kind !== 'drone') continue;
      for (const key of object.keys.color) {
        const names = namesByFrame.get(key.frame);
        if (names) names.push(object.name);
        else namesByFrame.set(key.frame, [object.name]);
      }
    }
    return namesByFrame;
  }, [selected]);
  const percent = (f: number) => ((f - visibleStart) / available) * 100;
  const marks = [...new Set(Array.from({ length: 7 }, (_, i) => Math.round(visibleStart + (span * i / 6))))];
  const allKeys = visibleChannels.flatMap(channel => (frameKeys.get(channel) ?? [])
    .filter(frame => frame >= start && frame <= end).map(frame => ({ channel, frame })));
  const visibleKeys = allKeys.filter(key => key.frame >= visibleStart && key.frame <= visibleEnd);
  const availableKeys = new Set(allKeys.map(markerId));
  const [picked, setPicked] = useState<{ objects: ReadonlySet<string>; keys: TimelineKey[] } | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [selectPrompt, setSelectPrompt] = useState(false);
  const [rejectedMove, setRejectedMove] = useState<{ project: ShowProject; objects: ReadonlySet<string>; frame: number; source: 'drag' | 'field' } | null>(null);
  const rejection = rejectedMove?.project === p.project && rejectedMove.objects === p.selection ? rejectedMove : null;
  const fieldWarning = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (rejection?.source === 'field') fieldWarning.current?.scrollIntoView({ block: 'nearest' });
  }, [rejection]);
  const pickedInScene = picked?.objects === p.selection;
  const marksPicked = pickedInScene ? picked.keys.filter(key => availableKeys.has(markerId(key))) : [];
  const selectedKeys = new Set(marksPicked.map(markerId));
  const anchor = { channel: p.channel, frame: p.frame };
  const ledCues = !p.playing && p.channel === 'color' && ledNames.has(p.frame) ? selected.flatMap(object => {
    if (object.kind !== 'drone') return [];
    const index = object.keys.color.findIndex(key => key.frame === p.frame);
    if (index < 0) return [];
    const key = object.keys.color[index];
    const previous = object.keys.color[index - 1];
    const transitionStart = key.fadeIn !== undefined
      ? colorFadeStart(start, key.frame, key.fadeIn, previous?.frame)
      : previous && previous.interpolation !== 'hold' && previous.value !== key.value
        ? Math.max(start, previous.frame) : key.frame;
    return [{ object, key, transitionStart }];
  }) : [];
  const keysToEdit = pickedInScene ? marksPicked : availableKeys.has(markerId(anchor)) ? [anchor] : [];
  const moveAnchor = selectedKeys.has(markerId(anchor)) ? anchor : keysToEdit.at(-1) ?? anchor;
  const heartMoveSelected = Boolean(p.heartMoveFrames?.length && marksPicked.length === p.heartMoveFrames.length &&
    marksPicked.every(key => key.channel === 'color' && p.heartMoveFrames?.includes(key.frame)));
  const gesture = useRef<{ pointer: number; x: number; anchor: TimelineKey; keys: TimelineKey[]; moved: boolean } | null>(null);
  const [preview, setPreview] = useState<{ anchor: TimelineKey; offset: number; keys: TimelineKey[]; ids: Set<string> } | null>(null);
  const [boxMode, setBoxMode] = useState(false);
  const [boxOutline, setBoxOutline] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const boxDrag = useRef<{ id: number; x: number; y: number; add: boolean; subtract: boolean } | null>(null);
  const ignoreBoxClick = useRef(false);
  const suppressClick = useRef(false);
  const pointerX = useRef<number | null>(null);
  const tracks = useRef<HTMLDivElement>(null);
  const timeline = useRef<HTMLElement>(null);
  const [keyboardMove, setRenderedKeyboardMove] = useState<KeyboardMove | null>(null);
  const keyboardMoveRef = useRef<KeyboardMove | null>(null);
  function setKeyboardMove(value: KeyboardMove | null) {
    keyboardMoveRef.current = value;
    setRenderedKeyboardMove(value);
  }
  const keyboard = keyboardMove?.objects === p.selection ? keyboardMove : null;
  const multiCoachLocation = heartMoveSelected || (!p.heartMoveFrames && marksPicked.length > 1) ? 'destination'
    : addMode ? 'marks' : p.heartMoveFrames?.length ? 'shortcut' : 'toggle';
  const scalingKeys = keyboard?.pivot !== undefined;
  const timing = keyboard?.pivot === undefined ? keyboard?.value
    : { pivot: keyboard.pivot, factor: keyboard.value };
  const activePreview = keyboard
    ? { anchor: keyboard.anchor, timing: timing!, ids: new Set(keyboard.keys.map(markerId)) }
    : preview && { ...preview, timing: preview.offset };
  const previewKeys = keyboard?.keys ?? preview?.keys;
  const previewCopy = keyboard?.copy ?? false;
  const checkPreview = useMemo(() => previewKeys
    ? prepareTimelineRetiming(selected, previewKeys, start, end, previewCopy) : undefined,
    [selected, previewKeys, start, end, previewCopy]);
  const blockedFrame = activePreview && checkPreview ? checkPreview(activePreview.timing) : undefined;
  const conflictMessage = (frame: number) => 'เฟรม ' + frame +
    (frame < start || frame > end ? ' อยู่นอกช่วงไทม์ไลน์' : ' มีคีย์ซ้อนกัน');
  const blockedMessage = blockedFrame === undefined ? '' : conflictMessage(blockedFrame);
  const rejectedMessage = rejection ? conflictMessage(rejection.frame) + ' · คีย์ยังอยู่ที่เดิม' : '';

  function pick(keys: TimelineKey[]) {
    setSelectPrompt(false);
    setRejectedMove(null);
    setPicked({ objects: p.selection, keys });
  }

  function zoomWindow(nextSpan: number) {
    const center = p.frame >= visibleStart && p.frame <= visibleEnd ? p.frame : Math.round((visibleStart + visibleEnd) / 2);
    setFrameWindow(nextSpan >= end - start ? null : { start: center - Math.floor(nextSpan / 2), span: nextSpan });
  }

  function panWindow(direction: number) {
    const distance = Math.max(1, Math.round(span * .75));
    setFrameWindow({ start: Math.max(start, Math.min(end - span, visibleStart + direction * distance)), span });
  }

  function move(keys: TimelineKey[], timing: TimelineTiming, from: TimelineKey, copy = false, source?: 'drag' | 'field') {
    const result = p.onMove(keys, timing, from, copy);
    if (result === true) {
      pick(keys.map(key => ({ ...key, frame: retimedFrame(key.frame, timing) })));
      timeline.current?.focus({ preventScroll: true });
    } else if (typeof result === 'object' && source) {
      setRejectedMove({ project: p.project, objects: p.selection, frame: result.blockedFrame, source });
    }
    return result;
  }
  function removeKeys() {
    if (keysToEdit.length) p.onDelete(keysToEdit);
    pick([]);
  }
  function clampOffset(keys: TimelineKey[], offset: number) {
    const frames = keys.map(key => key.frame);
    return Math.min(end - Math.max(...frames), Math.max(start - Math.min(...frames), offset));
  }
  function finishKeyboardMove() {
    const current = keyboardMoveRef.current;
    if (!current || current.objects !== p.selection) return;
    const timing = current.pivot === undefined ? current.value : { pivot: current.pivot, factor: current.value };
    if (typeof move(current.keys, timing, current.anchor, current.copy) !== 'object') setKeyboardMove(null);
  }
  const keyboardOrigin = useRef<number | null>(null);
  function beginKeyboardMove(mode: 'move' | 'copy' | 'scale') {
    if (!keysToEdit.length) { setSelectPrompt(true); return; }
    setSelectPrompt(false);
    setRejectedMove(null);
    keyboardOrigin.current = pointerX.current;
    setKeyboardMove({
      objects: p.selection, keys: keysToEdit, anchor: moveAnchor, copy: mode === 'copy',
      pivot: mode === 'scale' ? p.frame : undefined, value: mode === 'scale' ? 1 : 0, input: '',
    });
    timeline.current?.focus({ preventScroll: true });
  }
  function scaleFactor(value: number) {
    return Math.round(Math.max(.01, Math.min(100, value)) * 100) / 100;
  }

  function destination(event: PointerEvent<HTMLButtonElement>, drag: NonNullable<typeof gesture.current>) {
    const width = event.currentTarget.parentElement?.getBoundingClientRect().width ?? 0;
    if (!width) return 0;
    return clampOffset(drag.keys, Math.round((event.clientX - drag.x) * available / width));
  }
  function cancelDrag(pointer: number) {
    if (gesture.current?.pointer !== pointer) return;
    gesture.current = null;
    setPreview(null);
  }
  function stopBox() {
    boxDrag.current = null;
    setBoxOutline(null);
    setBoxMode(false);
  }

  function drawBox(event: PointerEvent<HTMLDivElement>) {
    const drag = boxDrag.current;
    if (!drag || drag.id !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.min(bounds.right, Math.max(bounds.left, event.clientX));
    const y = Math.min(bounds.bottom, Math.max(bounds.top, event.clientY));
    const width = Math.abs(x - drag.x);
    const height = Math.abs(y - drag.y);
    if (!boxOutline && Math.max(width, height) < 4) return;
    setBoxOutline({ left: Math.min(drag.x, x) - bounds.left, top: Math.min(drag.y, y) - bounds.top, width, height });
  }

  function selectBox(event: PointerEvent<HTMLDivElement>) {
    const drag = boxDrag.current;
    if (!drag || drag.id !== event.pointerId) return;
    const left = Math.min(drag.x, event.clientX), right = Math.max(drag.x, event.clientX);
    const top = Math.min(drag.y, event.clientY), bottom = Math.max(drag.y, event.clientY);
    stopBox();
    if (Math.max(right - left, bottom - top) < 4) return;
    ignoreBoxClick.current = true;
    const rows = new Map(Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-key-track]'),
      row => [row.dataset.keyTrack, row.getBoundingClientRect()]));
    const hits = visibleKeys.filter(key => {
      const row = rows.get(key.channel);
      if (!row) return false;
      const x = row.left + row.width * (key.frame - visibleStart) / available;
      const y = row.top + row.height / 2;
      return x >= left && x <= right && y >= top && y <= bottom;
    });
    if (drag.subtract) {
      const removed = new Set(hits.map(markerId));
      pick(marksPicked.filter(key => !removed.has(markerId(key))));
    } else if (drag.add) {
      pick([...new Map([...marksPicked, ...hits].map(key => [markerId(key), key])).values()]);
    } else pick(hits);
  }

  function handleShortcut(event: KeyboardEvent): boolean {
    const current = keyboardMoveRef.current;
    if (current?.objects === p.selection) {
      if (event.key === 'Escape') setKeyboardMove(null);
      else if (event.key === 'Enter') finishKeyboardMove();
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        const value = current.pivot === undefined ? clampOffset(current.keys, current.value + direction) : scaleFactor(current.value + direction * .1);
        setKeyboardMove({ ...current, value, input: String(value) });
      } else if (event.key === 'Backspace' || /^[0-9.-]$/.test(event.key)) {
        const input = event.key === 'Backspace' ? current.input.slice(0, -1) : (current.input + event.key).slice(0, 10);
        const scaling = current.pivot !== undefined;
        const pattern = scaling ? /^\d*(?:\.\d*)?$/ : /^-?\d*$/;
        if (pattern.test(input)) {
          const typed = Number.parseFloat(input);
          const value = scaling ? scaleFactor(Number.isFinite(typed) ? typed : 1) : clampOffset(current.keys, typed || 0);
          setKeyboardMove({ ...current, input, value });
        }
      } else if (event.ctrlKey || event.metaKey || event.altKey || event.key === 'Tab') {
        setKeyboardMove(null);
        return false;
      }
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey &&
      (((event.code === 'KeyG' || event.code === 'KeyS') && !event.shiftKey) || (event.code === 'KeyD' && event.shiftKey))) {
      if (!event.repeat) beginKeyboardMove(event.code === 'KeyS' ? 'scale' : event.code === 'KeyD' ? 'copy' : 'move');
    } else if (event.code === 'KeyB' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && visibleKeys.length) {
      if (!event.repeat) setBoxMode(true);
    } else if (event.code === 'KeyI' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      if (!event.repeat && p.object) p.onKeyframe();
    } else if (event.key === 'Escape' && (boxMode || boxDrag.current)) stopBox();
    else if (event.key === 'Delete') removeKeys();
    else if (event.code === 'KeyA' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) pick(visibleKeys);
    else if (event.key === 'Escape' && (gesture.current || marksPicked.length)) {
      if (gesture.current) cancelDrag(gesture.current.pointer);
      pick([]);
    } else return false;
    return true;
  }

  useImperativeHandle(p.shortcuts, () => ({
    active: () => keyboardMoveRef.current?.objects === p.selection,
    handle: handleShortcut,
  }));

  return (
    <section ref={timeline} data-coach="timeline" aria-label="ไทม์ไลน์" tabIndex={0}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardMove(null);
      }}
      onPointerMove={event => {
        pointerX.current = event.clientX;
        if (!keyboard || keyboard.input) return;
        keyboardOrigin.current ??= event.clientX;
        const width = tracks.current?.querySelector('[data-key-track]')?.getBoundingClientRect().width;
        if (!width) return;
        const delta = event.clientX - keyboardOrigin.current;
        const value = keyboard.pivot === undefined
          ? clampOffset(keyboard.keys, Math.round(delta * available / width))
          : scaleFactor(Math.exp(delta * 3 / width));
        if (value !== keyboard.value) setKeyboardMove({ ...keyboard, value });
      }}
      onClickCapture={event => {
        if (ignoreBoxClick.current) {
          ignoreBoxClick.current = false;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (!keyboard || event.button !== 0 || !tracks.current?.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        finishKeyboardMove();
      }}
      className="min-w-0 overflow-hidden squircle-3xl border border-line bg-surface focus-visible:outline-2 focus-visible:outline-brand-blue">
      <div data-coach-anchor className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-line px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="mr-2 text-sm font-extrabold">ไทม์ไลน์</h2>
          <button data-coach="firstFrame" className={control} onClick={() => p.onFrame(start)} aria-label="เฟรมแรก"><SkipBack size={14} /></button>
          <button data-coach="timelinePlay" className={control + ' min-w-20'} onClick={p.onPlay}>{p.playing ? <Pause size={14} /> : <Play size={14} />}{p.playing ? 'หยุด' : 'เล่น'}</button>
          <button className={control} onClick={() => p.onFrame(end)} aria-label="เฟรมสุดท้าย"><SkipForward size={14} /></button>
          <span className="ml-1 font-mono text-xs text-muted-foreground">{((p.frame - start) / fps).toFixed(2)} วิ</span>
        </div>
        <div className="grid w-full grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.7fr)] gap-2 sm:w-auto sm:grid-cols-[repeat(4,4.1rem)_6rem]">
          <NumberField coach="playhead" label="เฟรม" value={p.frame} min={start} max={end} onValue={p.onFrame} />
          <NumberField coach="fps" label="FPS" value={fps} min={1} max={60} onValue={v => p.onSettings({ fps: v })} />
          <NumberField coach="startFrame" label="เริ่ม" value={start} min={firstFrame} max={end} onValue={v => p.onSettings({ start: v })} />
          <NumberField coach="endFrame" label="จบ" value={end} min={start} max={frameLimit} onValue={v => p.onSettings({ end: v })} />
          <FrameTimeField coach="showDuration" label="เวลาโชว์ (วิ)" frame={end} start={start} end={frameLimit} fps={fps} onFrame={v => p.onSettings({ end: v })} />
        </div>
      </div>
      {!!p.heartMoveFrames?.length && <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <button data-coach={multiCoachLocation === 'shortcut' ? 'timelineMulti' : undefined} type="button" className={control} onClick={() => {
          const keys = (p.heartMoveFrames ?? []).map(frame => ({ channel: 'color' as const, frame }));
          setKeyboardMove(null);
          pick(keys);
          p.onChannel('color');
          p.onFrame(keys[keys.length - 1].frame);
        }}>เลือกหมุด LED เฟรม {p.heartMoveFrames.join(' และ ')}</button>
        {heartMoveSelected && <span className="text-xs text-muted-foreground" role="status">
          หมุดที่เลือก {marksPicked.map(key => key.frame).sort((a, b) => a - b).join(' และ ')} · กรอก {moveAnchor.frame + 2} ในช่องย้ายคีย์ไปเฟรม แล้วกด Enter หรือแตะนอกช่อง
        </span>}
      </div>}
      <div role="group" aria-label="ช่วงที่แสดงบนไทม์ไลน์" className="flex flex-wrap items-center gap-1.5 px-3 pt-2">
        <button className={control} disabled={!zoomed || visibleStart === start || Boolean(keyboard)} aria-label="เลื่อนช่วงเฟรมไปทางซ้าย" onClick={() => panWindow(-1)}><ChevronLeft size={16} /></button>
        <button className={control} disabled={span <= 8 || Boolean(keyboard)} aria-label="ซูมเข้าไทม์ไลน์" onClick={() => zoomWindow(Math.max(8, Math.floor(span / 2)))}><ZoomIn size={16} /></button>
        <button className={control} disabled={!zoomed || Boolean(keyboard)} aria-label="ซูมออกไทม์ไลน์" onClick={() => zoomWindow(span * 2)}><ZoomOut size={16} /></button>
        <button className={control} disabled={!zoomed || visibleEnd === end || Boolean(keyboard)} aria-label="เลื่อนช่วงเฟรมไปทางขวา" onClick={() => panWindow(1)}><ChevronRight size={16} /></button>
        {zoomed && <button className={control} disabled={Boolean(keyboard)} onClick={() => setFrameWindow(null)}>ทั้งฉาก</button>}
        <span className="text-xs tabular-nums text-muted-foreground" aria-live="polite">แสดงเฟรม {visibleStart}–{visibleEnd}</span>
      </div>
      <div className={'pt-2 ' + (p.object ? 'ml-[calc(4.8rem+1.75rem)] mr-5 sm:ml-[calc(6rem+1.75rem)]' : 'px-3')}>
        <input type="range" aria-label="เลื่อนเฟรม" min={visibleStart} max={visibleEnd} value={Math.max(visibleStart, Math.min(visibleEnd, p.frame))} onChange={event => p.onFrame(+event.target.value)} className="w-full accent-brand-blue" />
        <div className="relative h-4 font-mono text-[10px] tabular-nums text-muted-foreground">{marks.map(f => <span key={f} className="absolute -translate-x-1/2" style={{ left: percent(f) + '%' }}>{f}</span>)}</div>
      </div>
      {p.object ? (
        <div ref={tracks} className={'relative grid gap-px border-y border-line bg-line' + (boxMode ? ' touch-none cursor-crosshair' : '')}
          onPointerDownCapture={event => {
            ignoreBoxClick.current = false;
            if (keyboard || event.button !== 0 || !event.isPrimary || !(event.target instanceof HTMLElement || event.target instanceof SVGElement)) return;
            if (!event.target.closest('[data-key-track]') || (!boxMode && (event.pointerType === 'touch' || event.target.closest('button')))) return;
            boxDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, add: addMode || event.shiftKey, subtract: event.ctrlKey || event.metaKey };
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            timeline.current?.focus({ preventScroll: true });
          }}
          onPointerMove={drawBox} onPointerUp={selectBox} onPointerCancel={stopBox}
          onLostPointerCapture={() => { if (boxDrag.current) stopBox(); }}>
          {visibleChannels.map(channel => (
            <div key={channel} className="grid min-w-0 grid-cols-[4.8rem_minmax(0,1fr)] gap-2 bg-canvas px-3 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <button className={'py-1.5 text-left text-xs font-medium hover:text-brand-blue ' + (p.channel === channel ? 'text-brand-blue' : 'text-muted-foreground')}
                aria-pressed={p.channel === channel} onClick={() => p.onChannel(channel)}>{channelLabels[channel]}</button>
              <div data-key-track={channel} data-coach={channel === 'color' && multiCoachLocation === 'marks' ? 'timelineMulti' : undefined} className="relative mx-2 min-h-6">
                {p.frame >= visibleStart && p.frame <= visibleEnd && <div className="pointer-events-none absolute inset-y-0 w-px bg-brand-blue/50" aria-hidden style={{ left: percent(p.frame) + '%' }} />}
                {keyboard?.copy && keyboard.value !== 0 && keyboard.keys.filter(key => key.channel === channel).map(key =>
                  <span key={markerId(key)} aria-hidden className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-muted-foreground"
                    style={{ left: percent(key.frame) + '%' }}><Diamond size={10} fill="currentColor" /></span>)}
                {(frameKeys.get(channel) ?? []).filter(frame => frame >= visibleStart && frame <= visibleEnd).map(frame => {
                  const key = { channel, frame };
                  const id = markerId(key);
                  const highlighted = selectedKeys.has(id);
                  const moving = activePreview?.ids.has(id);
                  const names = channel === 'color' ? ledNames.get(frame) : undefined;
                  const owners = names ? ' · ' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' และอีก ' + (names.length - 3) + ' ลำ' : '') : '';
                  return <button type="button" key={frame} title={channelLabels[channel] + ' · เฟรม ' + frame + owners + ' · ลากเพื่อย้าย'} aria-label={channelLabels[channel] + ' เฟรม ' + frame} aria-pressed={highlighted}
                    className={'absolute top-1/2 flex size-5 touch-none -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center focus-visible:outline-2 focus-visible:outline-brand-blue active:cursor-grabbing ' +
                      (moving && blockedMessage ? 'z-10 text-destructive' : moving || highlighted ? 'z-10 text-brand-blue' : p.frame === frame ? 'text-foreground' : 'text-muted-foreground')}
                    style={{ left: percent(moving && activePreview ? retimedFrame(frame, activePreview.timing) : frame) + '%' }}
                    onPointerDown={event => {
                      if (keyboard || event.button !== 0 || !event.isPrimary) return;
                      suppressClick.current = false;
                      gesture.current = { pointer: event.pointerId, x: event.clientX, anchor: key, keys: highlighted ? marksPicked : [key], moved: false };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={event => {
                      const drag = gesture.current;
                      if (!drag || drag.pointer !== event.pointerId || (!drag.moved && Math.abs(event.clientX - drag.x) < 4)) return;
                      if (!drag.moved) setRejectedMove(null);
                      drag.moved = true;
                      const offset = destination(event, drag);
                      setPreview(current => current?.offset === offset ? current : { anchor: drag.anchor, offset, keys: drag.keys, ids: current?.ids ?? new Set(drag.keys.map(markerId)) });
                    }}
                    onPointerUp={event => {
                      const drag = gesture.current;
                      if (!drag || drag.pointer !== event.pointerId) return;
                      const offset = destination(event, drag);
                      suppressClick.current = drag.moved;
                      cancelDrag(event.pointerId);
                      if (drag.moved && offset) move(drag.keys, offset, drag.anchor, false, 'drag');
                    }}
                    onPointerCancel={event => cancelDrag(event.pointerId)}
                    onLostPointerCapture={event => cancelDrag(event.pointerId)}
                    onClick={event => {
                      if (event.detail && suppressClick.current) return;
                      pick(event.shiftKey || addMode
                        ? highlighted ? marksPicked.filter(mark => markerId(mark) !== id) : [...marksPicked, key]
                        : [key]);
                      p.onChannel(channel);
                      p.onFrame(frame);
                    }}>
                    <Diamond size={10} fill="currentColor" />
                    {activePreview && markerId(activePreview.anchor) === id && <span aria-hidden className="pointer-events-none absolute bottom-full z-10 whitespace-nowrap squircle-xl border border-line bg-surface px-1.5 text-xs">เฟรม {retimedFrame(frame, activePreview.timing)}</span>}
                  </button>;
                })}
              </div>
            </div>
          ))}
          {!keyboard && <p role="status" className="pointer-events-none absolute bottom-full right-2 z-20 max-w-[calc(100%-1rem)] squircle-xl border border-line bg-surface px-2 py-1 text-xs font-semibold text-destructive empty:sr-only">
            {preview ? blockedMessage : rejection?.source === 'drag' ? rejectedMessage : ''}
          </p>}
          {boxOutline && <span aria-hidden className="pointer-events-none absolute z-20 border border-brand-blue bg-brand-blue/15" style={boxOutline} />}
        </div>
      ) : <p className="border-y border-line px-3 py-2 text-xs text-muted-foreground">เลือกวัตถุเพื่อดูแทร็กคีย์เฟรม</p>}
      {boxMode && <p role="status" className="px-3 pt-2 text-xs text-brand-blue">
        ลากกรอบครอบหมุดที่ต้องการ กด Shift เพื่อเพิ่ม หรือ Ctrl/⌘ เพื่อเอาหมุดในกรอบออก
      </p>}
      {selectPrompt && !keysToEdit.length && <p role="status" className="px-3 pt-2 text-xs text-brand-blue">คลิกเลือกหมุดบนไทม์ไลน์ก่อนกดคีย์ลัด</p>}
      {ledCues.length > 0 && <section aria-label="รายละเอียดคีย์สี LED" className="grid gap-2 border-b border-line bg-surface-2 px-3 py-2.5">
        <h3 className="text-xs font-bold">คีย์สี LED เฟรม {p.frame} · {ledCues.length} ลำ</h3>
        <ul className="grid max-h-44 gap-1 overflow-y-auto overscroll-contain text-xs sm:grid-cols-2 lg:grid-cols-3">
          {ledCues.map(({ object, key, transitionStart }) => <li key={object.id} className="flex min-w-0 items-start gap-2 squircle-xl border border-line bg-surface p-2">
            <span className="mt-0.5 size-4 shrink-0 squircle-xl border border-line" style={{ backgroundColor: key.value }} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="break-all font-semibold">{object.name} · {key.value === ledOff ? 'ไฟดับ' : key.value}</p>
              <p className="text-muted-foreground">{transitionStart < key.frame
                ? 'ไล่สีเฟรม ' + transitionStart + '–' + key.frame
                : 'เปลี่ยนที่เฟรม ' + key.frame}</p>
            </div>
            {selected.length > 1 && <button className={control} onClick={() => p.onSelectObject(object.id)} aria-label={'เลือกเฉพาะ ' + object.name}>เลือกลำนี้</button>}
          </li>)}
        </ul>
      </section>}
      {keyboard && <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-y border-line bg-surface-2 px-3 py-2 text-xs">
        <p>{keyboard.pivot === undefined
          ? (keyboard.copy ? 'ทำสำเนา' : 'ย้าย') + ' ' + keyboard.keys.length + ' หมุด · ' + (keyboard.value > 0 ? '+' : '') + keyboard.value + ' เฟรม'
          : 'ยืด/หด ' + keyboard.keys.length + ' หมุด · ×' + keyboard.value + ' จากเฟรม ' + keyboard.pivot}
          {blockedMessage && <span className="block font-semibold text-destructive">{blockedMessage}</span>}
          <span className="block text-muted-foreground">{keyboard.pivot === undefined ? 'ขยับเมาส์หรือพิมพ์จำนวนเฟรม' : 'ขยับเมาส์ หรือพิมพ์ตัวคูณ เช่น 0.5 หรือ 2'} กด Enter เพื่อยืนยัน หรือ Esc เพื่อยกเลิก</span>
        </p>
        {scalingKeys && <label className="grid w-24 gap-1">
          ตัวคูณเวลา
          <input aria-label="ตัวคูณเวลา" type="number" inputMode="decimal" min={.01} max={100} step={.01}
            className={field} value={keyboard.input} placeholder={String(keyboard.value)} onChange={event => {
              const number = event.currentTarget.valueAsNumber;
              setKeyboardMove({ ...keyboard, input: event.currentTarget.value, value: Number.isFinite(number) ? scaleFactor(number) : 1 });
            }} onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === 'Enter') finishKeyboardMove();
              else setKeyboardMove(null);
              timeline.current?.focus({ preventScroll: true });
            }} />
        </label>}
        <div className="flex gap-1">
          <button type="button" className={control} onClick={finishKeyboardMove}>ยืนยันตำแหน่งคีย์</button>
          <button type="button" className={control} onClick={() => setKeyboardMove(null)}>ยกเลิกการย้ายคีย์</button>
        </div>
      </div>}
      {allKeys.length > 0 && <p className="px-3 pt-2 text-xs text-muted-foreground">
        กด B หรือลากจากที่ว่างเพื่อเลือกเป็นกรอบ กด Shift แล้วคลิกเพื่อเพิ่มทีละหมุด ใช้ G ย้าย, S ยืด/หดเวลา และ Shift+D ทำสำเนา
      </p>}
      <div className="flex flex-wrap items-end gap-2 p-3">
        <button type="button" className={control} disabled={!visibleKeys.length || Boolean(keyboard)} aria-pressed={boxMode}
          onClick={() => { if (boxMode) stopBox(); else setBoxMode(true); }}>ลากกรอบเลือกคีย์</button>
        <button data-coach={multiCoachLocation === 'toggle' ? 'timelineMulti' : undefined} className={control} disabled={!allKeys.length} aria-pressed={addMode} onClick={() => setAddMode(value => !value)}>เลือกหลายคีย์</button>
        <button className={control} disabled={!visibleKeys.length} onClick={() => pick(visibleKeys)}>เลือกคีย์ที่เห็นทั้งหมด</button>
        {marksPicked.length > 1 && <button className={control} onClick={() => pick([])}>เลิกเลือก {marksPicked.length} หมุด</button>}
        <button className={control} disabled={!keysToEdit.length} onClick={() => beginKeyboardMove('scale')}>ยืด/หดเวลา</button>
        <button className={control} disabled={!p.object} onClick={p.onKeyframe}><Diamond size={13} />ปักคีย์</button>
        <button className={control} disabled={!p.object} onClick={p.onCopy}><Copy size={13} />คัดลอกคีย์</button>
        <button className={control} disabled={!p.object || !p.canPaste} onClick={p.onPaste}><ClipboardPaste size={13} />วางคีย์</button>
        <button className={control} disabled={!keysToEdit.length} onClick={removeKeys} title="ลบหมุดที่เลือก"><Trash2 size={13} />ลบคีย์</button>
        <button className={control} disabled={!visibleChannels.some(channel => frameKeys.get(channel)?.length)} onClick={p.onDeleteAll}
          title="ล้างทุกแทร็กของวัตถุที่เลือกและคงท่ากับสีที่เฟรมปัจจุบัน"><Trash2 size={13} />ล้างคีย์ทั้งหมดของที่เลือก</button>
        {selected.length > 1 && <span className="self-center text-xs text-muted-foreground">แสดงคีย์ของ {selected.length} วัตถุที่เลือก</span>}
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">ช่วงเปลี่ยนค่า
          <select aria-label="ช่วงเปลี่ยนค่า" className={field + ' w-auto'} value={p.mode} onChange={event => p.onMode(event.target.value as Interpolation)}>
            <option value="linear">สม่ำเสมอ</option><option value="hold">ค้างค่า</option><option value="ease">เร่งแล้วชะลอ</option>
          </select>
        </label>
        {p.keyOwner && <span className="max-w-40 self-center truncate text-xs text-muted-foreground" title={p.keyOwner}>คีย์ของ {p.keyOwner}</span>}
        <div data-coach={multiCoachLocation === 'destination' ? 'timelineMulti' : undefined} className="w-24" onFocus={() => setRejectedMove(null)}>
          <NumberField label="ย้ายคีย์ไปเฟรม" value={moveAnchor.frame} min={start} max={end} readOnly={!keysToEdit.length}
            onValue={to => { if (move(keysToEdit, to - moveAnchor.frame, moveAnchor, false, 'field') !== true) return false; }} />
          {heartMoveSelected && <span className="text-xs font-semibold text-brand-blue">ขั้นนี้กรอก {moveAnchor.frame + 2}</span>}
        </div>
        <p ref={fieldWarning} role="status" className="basis-full text-xs font-semibold text-destructive empty:sr-only">{rejection?.source === 'field' ? rejectedMessage : ''}</p>
      </div>
    </section>
  );
}
