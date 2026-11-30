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

type Obstacle = {
  name: string; x: number; z: number; bottom: number; top: number;
  tapered?: boolean;
  shape: {radius:number} | {halfWidth:number;halfLength:number};
};
const obstaclesByTerrain = new WeakMap<Terrain, Obstacle[]>();
const solidNames = {tree:'ต้นไม้',house:'บ้าน',tent:'เต็นท์',pier:'เสา',tower:'หอคอย',warehouse:'อาคาร'};

function obstacles(terrain:Terrain) {
  const cached=obstaclesByTerrain.get(terrain);
  if(cached) return cached;
  const result: Obstacle[] = [];
  for (const s of terrain.solids) {
    const name = solidNames[s.kind];
    const bottom = terrain.heightAt(s.x, s.z);
    const top = solidTop(terrain, s);
    if (s.kind === 'tree') {
      result.push({ name, x: s.x, z: s.z, bottom, top: bottom + s.height * .64, shape: { radius: s.radius * .115 } });
      result.push({ name, x: s.x, z: s.z, bottom: bottom + s.height * .34, top, tapered: true, shape: { radius: s.radius } });
    } else {
      const shape = s.kind === 'house' || s.kind === 'tent'
        ? { halfWidth: s.radius * .79, halfLength: s.radius * .79 }
        : s.kind === 'warehouse'
          ? { halfWidth: s.radius * .765, halfLength: s.radius * .72 }
          : { radius: s.kind === 'tower' ? .31 : s.radius };
      result.push({ name, x: s.x, z: s.z, bottom, top, shape });
    }
  }
  const bridge = terrain.bridge;
  if (bridge) {
    result.push({ name: 'พื้นสะพาน', x: bridge.x, z: bridge.z, bottom: bridge.deckY - .29, top: bridge.deckY + .32,
      shape: { halfWidth: bridge.width / 2, halfLength: bridge.length / 2 } });
    for (const side of [-1, 1]) result.push({
      name: 'ราวสะพาน', x: bridge.x + side * (bridge.width / 2 - .13), z: bridge.z,
      bottom: bridge.deckY + .32, top: bridge.deckY + .88,
      shape: { halfWidth: .075, halfLength: bridge.length / 2 },
    });
  }
  for (const dock of terrain.docks) result.push({ name: 'ท่าเรือ', x: dock.x, z: dock.z, top: terrain.waterLevel + .88, bottom: terrain.waterLevel - .14,
    shape: { halfWidth: dock.width / 2, halfLength: dock.length / 2 } });
  for (const asset of terrain.assetColliders ?? []) result.push({
    name: 'โครงสร้างภาคสนาม', x: asset.x, z: asset.z, bottom: asset.y, top: asset.y + asset.height,
    shape: { radius: asset.radius },
  });
  obstaclesByTerrain.set(terrain,result);
  return result;
}

function footprintRadius(obstacle: Obstacle, height: number) {
  if (!('radius' in obstacle.shape)) return 0;
  if (!obstacle.tapered) return obstacle.shape.radius;
  const relative = Math.max(-1, Math.min(1, (height - obstacle.bottom) / (obstacle.top - obstacle.bottom) * 2 - 1));
  return obstacle.shape.radius * Math.sqrt(1 - relative ** 2);
}

export function obstacleAt(terrain: Terrain, x: number, z: number, h: number, margin = 0) {
  return obstacles(terrain).find(obstacle => {
    const { x: cx, z: cz, bottom, top, shape } = obstacle;
    if (h >= top || h <= bottom) return false;
    if ('radius' in shape) return (x - cx) ** 2 + (z - cz) ** 2 < (footprintRadius(obstacle, h) + margin) ** 2;
    return Math.abs(x - cx) < shape.halfWidth + margin && Math.abs(z - cz) < shape.halfLength + margin;
  });
}

export function obstacleCeiling(terrain: Terrain, x: number, z: number, clearance: number) {
  return obstacles(terrain).reduce((highest, { x: cx, z: cz, top, shape }) => {
    const inside = 'radius' in shape
      ? Math.hypot(x - cx, z - cz) < shape.radius + clearance
      : Math.abs(x - cx) < shape.halfWidth + clearance && Math.abs(z - cz) < shape.halfLength + clearance;
    return inside ? Math.max(highest, top) : highest;
  }, -Infinity);
}

export function blocked(terrain: Terrain, x: number, z: number, h: number) {
  return !!obstacleAt(terrain, x, z, h);
}
export function proximity(terrain:Terrain,x:number,z:number,h:number,yaw:number,vx:number,vz:number) {
  let closest=Infinity;
  let warning:{danger:boolean;text:string}|undefined;
  for(const obstacle of obstacles(terrain)){
    const {shape}=obstacle;
    let dx=obstacle.x-x, dz=obstacle.z-z;
    if('radius' in shape){
      const scale=Math.max(0,1-footprintRadius(obstacle,h)/Math.max(.001,Math.hypot(dx,dz)));
      dx*=scale;dz*=scale;
    } else {
      dx=Math.sign(dx)*Math.max(0,Math.abs(dx)-shape.halfWidth);
      dz=Math.sign(dz)*Math.max(0,Math.abs(dz)-shape.halfLength);
    }
    const dy=Math.max(0,h-obstacle.top,obstacle.bottom-h);
    const distance=Math.hypot(dx,dz,dy);
    const closingSpeed=Math.max(0,(dx*vx+dz*vz)*5/Math.max(.001,distance));
    const clearance=distance-closingSpeed*.4;
    if(clearance>3.5 || clearance>=closest) continue;
    closest=clearance;
    const bearing=Math.atan2(dx,-dz)*180/Math.PI-yaw;
    const side=((Math.round(bearing/90)%4)+4)%4;
    const direction=dy>Math.hypot(dx,dz)?(h>obstacle.top?'ด้านล่าง':'ด้านบน'):['ด้านหน้า','ด้านขวา','ด้านหลัง','ด้านซ้าย'][side];
    warning={danger:clearance<1.2,text:obstacle.name+direction};
  }
  return warning;
}
