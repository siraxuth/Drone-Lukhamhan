import { channels, type Channel, type ShowObject, type ShowProject } from './project';

export type TimelineKey = { channel: Channel; frame: number };
export const markerId = ({ channel, frame }: TimelineKey) => channel + ':' + frame;

export type TimelineTiming = number | { pivot: number; factor: number };

export function resolveTimelineKey(objects: ShowObject[], selected: ReadonlySet<string>, active: ShowObject | undefined, mark: TimelineKey) {
  const { channel, frame } = mark;
  const activeKey = active?.keys[channel].find(key => key.frame === frame);
  if (active && activeKey) return { source: { object: active, key: activeKey }, ambiguous: false };

  let source: { object: ShowObject; key: ShowObject['keys'][Channel][number] } | undefined;
  for (const object of objects) {
    if (object === active || !selected.has(object.id)) continue;
    const key = object.keys[channel].find(item => item.frame === frame);
    if (!key) continue;
    if (source) return { source: undefined, ambiguous: true };
    source = { object, key };
  }
  return { source, ambiguous: false };
}

export function retimedFrame(frame: number, timing: TimelineTiming): number {
  if (typeof timing === 'number') return frame + timing;
  return Math.round(timing.pivot + (frame - timing.pivot) * timing.factor);
}

function markedFrames(marks: readonly TimelineKey[]) {
  const marked = new Map<Channel, Set<number>>();
  for (const { channel, frame } of marks) {
    const frames = marked.get(channel) ?? new Set<number>();
    frames.add(frame);
    marked.set(channel, frames);
  }
  return marked;
}

function blockedTrackFrame(moving: readonly { frame: number }[], occupied: ReadonlySet<number>, timing: TimelineTiming, start: number, end: number) {
  const targets = new Set<number>();
  for (const key of moving) {
    const target = retimedFrame(key.frame, timing);
    if (!Number.isInteger(target) || target < start || target > end || occupied.has(target) || targets.has(target)) return target;
    targets.add(target);
  }
}

export function prepareTimelineRetiming(objects: readonly ShowObject[], marks: readonly TimelineKey[], start: number, end: number, copy = false) {
  const marked = markedFrames(marks);
  const tracks: { moving: { frame: number }[]; occupied: Set<number> }[] = [];
  for (const object of objects) {
    for (const channel of channels) {
      const frames = marked.get(channel);
      if (!frames) continue;
      const track = object.keys[channel];
      const moving = track.filter(key => frames.has(key.frame));
      if (!moving.length) continue;
      const occupied = new Set(track.filter(key => copy || !frames.has(key.frame)).map(key => key.frame));
      tracks.push({ moving, occupied });
    }
  }
  return (timing: TimelineTiming) => {
    for (const { moving, occupied } of tracks) {
      const blocked = blockedTrackFrame(moving, occupied, timing, start, end);
      if (blocked !== undefined) return blocked;
    }
  };
}

export function editTimelineKeys(project: ShowProject, objects: ReadonlySet<string>, marks: readonly TimelineKey[], timing?: TimelineTiming, copy = false):
  { project: ShowProject } | { blockedFrame: number } {
  const marked = markedFrames(marks);
  const updated = [];
  for (const object of project.objects) {
    if (!objects.has(object.id)) {
      updated.push(object);
      continue;
    }
    let keys = object.keys;
    for (const channel of channels) {
      const frames = marked.get(channel);
      if (!frames) continue;
      const track = object.keys[channel];
      const isMarked = (key: { frame: number }) => frames.has(key.frame);
      const moving = track.filter(isMarked);
      if (!moving.length) continue;
      const keep = copy ? track : track.filter(key => !isMarked(key));
      if (timing !== undefined) {
        const occupied = new Set(keep.map(key => key.frame));
        const blockedFrame = blockedTrackFrame(moving, occupied, timing, project.start, project.end);
        if (blockedFrame !== undefined) return { blockedFrame };
      }
      if (!copy && timing !== undefined && moving.every(key => retimedFrame(key.frame, timing) === key.frame)) continue;
      const trackAfter = timing === undefined ? keep
        : [...keep, ...moving.map(key => ({ ...key, frame: retimedFrame(key.frame, timing) }))].sort((a, b) => a.frame - b.frame);
      // The original track supplies the value type and the edit only touches frame numbers.
      keys = { ...keys, [channel]: trackAfter } as ShowObject['keys'];
    }
    updated.push(keys === object.keys ? object : { ...object, keys });
  }
  return { project: updated.some((object, index) => object !== project.objects[index]) ? { ...project, objects: updated } : project };
}
