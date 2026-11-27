import { blocked, makeLandscape } from '../../src/flight/rescue-landscape';
import { loadRescueContent } from '../../src/rescue/load-content';
import { surveyCells } from '../../src/rescue/objectives';
import { flyMission } from './flight-bot';

const scenarios = loadRescueContent();
const maps = new Map(scenarios.map(({map}) => [map.id,map]));
let failures = 0;
function fail(message: string) {
  failures++;
  console.error(message);
}
for (const map of maps.values()) {
  const terrain = makeLandscape(map);
  if (terrain.wet(map.spawn.x,map.spawn.z) || blocked(terrain,map.spawn.x,map.spawn.z,terrain.surfaceAt(map.spawn.x,map.spawn.z))) {
    fail(`${map.id}: launch point is not clear and dry`);
  }
  for (const [id, point] of Object.entries(map.poi)) {
    const floor = terrain.surfaceAt(point.x,point.z);
    if (point.y === undefined || Math.abs(floor - point.y) > .04) fail(`${map.id}: POI ${id} is off its declared surface`);
    if (point.surface && terrain.wet(point.x,point.z) !== (point.surface === 'water')) fail(`${map.id}: POI ${id} has the wrong surface`);
  }
}

for (const scenario of scenarios) {
  const terrain = makeLandscape(scenario.map);
  for (const objective of scenario.objectives) {
    const points = objective.kind === 'survey_grid' ? surveyCells(objective) : [objective.position];
    for (const {x,z} of points) {
      const {minX,maxX,minZ,maxZ} = scenario.map.bounds;
      if (x < minX || x > maxX || z < minZ || z > maxZ) fail(`${scenario.mission.id}: objective outside the map`);
      const floor = terrain.surfaceAt(x,z);
      if (!Array.from({length:7},(_,i) => objective.altitude[0] + (objective.altitude[1] - objective.altitude[0])*i/6)
        .some(agl => !blocked(terrain,x,z,floor+agl))) fail(`${scenario.mission.id}: unreachable objective center ${objective.label}`);
      if (objective.kind === 'collect_sample' && !terrain.wet(x,z)) fail(`${scenario.mission.id}: sample point is on land`);
    }
  }
  const result = flyMission(scenario);
  if (result.ok) console.log(`✓ ${scenario.mission.id.padEnd(30)} ${String(result.seconds).padStart(3)}s  ${result.battery}% battery  ${result.score}/100`);
  else fail(`✗ ${scenario.mission.id}: ${result.error}`);
}
if (!failures) console.log(`Validated ${scenarios.length} flights across ${maps.size} maps`);
else process.exitCode = 1;
