import { duelMax, laneCount, type Duel } from '../field/duel';
import { z } from 'zod';
import { fitsMissionAction, missionRulesSchema, type MissionRules } from './mission-rules';
import type { EventId } from '@/rules/types';

/**
 * โจทย์ฝึกของตัวจำลอง (เก็บในตาราง Challenge ฟิลด์ config เป็น JSON)
 * พิกัดเป็น "เมตร" ตามสนามจริง: x ขวา, y เหนือ (ห่างจากโต๊ะผู้แข่ง), (0,0) = กึ่งกลางแท่น Takeoff
 * จุดเริ่มกำหนดได้ในหน้าแอดมิน และผู้เล่นปรับก่อนบินได้
 */
export type ScenarioPattern = 'standard' | 'grid5' | 'blank';
export const PATTERNS: Array<{ id: ScenarioPattern; label: string; text: string }> = [
  { id: 'standard', label: 'สนามแข่งจริง', text: 'สนามและสิ่งกีดขวางตามกติกา (แท่น ลูกโป่ง เป้า)' },
  { id: 'grid5', label: 'กริด 5×5 เมตร', text: 'ช่องละ 1 เมตร ตั้งชื่อช่อง A1–E5 ใช้เป็นตัวนำทาง' },
  { id: 'blank', label: 'พื้นว่าง', text: 'พื้นเรียบ มีแค่เส้นบอกระยะทุก 1 เมตร' },
];

type Base = { team?: "red" | "blue" | "green"; lane?: number; id: string; x: number; y: number };
export const PAD_ROLES = ['takeoff', 'checkpoint', 'reload'] as const;
export type PadRole = typeof PAD_ROLES[number];
export const padLabels = { takeoff: 'Takeoff', checkpoint: 'Checkpoint', reload: 'Reload' } as const;
export type SceneObject =
  | (Base & { type: 'pad'; size?: number; role: PadRole; height?: number; points?: number })
  | (Base & { type: 'waypoint'; r?: number; zMin?: number; zMax?: number; points?: number; order?: number })
  | (Base & { type: 'hoop'; shape?: 'circle' | 'arch'; size?: number; yaw?: number; zMin?: number; zMax?: number; points?: number })
  | (Base & { type: 'platform'; height?: number; reload?: boolean; skin?: 'orbit' | 'pulse' | 'sector'; r?: number; requiredBalls?: number })
  | (Base & { type: 'balloon'; z?: number })
  | (Base & { type: 'target'; cz?: number; r?: number });

/** จุดวางโดรนตอนเริ่ม (เมตร) และทิศหัว: 0 = เหนือ, 90 = ตะวันออก (หมุนขวา) */
export type StartPoint = { x: number; y: number; yaw: number };
/** ฐาน = แท่นที่ลงจอดแล้วหยุดเวลา: start = อยู่ที่จุดเริ่ม · custom = อยู่ตำแหน่งอื่น · none = ไม่มีฐาน (ลงตรงไหนก็จบภารกิจ) */
export type BaseSpec = { mode: 'start' | 'custom' | 'none'; x?: number; y?: number };
export type ScenarioConfig = {
  duel?: Duel;
  missionRules?: MissionRules;
  takeoffHoop?: boolean;
  pattern: ScenarioPattern;
  event: EventId;
  objects: SceneObject[];
  start?: StartPoint;
  base?: BaseSpec;
  /** Paired mission selector metadata. Kept in the existing JSON config. */
  pairId?: string;
  variant?: 'A' | 'B';
  tags?: string[];
  requiresPayload?: boolean;
};

export const DEFAULT_START: StartPoint = { x: 0, y: 0, yaw: 0 };
export const DEFAULT_BASE: BaseSpec = { mode: 'start' };
/** ตำแหน่งฐานจริงบนสนาม (เมตร) หรือ null ถ้าไม่มีฐาน · สนามแข่งจริงมีฐานกลางสนามเสมอ */
export type StartBase = Pick<ScenarioConfig, 'duel' | 'pattern' | 'start' | 'base' | 'takeoffHoop'>;
export function baseAt(c: StartBase): { x: number; y: number } | null {
  if (c.pattern === 'standard') return { x: 0, y: 0 };
  const st = c.start ?? DEFAULT_START;
  const b = c.base ?? DEFAULT_BASE;
  if (b.mode === 'none') return null;
  if (b.mode === 'custom') return { x: b.x ?? st.x, y: b.y ?? st.y };
  return { x: st.x, y: st.y };
}
export const startOf = (c: StartBase): StartPoint => c.start ?? DEFAULT_START;

export const OBJECT_LABEL: Record<SceneObject['type'], string> = {
  pad: 'ฐานสี่เหลี่ยม', waypoint: 'จุดผ่าน', hoop: 'ห่วง', platform: 'แท่นทิ้งบอล', balloon: 'ลูกโป่ง', target: 'เป้ายิง',
};

const num = (min: number, max: number) => z.number().min(min).max(max);
const base = { team:z.enum(['red','blue','green']).optional(), lane:num(1,3).int().optional(), id: z.string().min(1).max(40), x: num(-5, 5), y: num(-5, 5) };
const objectSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('pad'), size:num(0.3,3).optional(), role: z.enum(PAD_ROLES), height: num(5, 150).optional(), points: num(0, 100).optional() }),
  z.object({ ...base, type: z.literal('waypoint'), r: num(10, 200).optional(), zMin: num(0, 300).optional(), zMax: num(0, 300).optional(), points: num(0, 100).optional(), order: num(1, 99).optional() }),
  z.object({ ...base, type: z.literal('hoop'), shape:z.enum(['arch','circle']).optional(), size: num(0.3, 3).optional(), yaw: num(-360, 360).optional(), zMin: num(0, 300).optional(), zMax: num(0, 300).optional(), points: num(0, 100).optional() }),
  z.object({ ...base, type: z.literal('platform'), height: num(5, 150).optional(), reload: z.boolean().optional(), skin: z.enum(['orbit', 'pulse', 'sector']).optional(), r: num(0.2, 2).optional(), requiredBalls: z.number().int().min(1).max(40).optional() }),
  z.object({ ...base, type: z.literal('balloon'), z: num(30, 250).optional() }),
  z.object({ ...base, type: z.literal('target'), cz: num(30, 250).optional(), r: num(10, 100).optional() }),
]);
const configSchema = z.object({
  missionRules: missionRulesSchema.optional(),
  duel: z.object({side:z.enum(['red','blue']),stage:num(1,8).int(),seconds:num(30,300).int().optional(),holdMs:num(200,5000).int().optional(),radius:num(10,60).optional(),ceiling:num(80,300).optional(),gatePoints:num(0,20).optional(),landingPoints:num(0,50).optional()}).optional(),
  takeoffHoop: z.boolean().optional(),
  pattern: z.enum(['standard', 'grid5', 'blank']),
  event: z.enum(['mission', 'aviation', 'innovation']),
  objects: z.array(objectSchema).max(60),
  start: z.object({ x: num(-5.8, 5.8), y: num(-5.8, 5.8), yaw: num(0, 359) }).optional(),
  base: z.object({ mode: z.enum(['start', 'custom', 'none']), x: num(-4.8, 4.8).optional(), y: num(-4.8, 4.8).optional() }).optional(),
  pairId: z.string().max(80).optional(),
  variant: z.enum(['A', 'B']).optional(),
  tags: z.array(z.string().max(40)).max(8).optional(),
  requiresPayload: z.boolean().optional(),
});

export const DEFAULT_CONFIG: ScenarioConfig = { pattern: 'grid5', event: 'mission', objects: [] };

/** ตรวจ JSON ที่มาจากฐานข้อมูลหรือฟอร์ม ถ้าผิดรูปแบบคืนค่าเริ่มต้น (ไม่ให้หน้าพัง) */
export function parseConfig(raw: unknown): ScenarioConfig {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return DEFAULT_CONFIG; } }
  const r = configSchema.safeParse(v);
  return r.success ? (r.data as ScenarioConfig) : DEFAULT_CONFIG;
}
export function parseConfigStrict(raw: unknown): { ok: true; config: ScenarioConfig } | { ok: false; error: string } {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return { ok: false, error: 'อ่านข้อมูลสนามไม่ได้ ลองบันทึกอีกครั้ง' }; } }
  const r = configSchema.safeParse(v);
  if (r.success) {
    const config = r.data as ScenarioConfig;
    const rules = config.missionRules;
    if (rules) {
      if (config.duel || config.pattern === 'standard') return { ok: false, error: 'ภารกิจกำหนดเองต้องใช้สนามที่จัดวางได้' };
      const ids = new Set(config.objects.map(object => object.id));
      if (ids.size !== config.objects.length) return { ok: false, error: 'ชื่อวัตถุในสนามต้องไม่ซ้ำกัน' };
      const keys = new Set<number>();
      let previous: number | undefined;
      for (const [index, step] of rules.steps.entries()) {
        const object = config.objects.find(item => item.id === step.objectId);
        if (!object || !fitsMissionAction(object, step.action)) return { ok: false, error: `K${step.key} · ตรวจวัตถุ “${step.objectId}” ในลำดับภารกิจ` };
        if (previous !== step.key && keys.has(step.key)) return { ok: false, error: `จัดขั้นของ K${step.key} ให้อยู่ติดกัน` };
        if (step.action === 'reload' && rules.steps[index + 1]?.key === step.key) {
          return { ok: false, error: `K${step.key} · ให้ขั้นเติมบอลอยู่ท้ายปุ่ม แล้วใช้ปุ่มใหม่เพื่อบินต่อ` };
        }
        keys.add(step.key);
        previous = step.key;
      }
      if (!rules.steps.some(step => step.weight > 0 && step.action !== 'reload')) return { ok: false, error: 'กำหนดน้ำหนักคะแนนให้มีอย่างน้อยหนึ่งขั้น' };
    }
    return { ok: true, config };
  }
  const issue = r.error.issues[0];
  if (!issue) return { ok: false, error: 'ตรวจรายละเอียดในสนามอีกครั้ง' };
  const path = issue.path.map(String);
  const names: Record<string, string> = {
    objects: 'วัตถุในสนาม', id: 'ชื่อวัตถุ', x: 'ตำแหน่งซ้าย-ขวา', y: 'ตำแหน่งหน้า-หลัง',
    z: 'ความสูง', zMin: 'ความสูงต่ำสุด', zMax: 'ความสูงสูงสุด', cz: 'ความสูงกึ่งกลางเป้า',
    r: 'ขนาด', size: 'ความกว้างช่อง', yaw: 'มุมที่หมุน', points: 'คะแนน',
    order: 'ลำดับ', requiredBalls: 'จำนวนบอลที่ต้องใส่', start: 'จุดเริ่มโดรน',
    base: 'ฐานลงจอด', pattern: 'ลายสนาม', event: 'ประเภทภารกิจ',
  };
  const objectNumber = path[0] === 'objects' && /^\d+$/.test(path[1] ?? '') ? Number(path[1]) + 1 : null;
  const label = objectNumber ? `วัตถุชิ้นที่ ${objectNumber} · ${names[path[2]] ?? 'รายละเอียด'}` : names[path.at(-1) ?? ''] ?? 'รายละเอียดสนาม';
  let why = 'กรอกค่าใหม่อีกครั้ง';
  if (issue.code === 'too_small') why = `ใส่ค่าอย่างน้อย ${issue.minimum}`;
  if (issue.code === 'too_big') why = `ใส่ค่าไม่เกิน ${issue.maximum}`;
  if (issue.code === 'invalid_type') why = 'รูปแบบข้อมูลไม่ถูกต้อง';
  if (path[0] === 'objects' && !objectNumber && issue.code === 'too_big') why = 'ใส่วัตถุได้ไม่เกิน 60 ชิ้น';
  return { ok: false, error: `${label}: ${why}` };
}

/** ข้อมูลโจทย์ที่ส่งไปให้หน้าตัวจำลอง */
export type ScenarioView = {
  id: string; slug: string; title: string; briefHtml: string; starter: string; level: string; order: number; config: ScenarioConfig;
};

export const LEVELS = ['เริ่มต้น', 'กลาง', 'ยาก', 'โหดมาก'] as const;

/** ชื่อช่องกริด: คอลัมน์ A–E (ซ้าย→ขวา) แถว 1–5 (ล่าง→บน) เช่น กึ่งกลาง = C3 */
export const cellName = (x: number, y: number) => `${'ABCDE'[Math.round(x) + 2] ?? '?'}${Math.round(y) + 3}`;

/** คะแนนเต็มโดยประมาณของโจทย์ฝึกบนสนามอิสระ (ใช้โชว์ "x / เต็ม") */
export function maxScore(c: ScenarioConfig): number | null {
  if (c.missionRules) return 100;
  if (c.duel) {
    const {stage,gatePoints=5,landingPoints=10}=c.duel;
    return duelMax[stage-1]+(gatePoints-5)*(1+laneCount[stage-1])+(stage===8?landingPoints-10:0);
  }
  if (c.pattern === 'standard') return null;
  let s = 10; // ลงจอด (บนฐาน หรือที่ไหนก็ได้ถ้าไม่มีฐาน)
  for (const o of c.objects) {
    if (o.type === 'waypoint' || (o.type === 'pad' && o.role === 'checkpoint')) s += o.points ?? 10;
    else if (o.type === 'hoop') s += o.points ?? 15;
    else if (o.type === 'platform' && !o.reload) s += o.requiredBalls ?? 20;
    else if (o.type === 'balloon') s += 5;
    else if (o.type === 'target') s += 20;
  }
  return s;
}
