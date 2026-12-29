import { Euler, Vector3 } from 'three';
import type { DroneBlueprint } from './blueprint';
import { insideFootprint } from '@/flight/engine';
import type { FlightConfig, Frame, Result, SimEvent } from '@/flight/engine';
import type { PhysicalRun } from './simulation';
function distanceSegment(point: Vector3, a: Vector3, b: Vector3) {
  const ab = b.clone().sub(a);
  const t = Math.max(
    0,
    Math.min(1, point.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq())),
  );
  return point.distanceTo(a.clone().addScaledVector(ab, t));
}
function localPoint(frame: Frame, local: Vector3) {
  return local
    .applyEuler(
      new Euler(
        ((frame.pitch ?? 0) * Math.PI) / 180,
        (-frame.yaw * Math.PI) / 180,
        ((frame.roll ?? 0) * Math.PI) / 180,
        'YXZ',
      ),
    )
    .add(new Vector3(frame.x / 100, frame.z / 100, frame.y / 100));
}
export function evaluatePhysical(
  reference: Result,
  physical: PhysicalRun,
  blueprint: DroneBlueprint,
  config: FlightConfig,
): Result {
  const frames = physical.frames;
  if (!frames.length) return { ...reference, physical };
  const hits: SimEvent[] = [];
  const popped = new Set<string>();
  const visited = new Set<string>();
  const visits: Result['visits'] = [];
  const delivered = new Set<string>();
  const previousParticles = new Map<string, [number, number, number]>();
  const platformCounts = new Map<string, number>();
  const needles = blueprint.modules.filter((m) => m.kind === 'needle');
  let previous = frames[0];
  for (const frame of frames) {
    for (const needle of needles) {
      const tip = new Vector3(0, 0, -needle.size[2] / 2)
        .applyEuler(new Euler(...needle.rotation))
        .add(new Vector3(...needle.position));
      const start = localPoint(previous, tip.clone()),
        end = localPoint(frame, tip.clone());
      for (const balloon of config.balloons) {
        if (popped.has(balloon.id)) continue;
        const target = new Vector3(
          balloon.x / 100,
          balloon.z / 100,
          balloon.y / 100,
        );
        if (distanceSegment(target, start, end) <= 0.15 + needle.size[0] / 2) {
          popped.add(balloon.id);
          hits.push({
            t: frame.t,
            kind: 'pop',
            id: balloon.id,
            at: { x: balloon.x, y: balloon.y, z: balloon.z },
            text: `ปลายเข็มสัมผัส ${balloon.id}`,
            ok: true,
            points: config.points.balloon,
          });
        }
      }
    }
    for (const point of config.waypoints ?? []) {
      if (
        !visited.has(point.id) &&
        insideFootprint(point, frame.x, frame.y) &&
        frame.z >= point.zMin &&
        frame.z <= point.zMax
      ) {
        visited.add(point.id);
        visits.push({
          id: point.id,
          kind: 'waypoint',
          t: frame.t,
          points: point.points,
        });
      }
    }
    for (const hoop of config.hoops ?? []) {
      if (visited.has(hoop.id)) continue;
      const angle = (hoop.yaw * Math.PI) / 180;
      const signed = (f: Frame) =>
        (f.x - hoop.x) * Math.sin(angle) - (f.y - hoop.y) * Math.cos(angle);
      const a = signed(previous),
        b = signed(frame);
      if (a * b < 0) {
        const f = a / (a - b),
          x = previous.x + (frame.x - previous.x) * f,
          y = previous.y + (frame.y - previous.y) * f,
          z = previous.z + (frame.z - previous.z) * f;
        if (
          Math.abs(
            (x - hoop.x) * Math.cos(angle) + (y - hoop.y) * Math.sin(angle),
          ) <=
            hoop.size / 2 &&
          z >= hoop.zMin &&
          z <= hoop.zMax
        ) {
          visited.add(hoop.id);
          visits.push({
            id: hoop.id,
            kind: 'hoop',
            t: frame.t,
            points: hoop.points,
          });
        }
      }
    }
    previous = frame;
  }
  for (const frame of physical.mechanisms)
    for (const particle of frame.particles) {
      const [x, y, z] = particle.position;
      if (particle.kind === 'ball' && !delivered.has(particle.id))
        for (const platform of config.platforms) {
          if (platform.padRole || platform.reload) continue;
          if (
            Math.hypot(x * 100 - platform.x, z * 100 - platform.y) <=
              platform.r &&
            Math.abs(y - ((platform.height ?? 20) / 100 + particle.radius)) < 0.015
          ) {
            delivered.add(particle.id);
            const count = (platformCounts.get(platform.id) ?? 0) + 1;
            platformCounts.set(platform.id, count);
            hits.push({
              t: frame.t,
              kind: 'drop',
              id: platform.id,
              n: 1,
              at: { x: x * 100, y: z * 100, z: y * 100 },
              text: `บอลตกบน ${platform.id}`,
              ok: true,
              points: count <= config.ballCap ? config.points.ball : -1,
            });
            break;
          }
        }
      if (particle.kind === 'dart' && !delivered.has(particle.id))
        for (const board of config.boards) {
          const prior = previousParticles.get(particle.id);
          if (!prior) continue;
          const plane = board.y / 100;
          const surface = particle.radius + 0.006;
          const crossed = (prior[2] - plane) * (z - plane) <= 0;
          if (!crossed && Math.abs(z - plane) > surface) continue;
          const fraction = crossed
            ? Math.max(0, Math.min(1, (plane - prior[2]) / (z - prior[2])))
            : 1;
          const hx = prior[0] + (x - prior[0]) * fraction,
            hy = prior[1] + (y - prior[1]) * fraction;
          const radius = Math.hypot(hx * 100 - board.x, hy * 100 - board.cz);
          if (radius > board.r) continue;
          delivered.add(particle.id);
          const points =
            config.boardRings[
              Math.min(
                config.boardRings.length - 1,
                Math.floor(radius / (board.r / config.boardRings.length)),
              )
            ] ?? 0;
          hits.push({
            t: frame.t,
            kind: 'shot',
            id: board.id,
            at: { x: hx * 100, y: board.y, z: hy * 100 },
            text: `กระสุนสัมผัส ${board.id}`,
            ok: true,
            points,
          });
          break;
        }
      previousParticles.set(particle.id, particle.position);
    }
  const last = frames.at(-1)!;
  const pad = config.padAt === undefined ? config.start : config.padAt;
  const hasFlown = frames.some(
    (frame) => frame.z > frames[0].z + 10 && (frame.rpm ?? 0) > 0,
  );
  const extraPad = config.platforms.find(p => p.padRole === 'takeoff' && insideFootprint(p, last.x, last.y));
  const landed =
    hasFlown &&
    (!!extraPad || (!!pad && Math.max(Math.abs(last.x - pad.x), Math.abs(last.y - pad.y)) <= config.pad.half)) &&
    last.z < (extraPad?.height ?? 20) + 25 &&
    Math.abs(last.pitch ?? 0) < 15 &&
    Math.abs(last.roll ?? 0) < 15 &&
    (last.rpm ?? 0) === 0;
  const score =
    hits.reduce((n, e) => n + (e.points ?? 0), 0) +
    visits.reduce((n, v) => n + v.points, 0) +
    (landed ? config.points.padNoHoop : 0);
  const events = [
    ...reference.events
      .filter(
        (e) => !['drop', 'shot', 'shot_b', 'pop', 'land'].includes(e.kind),
      )
      .map((e) => ({ ...e, points: undefined })),
    ...hits,
    ...(landed
      ? [
          {
            t: last.t,
            kind: 'land' as const,
            text: 'ลงจอดบนฐานด้วยลำที่แต่ง',
            ok: true,
            points: config.points.padNoHoop,
          },
        ]
      : []),
  ].sort((a, b) => a.t - b.t);
  return {
    ...reference,
    physical,
    frames,
    events,
    visits,
    score,
    breakdown: [{ label: 'คะแนนจากตำแหน่งและการสัมผัสจริงในฟิสิกส์', points: score }],
    landedOnPad: landed,
    throughHoop: visits.some((v) => v.kind === 'hoop'),
    stopTime: landed ? last.t : null,
    duration: last.t,
    finalPosition: { x: last.x, y: last.y, z: last.z, yaw: last.yaw },
    ok: !events.some((e) => e.kind === 'error'),
  };
}
