import { z } from 'zod';
import { payloadWithCounts, type Payload, type ChannelCounts } from './payload';

// Names only. These are the eight R7 mating cases, not fabrication geometry.
export const mounts = {
  none: 'โดรนเปล่า',
  A: 'ชั้นเดียว · กะทัดรัด',
  B: 'ชั้นเดียว · กว้าง',
  C: 'สองชั้น · กะทัดรัด',
  D: 'สองชั้น · กว้าง',
  E: 'สองชั้น · กว้างพิเศษ',
} as const;
const balls = z.number().int().min(0).max(20);
export const kitSchema = z
  .object({
    frame: z.enum(['none', 'A', 'B', 'C', 'D', 'E']),
    bays: z.number().int().min(0).max(4),
    loads: z.tuple([balls, balls, balls, balls]),
    darts: z.number().int().min(0).max(8),
    direction: z.enum(['front', 'back', 'split']),
    servos: z.union([z.literal(1), z.literal(2)]),
    needle: z.boolean(),
  })
  .refine(
    (k) =>
      k.darts <= k.servos * 4 &&
      (k.direction !== 'split' || k.servos === 2) &&
      (k.frame !== 'none' || !(k.bays || k.darts || k.needle)),
  );
export type PracticeKit = z.infer<typeof kitSchema>;
export const emptyKit: PracticeKit = {
  frame: 'none',
  bays: 0,
  loads: [20, 20, 20, 20],
  darts: 0,
  direction: 'front',
  servos: 2,
  needle: false,
};
export const bayChannels = [1, 4, 3, 6] as const;
export function kitPayload(input: PracticeKit): Payload {
  const k = kitSchema.parse(input);
  const counts: ChannelCounts = { 1: 0, 3: 0, 4: 0, 6: 0 };
  const installed = { ...counts };
  for (const [index, ch] of bayChannels.entries())
    if (index < k.bays) {
      counts[ch] = k.loads[index];
      installed[ch] = 20;
    }
  const front = k.direction === 'front' ? k.darts : k.direction === 'back' ? 0 : Math.ceil(k.darts / 2);
  return {
    ...payloadWithCounts(counts, installed),
    equipment: { frame: k.frame, needle: k.needle, servos: k.servos, front, back: k.darts - front },
    darts: { front, back: k.darts - front },
  };
}
