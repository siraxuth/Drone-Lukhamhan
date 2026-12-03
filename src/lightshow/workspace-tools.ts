import { z } from 'zod';
import { channels, frameLimit, objectLimit } from './project';

const frame = z.number().int().min(0).max(frameLimit);
const color = z.string().regex(/^#[\da-f]{6}$/i);
const toolsSchema = z.object({
  channel: z.enum(channels),
  interpolation: z.enum(['linear', 'hold', 'ease']),
  colorA: color,
  colorB: color,
  ledCueFrame: frame.nullable(),
  ledCueDuration: frame.nullable(),
  fadeEnd: frame,
  ledEffectEnd: frame,
  led: z.object({
    effect: z.enum(['gradient', 'reveal', 'chase', 'cycle', 'sparkle', 'random']),
    order: z.enum(['x', '-x', 'y', '-y', 'z', '-z']),
    colors: z.array(color).max(16),
    step: z.number().int().min(0).max(120),
    fade: z.number().int().min(0).max(120),
    chance: z.number().min(0).max(1),
  }),
  effect: z.object({
    kind: z.enum(['sine', 'bird']),
    frames: z.number().int().min(1).max(180),
    amplitude: z.number().min(0).max(10),
    cycles: z.number().min(.25).max(10),
    spread: z.number().min(0).max(5),
    followPath: z.boolean().optional(),
  }),
  shape: z.enum(['row', 'ring', 'sphere']),
  count: z.number().int().min(1).max(objectLimit),
  formationSize: z.number().min(.1).max(100),
  height: z.number().min(-1000).max(1000).nullable(),
});

export type WorkspaceTools = z.infer<typeof toolsSchema>;
export const defaultWorkspaceTools: WorkspaceTools = {
  channel: 'position',
  interpolation: 'linear',
  colorA: '#ff3e94',
  colorB: '#3ccaff',
  ledCueFrame: null,
  ledCueDuration: null,
  fadeEnd: 21,
  ledEffectEnd: 21,
  led: { effect: 'gradient', order: '-z', colors: [], step: 0, fade: 0, chance: .35 },
  effect: { kind: 'sine', frames: 30, amplitude: 1.5, cycles: 1, spread: .24 },
  shape: 'ring',
  count: 12,
  formationSize: 5,
  height: null,
};

export function readWorkspaceTools(value: unknown): WorkspaceTools {
  const parsed = toolsSchema.partial().safeParse(value);
  if (!parsed.success) return defaultWorkspaceTools;
  return {
    ...defaultWorkspaceTools,
    ...parsed.data,
    ledEffectEnd: parsed.data.ledEffectEnd ?? parsed.data.fadeEnd ?? defaultWorkspaceTools.ledEffectEnd,
  };
}
