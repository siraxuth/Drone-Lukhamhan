import { lessons, type LessonId } from './lessons';

export const insightStorage = 'lightshow.lesson-insights.v1';
export const insightActions = ['open', 'hint', 'locate', 'skip', 'pass'] as const;
export type InsightAction = typeof insightActions[number];
export const skipReasonLabels = {
  tool: 'หาปุ่มหรือเครื่องมือไม่เจอ',
  instructions: 'อ่านแล้วไม่รู้ว่าต้องทำอะไร',
  gesture: 'ลองทำแล้วระบบยังไม่ให้ผ่าน',
  difficulty: 'ทำได้บางส่วน แต่ยังติดอยู่',
  later: 'อยากไปขั้นถัดไปก่อน',
} as const;
export type SkipReason = keyof typeof skipReasonLabels;
export const skipReasons = Object.keys(skipReasonLabels) as SkipReason[];
type StepStats = Record<InsightAction, number> & {
  skipReasons?: Partial<Record<SkipReason, number>>;
  time?: { samples: number; seconds: number };
  recovered?: number;
};
export type LessonInsights = { enabled: boolean; steps: Record<string, StepStats> };
export const emptyInsights: LessonInsights = { enabled: false, steps: {} };
const emptyStep: StepStats = { open: 0, hint: 0, locate: 0, skip: 0, pass: 0 };

function insightKey(lesson: LessonId, step: number) {
  return lesson + ':' + step;
}

export function recordInsight(state: LessonInsights, lesson: LessonId, step: number, action: InsightAction, reason?: SkipReason, seconds?: number, recovered = false): LessonInsights {
  if (!state.enabled || !lessons[lesson].steps[step]) return state;
  const key = insightKey(lesson, step);
  const previous = state.steps[key] ?? emptyStep;
  const stats = { ...previous, [action]: previous[action] + 1 };
  if (action === 'skip' && reason) {
    stats.skipReasons = { ...previous.skipReasons, [reason]: (previous.skipReasons?.[reason] ?? 0) + 1 };
  }
  if (action === 'pass' && recovered) stats.recovered = (previous.recovered ?? 0) + 1;
  if ((action === 'pass' || action === 'skip') && seconds !== undefined && Number.isSafeInteger(seconds) && seconds >= 0) {
    const time = { samples: (previous.time?.samples ?? 0) + 1, seconds: (previous.time?.seconds ?? 0) + seconds };
    if (Number.isSafeInteger(time.samples) && Number.isSafeInteger(time.seconds)) stats.time = time;
  }
  return { ...state, steps: { ...state.steps, [key]: stats } };
}

export function insightRows(state: LessonInsights) {
  return (Object.keys(lessons) as LessonId[]).flatMap(id =>
    lessons[id].steps.flatMap((step, index) => {
      const stats = state.steps[insightKey(id, index)];
      return stats ? [{ lesson: lessons[id].title, number: index + 1, title: step.title, ...stats }] : [];
    }));
}

function readStepStats(value: unknown): StepStats | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<StepStats>;
  const stats = { ...emptyStep };
  for (const action of insightActions) {
    const count = record[action];
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return null;
    stats[action] = count;
  }
  const reasons = skipReasons.flatMap(reason => {
    const count = record.skipReasons?.[reason];
    return typeof count === 'number' && Number.isSafeInteger(count) && count > 0 ? [[reason, count] as const] : [];
  });
  if (reasons.length && reasons.reduce((total, [, count]) => total + count, 0) <= stats.skip) {
    stats.skipReasons = Object.fromEntries(reasons);
  }
  const time = record.time;
  if (time && Number.isSafeInteger(time.samples) && time.samples > 0 && time.samples <= stats.pass + stats.skip &&
      Number.isSafeInteger(time.seconds) && time.seconds >= 0) {
    stats.time = { samples: time.samples, seconds: time.seconds };
  }
  if (typeof record.recovered === 'number' && Number.isSafeInteger(record.recovered) && record.recovered > 0 && record.recovered <= stats.pass) {
    stats.recovered = record.recovered;
  }
  return stats;
}

export function readInsightReport(source: string): LessonInsights {
  const report = JSON.parse(source);
  if (report?.version !== 1 || !Array.isArray(report.steps) || report.steps.length === 0) throw new Error('รูปแบบรายงานไม่ถูกต้อง');
  const steps: LessonInsights['steps'] = {};
  const lessonIds = Object.keys(lessons) as LessonId[];
  for (const row of report.steps) {
    const lesson = lessonIds.find(id => lessons[id].title === row?.lesson);
    const index = typeof row?.number === 'number' ? row.number - 1 : -1;
    const step = lesson && Number.isInteger(index) ? lessons[lesson].steps[index] : undefined;
    if (!lesson || !step || step.title !== row?.title) {
      throw new Error('ชื่อบทหรือขั้นไม่ตรงกับบทฝึก');
    }
    const key = insightKey(lesson, index);
    const stats = readStepStats(row);
    if (!stats || steps[key]) throw new Error('ข้อมูลผลบทฝึกไม่ถูกต้อง');
    steps[key] = stats;
  }
  return { enabled: false, steps };
}

export function combineInsightReports(reports: readonly LessonInsights[]): LessonInsights {
  const steps: LessonInsights['steps'] = {};
  for (const report of reports) {
    for (const [key, stats] of Object.entries(report.steps)) {
      const base = steps[key] ?? emptyStep;
      const combined = { ...emptyStep };
      for (const action of insightActions) {
        const count = base[action] + stats[action];
        if (!Number.isSafeInteger(count)) throw new Error('จำนวนครั้งรวมสูงเกินไป');
        combined[action] = count;
      }
      if (base.skipReasons || stats.skipReasons) {
        const reasons = skipReasons.map(reason => [reason, (base.skipReasons?.[reason] ?? 0) + (stats.skipReasons?.[reason] ?? 0)] as const);
        combined.skipReasons = Object.fromEntries(reasons.filter(([, count]) => count > 0));
      }
      if (base.time || stats.time) {
        const samples = (base.time?.samples ?? 0) + (stats.time?.samples ?? 0);
        const seconds = (base.time?.seconds ?? 0) + (stats.time?.seconds ?? 0);
        if (!Number.isSafeInteger(samples) || !Number.isSafeInteger(seconds)) throw new Error('เวลาในรายงานรวมสูงเกินไป');
        combined.time = { samples, seconds };
      }
      const recovered = (base.recovered ?? 0) + (stats.recovered ?? 0);
      if (recovered) combined.recovered = recovered;
      steps[key] = combined;
    }
  }
  return { enabled: false, steps };
}

export function readInsights(source: string | null): LessonInsights {
  if (!source) return emptyInsights;
  try {
    const saved = JSON.parse(source);
    const steps: LessonInsights['steps'] = {};
    for (const lesson of Object.keys(lessons) as LessonId[]) {
      lessons[lesson].steps.forEach((_, index) => {
        const key = insightKey(lesson, index);
        const stats = readStepStats(saved?.steps?.[key]);
        if (stats) steps[key] = stats;
      });
    }
    return { enabled: saved?.enabled === true, steps };
  } catch {
    return emptyInsights;
  }
}
