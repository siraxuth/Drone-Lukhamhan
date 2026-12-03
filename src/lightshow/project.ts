import { Box3, Color, Matrix4, Quaternion, Vector3, Euler } from 'three';
import { z } from 'zod';
import { safetyMarks, type SafetyVisuals } from './safety-visuals';

export const objectLimit = 500;
export const firstFrame = 0;
export const frameLimit = 1200;
export const droneRadius = .22;
export const gridSnapStep = .5;
export const axisIndices = { x: 0, y: 1, z: 2 } as const;
export type WorldAxis = keyof typeof axisIndices;
export const referenceViews = { x: 'side', y: 'front', z: 'top' } as const;
export const viewGridAxes = { perspective: 'z', front: 'y', side: 'x', top: 'z', back: 'y', left: 'x', bottom: 'z' } as const;
export const placementFields = { x: 'placementX', y: 'placementY', z: 'placementZ' } as const;
const vector = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);
const transformSchema = z.object({ position: vector, rotation: vector, scale: vector });
const color = z.string().regex(/^#[\da-f]{6}$/i);
const channels = ['position', 'rotation', 'scale', 'color'] as const;
export type Channel = (typeof channels)[number];
export { channels };
const interpolation = z.enum(['linear', 'hold', 'ease']);
const keySchema = <T extends z.ZodType>(value: T) => z.object({
  frame: z.number().int().min(firstFrame).max(frameLimit), value, interpolation,
});
const track = <T extends z.ZodType>(value: T) => keySchema(value).array().max(frameLimit - firstFrame + 1).default([]);
const colorTrack = keySchema(color).extend({ fadeIn: z.number().int().min(0).max(frameLimit).optional() })
  .array().max(frameLimit - firstFrame + 1).default([]);
const objectSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  kind: z.enum(['drone', 'empty', 'bone']),
  parent: z.string().nullable(),
  transform: transformSchema,
  color,
  emptyDisplay: z.literal('cube').optional(),
  length: z.number().min(.1).max(100),
  keys: z.object({ position: track(vector), rotation: track(vector), scale: track(vector), color: colorTrack }),
});
const projectSchema = z.object({
  version: z.literal(1),
  script: z.string().max(32000).optional(),
  title: z.string().min(1).max(80),
  fps: z.number().int().min(1).max(60),
  placementX: z.number().min(-1000).max(1000).optional(),
  placementY: z.number().min(-1000).max(1000).optional(),
  placementZ: z.number().min(-1000).max(1000).optional(),
  start: z.number().int().min(firstFrame).max(frameLimit),
  end: z.number().int().min(firstFrame).max(frameLimit),
  objects: z.array(objectSchema).max(objectLimit),
  palette: z.array(color).max(16),
  safety: z.object({
    distance: z.number().min(.01).max(100),
    speed: z.number().min(.01).max(100),
    minHeight: z.number().min(-1000).max(100),
    maxHeight: z.number().min(0).max(1000),
    areaX: z.number().min(1).max(1000),
    areaY: z.number().min(1).max(1000),
  }),
  reference: z.object({
    url: z.string().max(1_500_000).regex(/^data:image\/(png|jpeg|webp);base64,[\da-z+/=]+$/i),
    size: z.number().min(1).max(100), opacity: z.number().min(0).max(1), visible: z.boolean(),
    aspect: z.number().min(1 / 1280).max(1280).optional(),
    name: z.string().max(160).optional(), axis: z.enum(['x', 'y', 'z']).optional(),
    x: z.number().min(-100).max(100).optional(),
    y: z.number().min(-100).max(100).optional(),
    z: z.number().min(-100).max(100).optional(),
  }).nullable(),
});
export type ShowProject = z.infer<typeof projectSchema>;
export type ShowObject = z.infer<typeof objectSchema>;
export type Vec = z.infer<typeof vector>;
export type Transform = z.infer<typeof transformSchema>;
export type Interpolation = z.infer<typeof interpolation>;
type Key<T> = { frame: number; value: T; interpolation: Interpolation };

export const blankProject: ShowProject = {
  version: 1, title: 'โชว์ของฉัน', fps: 10, start: 1, end: 61,
  objects: [], palette: ['#ff3e94', '#3ccaff', '#fbbf24', '#a78bfa'],
  safety: { distance: 1.8, speed: 2, minHeight: -30, maxHeight: 30, areaX: 40, areaY: 40 },
  reference: null,
};

export function referencePosition(reference: NonNullable<ShowProject['reference']>): Vec {
  return [reference.x ?? 0, reference.y ?? 0, reference.z ?? 6];
}

export function referenceHalfSize(reference: NonNullable<ShowProject['reference']>, aspect = reference.aspect ?? 1): Vec {
  const half: Vec = [0, 0, 0];
  half[reference.axis === 'x' ? 1 : 0] = reference.size / 2;
  half[reference.axis === 'z' ? 1 : 2] = reference.size / (2 * aspect);
  return half;
}

export function isInsideReference(reference: NonNullable<ShowProject['reference']>, aspect: number, point: Vec) {
  const center = referencePosition(reference);
  const half = referenceHalfSize(reference, aspect);
  const normal = axisIndices[reference.axis ?? 'y'];
  return point.every((value, index) => index === normal || Math.abs(value - center[index]) <= half[index]);
}

export function newObject(kind: ShowObject['kind'], name: string, position: Vec): ShowObject {
  return {
    id: crypto.randomUUID(), name, kind, parent: null,
    transform: { position, rotation: [0, 0, 0], scale: [1, 1, 1] },
    color: '#3ccaff', length: 2, keys: { position: [], rotation: [], scale: [], color: [] },
  };
}

export function sceneHierarchy(objects: readonly ShowObject[]) {
  const byId = new Map(objects.map(object => [object.id, object]));
  const children = new Map<string | null, ShowObject[]>();
  for (const object of objects) {
    const parent = object.parent && byId.has(object.parent) ? object.parent : null;
    const siblings = children.get(parent);
    if (siblings) siblings.push(object);
    else children.set(parent, [object]);
  }
  const rows: { object: ShowObject; parentName?: string; depth: number; groupEnd: number }[] = [];
  function visit(object: ShowObject, depth: number, parentName?: string) {
    const row = { object, parentName, depth, groupEnd: 0 };
    rows.push(row);
    for (const child of children.get(object.id) ?? []) visit(child, depth + 1, object.name);
    row.groupEnd = rows.length;
  }
  for (const root of children.get(null) ?? []) visit(root, 0);
  return rows;
}

export function planDroneNames(objects: ShowObject[], selected: ReadonlySet<string>, prefix: string) {
  const base = prefix.trim().slice(0, 64);
  const names = new Map<string, string>();
  if (!base) return names;

  const reserved = new Set(objects.filter(object => object.kind !== 'drone' || !selected.has(object.id)).map(object => object.name));
  let number = 1;
  for (const object of objects) {
    if (object.kind !== 'drone' || !selected.has(object.id)) continue;
    let name: string;
    do { name = base + '_' + String(number++).padStart(2, '0'); } while (reserved.has(name));
    names.set(object.id, name);
  }
  return names;
}

export function validateProject(value: unknown): ShowProject {
  const project = projectSchema.parse(value);
  if (project.start > project.end || project.safety.minHeight > project.safety.maxHeight) {
    throw new Error('ช่วงเฟรมหรือช่วงความสูงกลับด้าน');
  }
  const objects = new Map(project.objects.map(o => [o.id, o]));
  if (objects.size !== project.objects.length) throw new Error('รหัสวัตถุซ้ำ');
  for (const object of project.objects) {
    const seen = new Set([object.id]);
    let parent = object.parent;
    while (parent) {
      const next = objects.get(parent);
      if (!next || next.kind === 'drone' || seen.has(parent)) throw new Error('กลุ่มหรือกระดูกอ้างอิงผิด');
      if (object.kind === 'bone' && next.kind === 'empty') throw new Error('กระดูกต้องอยู่ใต้กระดูกหรืออยู่ที่ราก');
      seen.add(parent);
      parent = next.parent;
    }
    if (object.transform.scale.some(n => n < .01 || n > 100) ||
        object.keys.scale.some(k => k.value.some(n => n < .01 || n > 100))) throw new Error('ขนาดวัตถุต้องเป็นบวกและไม่เกิน 100');
    if (object.kind === 'bone' && (object.transform.scale.some(n => n !== 1) || object.keys.scale.length)) throw new Error('ปรับขนาดกระดูกจากความยาว');
    for (const channel of channels) {
      const keys = object.keys[channel];
      if (keys.some((key, i) => i > 0 && key.frame <= keys[i - 1].frame)) throw new Error('คีย์เฟรมซ้ำหรือเรียงผิด');
    }
  }
  // Saved projects used full X/Y widths and separate floor/ceiling limits.
  // Keep their horizontal extent and keep the widest vertical limit when centering on zero.
  const verticalExtent = Math.max(.5, Math.abs(project.safety.minHeight), project.safety.maxHeight);
  return { ...project, safety: withFlightExtent(project.safety, 'z', verticalExtent) };
}

function nextKeyIndex(keys: readonly { frame: number }[], frame: number) {
  let left = 0;
  let right = keys.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (keys[middle].frame <= frame) left = middle + 1;
    else right = middle;
  }
  return left;
}

function mixKeys<T>(a: Key<T>, b: Key<T> | undefined, frame: number, mix: (a: T, b: T, t: number) => T): T {
  if (!b || a.interpolation === 'hold' || a.frame === frame) return a.value;
  const t = (frame - a.frame) / (b.frame - a.frame);
  return mix(a.value, b.value, a.interpolation === 'ease' ? t * t * (3 - 2 * t) : t);
}

export function sample<T>(keys: Key<T>[], frame: number, base: T, mix: (a: T, b: T, t: number) => T, beforeKey = false): T {
  if (!keys.length) return base;
  const next = nextKeyIndex(keys, beforeKey ? frame - 1 : frame);
  return next === 0 ? keys[0].value : mixKeys(keys[next - 1], keys[next], frame, mix);
}

const mixVec = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];
export const mixColor = (a: string, b: string, t: number) => '#' + new Color(a).lerp(new Color(b), t).getHexString();
export const ledOff = '#000000';
export function colorFadeStart(sceneStart: number, frame: number, duration: number, previousFrame = sceneStart) {
  return Math.max(sceneStart, frame - duration, previousFrame);
}

export function sampleColor(object: ShowObject, frame: number, sceneStart = firstFrame) {
  const keys = object.keys.color;
  if (!keys.length) return object.color;
  const next = nextKeyIndex(keys, frame);
  const previous = keys[next - 1];
  const upcoming = keys[next];
  if (upcoming?.fadeIn !== undefined) {
    const start = colorFadeStart(sceneStart, upcoming.frame, upcoming.fadeIn, previous?.frame);
    if (frame < start || frame === previous?.frame) return previous?.value ?? ledOff;
    const from = previous?.frame === start ? previous.value : ledOff;
    return mixColor(from, upcoming.value, (frame - start) / (upcoming.frame - start));
  }
  return previous ? mixKeys(previous, upcoming, frame, mixColor) : ledOff;
}
export function sampleTransform(object: ShowObject, frame: number, beforeKey = false): Transform {
  const { keys, transform } = object;
  return {
    position: sample(keys.position, frame, transform.position, mixVec, beforeKey),
    rotation: sample(keys.rotation, frame, transform.rotation, mixVec, beforeKey),
    scale: sample(keys.scale, frame, transform.scale, mixVec, beforeKey),
  };
}

export function toMatrix({ position, rotation, scale }: Transform) {
  return new Matrix4().compose(new Vector3(...position), new Quaternion().setFromEuler(new Euler(...rotation, 'ZYX')), new Vector3(...scale));
}

export function fromMatrix(matrix: Matrix4): Transform {
  const position = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
  matrix.decompose(position, rotation, scale);
  const angle = new Euler().setFromQuaternion(rotation, 'ZYX');
  return { position: position.toArray(), rotation: [angle.x, angle.y, angle.z], scale: scale.toArray() };
}

export function evaluate(objects: ShowObject[], frame: number, beforeKey = false) {
  const byId = new Map(objects.map(o => [o.id, o]));
  const result = new Map<string, Matrix4>();
  function world(object: ShowObject): Matrix4 {
    const cached = result.get(object.id);
    if (cached) return cached;
    const local = toMatrix(sampleTransform(object, frame, beforeKey));
    const parent = object.parent ? byId.get(object.parent) : undefined;
    if (parent) local.premultiply(world(parent));
    result.set(object.id, local);
    return local;
  }
  objects.forEach(world);
  return result;
}

export function setKey<T>(keys: Key<T>[], frame: number, value: T, mode: Interpolation) {
  return [...keys.filter(key => key.frame !== frame), { frame, value, interpolation: mode }].sort((a, b) => a.frame - b.frame);
}

export function setColorKey(keys: ShowObject['keys']['color'], frame: number, value: string, mode: Interpolation, fadeIn?: number) {
  const key = { frame, value, interpolation: mode, ...(fadeIn === undefined ? {} : { fadeIn }) };
  return [...keys.filter(existing => existing.frame !== frame), key].sort((a, b) => a.frame - b.frame);
}

export function editTransform(object: ShowObject, frame: number, values: Partial<Transform>, force = false, mode: Interpolation = 'linear') {
  const transform = { ...object.transform }, keys = { ...object.keys };
  for (const channel of ['position', 'rotation', 'scale'] as const) {
    const value = values[channel];
    if (!value) continue;
    if (channel === 'scale' && object.kind === 'bone') continue;
    const fixed = channel === 'scale' ? value.map(n => Math.min(100, Math.max(.01, n))) as Vec : value;
    if (force || keys[channel].length) keys[channel] = setKey(keys[channel], frame, fixed, keys[channel].find(k => k.frame === frame)?.interpolation ?? mode);
    else transform[channel] = fixed;
  }
  return { ...object, transform, keys };
}

export const heart: Vec[] = [[0,0,2],[-2,0,4],[-4,0,6],[-4,0,8],[-2,0,10],[0,0,8],[2,0,10],[4,0,8],[4,0,6],[2,0,4]];
export const wings: Vec[] = [[0,0,5],[-2,0,5],[-4,1,5],[-6,2,5],[2,0,5],[4,1,5],[6,2,5],[0,-2,5]];

export function formation(
  shape: 'row' | 'ring' | 'sphere', count: number, size: number, height: number,
  plane: { axis: WorldAxis; offset: number } = { axis: 'z', offset: height },
): Vec[] {
  return Array.from({ length: count }, (_, i) => {
    if (shape !== 'sphere') {
      const angle = 2 * Math.PI * i / count;
      const across = shape === 'row' ? (i - (count - 1) / 2) * size : size * Math.cos(angle);
      const up = shape === 'row' ? 0 : size * Math.sin(angle);
      if (plane.axis === 'y') return [across, plane.offset, height + up];
      if (plane.axis === 'x') return [plane.offset, across, height + up];
      return [across, up, plane.offset];
    }
    const z = count === 1 ? 0 : 1 - 2 * (i + .5) / count;
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const radius = size * Math.sqrt(1 - z * z);
    return [radius * Math.cos(angle), radius * Math.sin(angle), height + size * z];
  });
}

export type MotionEffect = { kind: 'sine' | 'bird'; frames: number; amplitude: number; cycles: number; spread: number; followPath?: boolean };

function localMotionUp(parent?: Matrix4): Vec {
  if (!parent) return [0, 0, 1];
  const inverse = parent.clone().invert().elements;
  return [inverse[8], inverse[9], inverse[10]];
}

export function bakeMotion(project: ShowProject, ids: Set<string>, frame: number, effect: MotionEffect) {
  const byId = new Map(project.objects.map(o => [o.id, o]));
  const targets = project.objects.filter(object => {
    if (!ids.has(object.id)) return false;
    let parent = object.parent;
    while (parent) {
      if (ids.has(parent)) return false;
      parent = byId.get(parent)?.parent ?? null;
    }
    return true;
  });
  const worlds = evaluate(project.objects, frame);
  const x = targets.map(o => worlds.get(o.id)!.elements[12]);
  const center = x.reduce((sum, value) => sum + value, 0) / Math.max(1, x.length);
  const stepCount = Math.min(effect.frames, project.end - frame);
  const parentDirections = new Map<string, Vec[]>();
  if (effect.followPath) {
    for (const object of targets) {
      if (object.parent) parentDirections.set(object.parent, []);
    }
    if (parentDirections.size) {
      const hierarchy = new Set(parentDirections.keys());
      for (const id of hierarchy) {
        const parent = byId.get(id)?.parent;
        if (parent) hierarchy.add(parent);
      }
      const parents = project.objects.filter(object => hierarchy.has(object.id));
      for (let step = 0; step <= stepCount; step++) {
        const matrices = step === 0 ? worlds : evaluate(parents, frame + step);
        for (const [id, directions] of parentDirections) directions.push(localMotionUp(matrices.get(id)));
      }
    }
  }
  const ramp = Math.max(1, Math.round(stepCount * .1));

  return new Map(targets.map((object, index) => {
    const keys = object.keys.position;
    const initial = sample(keys, frame, object.transform.position, mixVec);
    const difference = x[index] - center;
    const span = effect.kind === 'bird' ? Math.abs(difference) : difference;
    const parent = object.parent ? worlds.get(object.parent) : undefined;
    const direction = localMotionUp(parent);
    const directions = object.parent ? parentDirections.get(object.parent) : undefined;
    const motion = Array.from({ length: stepCount + 1 }, (_, step) => {
      const at = frame + step;
      const base = effect.followPath ? sample(keys, at, object.transform.position, mixVec) : initial;
      const up = directions?.[step] ?? direction;
      const phase = Math.PI * 2 * effect.cycles * step / Math.max(1, stepCount);
      const blend = effect.followPath ? Math.min(1, step / ramp, (stepCount - step) / ramp) : 1;
      const amount = effect.amplitude * (Math.sin(phase - span * effect.spread) + Math.sin(span * effect.spread)) *
        (effect.kind === 'bird' ? .3 * (1 + span) : 1) * blend;
      const value: Vec = [base[0] + up[0] * amount, base[1] + up[1] * amount, base[2] + up[2] * amount];
      return { frame: at, value, interpolation: 'linear' as const };
    });
    return [object.id, motion] as const;
  }));
}

function mergeMotionKeys(original: Key<Vec>[], motion: Key<Vec>[], base: Vec, sceneEnd: number) {
  const start = motion[0].frame;
  const end = motion.at(-1)!;
  const first = nextKeyIndex(original, start - 1);
  const after = nextKeyIndex(original, end.frame);
  const beforeMotion = original.slice(0, first);
  const afterMotion = original.slice(after);
  // Splitting an eased segment changes its timing. Keep the original positions
  // at each frame on the portions before and after the effect.
  const previous = original[first - 1];
  const upcoming = original[first];
  if (previous?.interpolation === 'ease' && upcoming && upcoming.frame > start) {
    for (let at = previous.frame + 1; at < start; at++) {
      beforeMotion.push({ frame: at, value: mixKeys(previous, upcoming, at, mixVec), interpolation: 'linear' });
    }
  }

  const lastSource = original[after - 1];
  const next = original[after];
  const afterEnd: Key<Vec>[] = [];
  const mergedMotion = [...motion];
  const originalEnd = sample(original, end.frame, base, mixVec);
  const returnsToPath = end.value.every((value, index) => Math.abs(value - originalEnd[index]) < 1e-9);
  if (!returnsToPath && end.frame + 1 < (next?.frame ?? sceneEnd + 1)) {
    // Rejoin the route at the first untouched frame. An eased segment needs its
    // original per-frame positions because a new starting key re-times the curve.
    const eased = lastSource?.interpolation === 'ease' && next;
    const restoreUntil = eased ? eased.frame - 1 : end.frame + 1;
    for (let at = end.frame + 1; at <= restoreUntil; at++) {
      const value = sample(original, at, base, mixVec);
      afterEnd.push({ frame: at, value, interpolation: eased ? 'linear' : lastSource?.interpolation ?? 'hold' });
    }
  } else if (returnsToPath && lastSource && next) {
    if (lastSource.frame === end.frame || lastSource.interpolation === 'hold') {
      mergedMotion[mergedMotion.length - 1] = { ...end, interpolation: lastSource.interpolation };
    } else if (lastSource.interpolation === 'ease') {
      for (let at = end.frame + 1; at < next.frame; at++) {
        afterEnd.push({ frame: at, value: mixKeys(lastSource, next, at, mixVec), interpolation: 'linear' });
      }
    }
  }

  return [...beforeMotion, ...mergedMotion, ...afterEnd, ...afterMotion];
}

export function applyMotion(project: ShowProject, selection: Set<string>, frame: number, effect: MotionEffect): ShowProject {
  const tracks = bakeMotion(project, selection, frame, effect);
  return { ...project, objects: project.objects.map(object => {
    const keys = tracks.get(object.id);
    if (!keys?.length) return object;
    const position = mergeMotionKeys(object.keys.position, keys, object.transform.position, project.end);
    return { ...object, keys: { ...object.keys, position } };
  }) };
}

export function withFlightExtent(safety: ShowProject['safety'], axis: 'x' | 'y' | 'z', extent: number) {
  switch (axis) {
    case 'x': return { ...safety, areaX: extent * 2 };
    case 'y': return { ...safety, areaY: extent * 2 };
    case 'z': return { ...safety, minHeight: -extent, maxHeight: extent };
  }
}

export function flightVolume(safety: ShowProject['safety']) {
  const min: Vec = [-safety.areaX / 2, -safety.areaY / 2, safety.minHeight];
  const max: Vec = [safety.areaX / 2, safety.areaY / 2, safety.maxHeight];
  const center: Vec = [0, 0, (min[2] + max[2]) / 2];
  const size: Vec = [safety.areaX, safety.areaY, max[2] - min[2]];
  return { min, max, center, size };
}

export function workPlaneHeight(project: ShowProject) {
  return workPlaneOffset(project, 'z');
}

export function gridAxisForView(direction: Vec, preferred: WorldAxis): WorldAxis {
  const alignment = direction.map(Math.abs);
  const closest = Math.max(...alignment);
  // Keep the working plane while it is readable, except when looking nearly straight down another axis.
  if (closest < .975 && alignment[axisIndices[preferred]] >= .2) return preferred;
  return (['x', 'y', 'z'] as const)[alignment.indexOf(closest)];
}

export function snapGridCoordinate(coordinate: number) {
  return Math.round(coordinate / gridSnapStep) * gridSnapStep;
}

export function positionOnWorkPlane(point: Vec, axis: WorldAxis, offset: number, snap: boolean): Vec {
  const result = point.map(coordinate => snap ? snapGridCoordinate(coordinate) : Math.round(coordinate * 100) / 100) as Vec;
  result[axisIndices[axis]] = offset;
  return result;
}

export function workPlaneOffset(project: ShowProject, axis: WorldAxis) {
  const { min, max } = flightVolume(project.safety);
  const index = axisIndices[axis];
  return Math.min(max[index], Math.max(min[index], project[placementFields[axis]] ?? (axis === 'z' ? 2 : 0)));
}

export function placeDronesOnGrid(project: ShowProject, selection: ReadonlySet<string>, frame: number, axis: WorldAxis): ShowProject {
  const worlds = evaluate(project.objects, frame);
  const offset = workPlaneOffset(project, axis);
  let changed = false;
  const objects = project.objects.map(object => {
    if (object.kind !== 'drone' || !selection.has(object.id)) return object;

    const position = new Vector3().setFromMatrixPosition(worlds.get(object.id)!);
    if (Math.abs(position[axis] - offset) < 1e-8) return object;
    position[axis] = offset;
    if (object.parent) position.applyMatrix4(worlds.get(object.parent)!.clone().invert());
    changed = true;
    return editTransform(object, frame, { position: position.toArray() });
  });
  return changed ? { ...project, objects } : project;
}

export function sameFlightData(previous: ShowProject, next: ShowProject): boolean {
  if (previous.fps !== next.fps || previous.start !== next.start || previous.end !== next.end ||
    previous.safety !== next.safety || previous.objects.length !== next.objects.length) return false;
  return previous.objects.every((object, index) => {
    const updated = next.objects[index];
    return object === updated || (
      object.id === updated.id && object.kind === updated.kind && object.parent === updated.parent &&
      object.transform === updated.transform && object.keys.position === updated.keys.position &&
      object.keys.rotation === updated.keys.rotation && object.keys.scale === updated.keys.scale
    );
  });
}

export const findingKinds = ['ระยะห่าง', 'ความเร็ว', 'ความสูง', 'ขอบเขต'] as const;
type FindingKind = typeof findingKinds[number];
export type Finding = { frame: number; id: string; other?: string; kind: FindingKind; value: number; fraction?: number; position?: Vec; closestPoints?: [Vec, Vec] };
export const findingsPerKind = 375;

export function transformHoldJumps(object: ShowObject) {
  const jumps = [];
  for (const channel of ['position', 'rotation', 'scale'] as const) {
    const track = object.keys[channel];
    for (let i = 1; i < track.length; i++) {
      if (track[i - 1].interpolation === 'hold' && track[i].value.some((value, axis) => value !== track[i - 1].value[axis])) {
        jumps.push({ channel, frame: track[i].frame });
      }
    }
  }
  return jumps;
}

function safetySegments(project: ShowProject, drones: ShowObject[]) {
  const counts = new Uint8Array(project.end + 1).fill(1);
  const byId = new Map(project.objects.map(object => [object.id, object]));
  const parents = new Set<string>();
  for (const drone of drones) {
    let parent = drone.parent;
    while (parent && !parents.has(parent)) {
      parents.add(parent);
      parent = byId.get(parent)?.parent ?? null;
    }
  }
  for (const object of project.objects) {
    const isParent = parents.has(object.id);
    if (!isParent && object.kind !== 'drone') continue;
    for (const channel of ['position', 'rotation', 'scale'] as const) {
      if (channel !== 'position' && !isParent) continue;
      const keys = object.keys[channel];
      for (let i = 1; i < keys.length; i++) {
        const a = keys[i - 1], b = keys[i];
        if (a.interpolation === 'hold' || (channel === 'position' && a.interpolation !== 'ease')) continue;
        const change = b.value.reduce((sum, value, axis) => sum + Math.abs(value - a.value[axis]), 0);
        if (change === 0) continue;
        const duration = b.frame - a.frame;
        const easeSamples = a.interpolation === 'ease' && duration <= 8 ? 4 : 2;
        const angularRate = change / duration * (a.interpolation === 'ease' ? 1.5 : 1);
        const subdivisions = channel === 'rotation' ? Math.max(easeSamples, Math.ceil(36 * angularRate / Math.PI)) : easeSamples;
        for (let frame = Math.max(project.start + 1, a.frame + 1); frame <= Math.min(project.end, b.frame); frame++) {
          counts[frame] = Math.max(counts[frame], Math.min(32, subdivisions));
        }
      }
    }
  }
  return counts;
}

function boundsDistanceSquared(a: Box3, b: Box3) {
  return Math.max(0, b.min.x - a.max.x, a.min.x - b.max.x) ** 2 +
    Math.max(0, b.min.y - a.max.y, a.min.y - b.max.y) ** 2 +
    Math.max(0, b.min.z - a.max.z, a.min.z - b.max.z) ** 2;
}

export async function inspectShow(project: ShowProject, signal?: AbortSignal) {
  const drones = project.objects.filter(o => o.kind === 'drone');
  const limits = project.safety;
  const { min, max } = flightVolume(limits);
  const findings: Finding[] = [];
  const counts: Record<FindingKind, number> = { 'ระยะห่าง': 0, 'ความเร็ว': 0, 'ความสูง': 0, 'ขอบเขต': 0 };
  const worst: Partial<Record<FindingKind, Finding>> = {};
  const severity: Partial<Record<FindingKind, number>> = {};
  const staticPose = project.objects.every(object =>
    object.keys.position.length <= 1 && object.keys.rotation.length <= 1 && object.keys.scale.length <= 1);
  const lastFrame = staticPose ? project.start : project.end;
  const samplesCount = lastFrame - project.start + 1;
  const visualMarks = new Uint8Array(samplesCount * drones.length);
  const pairWords = Math.ceil(drones.length * (drones.length - 1) / 64);
  let visualPairs = new Uint32Array(0);
  const segments = safetySegments(project, drones);
  const holdJumps = new Set<number>();
  for (const object of project.objects) {
    for (const jump of transformHoldJumps(object)) holdJumps.add(jump.frame);
  }
  const distanceLimitSquared = limits.distance ** 2;
  let total = 0;
  let minimumSquared = Infinity;
  let maximum = 0;
  let before: Vector3[] | undefined;
  const report = (finding: Finding, score = finding.value) => {
    total++;
    if (++counts[finding.kind] <= findingsPerKind) findings.push(finding);
    if (score > (severity[finding.kind] ?? -Infinity)) {
      severity[finding.kind] = score;
      worst[finding.kind] = finding;
    }
  };
  const positions = (world: ReturnType<typeof evaluate>) => drones.map(object =>
    new Vector3().setFromMatrixPosition(world.get(object.id)!));
  for (let frame = project.start; frame <= lastFrame; frame++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    const world = evaluate(project.objects, frame);
    const points = positions(world);
    const markOffset = (frame - project.start) * points.length;
    const pairOffset = (frame - project.start) * pairWords;
    // A hold stops at the old pose immediately before the next key.
    const beforeJump = before && holdJumps.has(frame) ? evaluate(project.objects, frame, true) : null;
    const approaching = beforeJump ? positions(beforeJump) : points;
    const subdivisions = segments[frame];
    const samples = before ? [before] : [];
    if (before) {
      for (let step = 1; step < subdivisions; step++) {
        samples.push(positions(evaluate(project.objects, frame - 1 + step / subdivisions)));
      }
      samples.push(approaching);
    }
    const bounds = samples.length > 2 ? drones.map((_, index) => {
      const box = new Box3();
      for (const sample of samples) box.expandByPoint(sample[index]);
      return box;
    }) : null;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], id = drones[i].id;
      if (p.z < min[2] || p.z > max[2]) {
        visualMarks[markOffset + i] |= safetyMarks.boundary;
        report({ frame, id, kind: 'ความสูง', value: p.z }, Math.max(min[2] - p.z, p.z - max[2]));
      }
      if (p.x < min[0] || p.x > max[0] || p.y < min[1] || p.y > max[1]) {
        visualMarks[markOffset + i] |= safetyMarks.boundary;
        report({ frame, id, kind: 'ขอบเขต', value: Math.max(Math.abs(p.x), Math.abs(p.y)), position: p.toArray() },
          Math.max(min[0] - p.x, p.x - max[0], min[1] - p.y, p.y - max[1]));
      }
      if (before) {
        let traveled = beforeJump ? p.distanceTo(approaching[i]) : 0;
        for (let segment = 0; segment < subdivisions; segment++) {
          traveled += samples[segment][i].distanceTo(samples[segment + 1][i]);
        }
        const speed = traveled * project.fps;
        maximum = Math.max(maximum, speed);
        if (speed - limits.speed > 1e-8) {
          visualMarks[markOffset + i] |= safetyMarks.fast;
          report({ frame, id, kind: 'ความเร็ว', value: speed });
        }
      }
      for (let j = 0; j < i; j++) {
        const other = points[j];
        let distanceSquared = p.distanceToSquared(other);
        let fraction: number | undefined;
        let closestSegment = 0;
        let segmentFraction = 0;
        if (before && (!bounds || boundsDistanceSquared(bounds[i], bounds[j]) < Math.max(distanceLimitSquared, minimumSquared))) {
          for (let segment = 0; segment < subdivisions; segment++) {
            const start = samples[segment], end = samples[segment + 1];
            const x = start[i].x - start[j].x, y = start[i].y - start[j].y, z = start[i].z - start[j].z;
            const a = end[i], b = end[j];
            const dx = a.x - b.x - x, dy = a.y - b.y - y, dz = a.z - b.z - z;
            const changeSquared = dx * dx + dy * dy + dz * dz;
            const t = changeSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy + z * dz) / changeSquared)) : 0;
            if (segment === 0 && t === 0) continue;
            if (segment === subdivisions - 1 && t === 1 && !beforeJump) continue;
            const closestSquared = (x + dx * t) ** 2 + (y + dy * t) ** 2 + (z + dz * t) ** 2;
            if (closestSquared < distanceSquared) {
              distanceSquared = closestSquared;
              fraction = (segment + t) / subdivisions;
              closestSegment = segment;
              segmentFraction = t;
            }
          }
        }
        minimumSquared = Math.min(minimumSquared, distanceSquared);
        if (distanceSquared < distanceLimitSquared) {
          visualMarks[markOffset + i] |= safetyMarks.close;
          visualMarks[markOffset + j] |= safetyMarks.close;
          if (!visualPairs.length) visualPairs = new Uint32Array(samplesCount * pairWords);
          const pair = i * (i - 1) / 2 + j;
          visualPairs[pairOffset + (pair >>> 5)] |= 1 << (pair & 31);
          const finding: Finding = { frame, id, other: drones[j].id, kind: 'ระยะห่าง', value: Math.sqrt(distanceSquared), fraction };
          if (fraction !== undefined && (counts['ระยะห่าง'] < findingsPerKind || finding.value < (worst['ระยะห่าง']?.value ?? Infinity))) {
            const start = samples[closestSegment], end = samples[closestSegment + 1];
            finding.closestPoints = [start[i].clone().lerp(end[i], segmentFraction).toArray(), start[j].clone().lerp(end[j], segmentFraction).toArray()];
          }
          report(finding, -finding.value);
        }
      }
    }
    before = points;
    if (frame < lastFrame && (frame - project.start) % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  if (staticPose && total && project.end > project.start) {
    // Preserve the per-frame report for repeated static findings, including the display cap.
    const firstFrameFindings = findings.slice();
    const retained = { ...counts };
    for (let frame = project.start + 1; frame <= project.end; frame++) {
      const size = findings.length;
      for (const finding of firstFrameFindings) {
        if (retained[finding.kind] >= findingsPerKind) continue;
        retained[finding.kind]++;
        findings.push({ ...finding, frame });
      }
      if (findings.length === size) break;
    }
    const frames = project.end - project.start + 1;
    for (const kind of findingKinds) counts[kind] *= frames;
    total *= frames;
  }
  const visuals: SafetyVisuals = {
    drones: drones.map(drone => drone.id), start: project.start, sampledEnd: lastFrame, end: project.end,
    marks: visualMarks, closePairs: visualPairs,
  };
  return { findings, counts, worst, total, minimum: Math.sqrt(minimumSquared), maximum, visuals };
}

export function topSelection(objects: ShowObject[], selection: Set<string>) {
  const map = new Map(objects.map(o => [o.id, o]));
  return objects.filter(object => {
    if (!selection.has(object.id)) return false;
    let parent = object.parent;
    while (parent) {
      if (selection.has(parent)) return false;
      parent = map.get(parent)?.parent ?? null;
    }
    return true;
  });
}

export function applyWorldDelta(project: ShowProject, ids: Set<string>, frame: number, delta: Matrix4, mode: 'translate' | 'rotate' | 'scale') {
  const worlds = evaluate(project.objects, frame);
  const roots = new Set(topSelection(project.objects, ids).map(o => o.id));
  return {
    ...project,
    objects: project.objects.map(object => {
      if (!roots.has(object.id) || (mode === 'scale' && object.kind === 'bone')) return object;
      const moved = worlds.get(object.id)!.clone().premultiply(delta);
      if (object.parent) moved.premultiply(worlds.get(object.parent)!.clone().invert());
      const local = fromMatrix(moved);
      return editTransform(object, frame, mode === 'translate' ? { position: local.position } :
        mode === 'rotate' ? { position: local.position, rotation: local.rotation } :
          { position: local.position, scale: local.scale });
    }),
  };
}

export function reparent(
  project: ShowProject, object: ShowObject, parent: string | null, frame: number,
  { worldsAt = (at: number) => evaluate(project.objects, at), attachUnanimated = false }:
    { worldsAt?: (at: number) => ReturnType<typeof evaluate>; attachUnanimated?: boolean } = {},
): ShowObject {
  const byId = new Map(project.objects.map(row => [row.id, row]));
  function animated(id: string | null) {
    while (id) {
      const row = byId.get(id);
      if (!row) break;
      if (row.keys.position.length || row.keys.rotation.length || row.keys.scale.length) return true;
      id = row.parent;
    }
    return false;
  }
  const hasMotion = animated(object.id);
  // A new unkeyed drone follows the Empty after binding. A drone with an
  // existing parent may already be following an animated route via that parent.
  const followsNewParent = attachUnanimated && !object.parent && !hasMotion;
  const bake = !followsNewParent && (hasMotion || animated(parent));
  const localAt = (at: number) => {
    const worlds = worldsAt(at);
    const matrix = worlds.get(object.id)!.clone();
    if (parent) matrix.premultiply(worlds.get(parent)!.clone().invert());
    const transform = fromMatrix(matrix);
    transform.scale = object.kind === 'bone' ? [1, 1, 1] : transform.scale.map(value => Math.min(100, Math.max(.01, value))) as Vec;
    return transform;
  };
  const keys: ShowObject['keys'] = { ...object.keys, position: [], rotation: [], scale: [] };
  if (bake) {
    const frames = new Set<number>();
    for (let at = project.start; at <= project.end; at++) frames.add(at);
    for (const channel of ['position', 'rotation', 'scale'] as const) object.keys[channel].forEach(key => frames.add(key.frame));
    for (const at of [...frames].sort((a, b) => a - b)) {
      const local = localAt(at);
      keys.position.push({ frame: at, value: local.position, interpolation: 'linear' });
      keys.rotation.push({ frame: at, value: local.rotation, interpolation: 'linear' });
      if (object.kind !== 'bone') keys.scale.push({ frame: at, value: local.scale, interpolation: 'linear' });
    }
  }
  return { ...object, parent, transform: localAt(frame), keys };
}
