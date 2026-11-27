import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readSceneMetadata } from './scene-metadata';
import { rescueMapSchema, rescueMissionSchema, resolveScenario, validateMap, type RescueMap } from './content';

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read rescue content at ${file}`, { cause: error });
  }
}

export function loadRescueContent(root = resolve('content/rescue'), includeModels = true) {
  const mapRoot = join(root, 'maps');
  const missionRoot = join(root, 'missions');
  const maps = new Map<string, RescueMap>();
  for (const folder of readdirSync(mapRoot, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const map = rescueMapSchema.parse(readJson(join(mapRoot, folder.name, 'map.json')));
    if (map.id !== folder.name) throw new Error(`Rescue map folder ${folder.name} must match ID ${map.id}`);
    validateMap(map);
    maps.set(map.id, includeModels ? readSceneMetadata(map) : map);
  }
  const order = new Set<number>();
  const scenarios = readdirSync(missionRoot).filter(file => file.endsWith('.json')).map(file => {
    const mission = rescueMissionSchema.parse(readJson(join(missionRoot, file)));
    if (file !== `${mission.id}.json`) throw new Error(`Rescue mission file ${file} must match ID ${mission.id}`);
    if (order.has(mission.order)) throw new Error(`Duplicate rescue mission order ${mission.order}`);
    order.add(mission.order);
    const map = maps.get(mission.mapId);
    if (!map) throw new Error(`${mission.id}: unknown map ${mission.mapId}`);
    return resolveScenario(map, mission);
  });
  if (!scenarios.length) throw new Error('No rescue missions found');
  return scenarios.sort((a, b) => a.mission.order - b.mission.order);
}
