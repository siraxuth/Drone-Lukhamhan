'use client';

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { autoUpdate, computePosition, flip, hide, offset, shift } from '@floating-ui/dom';
import { ArrowRight, ChevronDown, ChevronUp, CircleCheck, LocateFixed, Mouse } from 'lucide-react';
import { LessonMascot } from './LessonMascot';
import { control, field } from './Timeline';
import { skipReasonLabels, skipReasons, type SkipReason } from './lesson-insights';
import { lessonOrder, lessons, type LessonId, type LessonStep, type LessonTarget } from './lessons';
import { completedSteps } from './lesson-progress';
import type { LessonDrafts, LessonProgress } from './files';

const primary = control + ' bg-emphasis! text-emphasis-foreground hover:opacity-90';

export function LessonSpotlight({ scope, target, step }: { scope: RefObject<HTMLElement | null>; target?: LessonTarget; step: number }) {
  useEffect(() => {
    const root = scope.current;
    if (!root || !target) return;
    let current: HTMLElement | null = null;
    let stop: (() => void) | undefined;
    const bubble = root.querySelector<HTMLElement>('[data-lesson-tip]');
    if (!bubble) return;
    const sync = () => {
      const match = root.querySelector<HTMLElement>('[data-coach="' + target + '"]');
      if (match === current) return;
      current?.removeAttribute('data-coach-highlight');
      match?.setAttribute('data-coach-highlight', '');
      stop?.();
      current = match;
      if (!match) {
        bubble.style.removeProperty('left');
        bubble.style.removeProperty('top');
        return;
      }
      const anchor = match.querySelector<HTMLElement>('[data-coach-anchor]') ?? match;
      const sidePanel = match.closest('[aria-label="เครื่องมือและบทฝึก"]');
      const details = anchor.closest('details');
      if (details) details.open = true;
      let revealed = false;
      let positionRequest = 0;
      stop = autoUpdate(anchor, bubble, async () => {
        if (!revealed && anchor.getClientRects().length) {
          // The object list can still be opening on mobile when the target changes.
          revealed = true;
          anchor.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        }
        const request = ++positionRequest;
        const wide = window.matchMedia('(min-width: 64rem)').matches;
        if (target === 'viewport' && !wide) {
          // Keep the controls above the canvas clear for touch and small screens.
          bubble.style.left = '8px';
          bubble.style.top = 'max(8px, calc(100dvh - ' + (bubble.offsetHeight + 8) + 'px))';
          return;
        }
        const besidePanel = sidePanel && wide;
        const { x, y, middlewareData } = await computePosition(anchor, bubble, {
          strategy: 'fixed',
          placement: besidePanel ? 'left-start' : 'bottom-start',
          middleware: [
            offset(12),
            flip({ padding: 8, fallbackAxisSideDirection: 'end' }),
            shift({ padding: 8 }),
            hide({ strategy: 'referenceHidden' }),
          ],
        });
        if (current !== match || request !== positionRequest) return;
        const canvasLeft = target === 'timeline' && wide
          ? root.querySelector('[data-coach="viewport"]')?.getBoundingClientRect().left : undefined;
        // Keep instructions accessible without covering the sidebar once its anchor scrolls away.
        if (middlewareData.hide?.referenceHidden) {
          bubble.style.left = (canvasLeft ?? 8) + 'px';
          bubble.style.top = 'max(8px, calc(100dvh - ' + (bubble.offsetHeight + 8) + 'px))';
        } else if (besidePanel) {
          const panelLeft = sidePanel.getBoundingClientRect().left;
          const anchorTop = anchor.getBoundingClientRect().top;
          bubble.style.left = Math.max(8, panelLeft - bubble.offsetWidth - 12) + 'px';
          bubble.style.top = Math.max(8, Math.min(anchorTop, window.innerHeight - bubble.offsetHeight - 8)) + 'px';
        } else {
          bubble.style.left = (canvasLeft === undefined ? x : Math.max(x, canvasLeft)) + 'px';
          bubble.style.top = Math.max(8, Math.min(y, window.innerHeight - bubble.offsetHeight - 8)) + 'px';
        }
      });
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-coach'] });
    return () => { observer.disconnect(); stop?.(); bubble.style.removeProperty('left'); bubble.style.removeProperty('top'); current?.removeAttribute('data-coach-highlight'); current = null; };
  }, [scope, target, step]);
  return null;
}

export function LessonCatalog({ completed, current, drafts, disabled, onStart, onResume }: {
  completed: LessonId[]; current: LessonProgress | null; drafts: LessonDrafts; disabled: boolean;
  onStart: (lesson: LessonId) => void; onResume: () => void;
}) {
  return <div className="grid gap-3">
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground">ผ่าน {completed.length} จาก {lessonOrder.length} บท</p>
    </div>
    <progress className="h-1.5 w-full accent-brand-blue" max={lessonOrder.length} value={completed.length} aria-label="ความคืบหน้าทั้งหลักสูตร" />
    {current && <div className="grid gap-1 squircle-xl border border-brand-blue bg-surface-2 p-2.5">
      <p className="text-sm font-bold">{lessons[current.lesson].title}</p>
      <p className="text-xs text-muted-foreground">{lessons[current.lesson].steps[current.step]
        ? 'ขั้น ' + (current.step + 1) + ' · ' + lessons[current.lesson].steps[current.step].title
        : current.skipped?.length ? 'เหลือ ' + current.skipped.length + ' ขั้นที่ข้าม' : 'ผ่านบทนี้แล้ว'}</p>
      <button className={primary + ' justify-self-start'} onClick={onResume}>
        {current.step < lessons[current.lesson].steps.length ? 'เรียนต่อ' : 'ดูผลบทนี้'}
        <ArrowRight size={14} aria-hidden />
      </button>
    </div>}
    <ol className="grid gap-2">
      {lessonOrder.map((id, index) => (
        <li key={id}>
          <button type="button" disabled={disabled} onClick={() => onStart(id)}
            className="grid min-h-16 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 squircle-2xl border border-line bg-surface-2 p-2.5 text-left hover:border-brand-blue focus-visible:outline-2 focus-visible:outline-brand-blue disabled:opacity-50">
            <span className="grid size-8 place-items-center squircle-xl bg-brand-blue/10 text-sm font-bold text-brand-blue">
              {completed.includes(id) ? <CircleCheck size={17} aria-label="ผ่านแล้ว" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold">{lessons[id].title}</span>
              <span className="block text-xs leading-5 text-muted-foreground">{lessons[id].summary}</span>
              {drafts[id]?.progress && <span className="block text-xs font-semibold text-brand-blue">
                {drafts[id].progress.step < lessons[id].steps.length
                  ? 'เรียนต่อจากขั้น ' + (drafts[id].progress.step + 1)
                  : 'ดูฉากฝึกและผลบทนี้'}
              </span>}
            </span>
            <ArrowRight size={14} className="text-muted-foreground" aria-hidden />
          </button>
        </li>
      ))}
    </ol>
  </div>;
}

export function LessonCoach({ progress, ready, alreadyPassed, instructions, feedback, collectSkipReason, onHint, onLocate, onBack, onReview, onExitReview, onNext, onSkip, onExit, onCatalog, onNextLesson, children }: {
  progress: LessonProgress; ready: boolean; alreadyPassed: boolean; onHint: () => void; onLocate: () => void; onBack: () => void;
  collectSkipReason: boolean; onNext: () => void; onSkip: (reason?: SkipReason) => void; onExit: () => void; onCatalog: () => void;
  onNextLesson: (id: LessonId) => void; instructions?: readonly string[]; feedback?: string; children?: ReactNode;
  onReview: (step: number) => void; onExitReview: () => void;
}) {
  const lesson = lessons[progress.lesson];
  const step: LessonStep | undefined = lesson.steps[progress.step];
  const position = lessonOrder.indexOf(progress.lesson);
  const nextLesson = lessonOrder[position + 1];
  const skipped = progress.skipped?.length ?? 0;
  const reviewable = progress.skipped?.filter(index => index !== progress.step) ?? [];
  const canGoBack = progress.reviewing ? progress.skipped?.some(index => index < progress.step) : progress.step > 0;
  const [collapsed, setCollapsed] = useState(false);
  const [hintStep, setHintStep] = useState<number | null>(null);
  const hintOpen = hintStep === progress.step;
  const detailsId = useId();
  const hintId = useId();
  const body = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const wasReviewing = useRef(progress.reviewing);

  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [progress.step]);

  useEffect(() => {
    if (!hintOpen || collapsed || !body.current || !hint.current) return;
    const panel = body.current.getBoundingClientRect();
    const message = hint.current.getBoundingClientRect();
    if (message.top < panel.top) body.current.scrollTop -= panel.top - message.top;
    else if (message.bottom > panel.bottom) body.current.scrollTop += Math.min(message.top - panel.top, message.bottom - panel.bottom);
  }, [hintOpen, collapsed, feedback]);

  useEffect(() => {
    if (progress.reviewing || wasReviewing.current || !step) heading.current?.focus({ preventScroll: true });
    wasReviewing.current = progress.reviewing;
  }, [progress.reviewing, step]);

  const reviewList = <ol className="grid w-full gap-1 text-xs text-muted-foreground" aria-label="ขั้นที่ข้าม">
    {reviewable.map(index => {
      const skippedStep = lesson.steps[index];
      return skippedStep && <li key={index}>
        <button type="button" className={control + ' w-full justify-between gap-2 whitespace-normal py-1.5 text-left'} onClick={() => onReview(index)}>
          <span>ขั้น {index + 1} · {skippedStep.title}</span>
          <ArrowRight size={14} className="shrink-0" aria-hidden />
        </button>
      </li>;
    })}
  </ol>;

  return (
    <section data-lesson-tip className="fixed left-2 top-[65vh] z-30 grid max-h-[min(70dvh,max(15rem,38dvh))] w-[min(19rem,calc(100vw-1rem))] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden squircle-2xl border border-brand-blue bg-surface text-sm shadow-lg lg:max-h-[min(75dvh,max(15rem,48dvh))]"
      aria-label="คู่มือบทฝึก">
      {step ? <>
        <header className="grid gap-1 border-b border-line p-2.5">
          <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
            <span>{progress.reviewing ? 'ทบทวนขั้นที่ข้าม' : 'บท ' + (position + 1)} · ขั้น {progress.step + 1}/{lesson.steps.length}</span>
            <div className="flex gap-1">
              <button className={control + ' px-2'} aria-controls={detailsId} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
                {collapsed ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />}
                {collapsed ? 'เปิดคู่มือ' : 'ย่อคู่มือ'}
              </button>
              <button className={control + ' px-2'} onClick={onExit} aria-label="พักบทฝึก">พัก</button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="shrink-0 cursor-pointer squircle-xl hover:ring-2 hover:ring-brand-blue/40 focus-visible:outline-2 focus-visible:outline-brand-blue"
              aria-label="ถามจุดไฟ" aria-controls={hintId} aria-expanded={hintOpen && !collapsed} title="ถามจุดไฟ"
              onClick={() => {
                const opening = !hintOpen || collapsed;
                setHintStep(opening ? progress.step : null);
                if (opening) {
                  setCollapsed(false);
                  onHint();
                }
              }}>
              <LessonMascot mood={ready ? 'ready' : hintOpen && !collapsed ? 'hint' : 'idle'} />
            </button>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">จุดไฟ · {hintOpen && !collapsed ? 'คำใบ้เปิดอยู่' : 'กดรูปเพื่อดูคำใบ้'}</p>
              <h2 ref={heading} tabIndex={-1} className="font-bold focus-visible:outline-2 focus-visible:outline-brand-blue">{step.title}</h2>
            </div>
          </div>
          <progress className="h-1 w-full appearance-none overflow-hidden border-0 bg-surface-2 [&::-webkit-progress-bar]:bg-surface-2 [&::-webkit-progress-value]:bg-brand-blue [&::-moz-progress-bar]:bg-brand-blue" aria-label="ความคืบหน้าของบท" max={lesson.steps.length}
            value={completedSteps(progress).length + Number(ready && !alreadyPassed)} />
        </header>
        <div id={detailsId} ref={body} hidden={collapsed} className="min-h-0 overflow-y-auto overscroll-contain p-2.5">
          <ol className="grid list-decimal gap-1 ps-5 text-[13px] leading-5 marker:font-semibold marker:text-muted-foreground">
            {(instructions ?? step.instructions).map(instruction => (
              <li key={instruction}>{instruction}</li>
            ))}
          </ol>
          {!alreadyPassed && <p className="mt-2 flex items-center gap-2 squircle-xl bg-surface-2 px-2 py-1.5 text-xs font-medium" role="status">
            {ready ? <CircleCheck size={15} className="shrink-0 text-brand-blue" /> : step.camera ? <Mouse size={15} className="shrink-0" /> : null}
            {ready ? step.success : 'จะผ่านเมื่อ ' + step.success}
          </p>}
          {alreadyPassed && <p className="mt-2 text-xs text-brand-blue">ผ่านขั้นนี้แล้ว กดไปต่อได้เลย</p>}
          {children}
          <div id={hintId} ref={hint} hidden={!hintOpen} className="mt-2 squircle-xl border border-line bg-surface-2 p-2 text-xs leading-5">
            <p className="font-semibold">คำใบ้จากจุดไฟ</p>
            {!ready && feedback && <p className="mt-1 font-medium">{feedback}</p>}
            <p className="mt-1">{step.hint}</p>
          </div>
          <details key={progress.step} className="mt-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer py-1">ย้อนหรือข้ามขั้น</summary>
            <form className="mt-1 grid gap-2" onSubmit={event => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get('reason');
              onSkip(skipReasons.find(reason => reason === value));
            }}>
              {collectSkipReason && !ready && <label className="grid gap-1">
                ข้ามเพราะอะไร (เลือกตอบได้)
                <select name="reason" aria-label="เหตุผลที่ข้ามขั้น" className={field + ' text-xs'} defaultValue="">
                  <option value="">ข้ามได้เลย</option>
                  {skipReasons.map(reason => <option key={reason} value={reason}>{skipReasonLabels[reason]}</option>)}
                </select>
              </label>}
              <div className="flex flex-wrap gap-1">
                <button type="button" className={control} disabled={!canGoBack} onClick={onBack}>ย้อนขั้น</button>
                <button type="submit" className={control}>ข้ามขั้น</button>
              </div>
            </form>
          </details>
          {!progress.reviewing && reviewable.length > 0 && <details key={'skipped:' + progress.step} className="mt-1 text-xs"
            onToggle={event => {
              const panel = body.current;
              if (!event.currentTarget.open || !panel) return;
              panel.scrollTop += event.currentTarget.getBoundingClientRect().top - panel.getBoundingClientRect().top;
            }}>
            <summary className="cursor-pointer py-1 font-medium text-brand-blue">ทบทวนขั้นที่ข้าม ({reviewable.length})</summary>
            {reviewList}
          </details>}
        </div>
        {!collapsed && <footer className="flex flex-wrap gap-1 border-t border-line p-2">
          <button className={control + ' px-2'} onClick={onLocate}><LocateFixed size={14} aria-hidden />ชี้เครื่องมือ</button>
          <button className={primary + ' grow px-2'} disabled={!ready} onClick={onNext}>{ready ? 'ไปต่อ' : 'รอทำขั้นนี้'}<ArrowRight size={14} aria-hidden /></button>
          {progress.reviewing && <button type="button" className={control + ' basis-full'} onClick={onExitReview}>
            {progress.reviewReturn === undefined ? 'กลับไปรายการขั้นที่ข้าม' : 'กลับไปขั้นที่ค้าง (' + (progress.reviewReturn + 1) + ')'}
          </button>}
        </footer>}
      </> : <div className="row-span-3 flex min-h-0 flex-wrap items-center justify-between gap-2 overflow-auto overscroll-contain p-3">
        <div>
          <h2 ref={heading} tabIndex={-1} className="flex items-center gap-2 text-sm font-extrabold focus-visible:outline-2 focus-visible:outline-brand-blue"><CircleCheck size={18} className="text-brand-blue" aria-hidden />{skipped ? 'ถึงท้ายบทแล้ว' : 'ผ่านบทนี้แล้ว'}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{skipped ? 'เหลือ ' + skipped + ' ขั้น เลือกขั้นที่จะลองทำอีกครั้ง' : nextLesson ? 'ฝึกบทถัดไปได้เมื่อพร้อม' : 'บันทึกฉากไว้แล้วลองออกแบบโชว์ของตัวเองได้เลย'}</p>
        </div>
        {skipped ? <>
          {reviewList}
          <button className={primary} onClick={onBack}>ทบทวนขั้นที่ข้าม</button>
        </> :
          nextLesson ? <button className={primary} onClick={() => onNextLesson(nextLesson)}>เริ่มบทถัดไป<ArrowRight size={15} aria-hidden /></button> :
            <button className={control} onClick={onCatalog}>ดูผลทั้งหลักสูตร</button>}
      </div>}
      <span className="sr-only" aria-live="polite">{ready && step ? 'ทำขั้นนี้สำเร็จแล้ว' : ''}</span>
    </section>
  );
}
