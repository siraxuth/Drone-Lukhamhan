import { loadRescueContent } from '../../src/rescue/load-content';
import { makeLandscape } from '../../src/flight/rescue-landscape';

const maps = new Map(loadRescueContent(undefined, false).map(({ map }) => [map.id, map]));
const layouts = [...maps.values()].map(map => {
  const terrain = makeLandscape(map);
  const poi = Object.fromEntries(Object.entries(map.poi).map(([id, point]) => [id, {
    ...point, y: terrain.surfaceAt(point.x, point.z),
  }]));
  const anchor = map.landmark;
  if (!anchor) throw new Error(`${map.id}: missing Blender landmark position`);
  return { id: map.id, poi, landmark: { ...anchor, y: terrain.surfaceAt(anchor.x, anchor.z) } };
});
console.log(JSON.stringify(layouts));
