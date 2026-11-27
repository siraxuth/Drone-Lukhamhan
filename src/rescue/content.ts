import { z } from 'zod';

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const point = z.object({ x: z.number(), z: z.number() });
const bounds = z.object({
  minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number(),
  maxAltitude: z.number().positive(),
}).refine(b => b.minX < b.maxX && b.minZ < b.maxZ, 'Map bounds must have positive width and depth');

const structure = point.extend({
  kind: z.enum(['tree', 'house', 'tent', 'pier']),
  radius: z.number().positive(),
  height: z.number().positive(),
});

const bridge = point.extend({
  deckY: z.number(), width: z.number().positive(), length: z.number().positive(),
});
const riverside = z.object({
  channel: z.object({
    z: z.number(), level: z.number(), width: z.number().positive(),
    meander: z.number(), wavelength: z.number().positive(), drift: z.number(),
  }),
  groves: z.array(point.extend({ radius: z.number().positive(), count: z.number().int().positive().max(60) })),
  structures: z.array(structure),
  bridge,
  docks: z.array(point.extend({ width: z.number().positive(), length: z.number().positive() })),
  boats: z.array(point.extend({ yaw: z.number() })),
});

export const rescueMapSchema = z.object({
  id,
  name: z.string().min(1),
  flightHint: z.string().min(1),
  spawn: point,
  bounds,
  poi: z.record(id, point),
  legacyLayout: z.object({
    kind: z.enum(['river', 'bridge', 'forest', 'village', 'camp']),
    seed: z.number().int().nonnegative(),
    route: z.array(id),
    river: z.object({
      anchor: id,
      slope: z.number(),
      meander: z.number(),
      offset: z.number().optional(),
      bend: z.object({ x: z.number(), width: z.number().positive(), offset: z.number() }).optional(),
    }).optional(),
    boat: id.optional(),
    bridge: bridge.optional(),
    structures: z.array(structure).optional(),
  }).optional(),
  riverside: riverside.optional(),
}).refine(map => Boolean(map.legacyLayout) !== Boolean(map.riverside), 'Map must define exactly one layout');

const poiTarget = z.string().regex(/^poi:[a-z0-9]+(?:-[a-z0-9]+)*$/);
const objective = z.object({
  label: z.string().min(1),
  target: poiTarget,
  radius: z.number().positive(),
  altitude: z.tuple([z.number().nonnegative(), z.number().nonnegative()])
    .refine(([min, max]) => min <= max, 'Minimum altitude must not exceed maximum altitude'),
});

const objectiveSchema = z.discriminatedUnion('kind', [
  objective.extend({ kind: z.literal('pick_up'), key: z.literal(2) }),
  objective.extend({ kind: z.literal('drop_off'), key: z.literal(3) }),
  objective.extend({ kind: z.literal('observe'), key: z.union([z.literal(4), z.literal(6), z.literal(7), z.literal(10)]) }),
  objective.extend({ kind: z.literal('pass_waypoint'), key: z.literal(5) }),
  objective.extend({ kind: z.literal('collect_sample'), key: z.literal(8) }),
  objective.extend({ kind: z.literal('return_and_land'), target: z.literal('home'), key: z.never().optional() }),
]);

export const rescueMissionSchema = z.object({
  id,
  mapId: id,
  order: z.number().int().positive(),
  type: z.enum(['deliver', 'observe', 'route', 'sample']),
  title: z.string().min(1),
  briefing: z.string().min(1),
  objectives: z.array(objectiveSchema).min(2),
  failConditions: z.array(z.literal('signal_lost')).optional(),
});

export type RescueMap = z.infer<typeof rescueMapSchema>;
export type RescueMission = z.infer<typeof rescueMissionSchema>;
type Objective = z.infer<typeof objectiveSchema>;
export type ResolvedObjective = Objective & { position: z.infer<typeof point> };

export type RescueScenario = {
  map: RescueMap;
  mission: RescueMission;
  objectives: ResolvedObjective[];
};

const requiredObjective = {
  deliver: 'drop_off',
  observe: 'observe',
  route: 'pass_waypoint',
  sample: 'collect_sample',
} as const;

export function resolveScenario(map: RescueMap, mission: RescueMission): RescueScenario {
  if (map.id !== mission.mapId) throw new Error(`${mission.id}: expected map ${mission.mapId}, got ${map.id}`);
  const { objectives, id, type } = mission;
  if (!objectives.some(step => step.kind === requiredObjective[type])) {
    throw new Error(`${id}: mission type ${type} requires a ${requiredObjective[type]} objective`);
  }
  let carrying = false;
  const resolved = objectives.map((step, index): ResolvedObjective => {
    if ((step.kind === 'return_and_land') !== (index === objectives.length - 1)) {
      throw new Error(`${id}: return_and_land is required as the final objective only`);
    }
    if (step.kind === 'pick_up' || step.kind === 'collect_sample') {
      if (carrying) throw new Error(`${id}: objective ${index + 1} starts with cargo already aboard`);
      carrying = true;
    } else if (step.kind === 'drop_off') {
      if (!carrying) throw new Error(`${id}: objective ${index + 1} has no cargo to drop off`);
      carrying = false;
    }
    const poiId = step.target.slice(4);
    if (step.target !== 'home' && !Object.hasOwn(map.poi, poiId)) {
      throw new Error(`${id}: unknown target ${step.target} on ${map.id}`);
    }
    const position = step.target === 'home' ? map.spawn : map.poi[poiId];
    if (step.altitude[1] > map.bounds.maxAltitude) {
      throw new Error(`${id}: objective ${index + 1} exceeds the map altitude limit`);
    }
    return { ...step, position };
  });
  if (carrying) throw new Error(`${id}: landing scheduled with cargo aboard`);
  return { map, mission, objectives: resolved };
}

export function validateMap(map: RescueMap) {
  const { bounds, spawn, poi, legacyLayout } = map;
  for (const [name, { x, z }] of [['home', spawn] as const, ...Object.entries(poi)]) {
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) {
      throw new Error(`${map.id}: ${name} is outside the flight bounds`);
    }
  }
  if (!legacyLayout) return;
  for (const target of [...legacyLayout.route, legacyLayout.river?.anchor, legacyLayout.boat]) {
    if (target && !Object.hasOwn(poi, target)) throw new Error(`${map.id}: unknown layout POI ${target}`);
  }
}
