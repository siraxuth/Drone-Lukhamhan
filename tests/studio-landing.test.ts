import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, setupDefaults } from '../src/studio/catalog';
import { simulateStudio } from '../src/studio/simulation';

const flight = [
  { name: 'takeOff', args: [] }, { name: 'wait', args: [3000] }, { name: 'moveForwardTime', args: [1000] },
  { name: 'autoLand', args: [] }, { name: 'wait', args: [5000] },
];
const duration = (config = defaultConfig) => simulateStudio(flight as never, config, setupDefaults);

test('auto land comes down to the approach height, holds, then lands', () => {
  const low = JSON.stringify(duration());
  const direct = JSON.stringify(duration({ ...defaultConfig, LAND_APPROACH_CM: 0 }));
  assert.notEqual(low, direct);
  const frames = (duration() as unknown as { frames: { z: number }[] }).frames;
  const landing = frames.slice(frames.findIndex(frame => frame.z > 100));
  // It stays at the low height for a while before touching down.
  assert.ok(landing.filter(frame => Math.abs(frame.z - defaultConfig.LAND_APPROACH_CM) < 2).length > 5);
  assert.ok(frames.at(-1)!.z < 1);
});
