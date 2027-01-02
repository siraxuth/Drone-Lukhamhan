import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConfigStrict, type ScenarioConfig } from '../src/lib/scenarios';
import { buildScenarioConfig } from '../src/flight/config';
import { customMissionCode } from '../src/studio/custom-mission-code';
import { endMissionPreview } from '../src/studio/custom-mission-preview';
import { emptyMissionProgress, judgeCustomMission, missionInventory, missionPoints, prepareMissionLoad } from '../src/flight/custom-mission';
import type { Frame, SimEvent } from '../src/flight/engine';
import { defaultGates } from '../src/flight/servo-gates';

const field: ScenarioConfig = {
  event: 'mission', pattern: 'blank', start: { x: 0, y: -3, yaw: 0 },
  objects: [
    { id: 'Home', type: 'pad', role: 'takeoff', x: 0, y: -3, size: .8, height: 20 },
    { id: 'Gate', type: 'hoop', shape: 'arch', x: 0, y: -2, size: 1, zMin: 0, zMax: 100 },
    { id: 'Fuel', type: 'pad', role: 'reload', x: 0, y: 0, size: .8, height: 20 },
    { id: 'Basket', type: 'platform', x: 0, y: 2, requiredBalls: 6, r: .4, height: 20 },
  ],
  missionRules: {
    seconds: 180, left: 3, right: 3, startLoaded: false, excessPenalty: 2,
    steps: [
      { key: 4, action: 'pass', objectId: 'Gate', weight: 1 },
      { key: 4, action: 'reload', objectId: 'Fuel', weight: 0 },
      { key: 6, action: 'deliver', objectId: 'Basket', weight: 2 },
    ],
  },
};
const flight = { ...buildScenarioConfig(field), servoGates: defaultGates };
describe('custom missions are driven by field data', () => {
  test('saves custom keys and rejects references to deleted equipment', () => {
    const saved = parseConfigStrict(JSON.parse(JSON.stringify(field)));
    assert.deepEqual(saved.ok && saved.config.missionRules, field.missionRules);
    assert.equal(parseConfigStrict({ ...field, objects: field.objects.filter(object => object.id !== 'Fuel') }).ok, false);
  });

  test('loads only on the configured station footprint and tops up both sides', () => {
    const rules = field.missionRules!;
    const fuel = flight.platforms.find(pad => pad.reload)!;
    assert.equal(prepareMissionLoad(flight, flight.start, missionInventory(rules, false)), null);
    assert.equal(prepareMissionLoad(flight, null, missionInventory(rules, false)), null);
    const loaded = prepareMissionLoad(flight, { x: fuel.x + 34, y: fuel.y + 34 }, missionInventory(rules, false))!;
    assert.deepEqual([loaded.payload.L, loaded.payload.R], [3, 3]);
    assert.equal(prepareMissionLoad(flight, fuel, loaded.payload), null);
  });

  test('scores in order using actual catches and integer scores', () => {
    const early: SimEvent = { t: 10, kind: 'drop', ok: true, id: 'Basket', n: 2, text: '' };
    const visits = [{ t: 20, kind: 'hoop' as const, id: 'Gate', points: 0 }];
    const incoming: SimEvent[] = [early];
    judgeCustomMission(flight, incoming, visits, [] as Frame[]);
    assert.equal(early.creditedBalls, 0);
    assert.equal(missionPoints(flight, incoming.at(-1)!.missionProgress!), 29);
    const catchBall: SimEvent = { t: 5, kind: 'drop', ok: true, id: 'Basket', n: 1, text: '' };
    judgeCustomMission(flight, [catchBall], [], [], { ...emptyMissionProgress, next: 2 });
    assert.equal(missionPoints(flight, catchBall.missionProgress!), 44);
  });

  test('generates and verifies non-preset keys, station and quota through the simulator', () => {
    const code = customMissionCode(flight);
    assert.ok(code.includes('drone.onKey4(missionK4)'));
    assert.ok(code.includes('drone.onKey6(missionK6)'));
    assert.ok(!code.includes('onKey3'));
    assert.deepEqual(endMissionPreview(code, flight), { score: 100, remaining: undefined });
  });
});
