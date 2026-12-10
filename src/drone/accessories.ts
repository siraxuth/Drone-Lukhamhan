import { Euler, Vector3 } from 'three';
import dims from './accessory-dims.json';
import type { DroneModule, ModuleKind, Vec3 } from './blueprint';

/** Add-ons drawn from public/models/accessories.glb (assets/blender/build_accessories.py). */
export type AccessoryKind = 'servo' | 'cargo' | 'shooter' | 'needle' | 'led' | 'shade' | 'sensor' | 'decoration';
export const isAccessory = (kind: ModuleKind): kind is AccessoryKind => kind in dims;

/** Size of the real part (m) and where its box centre sits from its mounting face. */
export const accessoryDims = dims as Record<AccessoryKind, { size: Vec3; centre: Vec3 }>;
/**
 * Where balls and darts leave the part, from its box centre (m, unscaled): under the
 * cassette gate, at the launcher muzzle. Measured from build_accessories.py.
 */
const releasePoints: Partial<Record<AccessoryKind, Vec3>> = {
  cargo: [0, -0.0405, 0],
  shooter: [0, -0.014, -0.043],
};
export function releaseOffset(module: DroneModule): Vec3 | null {
  const point = releasePoints[module.kind as AccessoryKind];
  if (!point) return null;
  const { centre } = accessoryDims[module.kind as AccessoryKind];
  const scale = accessoryScale(module);
  return point.map((n, i) => (n - centre[i]) * scale[i]) as Vec3;
}
/** One LED of a 144 LED/m WS2812B strip. */
export const LED_PITCH = accessoryDims.led.size[0];

export function accessorySize(kind: AccessoryKind, ledCount = 20): Vec3 {
  const size = [...accessoryDims[kind].size] as Vec3;
  if (kind === 'led') size[0] = Number((LED_PITCH * ledCount).toFixed(4));
  return size;
}

// Box sizes that older saved designs carry: they mean "the stock part", not a stretched one.
const legacySizes: Partial<Record<AccessoryKind, Vec3[]>> = {
  servo: [[0.023, 0.03, 0.012]],
  cargo: [[0.035, 0.07, 0.04]],
  shooter: [[0.025, 0.025, 0.1]],
  needle: [[0.004, 0.004, 0.12]],
  led: [[0.08, 0.006, 0.006], [0.022, 0.006, 0.006]],
  shade: [[0.06, 0.024, 0.06]],
  sensor: [[0.02, 0.008, 0.02]],
  decoration: [[0.03, 0.03, 0.03]],
};

/** Per-axis stretch of the CAD part to the module's box (1 = stock size). */
export function accessoryScale(module: DroneModule): Vec3 {
  const kind = module.kind as AccessoryKind;
  if (legacySizes[kind]?.some((s) => s.every((n, i) => Math.abs(n - module.size[i]) < 1e-6))) return [1, 1, 1];
  const stock = accessorySize(kind, module.ledCount);
  if (kind === 'led') return [1, module.size[1] / stock[1], module.size[2] / stock[2]];
  return module.size.map((n, i) => n / stock[i]) as Vec3;
}

/** Box centre of a part whose mounting face sits at `origin`, turned by `rotation`. */
export function mountedAt(kind: AccessoryKind, origin: Vec3, rotation: Vec3 = [0, 0, 0]): Vec3 {
  return new Vector3(...accessoryDims[kind].centre)
    .applyEuler(new Euler(...rotation))
    .add(new Vector3(...origin))
    .toArray()
    .map((n) => Number(n.toFixed(4))) as Vec3;
}

const turn: Vec3 = [0, Math.PI, 0];
const facingDown: Vec3 = [Math.PI, 0, 0];

/**
 * Where each add-on bolts onto the real RCSA frame (metres, -Z nose).
 * Belly centre stays clear for the flow camera and ToF; nothing hangs below the leg tips (-0.059).
 */
export const rcsaPlacements: Record<AccessoryKind | 'cargoLeft' | 'cargoRight' | 'shooterFront' | 'shooterBack', { origin: Vec3; rotation: Vec3 }> = {
  /** SG90 beside the right side wall, shaft up. */
  servo: { origin: [0.052, -0.004, 0] as Vec3, rotation: [0, 0, 0] as Vec3 },
  /** Ball cassettes hang from the side walls; their servos point outwards. */
  cargoLeft: { origin: [-0.065, 0.004, 0] as Vec3, rotation: turn },
  cargoRight: { origin: [0.065, 0.004, 0] as Vec3, rotation: [0, 0, 0] as Vec3 },
  cargo: { origin: [0.065, 0.004, 0] as Vec3, rotation: [0, 0, 0] as Vec3 },
  /** Dart launchers under the belly, beside the sensors: PORT4 fires forward, PORT5 backward. */
  shooterFront: { origin: [0.022, -0.0275, -0.027] as Vec3, rotation: [0, 0, 0] as Vec3 },
  shooterBack: { origin: [-0.022, -0.0275, 0.027] as Vec3, rotation: turn },
  shooter: { origin: [0.022, -0.0275, -0.027] as Vec3, rotation: [0, 0, 0] as Vec3 },
  /** Needle clamp on the front face, above the camera. */
  needle: { origin: [0, 0.008, -0.049] as Vec3, rotation: [0, 0, 0] as Vec3 },
  /** Strip under the rear edge, LEDs facing the ground. */
  led: { origin: [0, -0.018, 0.04] as Vec3, rotation: facingDown },
  /** Skirt bolted round the flow camera and ToF. */
  shade: { origin: [0, -0.018, 0] as Vec3, rotation: [0, 0, 0] as Vec3 },
  /** Extra ToF board under the rear of the belly, window down. */
  sensor: { origin: [0, -0.0205, 0.032] as Vec3, rotation: [0, 0, 0] as Vec3 },
  /** Spare 11-hole beam across the rear legs. */
  decoration: { origin: [0, -0.03, 0.073] as Vec3, rotation: [0, 0, 0] as Vec3 },
};

/** Navigation lights under the front arms and the rear edge. */
export const navigationLightSpots: { name: string; color: string; origin: Vec3; yaw: number }[] = [
  { name: 'ไฟนำทางหน้าซ้าย', color: '#ef4444', origin: [-0.058, 0.005, -0.058], yaw: Math.PI / 4 },
  { name: 'ไฟนำทางหน้าขวา', color: '#22c55e', origin: [0.058, 0.005, -0.058], yaw: -Math.PI / 4 },
  { name: 'ไฟนำทางท้าย', color: '#ffffff', origin: [0, -0.018, 0.04], yaw: 0 },
];
