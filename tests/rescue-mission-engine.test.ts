import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveScenario } from '../src/rescue/content';
import { applyStick, disconnectRemote, newFlight, prepareFlight, flightStep, type RescueFlight } from '../src/rescue/flight';
import { loadRescueContent } from '../src/rescue/load-content';
import { completeTouchdown, currentObjective, expectedKey, objectiveIndex, openBriefing, pressMissionKey, startMission, tickObjective } from '../src/rescue/mission-engine';
import { SAMPLE_LOWER_SECONDS } from '../src/rescue/objectives';
import { NEUTRAL_STICK } from '../src/flight/radio-physics';
import { blocked, makeLandscape } from '../src/flight/rescue-landscape';

const scenarios = loadRescueContent();
const scenario = (id: string) => scenarios.find(({ mission }) => mission.id === id)!;
const arm = { forward: -1, right: -1, yaw: 1, up: -1 };

function airborne(id: string) {
  const flight = prepareFlight(scenario(id));
  startMission(flight);
  flight.phase = 'flight';
  return flight;
}

function atObjective(flight: RescueFlight) {
  const { position, altitude } = currentObjective(flight);
  const surface = flight.terrain.surfaceAt(position.x, position.z);
  Object.assign(flight, position, { h: surface + (altitude[0] + altitude[1]) / 2, vx: 0, vz: 0, vh: 0 });
}

test('loads all 15 migrated missions and drives every objective through the mission rules', () => {
  const migrated = scenarios.slice(0, 15);
  assert.deepEqual(migrated.map(({ mission }) => mission.order), Array.from({ length: 15 }, (_, i) => i + 1));
  for (const { mission, map, objectives } of migrated) {
    const flight = airborne(mission.id);
    for (const objective of objectives) {
      assert.equal(currentObjective(flight), objective);
      atObjective(flight);
      if (objective.kind === 'return_and_land') {
        assert.equal(objective.position, map.spawn);
        flight.phase = 'landing';
        flight.h = 0;
        flightStep(flight, 0.05, 0);
      } else {
        assert.notEqual(pressMissionKey(flight, objective.key), '');
        if (objective.kind === 'collect_sample') {
          tickObjective(flight, SAMPLE_LOWER_SECONDS);
          pressMissionKey(flight, 9);
        }
      }
    }
    assert.deepEqual(flight.mission.status, 'success');
    assert.deepEqual(flight.phase, 'ground');
    assert.equal(flight.carrying, false);
  }
});

test('requires briefing and the arm gesture before entering the active state', () => {
  const flight = newFlight(scenarios[0]);
  const missionStatus = () => flight.mission.status;
  assert.equal(missionStatus(), 'idle');
  startMission(flight);
  assert.equal(missionStatus(), 'idle');
  assert.equal(applyStick(flight, arm, 0), undefined);
  assert.equal(applyStick(flight, arm, 800), undefined);
  openBriefing(flight);
  assert.equal(missionStatus(), 'briefing');

  assert.equal(applyStick(flight, arm, 0), undefined);
  assert.equal(applyStick(flight, arm, 799), undefined);
  assert.equal(applyStick(flight, arm, 800), 'launch');
  assert.equal(missionStatus(), 'active');
  assert.equal(flight.controlsReleased, false);
  applyStick(flight, { ...NEUTRAL_STICK, forward: 1 }, 900);
  assert.equal(flight.stick, NEUTRAL_STICK);
  applyStick(flight, NEUTRAL_STICK, 950);
  assert.equal(flight.controlsReleased, true);
  for (let i = 0; i <= 100; i++) flightStep(flight, 0.05, i * 50);
  assert.deepEqual(flight.phase, 'flight');
  assert.equal(flight.h, 2);
});

test('checks key, radius, altitude and hover before picking up cargo', () => {
  const flight = airborne('river-first-aid');
  assert.ok(pressMissionKey(flight, 3).includes('K2'));
  assert.ok(pressMissionKey(flight, 2).includes('3 เมตร'));
  atObjective(flight);
  flight.h = 5;
  assert.ok(pressMissionKey(flight, 2).includes('1.5–3'));
  atObjective(flight);
  flight.vz = 1;
  assert.ok(pressMissionKey(flight, 2).includes('หยุดเคลื่อน'));
  assert.equal(objectiveIndex(flight), 0);
  atObjective(flight);
  assert.ok(pressMissionKey(flight, 2).startsWith('✓'));
  assert.equal(flight.carrying, true);
  atObjective(flight);
  pressMissionKey(flight, 3);
  assert.equal(flight.carrying, false);
});

test('a waypoint accepts forward speed and observe retains photo and report actions', () => {
  const route = airborne('village-kitchen-access');
  atObjective(route);
  route.vx = 1;
  assert.ok(pressMissionKey(route, 5).startsWith('✓'));
  const photoLabel = currentObjective(route).label;
  atObjective(route);
  pressMissionKey(route, 4);
  assert.equal(route.pendingPhoto, photoLabel);

  const search = airborne('river-missing-boat');
  atObjective(search);
  pressMissionKey(search, 4);
  atObjective(search);
  pressMissionKey(search, 10);
  assert.ok(search.report.includes(`X ${search.x.toFixed(1)} ม. / Z ${search.z.toFixed(1)} ม.`));
});

test('sampling requires K8, a steady hold and then K9', () => {
  const flight = airborne('river-water-sample');
  atObjective(flight);
  assert.equal(expectedKey(flight), 8);
  pressMissionKey(flight, 8);
  assert.equal(expectedKey(flight), 9);
  assert.ok(pressMissionKey(flight, 9).includes('รอขวดแตะน้ำ'));
  flight.x += 4;
  tickObjective(flight, SAMPLE_LOWER_SECONDS);
  assert.equal(expectedKey(flight), 8);
  assert.equal(flight.transfer, 0);
  atObjective(flight);
  pressMissionKey(flight, 8);
  tickObjective(flight, SAMPLE_LOWER_SECONDS);
  assert.ok(pressMissionKey(flight, 9).startsWith('✓'));
  assert.equal(flight.carrying, true);
  assert.equal(flight.bottleDown, false);
});

test('landing outside home does not score and signal loss follows the mission policy', () => {
  const flight = airborne('river-first-aid');
  for (const key of [2, 3]) {
    atObjective(flight);
    pressMissionKey(flight, key);
  }
  completeTouchdown(flight);
  assert.deepEqual(flight.mission.status, 'active');
  assert.equal(disconnectRemote(flight), true);
  assert.deepEqual(flight.phase, 'landing');
  assert.deepEqual(flight.mission.status, 'active');

  const { mission, map } = scenarios[0];
  const strict = prepareFlight(resolveScenario(map, { ...mission, failConditions: ['signal_lost'] }));
  startMission(strict);
  strict.phase = 'flight';
  assert.equal(disconnectRemote(strict), true);
  assert.deepEqual(strict.mission, { status: 'fail', objectiveIndex: 0, reason: 'signal_lost' });
  assert.equal(pressMissionKey(strict, 2), '');
});

test('landing waits for a held stick and refuses a water surface', () => {
  const flight = airborne('river-water-sample');
  atObjective(flight);
  flight.controlsReleased = true;
  flight.h = flight.terrain.surfaceAt(flight.x, flight.z) + 1.1;
  const land = { ...NEUTRAL_STICK, up: -1 };
  assert.equal(applyStick(flight, land, 100), undefined);
  assert.equal(applyStick(flight, land, 700), 'over_water');
  assert.deepEqual(flight.phase, 'flight');
  Object.assign(flight, flight.scenario.map.spawn, { h: 1.1 });
  applyStick(flight, land, 750);
  assert.deepEqual(flight.phase, 'landing');
});

test('rejects invalid mission types, missing POIs, and delivery without pickup', () => {
  const { map, mission } = scenario('river-first-aid');
  assert.throws(() => resolveScenario(map, { ...mission, type: 'sample' }), { message: new RegExp('requires a collect_sample') });
  assert.throws(() => resolveScenario({ ...map, poi: {} }, mission), { message: new RegExp('unknown target poi:medical-cache') });
  assert.throws(() => resolveScenario(map, { ...mission, objectives: mission.objectives.slice(1) }), { message: new RegExp('has no cargo') });
});


test('all six riverside missions share a terrain and have reachable objective centers', () => {
  const river = scenarios.filter(({ mission }) => mission.mapId === 'river');
  assert.equal(river.length, 6);
  const map = river[0].map;
  const terrain = makeLandscape(map);
  assert.ok(terrain.heightfield);
  assert.equal(terrain.wet(map.spawn.x, map.spawn.z), false);
  assert.equal(terrain.wet(map.poi['sample-buoy'].x, map.poi['sample-buoy'].z), true);
  for (const scenario of river) {
    assert.strictEqual(makeLandscape(scenario.map), terrain);
    for (const objective of scenario.objectives) {
      const { x, z } = objective.position;
      const middle = (objective.altitude[0] + objective.altitude[1]) / 2;
      assert.equal(blocked(terrain, x, z, terrain.surfaceAt(x, z) + middle), false, objective.label);
      if (objective.kind === 'pick_up' || objective.kind === 'drop_off') {
        assert.equal(terrain.wet(x, z), false, objective.label);
      }
    }
  }
  const { x, z, deckY } = terrain.bridge!;
  assert.equal(blocked(terrain, x, z, deckY), true);
  assert.equal(blocked(terrain, x, z, deckY + 4), false);
});

test('flight stops at rising ground and a landing ends at the sampled surface', () => {
  const flight = airborne('river-first-aid');
  const { terrain } = flight;
  const point = flight.scenario.map.poi['bridge-entry'];
  const probe = Array.from({ length: 41 }, (_, i) => point.z + i * .25)
    .find(z => terrain.surfaceAt(point.x, z - .25) - terrain.surfaceAt(point.x, z) > .025);
  assert.notEqual(probe, undefined);
  const x = point.x;
  const z = probe!;
  Object.assign(flight, { x, z, h: terrain.surfaceAt(x, z) + .25, vz: -1, stick: { ...NEUTRAL_STICK, forward: 1 } });
  flightStep(flight, .05, 100);
  assert.equal(flight.z, z);
  assert.equal(flight.contact, 1);

  const land = flight.scenario.map.poi['shore-team'];
  const surface = terrain.surfaceAt(land.x, land.z);
  Object.assign(flight, land, { h: surface + .1, phase: 'landing' });
  flightStep(flight, .05, 150);
  flightStep(flight, .05, 200);
  assert.equal(flight.h, surface);
  assert.deepEqual(flight.phase, 'ground');
});
