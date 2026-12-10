import { z } from 'zod';
import { accessorySize } from './accessories';

export const moduleKinds = [
  'frame',
  'motor',
  'battery',
  'guard',
  'servo',
  'cargo',
  'shooter',
  'needle',
  'led',
  'shade',
  'sensor',
  'decoration',
] as const;
export type ModuleKind = (typeof moduleKinds)[number];
export type Vec3 = [number, number, number];
const vector = z.tuple([
  z.number().finite(),
  z.number().finite(),
  z.number().finite(),
]);
export const moduleSchema = z
  .object({
    id: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    kind: z.enum(moduleKinds),
    position: vector,
    rotation: vector,
    size: vector.refine(
      (value) => value.every((n) => n > 0 && n <= 5),
      'ขนาดชิ้นส่วนต้องมากกว่า 0 และไม่เกิน 5 เมตร',
    ),
    massKg: z.number().finite().min(0).max(50),
    color: z.string().regex(/^#[\da-f]{6}$/i),
    visible: z.boolean(),
    locked: z.boolean(),
    group: z.string().max(100).default(''),
    asset: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    pivot: vector,
    axis: z.enum(['x', 'y', 'z']),
    port: z.number().int().min(0).max(6),
    minPulse: z.number().min(300).max(3000),
    maxPulse: z.number().min(300).max(3000),
    pulse: z.number().min(300).max(3000),
    minAngle: z.number().min(-180).max(180),
    maxAngle: z.number().min(-180).max(180),
    speedDegSec: z.number().positive().max(1500),
    capacity: z.number().int().min(0).max(200),
    loaded: z.number().int().min(0).max(200),
    itemMassKg: z.number().min(0).max(1),
    itemRadiusM: z.number().positive().max(0.2),
    muzzleVelocity: z.number().positive().max(100),
    reloadMs: z.number().min(0).max(60000),
    thrustN: z.number().min(0).max(100),
    spin: z.enum(['cw', 'ccw']),
    ledCount: z.number().int().min(1).max(300),
    measured: z.boolean().default(false),
  })
  .refine((m) => m.loaded <= m.capacity, 'จำนวนที่บรรจุต้องไม่เกินความจุ')
  .refine(
    (m) => m.maxPulse > m.minPulse && m.maxAngle > m.minAngle,
    'พัลส์และมุมสูงสุดต้องมากกว่าค่าต่ำสุด',
  );
export type DroneModule = z.infer<typeof moduleSchema>;
export const blueprintSchema = z
  .object({
    version: z.literal(1),
    id: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    revision: z.number().int().min(0),
    modules: z.array(moduleSchema).max(100),
    profile: z.enum(['lesson', 'physical']),
    drag: z.number().finite().min(0).max(10),
    motorResponseMs: z.number().positive().max(2000),
  })
  .superRefine((value, context) => {
    if (new Set(value.modules.map((m) => m.id)).size !== value.modules.length)
      context.addIssue({ code: 'custom', message: 'ID ชิ้นส่วนซ้ำกัน' });
  });
export type DroneBlueprint = z.infer<typeof blueprintSchema>;
export const moduleLabels: Record<ModuleKind, string> = {
  frame: 'โครงลำ',
  motor: 'มอเตอร์',
  battery: 'แบตเตอรี่',
  guard: 'กรงใบพัด',
  servo: 'เซอร์โว',
  cargo: 'ชุดปล่อยบอล',
  shooter: 'ชุดยิง',
  needle: 'เข็มแทงลูกโป่ง',
  led: 'แถบ LED',
  shade: 'ฝาครอบบังแสง',
  sensor: 'เซ็นเซอร์',
  decoration: 'ชิ้นส่วนอิสระ',
};

/** Geometry uses metres: +X right, +Y up, -Z nose. Rotation is radians. */
export function createModule(
  kind: ModuleKind,
  id = crypto.randomUUID(),
): DroneModule {
  const sizes: Record<ModuleKind, Vec3> = {
    frame: [0.065, 0.028, 0.085],
    motor: [0.025, 0.018, 0.025],
    battery: [0.035, 0.025, 0.065],
    guard: [0.09, 0.025, 0.09],
    // Add-ons take the size of their CAD part (accessories.glb).
    servo: accessorySize('servo'),
    cargo: accessorySize('cargo'),
    shooter: accessorySize('shooter'),
    needle: accessorySize('needle'),
    led: accessorySize('led'),
    shade: accessorySize('shade'),
    sensor: accessorySize('sensor'),
    decoration: accessorySize('decoration'),
  };
  return {
    id,
    kind,
    name: moduleLabels[kind],
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    size: sizes[kind],
    massKg: kind === 'battery' ? 0.1 : 0.02,
    color: '#64748b',
    visible: true,
    locked: false,
    group: '',
    pivot: [0, 0, 0],
    axis: 'x',
    port: 0,
    minPulse: 490,
    maxPulse: 2550,
    pulse: 1520,
    minAngle: 0,
    maxAngle: 180,
    speedDegSec: 300,
    capacity: kind === 'cargo' ? 20 : kind === 'shooter' ? 1 : 0,
    loaded: kind === 'cargo' ? 20 : kind === 'shooter' ? 1 : 0,
    itemMassKg: 0.001,
    itemRadiusM: 0.01,
    muzzleVelocity: 6,
    reloadMs: 600,
    thrustN: 2,
    spin: 'cw',
    ledCount: 20,
    measured: false,
  };
}
export function rcsaBlueprint(id = 'rcsa-edu'): DroneBlueprint {
  const frame = { ...createModule('frame', 'frame'), massKg: 0.1 };
  const battery = {
    ...createModule('battery', 'battery'),
    position: [0, 0.03, 0] as Vec3,
  };
  const motors = [
    [-0.0817, -0.0817],
    [0.0817, -0.0817],
    [0.0817, 0.0817],
    [-0.0817, 0.0817],
  ].map(([x, z], i) => ({
    ...createModule('motor', `motor-${i + 1}`),
    name: `มอเตอร์ ${i + 1}`,
    position: [x, 0, z] as Vec3,
    spin: i % 2 ? ('ccw' as const) : ('cw' as const),
  }));
  return {
    version: 1,
    id,
    name: 'RCSA EDU ของฉัน',
    revision: 0,
    modules: [
      frame,
      battery,
      ...motors,
      {
        ...createModule('guard', 'guards'),
        massKg: 0.03,
        size: [0.245, 0.025, 0.245],
        visible: false,
      },
    ],
    profile: 'physical',
    drag: 0.12,
    motorResponseMs: 80,
  };
}
export function blueprintMass(blueprint: DroneBlueprint) {
  let mass = 0;
  const center: Vec3 = [0, 0, 0];
  for (const item of blueprint.modules) {
    const m = item.massKg + item.loaded * item.itemMassKg;
    mass += m;
    item.position.forEach((n, i) => {
      center[i] += n * m;
    });
  }
  if (mass)
    center.forEach((n, i) => {
      center[i] = n / mass;
    });
  const lift = blueprint.modules
    .filter((m) => m.kind === 'motor')
    .reduce((n, m) => n + m.thrustN, 0);
  return {
    massKg: mass,
    center,
    maxThrustN: lift,
    thrustRatio: mass ? lift / (mass * 9.81) : 0,
  };
}
export function blueprintIssues(blueprint: DroneBlueprint): string[] {
  const issues: string[] = [];
  const motors = blueprint.modules.filter((m) => m.kind === 'motor');
  if (motors.length !== 4) issues.push('โปรไฟล์ RCSA EDU ต้องมีมอเตอร์ 4 ตัว');
  if (motors.filter((m) => m.spin === 'cw').length !== 2)
    issues.push('ตรวจทิศมอเตอร์: ต้องมี CW และ CCW อย่างละ 2 ตัว');
  const used = new Map<number, string>();
  for (const m of blueprint.modules)
    if (m.port) {
      if (used.has(m.port))
        issues.push(`PORT${m.port} ใช้ซ้ำ: ${used.get(m.port)} / ${m.name}`);
      used.set(m.port, m.name);
    }
  const mass = blueprintMass(blueprint);
  if (mass.thrustRatio <= 1) issues.push('แรงยกสูงสุดน้อยกว่าน้ำหนักลำ');
  if (Math.hypot(mass.center[0], mass.center[2]) > 0.025)
    issues.push('จุดศูนย์ถ่วงห่างกลางลำเกิน 25 มม.');
  return issues;
}
export function modulePulseAngle(m: DroneModule, pulse = m.pulse) {
  return (
    m.minAngle +
    Math.max(0, Math.min(1, (pulse - m.minPulse) / (m.maxPulse - m.minPulse))) *
      (m.maxAngle - m.minAngle)
  );
}
