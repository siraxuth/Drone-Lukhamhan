import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relayLoad } from '../src/field/relay';
import { expandedMissions } from '../src/lib/mission-expansion';
import { maxScore, parseConfigStrict } from '../src/lib/scenarios';
import { buildScenarioConfig } from '../src/flight/config';
import { LEG_CM, simulate } from '../src/flight/engine';

const courses = expandedMissions.filter(m => m.slug.startsWith('relay-'));
test('all relay courses are solvable with one load and automatic refills', () => {
  assert.equal(courses.length, 8);
  for (const { config, solution, slug } of courses) {
    assert.ok(parseConfigStrict(config).ok);
    const field = buildScenarioConfig(config);
    const result = simulate(solution, { ...field, initialPayload: relayLoad });
    assert.equal(result.score, maxScore(config), slug);
    assert.ok(result.landedOnPad && !result.timedOut);
    assert.equal(result.events.filter(e => e.id === 'reload').length, field.platforms.filter(p => p.reload).length);
    assert.ok(field.platforms.every(p => p.r === field.pad.half));
    assert.ok(field.hoops?.some(h => h.zMin === 12));
  }
});

test('refills respect installed capacity and altitude, and never score as drops', () => {
  const config = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [
    { type: 'platform', id: 'station', x: 0, y: 2, height: 50, reload: true },
  ] });
  const run = (height: number) => simulate(
    `void setup(){calibration(); delay(3000); take_off(); delay(3000); set_height(${height}); move_forward(200); drop_all(); ${height > 100 ? "move_backward(200);" : ""} auto_land();}`,
    { ...config, initialPayload: { L: 0, R: 0, installed: { 1: 8, 3: 0, 4: 0, 6: 0 } } },
  );
  const low = run(60);
  assert.equal(low.events.find(e => e.id === 'reload')?.payload?.L, 8);
  assert.equal(low.events.find(e => e.kind === 'drop')?.ok, false);
  assert.equal(low.frames.at(-1)?.z, 50 + LEG_CM);
  assert.equal(run(170).events.some(e => e.id === 'reload'), false);
});

test('a single long flight command can cross a refill station without stopping', () => {
  const field = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [
    { type: 'platform', id: 'station', x: 0, y: 2, height: 20, reload: true },
    { type: 'platform', id: 'goal', x: 0, y: 4, height: 30, requiredBalls: 8 },
  ] });
  const result = simulate('void setup(){ calibration(); delay(3000); take_off(); delay(3000); move_forward(400); drop_all(); }',
    { ...field, initialPayload: { L: 0, R: 0, installed: { 1: 8, 3: 0, 4: 0, 6: 0 } } });
  assert.equal(result.events.find(e => e.kind === 'drop')?.points, 8);
});

test('square pads use their full corners and only Takeoff ends the mission', () => {
  const program = 'void setup(){calibration();delay(3000);take_off();delay(3000);move_forward(200);auto_land();}';
  for (const role of ['takeoff', 'checkpoint', 'reload'] as const) {
    const field = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [
      { type: 'pad', role, id: 'A', x: 0.7, y: 2.7, height: 40, points: 17 },
      { type: 'pad', role: 'takeoff', id: 'B', x: -3, y: 0, height: 50 },
    ] });
    const result = simulate(program, { ...field, initialPayload: { L: 0, R: 0, installed: { 1: 9, 3: 0, 4: 0, 6: 0 } } });
    assert.equal(result.landedOnPad, role === 'takeoff');
    assert.equal(result.frames.at(-1)?.z, 40 + LEG_CM);
    assert.equal(result.visits.length, role === 'checkpoint' ? 1 : 0);
    assert.equal(result.score, role === 'checkpoint' ? 17 : role === 'takeoff' ? 10 : 0);
    assert.equal(result.payloadRemaining.L, role === 'reload' ? 9 : 0);
    const extra = simulate(program.replace('move_forward(200);', ''), { ...field, start: { x: 200, y: 500 } });
    assert.equal(extra.frames[0].z, 50 + LEG_CM);
    assert.ok(extra.landedOnPad);
  }
});
