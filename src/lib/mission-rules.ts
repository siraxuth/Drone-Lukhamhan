import { z } from 'zod';

export const missionActions = ['pass', 'land', 'reload', 'deliver'] as const;
const integer = (min: number, max: number) => z.number().int().min(min).max(max);
export const missionRulesSchema = z.object({
  seconds: integer(30, 900),
  left: integer(0, 20),
  right: integer(0, 20),
  startLoaded: z.boolean(),
  excessPenalty: integer(0, 10),
  steps: z.array(z.object({
    key: integer(1, 12),
    action: z.enum(missionActions),
    objectId: z.string().min(1).max(40),
    weight: integer(0, 100),
    height: integer(0, 250).optional(),
    reverse: z.boolean().optional(),
  })).min(1).max(60),
});
export type MissionRules = z.infer<typeof missionRulesSchema>;
export type MissionStep = MissionRules['steps'][number];

export const missionActionLabels: Record<MissionStep['action'], string> = {
  pass: 'บินผ่าน', land: 'ลงจอด', reload: 'ลงจอดและเติมบอล', deliver: 'ส่งบอล',
};

export function fitsMissionAction(object: { type: string; role?: string; reload?: boolean }, action: MissionStep['action']) {
  if (action === 'pass') return object.type === 'hoop' || object.type === 'waypoint';
  if (action === 'reload') return object.type === 'pad' && object.role === 'reload' || object.type === 'platform' && object.reload === true;
  if (action === 'land') return object.type === 'pad' || object.type === 'platform';
  return object.type === 'platform' && !object.reload;
}
