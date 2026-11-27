import { z } from 'zod';

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const point = z.object({ x: z.number(), z: z.number() });
const bounds = z.object({
  minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number(),
  maxAltitude: z.number().positive(),
}).refine(b => b.minX < b.maxX && b.minZ < b.maxZ, 'Map bounds must have positive width and depth');

const structure = point.extend({
  kind: z.enum(['tree', 'house', 'tent', 'pier', 'tower', 'warehouse']),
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

const assetUrl = z.string().regex(/^\/rescue\/models\/[a-z0-9-]+\.glb$/);
const region = z.object({
  style: z.enum(['mountain', 'industrial', 'coast']),
  hills: z.array(point.extend({ height: z.number().nonnegative(), radius: z.number().positive() })),
  structures: z.array(structure),
  shore: z.object({ z: z.number(), level: z.number() }).optional(),
});
const noFlyZone = z.object({
  id, minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number(),
  ceiling: z.number().positive(),
}).refine(box => box.minX < box.maxX && box.minZ < box.maxZ, 'Invalid no-fly zone');

export const rescueMapSchema = z.object({
  id,
  name: z.string().min(1),
  flightHint: z.string().min(1),
  spawn: point,
  bounds,
  poi: z.record(id, point.extend({ surface: z.enum(['ground', 'water']).optional(), marker: z.enum(['existing','hiker','vessel','buoy']).optional(), y: z.number().optional() })),
  asset: assetUrl.optional(),
  landmark: point.optional(),
  visibility: z.number().positive().default(140),
  wind: point.default({ x: 0, z: 0 }),
  noFlyZones: z.array(noFlyZone).default([]),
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
  region: region.optional(),
}).refine(map => [map.legacyLayout, map.riverside, map.region].filter(Boolean).length === 1, 'Map must define exactly one layout');

const poiTarget = z.string().regex(/^poi:[a-z0-9]+(?:-[a-z0-9]+)*$/);
const objective = z.object({
  label: z.string().min(1),
  target: poiTarget,
  radius: z.number().positive(),
  altitude: z.tuple([z.number().nonnegative(), z.number().nonnegative()])
    .refine(([min, max]) => min <= max, 'Minimum altitude must not exceed maximum altitude'),
});

const cameraObjective = objective.extend({
  key: z.literal(4), subject: poiTarget, subjectHeight: z.number().nonnegative(),
  aimDeg: z.number().min(10).max(70),
  range: z.tuple([z.number().positive(), z.number().positive()]).refine(([min, max]) => min < max),
  tolerance: z.number().positive().max(30),
});
const failure = z.enum(['signal_lost', 'timeout', 'battery_empty', 'low_battery', 'enter_no_fly', 'crash']);
const gameplayType = z.enum(['deliver','search','inspect','survey','sample','relay','monitor','evacuate-route','multi-stage','observe','route']);

const objectiveSchema = z.discriminatedUnion('kind', [
  objective.extend({ kind: z.literal('pick_up'), key: z.literal(2), massKg: z.number().positive().max(4).optional() }),
  objective.extend({ kind: z.literal('drop_off'), key: z.literal(3) }),
  objective.extend({ kind: z.literal('observe'), key: z.union([z.literal(4), z.literal(6), z.literal(7), z.literal(10)]) }),
  objective.extend({ kind: z.literal('pass_waypoint'), key: z.literal(5) }),
  objective.extend({ kind: z.literal('collect_sample'), key: z.literal(8), hold: z.number().positive().max(15).optional() }),
  cameraObjective.extend({ kind: z.literal('find_target') }),
  cameraObjective.extend({ kind: z.literal('inspect_photo') }),
  objective.extend({ kind: z.literal('survey_grid'), key: z.never().optional(),
    columns: z.number().int().min(2).max(8), rows: z.number().int().min(2).max(8),
    spacing: z.number().positive(), coverage: z.number().min(.5).max(1),
  }),
  objective.extend({ kind: z.literal('relay_hold'), key: z.never().optional(), receiver: poiTarget,
    duration: z.number().positive(), minSignal: z.number().min(1).max(99),
  }),
  objective.extend({ kind: z.literal('monitor_read'), key: z.literal(6),
    interval: z.number().nonnegative(), value: z.number(), unit: z.enum(['m','%','°C']),
  }),
  objective.extend({ kind: z.literal('mark_hazard'), key: z.literal(7),
    hazard: z.enum(['flooded','dead_end','clear']),
  }),
  objective.extend({ kind: z.literal('send_report'), key: z.literal(10) }),
  objective.extend({ kind: z.literal('return_and_land'), target: z.literal('home'), key: z.never().optional(),
    maxSpeed: z.number().positive().optional(),
  }),
]);

export const rescueMissionSchema = z.object({
  id,
  mapId: id,
  order: z.number().int().positive(),
  type: gameplayType,
  title: z.string().min(1),
  briefing: z.string().min(1),
  conditions: z.enum(['clear','mist','morning','industrial-alert']).default('clear'),
  objectives: z.array(objectiveSchema).min(2),
  constraints: z.object({
    timeLimit: z.number().positive(), minBatteryPct: z.number().min(0).max(90),
  }).optional(),
  scoring: z.object({ accuracy: z.number().positive(), time: z.number().nonnegative(), battery: z.number().nonnegative() }).optional(),
  failConditions: z.array(failure).optional(),
});

export type AssetCollider = { x: number; y: number; z: number; radius: number; height: number };
export type RescueMap = z.infer<typeof rescueMapSchema> & { assetColliders?: AssetCollider[] };
export type MissionFailure = z.infer<typeof failure>;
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
  search: 'find_target',
  inspect: 'inspect_photo',
  survey: 'survey_grid',
  relay: 'relay_hold',
  monitor: 'monitor_read',
  'evacuate-route': 'send_report',
  'multi-stage': 'relay_hold',
} as const;

export function resolveScenario(map: RescueMap, mission: RescueMission): RescueScenario {
  if (map.id !== mission.mapId) throw new Error(`${mission.id}: expected map ${mission.mapId}, got ${map.id}`);
  const { objectives, id, type } = mission;
  if (!objectives.some(step => step.kind === requiredObjective[type])) {
    throw new Error(`${id}: mission type ${type} requires a ${requiredObjective[type]} objective`);
  }
  if (type === 'multi-stage') {
    const find = objectives.findIndex(step => step.kind === 'find_target');
    const delivery = objectives.findIndex(step => step.kind === 'drop_off');
    const relay = objectives.findIndex(step => step.kind === 'relay_hold');
    if (find < 0 || find >= delivery || delivery >= relay) throw new Error(`${id}: multi-stage requires search, delivery and relay in order`);
  }
  if (type === 'evacuate-route' && !objectives.some(step => step.kind === 'mark_hazard')) {
    throw new Error(`${id}: an evacuation report requires route observations`);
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
    const referenced = 'subject' in step ? step.subject : 'receiver' in step ? step.receiver : null;
    if (referenced && !Object.hasOwn(map.poi, referenced.slice(4))) {
      throw new Error(`${id}: unknown objective reference ${referenced}`);
    }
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
