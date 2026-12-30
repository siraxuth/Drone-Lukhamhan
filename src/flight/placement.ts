import type { FlightConfig, Result } from './engine';
import { simulate } from './engine';
import { inLaunchZone, type CeilingLights, type FieldLights, type FlightDifficulty, type PlayerPosition } from './environment';

export type LaunchPose = { x: number; y: number; yaw: number };
export type LaunchForecast = { pose: LaunchPose; distanceM: number; score: number; ok: boolean; failure?: string; reached: string[]; required: number; ordered: number };

export function forecastLaunch(code: string, cfg: FlightConfig, key: number, pose: LaunchPose, difficulty: FlightDifficulty, lights: FieldLights, seed: number, player?: PlayerPosition, ceilingLights?: CeilingLights): LaunchForecast {
  const result: Result = simulate(code, cfg, seed, key, { difficulty, lights, ceilingLights, launch: pose, actions: player ? [{ t: 0, type: 'walk', position: player }] : [] });
  const distanceM = result.frames.reduce((furthest, frame) => Math.max(furthest, Math.hypot(frame.x - pose.x, frame.y - pose.y) / 100), 0);
  const goals = [...[...(cfg.waypoints ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), ...(cfg.hoops ?? [])];
  const reached = result.visits.filter(visit => goals.some(goal => goal.id === visit.id)).map(visit => visit.id);
  let ordered = 0;
  for (const point of [...(cfg.waypoints ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
    if (!reached.includes(point.id)) break;
    ordered++;
  }
  return { pose, distanceM, score: result.score, ok: result.ok, failure: result.events.find(event => event.kind === 'error')?.text, reached, required: goals.length, ordered };
}

/** Compare code paths against mission goals; the configured start wins ties. */
export function recommendLaunch(code: string, cfg: FlightConfig, key: number, difficulty: FlightDifficulty, lights: FieldLights, seed: number, player?: PlayerPosition, ceilingLights?: CeilingLights): LaunchForecast {
  const base = { ...cfg.start, yaw: cfg.startYaw ?? 0 };
  let best = forecastLaunch(code, cfg, key, base, difficulty, lights, seed, player, ceilingLights);
  if (best.ok && best.required > 0 && best.reached.length === best.required) return best;
  const offsets: Array<[number, number]> = [[0, 0], [0, -40], [40, 0], [0, 40], [-40, 0]];
  const yawOffsets = [0, 45, 315, 90, 270, 135, 225, 180];
  const better = (a: LaunchForecast, b: LaunchForecast) => {
    const ac = a.reached.length, bc = b.reached.length;
    if (ac !== bc) return ac > bc;
    if (a.ordered !== b.ordered) return a.ordered > b.ordered;
    if (a.ok !== b.ok) return a.ok;
    if (a.score !== b.score) return a.score > b.score;
    const ad = Math.hypot(a.pose.x - base.x, a.pose.y - base.y) + Math.abs(((a.pose.yaw - base.yaw + 540) % 360) - 180);
    const bd = Math.hypot(b.pose.x - base.x, b.pose.y - base.y) + Math.abs(((b.pose.yaw - base.yaw + 540) % 360) - 180);
    return ad < bd;
  };
  for (const [dx, dy] of offsets) for (const yawOffset of yawOffsets) {
    if (dx === 0 && dy === 0 && yawOffset === 0) continue;
    const pose = { x: cfg.start.x + dx, y: cfg.start.y + dy, yaw: ((base.yaw + yawOffset) % 360 + 360) % 360 };
    if (!inLaunchZone(pose.x, pose.y, cfg.start.x, cfg.start.y)) continue;
    const candidate = forecastLaunch(code, cfg, key, pose, difficulty, lights, seed, player, ceilingLights);
    if (better(candidate, best)) best = candidate;
  }
  const firstGoal = [...(cfg.waypoints ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0] ?? cfg.hoops?.[0];
  if (firstGoal && best.reached.length < best.required) {
    for (const yawOffset of yawOffsets) {
      const yaw = ((base.yaw + yawOffset) % 360 + 360) % 360;
      const result = simulate(code, cfg, seed, key, { difficulty, lights, ceilingLights, launch: { ...base, yaw } });
      const zMin = firstGoal.zMin, zMax = firstGoal.zMax;
      let closest: Result['frames'][number] | null = null;
      let distance = Infinity;
      for (let i = 0; i < result.frames.length; i += Math.max(1, Math.floor(result.frames.length / 120))) {
        const frame = result.frames[i];
        if (frame.z < zMin || frame.z > zMax) continue;
        const d = Math.hypot(frame.x - firstGoal.x, frame.y - firstGoal.y);
        if (d < distance) { closest = frame; distance = d; }
      }
      if (!closest) continue;
      const pose = { x: Math.round(Math.max(-80, Math.min(1080, base.x + firstGoal.x - closest.x))), y: Math.round(Math.max(-80, Math.min(1080, base.y + firstGoal.y - closest.y))), yaw };
      if (pose.x === base.x && pose.y === base.y) continue;
      const candidate = forecastLaunch(code, cfg, key, pose, difficulty, lights, seed, player, ceilingLights);
      if (better(candidate, best)) best = candidate;
    }
  }
  return best;
}

/** Scoring a landing and physically resting on a surface are independent. */
export function restingLaunch(result: Result, altitudeAt: (x: number, y: number) => number): LaunchPose | null {
  const last = result.frames.at(-1);
  if (!last || result.timedOut ||
      Math.abs(last.z / 100 - altitudeAt(last.x, last.y)) > 0.005) return null;
  const lastMotion = result.events.findLast(e => e.kind === 'land' || e.kind === 'takeoff');
  if (lastMotion?.kind !== 'land' && (!result.ok || last.rpm !== 0)) return null;
  return { x: last.x, y: last.y, yaw: last.yaw };
}

export function localPlacement(cfg: FlightConfig, walker: LaunchPose, reach: number) {
  const yaw = (walker.yaw % 360 + 360) % 360;
  const angle = yaw * Math.PI / 180;
  const x = 500 + walker.x * 100, y = 500 - walker.y * 100;
  const ahead = { x: Math.round(x + 70 * Math.sin(angle)), y: Math.round(y - 70 * Math.cos(angle)), yaw };
  const base = cfg.padAt === undefined ? cfg.start : cfg.padAt;
  const pads = [...(base ? [{ ...base, padRole: 'takeoff' }] : []), ...cfg.platforms.filter(p => p.padRole)];
  const distance = (point: { x: number; y: number }) => Math.hypot(x - point.x, y - point.y);
  const nearby = pads.filter(p => distance(p) <= reach * 100).sort((a, b) => distance(a) - distance(b));
  const overhead = nearby.find(p => p.padRole === 'takeoff' || p.padRole === 'checkpoint');
  const nearest = overhead ?? nearby[0];
  const view = overhead ? 'top' as const : 'walk' as const;
  return { ahead, pad: nearest ? { x: nearest.x, y: nearest.y, yaw } : null, view };
}

// Field coordinates are in centimetres, with positive Y pointing back toward the pilot.
export function placementHeading(walker: LaunchPose, center: LaunchPose) {
  const dx = center.x - 500 - walker.x * 100;
  const forward = 500 - center.y - walker.y * 100;
  return Math.hypot(dx, forward) < 1 ? walker.yaw : Math.atan2(dx, forward) * 180 / Math.PI;
}

export function placementStep(dx: number, dy: number, heading: number) {
  const a = heading * Math.PI / 180;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}
