import type { ShowObject } from './project';

export const safetyMarks = { close: 1, fast: 2, boundary: 4 } as const;

export type SafetyVisuals = {
  drones: string[];
  start: number;
  sampledEnd: number;
  end: number;
  marks: Uint8Array;
  closePairs: Uint32Array;
};

export function safetyAtFrame(visuals: SafetyVisuals | undefined, frame: number) {
  const marks = new Map<string, number>();
  const pairs: [string, string][] = [];
  if (!visuals || frame < visuals.start || frame > visuals.end) return { marks, pairs };

  const offset = Math.min(frame, visuals.sampledEnd) - visuals.start;
  const { drones } = visuals;
  for (let i = 0; i < drones.length; i++) {
    const mark = visuals.marks[offset * drones.length + i];
    if (mark) marks.set(drones[i], mark);
  }
  if (visuals.closePairs.length) {
    const wordsPerFrame = Math.ceil(drones.length * (drones.length - 1) / 64);
    for (let word = 0; word < wordsPerFrame; word++) {
      let bits = visuals.closePairs[offset * wordsPerFrame + word];
      while (bits) {
        const bit = 31 - Math.clz32(bits & -bits);
        const pair = word * 32 + bit;
        const i = Math.floor((1 + Math.sqrt(1 + 8 * pair)) / 2);
        const j = pair - i * (i - 1) / 2;
        pairs.push([drones[i], drones[j]]);
        bits &= bits - 1;
      }
    }
  }
  return { marks, pairs };
}

export function safetyAtPose(
  objects: readonly ShowObject[],
  worlds: ReadonlyMap<string, { elements: readonly number[] }>,
  distance: number,
): ReturnType<typeof safetyAtFrame> {
  const marks = new Map<string, number>();
  const pairs: [string, string][] = [];
  const drones = objects.filter(object => object.kind === 'drone');
  const points = drones.map(drone => worlds.get(drone.id)!.elements);
  const limit = distance ** 2;
  for (let i = 1; i < drones.length; i++) {
    const a = points[i];
    for (let j = 0; j < i; j++) {
      const b = points[j];
      const squared = (a[12] - b[12]) ** 2 + (a[13] - b[13]) ** 2 + (a[14] - b[14]) ** 2;
      if (squared >= limit) continue;
      const first = drones[i].id;
      const second = drones[j].id;
      pairs.push([first, second]);
      marks.set(first, safetyMarks.close);
      marks.set(second, safetyMarks.close);
    }
  }
  return { marks, pairs };
}
