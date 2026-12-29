import { z } from 'zod';
import { parseConfigStrict, baseAt, type ScenarioConfig, type SceneObject } from '@/lib/scenarios';
import { emptyKit, kitSchema } from '@/flight/practice-kit';
import { relayCourses, relayMat } from '@/field/relay';
import { amberMat } from '@/field/practice';

export const surfaces = {
  amber: 'กริดสีส้ม',
  relay: 'สนามผลัดส่งบอล',
  ocean: 'ฐานใต้ทะเล',
  jungle: 'สถานีป่าเขียว',
  moon: 'สถานีดวงจันทร์',
  plain: 'พื้นเดิม',
};
export function surfaceMat(id: keyof typeof surfaces) {
  if (id === 'relay') return relayMat;
  return id === 'plain'
    ? undefined
    : id === 'amber'
      ? amberMat
      : { ...amberMat, url: '/field/' + id + '.webp' };
}
const schema = z.object({
  format: z.literal('studio-mission-v1'),
  slug: z.string().regex(/^local-[a-z0-9-]{1,50}$/),
  title: z.string().trim().min(1).max(80),
  surface: z.enum(['plain', 'relay', 'amber', 'moon', 'jungle', 'ocean']),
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
  if (c.objects.some(o => ['__start','__base'].includes(o.id))) throw Error('ชื่อนี้สงวนไว้สำหรับฐานและจุดเริ่มบิน');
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
  templates.push({ format: 'studio-mission-v1', slug: 'local-template-' + slug, title, config, surface: 'relay',
    kit: { ...emptyKit, frame: 'C', bays: 1 } });
}
