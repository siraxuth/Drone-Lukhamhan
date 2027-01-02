import { duelCourses, duelMat, duelTag } from '@/field/duel';
import { rcsa2027Course, rcsa2027Mat } from '@/field/rcsa-2027';
import { z } from 'zod';
import { parseConfigStrict, baseAt, type ScenarioConfig, type SceneObject } from '@/lib/scenarios';
import { emptyKit, kitSchema } from '@/flight/practice-kit';
import { relayCourses, relayMat } from '@/field/relay';
import { amberMat } from '@/field/practice';

export const surfaces = {
  duel: duelTag,
  duel2027: 'ศึกส่งบอลสองสี · 10 × 10 ม.',
  runway: 'รันเวย์จับเวลา',
  blueprint: 'พิมพ์เขียวสามระดับ',
  circuit: 'วงจรสลับแนว',
  ice: 'สถานีขั้วโลก',
  amber: 'กริดสีส้ม',
  relay: 'สนามผลัดส่งบอล',
  ocean: 'ฐานใต้ทะเล',
  jungle: 'สถานีป่าเขียว',
  moon: 'สถานีดวงจันทร์',
  plain: 'พื้นเดิม',
};
export function surfaceMat(id: keyof typeof surfaces) {
  if (['runway', 'blueprint', 'circuit', 'ice'].includes(id)) return { ...duelMat, url: '/field/' + id + '.svg' };
  if (id === 'duel2027') return rcsa2027Mat;
  if (id === 'duel') return duelMat;
  if (id === 'relay') return relayMat;
  return id === 'plain' ? undefined : id === 'amber' ? amberMat : { ...amberMat, url: '/field/' + id + '.webp' };
}
const schema = z.object({
  format: z.literal('studio-mission-v1'),
  slug: z.string().regex(/^local-[a-z0-9-]{1,50}$/),
  title: z.string().trim().min(1).max(80),
  surface: z.enum([
    'runway',
    'blueprint',
    'circuit',
    'ice',
    'duel',
    'duel2027',
    'plain',
    'relay',
    'amber',
    'moon',
    'jungle',
    'ocean',
  ]),
  kit: kitSchema,
  config: z.unknown(),
});
export type StudentMission = Omit<z.infer<typeof schema>, 'config'> & { config: ScenarioConfig };
export function readMission(raw: unknown): StudentMission {
  const m = schema.safeParse(raw);
  if (!m.success) throw Error('ตรวจชื่อภารกิจและไฟล์ที่ส่งออกจาก Studio');
  const result = parseConfigStrict(m.data.config);
  if (!result.ok) throw Error(result.error);
  const c = result.config;
  if (c.duel) {
    const reference = duelCourses.find(
      (course) => course.config.duel?.stage === c.duel?.stage && course.config.duel?.side === c.duel?.side,
    )!;
    const missing = reference.config.objects.find(
      (required) =>
        !c.objects.some(
          (o) =>
            o.type === required.type &&
            o.team === required.team &&
            o.lane === required.lane &&
            (required.type !== 'pad' || (o.type === 'pad' && o.role === required.role)) &&
            (required.type !== 'hoop' || (o.type === 'hoop' && o.shape === required.shape)),
        ),
    );
    if (missing) throw Error('สนามสองสีต้องมี ' + missing.id);
    if (c.pattern !== 'blank' || c.event !== 'mission') throw Error('เลือกพื้นสนามสองสีและประเภทส่งบอล');
  }
  if (c.objects.some((o) => ['__start', '__base'].includes(o.id))) throw Error('ชื่อนี้สงวนไว้สำหรับฐานและจุดเริ่มบิน');
  if (c.takeoffHoop && !baseAt(c)) throw Error('ต้องมีฐานสำหรับห่วงขึ้นบิน');
  if (
    new Set(c.objects.map((o) => o.id)).size !== c.objects.length ||
    c.objects.some((o) => 'zMin' in o && (o.zMin ?? 0) > (o.zMax ?? 250))
  )
    throw Error('ตรวจชื่อจุดซ้ำและช่วงความสูง');
  return { ...m.data, config: c };
}
const objects: SceneObject[] = [
  { type: 'platform', id: 'ฐานรับบอล', x: -2, y: 2, requiredBalls: 20, r: 0.5 },
  { type: 'target', id: 'เป้า', x: 0, y: 4, cz: 120, r: 55 },
  { type: 'hoop', id: 'ประตู', x: 0, y: 2, size: 1.4, zMin: 70, zMax: 160 },
  { type: 'balloon', id: 'ลูกโป่ง', x: 2, y: 2, z: 120 },
  { type: 'waypoint', id: 'จุดตรวจ', x: 2, y: -2, r: 50, order: 1, zMin: 65, zMax: 160 },
];
export const templates: StudentMission[] = [
  'ส่งบอลลงฐาน',
  'ยิงเป้าตรงหน้า',
  'ลอดห่วง',
  'เจาะลูกโป่ง',
  'บินผ่านจุดตรวจ',
  'สนามรวม 5 ภารกิจ',
  'เริ่มจากสนามว่าง',
].map((title, i) => ({
  format: 'studio-mission-v1',
  slug: 'local-template-' + i,
  title,
  surface: (['jungle', 'moon', 'ocean', 'jungle', 'amber', 'ocean', 'plain'] as const)[i],
  config: {
    event: 'mission',
    pattern: 'blank',
    objects: i === 5 ? objects : objects.slice(i, i + 1),
    takeoffHoop: i === 2,
  },
  kit: {
    ...emptyKit,
    frame: 'C',
    bays: i === 0 || i === 5 ? 1 : 0,
    darts: i === 1 || i === 5 ? 8 : 0,
    needle: i === 3 || i === 5,
  },
}));

for (const { slug, title, config } of relayCourses) {
  templates.push({
    format: 'studio-mission-v1',
    slug: 'local-template-' + slug,
    title,
    config,
    surface: 'relay',
    kit: { ...emptyKit, frame: 'C', bays: 1 },
  });
}

for (const { slug, title, config } of duelCourses) {
  templates.push({
    format: 'studio-mission-v1',
    slug: 'local-template-' + slug,
    title,
    config: rcsa2027Course(config),
    surface: 'duel2027',
    kit: { ...emptyKit, frame: 'C', bays: 1 },
  });
}

// Preserve the original 21 stations, with different heights, spacing and timing.
for (const [index, surface] of (['runway', 'blueprint', 'circuit', 'ice'] as const).entries()) {
  for (const original of duelCourses.filter((c) => c.config.duel?.stage === 8)) {
    const config = structuredClone(original.config);
    const rules = config.duel!;
    rules.seconds = [150, 180, 200, 240][index];
    rules.holdMs = [600, 1000, 1200, 1500][index];
    for (const o of config.objects) {
      if (o.type === 'hoop' && o.shape === 'circle' && o.lane) {
        const center = [
          [105, 105, 105],
          [100, 125, 150],
          [145, 95, 125],
          [110, 135, 105],
        ][index][o.lane - 1];
        const radius = [50, 40, 43, 53][index];
        o.size = radius / 50;
        o.zMin = center - radius;
        o.zMax = center + radius;
        o.y = [0.24, 0, [0.32, -0.28, 0.32][o.lane - 1], -0.18][index];
      }
      if (o.type === 'platform' && o.lane) {
        o.r = [0.48, 0.32, 0.4, 0.52][index];
        o.y = [-2.92, -3.33, [-3.35, -2.85, -3.35][o.lane - 1], -3.42][index];
      }
      if (o.type === 'pad' && o.role === 'reload') o.y = [-1.35, -1.67, -1.55, -1.85][index];
    }
    templates.push({
      format: 'studio-mission-v1',
      slug: 'local-template-' + surface + '-' + rules.side,
      title: surfaces[surface] + ' · ' + (rules.side === 'red' ? 'แดง' : 'น้ำเงิน') + ' · ' + rules.seconds + ' วินาที',
      config,
      surface,
      kit: { ...emptyKit, frame: 'C', bays: 1 },
    });
  }
}
