import type { AssetCollider, RescueMap } from '@/rescue/content';
import { buildRegion } from '@/rescue/region-terrain';
import { buildRiverside, type Heightfield } from '@/rescue/river-terrain';

type Riverside = NonNullable<RescueMap['riverside']>;
type Legacy = NonNullable<RescueMap['legacyLayout']>;
type Solid = Riverside['structures'][number];

export type Terrain = {
  water: boolean;
  waterLevel: number;
  riverZ: (x: number) => number;
  width: (x: number) => number;
  bankDistance: (x: number, z: number) => number;
  heightfield?: Heightfield;
  style?: NonNullable<RescueMap['region']>['style'];
  heightAt: (x: number, z: number) => number;
  surfaceAt: (x: number, z: number) => number;
  wet: (x: number, z: number) => boolean;
  solids: Solid[];
  bridge?: Riverside['bridge'];
  docks: Riverside['docks'];
  boats: Riverside['boats'];
  assetColliders?: AssetCollider[];
};

const landscapes = new WeakMap<RescueMap, Terrain>();

export function makeLandscape(map: RescueMap): Terrain {
  const cached = landscapes.get(map);
  if (cached) return cached;
  const terrain: Terrain | undefined = map.riverside ? buildRiverside(map, map.riverside)
    : map.region ? buildRegion(map, map.region)
    : map.legacyLayout && buildLegacyLandscape(map, map.legacyLayout);
  if (!terrain) throw new Error(`No terrain layout for ${map.id}`);
  terrain.assetColliders = map.assetColliders;
  terrain.style = map.region?.style;
  landscapes.set(map, terrain);
  return terrain;
}

function buildLegacyLandscape(map: RescueMap, layout: Legacy): Terrain {
  const { kind, river, boat, bridge, route, structures } = layout;
  const water = !!river;
  const anchor = river && map.poi[river.anchor];
  const channel = (x: number) => river && anchor
    ? anchor.z + (river.offset ?? 0) + (x - anchor.x) * river.slope
      + river.meander * (Math.sin(x / 28) - Math.sin(anchor.x / 28))
    : 0;
  const bend = river?.bend;
  const launchBend = Math.max(0, channel(0) + 24);
  const riverZ = (x: number) => channel(x) - launchBend * Math.exp(-((x / 15) ** 2))
    + (bend ? bend.offset * Math.exp(-(((x - bend.x) / bend.width) ** 2)) : 0);
  const width = (x: number) => 10 + 2 * Math.cos(x / 34);
  const bankDistance = (x: number, z: number) => Math.abs(z - riverZ(x)) - width(x);
  const wet = (x: number, z: number) => water && bankDistance(x, z) < 0;

  const solids: Solid[] = [];
  const points = route.map(name => map.poi[name]);
  const clearings = [map.spawn, ...points];
  const { minX, maxX, minZ, maxZ } = map.bounds;
  let seed = layout.seed;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function add(solid: (typeof solids)[number]) {
    const { x, z, radius } = solid;
    if (x < minX + 1 || x > maxX - 1 || z < minZ + 1 || z > maxZ - 1 || wet(x, z) ||
      clearings.some(p => Math.hypot(x - p.x, z - p.z) < radius + 5) ||
      solids.some(s => Math.hypot(x - s.x, z - s.z) < s.radius + radius + 0.5)) return;
    solids.push(solid);
  }

  for (const solid of structures ?? []) {
    if (solid.kind !== 'pier') add(solid);
  }
  for (const [index, a] of points.entries()) {
    const b = points[index - 1] ?? map.spawn;
    if (kind === 'village' || kind === 'camp') {
      for (let j = 0; j < 10; j++) {
        add({
          x: b.x + (a.x - b.x) * j / 10 + (j % 2 ? 7 : -7), z: b.z + (a.z - b.z) * j / 10 + 3,
          height: kind === 'village' ? 5 + random() * 5 : 3, radius: kind === 'village' ? 4 : 3,
          kind: kind === 'village' ? 'house' : 'tent',
        });
      }
    }
    const count = kind === 'forest' ? 120 : 36;
    for (let j = 0; j < count; j++) {
      const t = random();
      add({
        x: b.x + (a.x - b.x) * t + (random() - 0.5) * 72,
        z: b.z + (a.z - b.z) * t + (random() - 0.5) * 64,
        height: 5 + random() * (kind === 'forest' ? 14 : 7), radius: 2 + random() * 2, kind: 'tree',
      });
    }
  }
  for (const solid of structures ?? []) {
    if (solid.kind === 'pier') solids.push(solid);
  }
  const flat = () => 0;
  const mooring = boat ? map.poi[boat] : undefined;
  const boats = mooring ? [{ x: mooring.x, z: riverZ(mooring.x), yaw: .4 }] : [];
  return { water, waterLevel: 0, riverZ, width, bankDistance, heightAt: flat, surfaceAt: flat, wet, solids, boats, bridge, docks: [] };
}

export function solidTop(terrain: Terrain, solid: Solid) {
  return solid.kind === 'pier' && terrain.heightfield && terrain.bridge
    ? terrain.bridge.deckY - .3
    : terrain.heightAt(solid.x, solid.z) + solid.height;
}

export function blocked(terrain: Terrain, x: number, z: number, h: number) {
  const bridge = terrain.bridge;
  if (bridge &&
    Math.abs(x - bridge.x) < bridge.width / 2 + 0.8 && Math.abs(z - bridge.z) < bridge.length / 2 + 1 &&
    h + 1.1 > bridge.deckY - 0.4 && h < bridge.deckY + 1.2) return true;
  if (terrain.docks.some(dock =>
    h < terrain.waterLevel + .88 &&
    Math.abs(x - dock.x) < dock.width / 2 + 1.1 && Math.abs(z - dock.z) < dock.length / 2 + 1.1
  )) return true;
  if (terrain.assetColliders?.some(c => h < c.y + c.height && Math.hypot(x-c.x,z-c.z) < c.radius + .85)) return true;
  return terrain.solids.some(s => Math.hypot(x - s.x, z - s.z) < s.radius + 1.1 && h < solidTop(terrain, s));
}
