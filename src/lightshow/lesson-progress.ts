import type { LessonProgress } from './files';
import { lessons } from './lessons';

export function restoreLessonProgress(progress: LessonProgress | null) {
  if (progress?.lesson !== 'heart') return progress;
  // The removed timing exercise was the last step (index 12). Older saves used 13 for completion.
  const retiredStep = 12;
  if (!Number.isInteger(progress.step) || progress.step > retiredStep + 1) return progress;
  const includesRetired = (steps?: readonly number[]) => steps?.includes(retiredStep);
  if (progress.step < retiredStep && !includesRetired(progress.passed) && !includesRetired(progress.skipped) &&
      (progress.reviewReturn ?? 0) <= retiredStep) return progress;
  const retained = (steps: number[]) => steps.filter(step => step < retiredStep);
  const restored = {
    ...progress,
    step: Math.min(progress.step, retiredStep),
    passed: retained(completedSteps(progress)),
    skipped: progress.skipped && retained(progress.skipped),
    reviewReturn: progress.reviewReturn === undefined ? undefined : Math.min(progress.reviewReturn, retiredStep),
  };
  return restored.reviewing && restored.step === retiredStep ? exitLessonReview(restored, retiredStep) : restored;
}

export function resetShowReview(progress: LessonProgress | null): LessonProgress | null {
  if (progress?.lesson !== 'show' || progress.step >= lessons.show.steps.length) return progress;
  const review = lessons.show.steps.findIndex(step => step.target === 'showPlayback');
  const passed = completedSteps(progress);
  const actions = progress.actions?.filter(action => action !== 'play' && action !== 'save' && action !== 'export');
  if (progress.step <= review && !passed.some(step => step >= review) &&
      actions?.length === progress.actions?.length) return progress;
  return {
    ...progress,
    step: Math.min(progress.step, review),
    passed: passed.filter(step => step < review),
    skipped: progress.skipped?.filter(step => step < review),
    actions,
    reviewing: undefined,
    reviewReturn: undefined,
  };
}

export function completedSteps(progress: LessonProgress): number[] {
  return progress.passed ?? Array.from({ length: progress.step }, (_, index) => index)
    .filter(index => !progress.skipped?.includes(index));
}

export function moveLessonForward(progress: LessonProgress, stepCount: number, passed: boolean): LessonProgress {
  const completed = new Set(completedSteps(progress));
  const skipped = new Set(progress.skipped ?? []);
  if (passed) completed.add(progress.step);
  if (completed.has(progress.step)) skipped.delete(progress.step);
  else skipped.add(progress.step);
  // A repair pass visits only the remaining skipped steps.
  const nextSkipped = [...skipped].sort((a, b) => a - b);
  if (progress.reviewing && progress.reviewReturn !== undefined) {
    return exitLessonReview({ ...progress, passed: [...completed], skipped: nextSkipped }, stepCount);
  }
  const step = progress.reviewing ? (nextSkipped.find(index => index > progress.step) ?? stepCount) : progress.step + 1;
  return { ...progress, step, passed: [...completed], skipped: nextSkipped, reviewing: Boolean(progress.reviewing && step < stepCount) };
}

export function reviewSkippedStep(progress: LessonProgress, stepCount: number, step: number): LessonProgress {
  if (step < 0 || step >= stepCount || !progress.skipped?.includes(step)) return progress;
  const reviewReturn = progress.reviewing ? progress.reviewReturn : progress.step < stepCount ? progress.step : undefined;
  return { ...progress, step, passed: completedSteps(progress), reviewing: true, reviewReturn };
}

export function exitLessonReview(progress: LessonProgress, stepCount: number): LessonProgress {
  const next = progress.reviewReturn;
  const step = next !== undefined && Number.isInteger(next) && next >= 0 && next < stepCount ? next : stepCount;
  return { ...progress, step, passed: completedSteps(progress), reviewing: false, reviewReturn: undefined };
}

export function goBackInLesson(progress: LessonProgress, stepCount: number): LessonProgress {
  if (progress.step === stepCount && progress.skipped?.length) {
    return reviewSkippedStep(progress, stepCount, Math.min(...progress.skipped));
  }
  const step = progress.reviewing
    ? progress.skipped?.filter(index => index < progress.step).at(-1) ?? progress.step
    : Math.max(0, progress.step - 1);
  return { ...progress, passed: completedSteps(progress), step };
}
