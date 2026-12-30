import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScenarioConfig } from '../src/flight/config';
import { inLaunchZone, LIGHTS_OFF } from '../src/flight/environment';
import { forecastLaunch, recommendLaunch, restingLaunch, localPlacement, placementHeading, placementStep } from '../src/flight/placement';
import { LEG_CM, simulate } from '../src/flight/engine';

const config = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [] });
const code = `void setup() { drone.onKey1(fly); }
void fly() { calibration(); delay(3000); takeOff(); delay(3000); sh(100); fw(450); autoLand(); }`;

describe('launch placement analysis', () => {
  test('recommends a valid launch pose using the same forecast as the selected pose', () => {
    const recommendation = recommendLaunch(code, config, 1, 'easy', LIGHTS_OFF, 42);
    const center = forecastLaunch(code, config, 1, { x: 500, y: 500, yaw: 0 }, 'easy', LIGHTS_OFF, 42);
    assert.ok(inLaunchZone(recommendation.pose.x, recommendation.pose.y, config.start.x, config.start.y));
    assert.ok(recommendation.ok);
    assert.ok(recommendation.distanceM >= center.distanceM);
    assert.deepEqual(recommendation, forecastLaunch(code, config, 1, recommendation.pose, 'easy', LIGHTS_OFF, 42));
    assert.deepEqual(recommendation, recommendLaunch(code, config, 1, 'easy', LIGHTS_OFF, 42));
  });

  test('keeps the admin 0° start when forward 420 cm reaches the checkpoint then hoop', () => {
    const mission = buildScenarioConfig({ pattern: 'grid5', event: 'mission', start: { x: 0, y: 0, yaw: 0 }, objects: [
      { type: 'waypoint', id: 'checkpoint 1', x: 0, y: 2, order: 1, r: 45, zMin: 80, zMax: 130 },
      { type: 'hoop', id: 'hoop 1', x: 0, y: 3.5, yaw: 0, size: 1, zMin: 55, zMax: 150 },
    ] });
    const program = 'void setup(){drone.onKey1(fly);} void fly(){pArduino->calibration(); delay(3000); pArduino->take_off(); delay(3000); pArduino->set_height(100); pArduino->poshold(); delay(200); pArduino->move_forward_cm(420);}';
    const result = recommendLaunch(program, mission, 1, 'easy', LIGHTS_OFF, 1);
    assert.deepEqual(result.pose, { x: 500, y: 500, yaw: 0 });
    assert.deepEqual(result.reached, ['checkpoint 1', 'hoop 1']);
  });

  test('turns toward the coded route when the goals are east of the starting direction', () => {
    const mission = buildScenarioConfig({ pattern: 'grid5', event: 'mission', start: { x: 0, y: 0, yaw: 0 }, objects: [
      { type: 'waypoint', id: 'checkpoint 1', x: 2, y: 0, order: 1, r: 45, zMin: 80, zMax: 130 },
      { type: 'hoop', id: 'hoop 1', x: 3.5, y: 0, yaw: 90, size: 1, zMin: 55, zMax: 150 },
    ] });
    const program = 'void setup(){drone.onKey1(fly);} void fly(){calibration(); delay(3000); take_off(); delay(3000); set_height(100); move_forward_cm(420);}';
    const result = recommendLaunch(program, mission, 1, 'easy', LIGHTS_OFF, 1);
    assert.equal(result.pose.yaw, 90);
    assert.deepEqual(result.reached, ['checkpoint 1', 'hoop 1']);
  });
});

test('a drone whose body clips a hoop post crashes instead of passing through', () => {
  const mission = buildScenarioConfig({ pattern: 'grid5', event: 'mission', start: { x: 0, y: 0, yaw: 0 }, objects: [
    { type: 'hoop', id: 'hoop 1', x: 0, y: 3.5, yaw: 0, size: 1, zMin: 55, zMax: 150 },
  ] });
  const program = 'void setup(){drone.onKey1(fly);} void fly(){calibration(); delay(3000); take_off(); delay(3000); set_height(100); move_forward_cm(420);}';
  const centered = simulate(program, mission, 0, 1, { difficulty: 'easy', lights: LIGHTS_OFF, launch: { x: 500, y: 500, yaw: 0 } });
  const clipping = simulate(program, mission, 0, 1, { difficulty: 'easy', lights: LIGHTS_OFF, launch: { x: 538, y: 500, yaw: 0 } });
  assert.ok(centered.visits.some(visit => visit.id === 'hoop 1'));
  assert.ok(!centered.events.some(event => event.text.includes('ชนโครงห่วง')));
  assert.ok(clipping.events.some(event => event.text.includes('ชนโครงห่วง')));
  assert.ok(!clipping.visits.some(visit => visit.id === 'hoop 1'));
});

describe('continuing from the last landing', () => {
  const program = 'void setup(){drone.onKey1(first);drone.onKey2(next);} void first(){calibration();delay(3000);take_off();delay(3000);move_forward(200);auto_land();} void next(){calibration();delay(3000);take_off();delay(3000);auto_land();}';
  for (const role of ['checkpoint', 'reload', 'takeoff', 'floor'] as const) {
    test('KEY 2 starts on ' + role + ' at the exact touchdown pose', () => {
      const field = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: role === 'floor' ? [] : [
        { type: 'pad', role, id: 'A', x: 0.3, y: 2.1, height: 45 },
      ] });
      const first = simulate(program, field, 0, 1);
      const altitude = (LEG_CM + (role === 'floor' ? 0 : 45)) / 100;
      const launch = restingLaunch(first, () => altitude);
      assert.ok(launch);
      assert.ok(Math.abs(launch.y - 300) < 1e-6);
      const next = simulate(program, field, 0, 2, { launch, difficulty: 'easy', lights: LIGHTS_OFF });
      assert.deepEqual(next.frames[0], { ...launch, z: first.frames.at(-1)!.z, t: 0 });
      assert.ok(next.events.some(e => e.kind === 'takeoff'));
      assert.equal(restingLaunch(first, () => altitude + 1), null);
    });
  }
  test('manual landing preserves yaw and position away from home', () => {
    const result = simulate('', config, 0, undefined, { radio: true, difficulty: 'easy', lights: LIGHTS_OFF,
      radioUntilMs: 16000, actions: [
        { type: 'stick', t: 5000, value: { forward: 1, right: 0, up: 0, yaw: 0.4 } },
        { type: 'radio-land', t: 6700 },
      ] });
    const launch = restingLaunch(result, () => LEG_CM / 100);
    assert.ok(launch && launch.yaw !== 0 && launch.y !== config.start.y);
    assert.deepEqual(launch, { x: result.finalPosition.x, y: result.finalPosition.y, yaw: result.finalPosition.yaw });
  });
  test('placement follows the walker and only offers pads in reach', () => {
    const field = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [
      { type: 'pad', role: 'checkpoint', id: 'A', x: 3, y: 3, height: 60 },
    ] });
    const near = localPlacement(field, { x: 2, y: 3, yaw: -90 }, 1.5);
    assert.deepEqual(near.pad, { x: 800, y: 200, yaw: 270 });
    const far = localPlacement(field, { x: -3, y: -3, yaw: 90 }, 1.5);
    assert.equal(far.pad, null);
    assert.deepEqual(far.ahead, { x: 270, y: 800, yaw: 90 });
  });
});

describe('placement camera', () => {
  const walker = { x: 0, y: 0, yaw: 90 };
  const field = { ...config, padAt: null, platforms: [] };
  test('only Takeoff and Checkpoint in reach open overhead, including the primary base', () => {
    assert.equal(localPlacement(field, walker, 1.5).view, 'walk');
    assert.equal(localPlacement({ ...field, padAt: { x: 650, y: 500 } }, walker, 1.5).view, 'top');
    for (const role of ['checkpoint', 'takeoff', 'reload'] as const) {
      const course = buildScenarioConfig({ pattern: 'blank', event: 'mission', objects: [
        { type: 'pad', id: 'test', x: 1.5, y: 0, role, height: 20 },
      ] });
      const local = localPlacement({ ...course, padAt: null }, walker, 1.5);
      assert.equal(local.view, role === 'reload' ? 'walk' : 'top');
      assert.equal(local.pad?.x, 650);
      assert.equal(localPlacement({ ...course, padAt: null }, { ...walker, x: -0.01 }, 1.5).view, 'walk');
    }
  });
  test('arrows follow the standing camera even when the drone faces another way', () => {
    const heading = placementHeading(walker, { x: 570, y: 500, yaw: 180 });
    assert.equal(heading, 90);
    const forward = placementStep(0, -10, heading);
    const right = placementStep(10, 0, heading);
    assert.ok(Math.abs(forward.y) < 1e-6 && forward.x === 10);
    assert.ok(Math.abs(right.x) < 1e-6 && right.y === 10);
    assert.equal(placementHeading(walker, { x: 500, y: 500, yaw: 0 }), walker.yaw);
    assert.deepEqual(placementStep(0, -10, 0), { x: 0, y: -10 });
  });
});
