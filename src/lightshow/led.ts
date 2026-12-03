import { evaluate, ledOff, mixColor, sampleColor, setColorKey, setKey, type ShowObject, type ShowProject } from './project';

export const ledFadeInFrames = 10;

export function fadeLedInByFrame(project: ShowProject, selected: ReadonlySet<string>, frame: number, color: string, fadeIn = ledFadeInFrames): ShowProject {
  return { ...project, objects: project.objects.map(object => {
    if (object.kind !== 'drone' || !selected.has(object.id)) return object;

    const keys = object.keys.color;
    const interpolation = keys.find(key => key.frame === frame)?.interpolation ?? 'linear';
    return { ...object, keys: { ...object.keys, color: setColorKey(keys, frame, color, interpolation, fadeIn) } };
  }) };
}

export function turnOffLeds(project: ShowProject, selected: ReadonlySet<string>, frame: number): ShowProject {
  return { ...project, objects: project.objects.map(object => {
    if (object.kind !== 'drone' || !selected.has(object.id)) return object;
    let keys = object.keys.color;
    if (!keys.length && frame > project.start) {
      keys = setKey(keys, project.start, object.color, 'linear');
    }
    return { ...object, keys: { ...object.keys, color: setKey(keys, frame, ledOff, 'linear') } };
  }) };
}
export type LedEffect = 'gradient' | 'reveal' | 'chase' | 'cycle' | 'sparkle' | 'random';
export type LedOrder = 'x' | '-x' | 'y' | '-y' | 'z' | '-z';
export type LedSettings = {
  effect: LedEffect;
  order: LedOrder;
  colors: string[];
  step: number;
  fade: number;
  chance: number;
};
export type LedCue = { id: string; name: string; start: number; end: number };

export function ledEndRequired(start: number, count: number, settings: Pick<LedSettings, 'effect' | 'step' | 'fade'>): number {
  if (!count) return start;
  if (settings.effect === 'gradient' || settings.effect === 'reveal') {
    return start + (count - 1) * settings.step + settings.fade;
  }
  if (settings.effect === 'chase') return start + count * settings.step;
  return start;
}

type ColorKey = ShowObject['keys']['color'][number];

export function replaceLedRange(object: ShowObject, scene: Pick<ShowProject, 'start' | 'end'>, start: number, end: number, replacement: Iterable<ColorKey>): ShowObject {
  const before = object.keys.color.filter(key => key.frame < start);
  const after = object.keys.color.filter(key => key.frame > end);
  const originalColor = (frame: number) => sampleColor(object, frame, scene.start);
  const keys = new Map([...before, ...after].map(key => [key.frame, key]));
  const addSample = (frame: number, value = originalColor(frame)) => keys.set(frame, { frame, value, interpolation: 'hold' });
  for (const key of replacement) keys.set(key.frame, key);
  if (start > scene.start) {
    if (!object.keys.color.length) addSample(scene.start, object.color);
    else if (!keys.has(start - 1)) addSample(start - 1);
  }
  if (end < scene.end && !keys.has(end + 1)) addSample(end + 1);
  const compile = (): ShowObject => ({ ...object, keys: { ...object.keys, color: [...keys.values()].sort((a, b) => a.frame - b.frame) } });
  const candidate = compile();
  let repaired = false;

  // Changing the next key can reshape an ease or a delayed fade even outside the edited range.
  // Only add samples for a boundary segment whose visible frames actually changed.
  function preserve(from: number, to: number) {
    const samples: string[] = [];
    let changed = false;
    for (let frame = from; frame <= to; frame++) {
      const value = originalColor(frame);
      samples.push(value);
      if (value !== sampleColor(candidate, frame, scene.start)) changed = true;
    }
    if (!changed) return;
    samples.forEach((value, index) => addSample(from + index, value));
    repaired = true;
  }
  if (object.keys.color.length) preserve(Math.max(scene.start, (before.at(-1)?.frame ?? scene.start - 1) + 1), start - 1);
  if (after.length) preserve(end + 1, Math.min(scene.end, after[0].frame - 1));
  return repaired ? compile() : candidate;
}

export function fadeBetweenColors(project: ShowProject, selected: ReadonlySet<string>, start: number, end: number, from: string, to: string): ShowProject {
  return { ...project, objects: project.objects.map(object => {
    if (object.kind !== 'drone' || !selected.has(object.id)) return object;
    const hasLaterCue = object.keys.color.some(key => key.frame > end);
    return replaceLedRange(object, project, start, hasLaterCue ? end : project.end, [
      { frame: start, value: from, interpolation: 'linear' },
      { frame: end, value: to, interpolation: 'linear' },
    ]);
  }) };
}

export function createLedEffect(project: ShowProject, selected: ReadonlySet<string>, start: number, end: number, settings: LedSettings) {
  const { effect, order, colors, step, fade, chance } = settings;
  const [first, last = first] = colors;
  const worlds = evaluate(project.objects, start);
  const axis = 'xyz'.indexOf(order.at(-1)!);
  const direction = order.startsWith('-') ? -1 : 1;
  const coordinate = (id: string) => worlds.get(id)!.elements[12 + axis];
  const drones = project.objects.filter(o => o.kind === 'drone' && selected.has(o.id))
    .sort((a, b) => direction * (coordinate(a.id) - coordinate(b.id)) || a.name.localeCompare(b.name));
  const requiredEnd = ledEndRequired(start, drones.length, settings);
  if (end < requiredEnd) throw new RangeError('เอฟเฟกต์นี้ต้องใช้ถึงเฟรม ' + requiredEnd);
  const cueDuration = effect === 'chase' ? step : fade;
  const schedule = drones.map((object, rank): LedCue => {
    const arrival = start + rank * step;
    return { id: object.id, name: object.name, start: arrival, end: arrival + cueDuration };
  });
  const ranks = new Map(schedule.map((cue, rank) => [cue.id, rank]));

  const result = { ...project, objects: project.objects.map(object => {
    const rank = ranks.get(object.id);
    if (rank === undefined) return object;
    const keys = new Map<number, ColorKey>();
    const add = (frame: number, color: string, smooth = false) => {
      keys.set(frame, { frame, value: color, interpolation: smooth ? 'linear' : 'hold' });
    };

    const cue = schedule[rank];
    if (effect === 'gradient' || effect === 'reveal') {
      const color = effect === 'gradient' ? mixColor(first, last, rank / Math.max(1, drones.length - 1)) : first;
      if (cue.start > start) add(start, ledOff);
      if (cue.end > cue.start) add(cue.start, ledOff, true);
      add(cue.end, color);
    } else if (effect === 'chase') {
      add(start, last);
      add(cue.start, first);
      add(cue.end, last);
    } else {
      for (let frame = start; frame <= end; frame += step) {
        const index = (frame - start) / step;
        if (effect === 'cycle') add(frame, colors[index % colors.length], true);
        else add(frame, Math.random() < chance ? first : ledOff, effect === 'sparkle');
      }
      if (effect === 'cycle') {
        const at = (end - start) / step;
        const index = Math.floor(at);
        add(end, mixColor(colors[index % colors.length], colors[(index + 1) % colors.length], at - index));
      }
    }
    return replaceLedRange(object, project, start, end, keys.values());
  }) };
  const cues = effect === 'gradient' || effect === 'reveal' || effect === 'chase' ? schedule : [];
  return { result, cues };
}

export function applyLedEffect(project: ShowProject, selected: ReadonlySet<string>, start: number, end: number, settings: LedSettings): ShowProject {
  return createLedEffect(project, selected, start, end, settings).result;
}
