import type { RescueMap } from './content';
import { sampleHeightfield } from './river-terrain';

type Region = NonNullable<RescueMap['region']>;

export function buildRegion(map: RescueMap, layout: Region) {
  const water = Boolean(layout.shore);
  const waterLevel = layout.shore?.level ?? 0;
  const center = (x: number) => (layout.shore?.z ?? 0) + 3 * Math.sin(x / 32);
  const bankDistance = (x: number, z: number) => water ? z - center(x) : 40;
  function landscapeHeight(x: number, z: number) {
    if (layout.style === 'industrial') return 0;
    const hills = layout.hills.reduce((sum, hill) => sum +
      hill.height * Math.exp(-2 * ((x - hill.x) ** 2 + (z - hill.z) ** 2) / hill.radius ** 2), 0);
    if (!water) return hills + .46 * Math.sin(x / 14) * Math.cos(z / 11);
    const gap = bankDistance(x, z);
    return waterLevel + Math.max(-6, Math.min(2, gap * .23)) + (gap > 0 ? hills : 0);
  }
  const base = landscapeHeight(map.spawn.x,map.spawn.z);
  const heightfield = sampleHeightfield(map.bounds, (x,z) => {
    const t = Math.min(1,Math.max(0,(Math.hypot(x-map.spawn.x,z-map.spawn.z)-5.5)/5));
    return base + (landscapeHeight(x,z)-base) * t*t*(3-2*t);
  });
  const { heightAt } = heightfield;
  const surfaceAt = (x: number, z: number) => water ? Math.max(waterLevel, heightAt(x, z)) : heightAt(x, z);
  return {
    water, waterLevel, heightfield, heightAt, surfaceAt, bankDistance,
    wet: (x: number, z: number) => water && heightAt(x, z) < waterLevel,
    riverZ: center, width: () => 0, solids: layout.structures, docks: [], boats: [],
  };
}
