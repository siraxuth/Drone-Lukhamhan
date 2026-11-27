import type { RescueMap } from './content';

export type Heightfield = {
  startX: number;
  startZ: number;
  step: number;
  columns: number;
  rows: number;
  samples: Float32Array;
  heightAt: (x: number, z: number) => number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(min: number, max: number, value: number) {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

export function sampleHeightfield(bounds: RescueMap['bounds'], height: (x: number, z: number) => number): Heightfield {
  const step = 2;
  const margin = 26;
  const startX = bounds.minX - margin;
  const startZ = bounds.minZ - margin;
  const columns = Math.ceil((bounds.maxX + margin - startX) / step) + 1;
  const rows = Math.ceil((bounds.maxZ + margin - startZ) / step) + 1;
  const samples = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      samples[row * columns + col] = height(startX + col * step, startZ + row * step);
    }
  }
  function heightAt(x: number, z: number) {
    const gx = clamp((x - startX) / step, 0, columns - 1);
    const gz = clamp((z - startZ) / step, 0, rows - 1);
    const col = Math.min(columns - 2, Math.floor(gx));
    const row = Math.min(rows - 2, Math.floor(gz));
    const u = gx - col;
    const v = gz - row;
    const offset = row * columns + col;
    const a = samples[offset];
    const b = samples[offset + 1];
    const c = samples[offset + columns];
    const d = samples[offset + columns + 1];
    // Match the diagonal used by the rendered mesh.
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  return { startX, startZ, columns, rows, step, samples, heightAt };
}

export function buildRiverside(map: RescueMap, layout: NonNullable<RescueMap['riverside']>) {
  const { channel, structures, groves, bridge, docks, boats } = layout;
  const riverZ = (x: number) => channel.z + channel.drift * x + channel.meander * Math.sin(x / channel.wavelength);
  const width = (x: number) => channel.width + 1.3 * Math.cos(x / 34);
  const bankDistance = (x: number, z: number) => Math.abs(z - riverZ(x)) - width(x);
  const waterLevel = channel.level;
  const heightfield = sampleHeightfield(map.bounds, (x, z) => {
    const gap = bankDistance(x, z);
    const bank = 0.8 * Math.tanh(gap / 3.2);
    const depth = 3.5 * smooth(0, 11, -gap);
    const inland = smooth(3, 25, gap);
    const hills = 0.78 + 0.67 * Math.sin(x * .047 + Math.cos(z * .062))
      + 0.61 * Math.cos(z * .071 - x * .021) + .22 * Math.sin(x * .156 + z * .087);
    const highGround = 3.65 * smooth(50, 129, gap) * (0.6 + .4 * Math.cos(x * .036));
    const clearing = Math.hypot(x - map.spawn.x, z - map.spawn.z);
    const natural = waterLevel + bank - depth + inland * (hills + highGround);
    const endDistance = Math.abs(Math.abs(z - bridge.z) - bridge.length / 2);
    const road = (1 - smooth(1, 14, endDistance)) *
      (1 - smooth(bridge.width / 2, bridge.width / 2 + 5, Math.abs(x - bridge.x))) *
      smooth(2, 5, gap);
    const graded = mix(natural, Math.max(natural, bridge.deckY - .28), road);
    return mix(0, graded, smooth(6, 15, clearing));
  });
  const { heightAt } = heightfield;
  const wet = (x: number, z: number) => heightAt(x, z) < waterLevel;
  const surfaceAt = (x: number, z: number) => Math.max(waterLevel, heightAt(x, z));
  const solids = [...structures];
  const clearings = [map.spawn, ...Object.values(map.poi)];
  let seed = 7243;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (const grove of groves) {
    for (let i = 0; i < grove.count; i++) {
      const angle = random() * Math.PI * 2;
      const distance = grove.radius * Math.sqrt(random());
      const x = grove.x + Math.cos(angle) * distance;
      const z = grove.z + Math.sin(angle) * distance;
      const height = 4.4 + random() * 7.5;
      const radius = 0.9 + height * 0.2;
      if (bankDistance(x, z) < 1.3 ||
        clearings.some(p => Math.hypot(x - p.x, z - p.z) < radius + 4) ||
        (Math.abs(x - bridge.x) < bridge.width / 2 + radius + 3 && Math.abs(z - bridge.z) < bridge.length / 2 + 10) ||
        solids.some(other => Math.hypot(x - other.x, z - other.z) < (radius + other.radius) * 0.74)) continue;
      solids.push({ kind: 'tree', x, z, height, radius });
    }
  }
  return { water: true, waterLevel, riverZ, width, bankDistance, heightfield, heightAt, surfaceAt, wet, solids, bridge, docks, boats };
}
