import { createModule, rcsaBlueprint, type DroneModule, type Vec3 } from './blueprint';

/** โมดูลของแม่แบบ RCSA EDU ที่มีชิ้นส่วนจริงอยู่ในโมเดลหน้าแรก (โครงลำ แบต มอเตอร์ 4 ตัว) */
const template = rcsaBlueprint('template').modules;
export function rcsaDefault(module: DroneModule): DroneModule | null {
  if (module.asset) return null;
  return template.find((m) => m.id === module.id && m.kind === module.kind && m.kind !== 'guard') ?? null;
}

/** ช่องของชิ้นในไฟล์ GLB: ป้าย mount จาก Blender เช่น motor-2, mscrew-2-0, battery */
export function rcsaSlot(mount: string): string {
  if (mount === 'battery' || mount === 'plug') return 'battery';
  const arm = /^(?:motor|mplug|prop|mscrew)-([1-4])/.exec(mount)?.[1];
  return arm ? `motor-${arm}` : 'frame';
}

/** จุดติดตั้งบนลำจริง (เมตร วัดจาก assets/blender/drone.blend; -Z คือหัว) */
export const rcsaMounts: { label: string; position: Vec3; normal: Vec3 }[] = [
  { label: 'บนแบตเตอรี่', position: [0, 0.044, 0], normal: [0, 1, 0] },
  { label: 'ใต้ท้อง', position: [0, -0.024, 0], normal: [0, -1, 0] },
  { label: 'หน้า (กล้อง)', position: [0, -0.007, -0.047], normal: [0, 0, -1] },
  { label: 'หลัง', position: [0, -0.007, 0.047], normal: [0, 0, 1] },
  { label: 'ข้างซ้าย', position: [-0.045, 0, 0], normal: [-1, 0, 0] },
  { label: 'ข้างขวา', position: [0.045, 0, 0], normal: [1, 0, 0] },
  ...([[-1, -1, 'หน้าซ้าย'], [1, -1, 'หน้าขวา'], [1, 1, 'หลังขวา'], [-1, 1, 'หลังซ้าย']] as const).map(([x, z, side]) => ({
    label: `ขา${side}`, position: [x * 0.073, -0.059, z * 0.073] as Vec3, normal: [0, -1, 0] as Vec3,
  })),
];

export const isRcsaFrame = (m: DroneModule) =>
  m.id === 'frame' && !!rcsaDefault(m) && m.size.every((n, i) => n === createModule('frame', 'frame').size[i]);
