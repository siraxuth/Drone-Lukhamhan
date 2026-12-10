import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accessoryScale, accessorySize, mountedAt, rcsaPlacements } from '../src/drone/accessories';
import { createModule } from '../src/drone/blueprint';

const near = (a: number, b: number, d = 0.002) => assert.ok(Math.abs(a - b) < d, `${a} ≈ ${b}`);

test('stock add-ons keep their CAD size, old saved boxes are not stretched', () => {
  const cargo = createModule('cargo');
  assert.deepEqual(accessoryScale(cargo), [1, 1, 1]);
  assert.deepEqual(accessoryScale({ ...cargo, size: [0.035, 0.07, 0.04] }), [1, 1, 1]);
  accessoryScale({ ...cargo, size: cargo.size.map((n) => n * 2) as typeof cargo.size }).forEach((n) => near(n, 2));
  const lamps = { ...createModule('led'), ledCount: 3, size: [0.022, 0.006, 0.006] as [number, number, number] };
  assert.deepEqual(accessoryScale(lamps), [1, 1, 1]);
  near(accessorySize('led', 20)[0], 0.139);
});

test('presets hang above the leg tips', () => {
  for (const [key, spot] of Object.entries(rcsaPlacements)) {
    const kind = key.replace(/Left|Right|Front|Back/, '') as Parameters<typeof mountedAt>[0];
    const centre = mountedAt(kind, spot.origin, spot.rotation);
    assert.ok(centre[1] - accessorySize(kind)[1] / 2 > -0.059, key);
  }
});
