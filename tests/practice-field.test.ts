import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amberMat, matRect, practiceCourses } from '../src/field/practice';
import { expandedMissions } from '../src/lib/mission-expansion';
import { buildScenarioConfig } from '../src/flight/config';
import { breeze, edgeDistance, simulate } from '../src/flight/engine';

test('all 32 amber grid solutions visit every target and land back on base', () => {
  const courses = expandedMissions.filter((m) => m.slug.startsWith('amber-'));
  assert.equal(courses.length, 32);
  assert.equal(new Set(practiceCourses.map((m) => m.slug)).size, 32);
  for (const mission of courses) {
    const result = simulate(
      mission.solution,
      { ...buildScenarioConfig(mission.config), fieldSize: amberMat },
      0,
    );
    assert.ok(result.ok && result.landedOnPad, mission.slug);
    assert.equal(result.visits.length, mission.config.objects.length, mission.slug);
  }
});
test('calibration excludes printed borders and preserves rectangular dimensions', () => {
  const rect = matRect(amberMat);
  assert.ok(Math.abs(rect.x + (rect.width * 143) / 1254 + 5) < 1e-6);
  assert.ok(Math.abs(rect.y + (rect.length * 1082) / 1254 - 5) < 1e-6);
  assert.deepEqual(matRect({ url: 'custom', width: 6, length: 4, inset: 0 }), {
    x: -3,
    y: -2,
    width: 6,
    length: 4,
  });
  assert.equal(edgeDistance(790, 500, { width: 6, length: 4 }), 10);
  assert.equal(edgeDistance(500, 290, { width: 6, length: 4 }), -10);
});
test('the same flight leaves a short field but fits the full grid', () => {
  const config = buildScenarioConfig({ event: 'mission', pattern: 'blank', objects: [] });
  const code =
    'void setup(){drone.onKey1(fly);} void fly(){calibration(); delay(3000); takeOff(); delay(3000); sh(100); fw(300); autoLand();}';
  assert.ok(simulate(code, config, 0, 1).ok);
  const short = simulate(code, { ...config, fieldSize: { width: 10, length: 4 } }, 0, 1);
  assert.ok(short.events.some((event) => event.kind === 'error' && event.text.includes('สนาม')));
});
test('light gusts are bounded, repeatable and independent of the frame interval', () => {
  const full = breeze(711, 130, 90000);
  const a = breeze(711, 130, 1500),
    b = breeze(711, 1630, 88500);
  assert.ok(Math.hypot(full.x, full.y) <= 5);
  assert.ok(Math.abs(full.x - a.x - b.x) < 1e-6 && Math.abs(full.y - a.y - b.y) < 1e-6);
  assert.notDeepEqual(full, breeze(333, 130, 90000));
});

test('medium hover moves slightly, with repeatable gusts and a calm nominal run', () => {
  const cfg = buildScenarioConfig({ event: 'mission', pattern: 'blank', objects: [] });
  const code =
    'void setup(){drone.onKey1(fly);} void fly(){calibration(); delay(3000); takeOff(); delay(3000); sh(100); delay(12000); autoLand();}';
  const run = simulate(code, cfg, 91, 1);
  const offsets = run.frames.map((f) => Math.hypot(f.x - 500, f.y - 500));
  assert.ok(Math.max(...offsets) > 1 && Math.max(...offsets) <= 5.01);
  assert.deepEqual(run.frames, simulate(code, cfg, 91, 1).frames);
  assert.ok(simulate(code, cfg, 0, 1).frames.every((f) => f.x === 500 && f.y === 500));
});
