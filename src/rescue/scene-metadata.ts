import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RescueMap } from './content';

type Node = { name?: string; translation?: [number, number, number]; extras?: { radius?: number; height?: number } };
type SceneDocument = { nodes: Node[]; scenes: { nodes: number[] }[]; scene?: number };

export function readSceneMetadata(map: RescueMap) {
  if (!map.asset) return map;
  const path = resolve('public', map.asset.slice(1));
  const raw = readFileSync(path);
  if (raw.toString('ascii', 0, 4) !== 'glTF' || raw.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error(`${map.id}: invalid GLB metadata`);
  }
  const document: SceneDocument = JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)));
  const nodes = document.scenes[document.scene ?? 0].nodes.map(index => document.nodes[index]);
  const points = new Map(nodes.filter(node => node.name?.startsWith('POI_')).map(node => [node.name!.slice(4), node]));
  const poi = Object.fromEntries(Object.entries(map.poi).map(([id, point]) => {
    const node = points.get(id);
    if (!node) throw new Error(`${map.id}: ${id} is missing its GLB POI empty`);
    const [x, y, z] = node.translation ?? [0, 0, 0];
    if (Math.hypot(x - point.x, z - point.z) > .03) throw new Error(`${map.id}: GLB and JSON disagree at ${id}`);
    return [id, { ...point, x, z, y }];
  }));
  const assetColliders = nodes.filter(node => node.name?.startsWith('COL_')).map(node => {
    const [x, y, z] = node.translation ?? [0, 0, 0];
    const { radius, height } = node.extras ?? {};
    if (!radius || !height || radius <= 0 || height <= 0) throw new Error(`${map.id}: invalid collider ${node.name}`);
    return { x, y, z, radius, height };
  });
  return { ...map, poi, assetColliders };
}
