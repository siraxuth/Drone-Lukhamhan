import type { ScenarioConfig, SceneObject } from '@/lib/scenarios';

export const rcsa2027 = {
  field: 10,
  mission: 8,
  grid: 0.5,
  laneSpacing: 1.4,
  teamX: 2.1,
  rows: { takeoff: 3.5, arch: 2.5, checkpoint: 1.5, circle: 0.1, reload: -1.7, target: -3.5 },
  padSize: 0.8,
  targetRadius: 0.4,
  targetNetHeight: 0.2,
  deckHeight: 20,
  hoopSize: 1,
  archTop: 100,
  circleBottom: 90,
  circleTop: 190,
  tube: 0.03,
} as const;

export const rcsa2027Mat = {
  url: '/field/duel-2027.webp',
  width: rcsa2027.field,
  length: rcsa2027.field,
  inset: 0,
};

export function rcsa2027Course(config: ScenarioConfig): ScenarioConfig {
  const { rows, teamX, laneSpacing, padSize, targetRadius, deckHeight, hoopSize } = rcsa2027;
  const objects = config.objects.map((object): SceneObject => {
    const sign = object.team === 'red' ? -1 : 1;
    const lane = object.lane ?? 2;
    const x = sign * (teamX + (2 - lane) * laneSpacing);
    if (object.type === 'pad') {
      return { ...object, x, y: rows[object.role], size: padSize, height: deckHeight };
    }
    if (object.type === 'hoop') {
      if (object.shape === 'arch') return { ...object, x, y: rows.arch, size: hoopSize, zMin: 0, zMax: rcsa2027.archTop };
      return { ...object, x, y: rows.circle, size: hoopSize, zMin: rcsa2027.circleBottom, zMax: rcsa2027.circleTop };
    }
    if (object.type === 'platform') {
      const bonus = object.team === 'green';
      return { ...object, x: bonus ? 0 : x, y: bonus ? rows.takeoff : rows.target, r: targetRadius, height: deckHeight };
    }
    return object;
  });
  const home = objects.find(object => object.type === 'pad' && object.role === 'takeoff' && object.team === config.duel?.side);
  return { ...config, objects, start: home ? { x: home.x, y: home.y, yaw: config.start?.yaw ?? 180 } : config.start };
}
