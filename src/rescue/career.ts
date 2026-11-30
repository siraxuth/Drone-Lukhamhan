import { z } from 'zod';
import { fittedModules, modules } from './airframe';
import { requiredPart } from './bench';
import { prerequisites, sockets } from '@/parts/mounts';

// Training events already saved by older clients use IDs 0–8.
export const firstFirmwareStep = 1;
export const lastFirmwareStep = 7;
export const firmwareComplete = 9;
export const flashSteps = [
  'ต่อสายเข้าบอร์ด',
  'เลือกไฟล์สำหรับ SAR 15',
  'ลงโปรแกรมในบอร์ด',
  'เช็กว่าไฟล์ลงครบ',
  'เปิดบอร์ดใหม่',
  'เช็กก้านรีโมต',
  'เช็กทิศหมุนในซิม',
] as const;
export const careerAction = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('mount'), socket: z.string().refine((id) => id === 'FRAME' || sockets.includes(id) || modules.some(part => part.id === id)) }),
  z.object({
    kind: z.literal('training'),
    step: z
      .number()
      .int()
      .min(0)
      .max(firmwareComplete - 1),
  }),
  z.object({ kind: z.literal('award'), score: z.number().int().min(0).max(100) }),
  z.object({
    kind: z.literal('impact'),
    part: z.enum(['motor', 'propeller']),
    damage: z.number().int().min(1).max(100),
  }),
  z.object({
    kind: z.literal('service'),
    part: z.enum(['motor', 'propeller']),
    method: z.enum(['repair', 'replace', 'practice']),
  }),
  z.object({ kind: z.literal('battery') }),
]);
export const careerEvent = z.object({ id: z.uuid(), action: careerAction });
export type CareerEvent = z.infer<typeof careerEvent>;
export type CareerAction = CareerEvent['action'];
export function emptyCareer() {
  return { mounts: [] as string[], step: 0 };
}
export type Career = ReturnType<typeof emptyCareer>;

export function applyCareer(state: Career, action: CareerAction) {
  switch (action.kind) {
    case 'mount':
      if (modules.some(part => part.id === action.socket)) {
        const fitted = fittedModules(state.mounts);
        if (fitted.some(part => part.id === action.socket)) return true;
        const required = requiredPart(action.socket);
        // A legacy log starts with the frame already on the bench.
        if (required && required !== 'FRAME' && !fitted.some(part => part.id === required)) return false;
      } else if (!prerequisites(action.socket).every((id) => state.mounts.includes(id))) return false;
      if (!state.mounts.includes(action.socket)) state.mounts.push(action.socket);
      break;
    case 'training':
      if (fittedModules(state.mounts).length !== modules.length) return false;
      if (Math.max(firstFirmwareStep, state.step) < action.step) return false;
      if (action.step === lastFirmwareStep) state.step = firmwareComplete;
      else state.step = Math.max(state.step, action.step + 1);
      break;
    // Accept retired events from older saves and pending sync batches.
    case 'impact':
    case 'award':
    case 'battery':
    case 'service':
      break;
  }
  return true;
}
export function replay(events: CareerEvent[]) {
  const state = emptyCareer();
  for (const event of events) applyCareer(state, event.action);
  return state;
}

/** Replay a submitted batch against the saved setup progress, including retry receipts. */
export function mergeCareer(events: CareerEvent[], declined: string[], batch: CareerEvent[]) {
  const received = new Set(events.map((e) => e.id));
  const refused = new Set(declined);
  const rejected: string[] = [];
  const state = replay(events);
  for (const event of batch) {
    if (received.has(event.id)) continue;
    if (refused.has(event.id) || !applyCareer(state, event.action)) {
      refused.add(event.id);
      rejected.push(event.id);
    } else {
      received.add(event.id);
      events.push(event);
    }
  }
  return { events, declined: [...refused], rejected };
}
