import type { RescueMap } from '@/rescue/content';

export function makeLandscape(map: RescueMap) {
  const { kind, river, boat, bridge, route, structures } = map.legacyLayout;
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
  const wet = (x: number, z: number) => water && Math.abs(z - riverZ(x)) < width(x);

  const solids: NonNullable<RescueMap['legacyLayout']['structures']> = [];
  const points = route.map(name => map.poi[name]);
  const clearings = [map.spawn, ...points];
  const { minX, maxX, minZ, maxZ } = map.bounds;
  let seed = map.legacyLayout.seed;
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
  return { water, riverZ, width, wet, solids, boat: boat ? map.poi[boat] : undefined, bridge };
}

export type Terrain = ReturnType<typeof makeLandscape>;

export function blocked(terrain: Terrain, x: number, z: number, h: number) {
  const bridge = terrain.bridge;
  if (bridge &&
    Math.abs(x - bridge.x) < bridge.width / 2 + 0.8 && Math.abs(z - bridge.z) < bridge.length / 2 + 1 &&
    h + 1.1 > bridge.deckY - 0.4 && h < bridge.deckY + 1.2) return true;
  return terrain.solids.some(s => h < s.height && Math.hypot(x - s.x, z - s.z) < s.radius + 1.1);
}
