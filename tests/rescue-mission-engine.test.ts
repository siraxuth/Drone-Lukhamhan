import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveScenario } from '../src/rescue/content';
import { applyStick, disconnectRemote, newFlight, prepareFlight, flightStep, type RescueFlight } from '../src/rescue/flight';
import { loadRescueContent } from '../src/rescue/load-content';
import { completeTouchdown, currentObjective, expectedKey, objectiveIndex, openBriefing, pressMissionKey, startMission, tickObjective } from '../src/rescue/mission-engine';
import { sampleHold, surveyCells } from '../src/rescue/objectives';
import { NEUTRAL_STICK } from '../src/flight/radio-physics';
import { flyMission, objectivePosition } from '../tools/rescue/flight-bot';
import { blocked, makeLandscape, proximity } from '../src/flight/rescue-landscape';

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

test('flies all published missions through the same stick inputs and physics as the player', () => {
  assert.equal(scenarios.length, 27);
  assert.equal(new Set(scenarios.map(({ map }) => map.id)).size, 4);
  assert.equal(new Set(scenarios.map(({ mission }) => mission.type)).size, 9);
  for (const scenario of scenarios) {
    const result = flyMission(scenario);
    assert.equal(result.ok, true, `${scenario.mission.id}: ${result.ok ? '' : result.error}`);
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
  assert.ok(pressMissionKey(flight, 2).includes('2.6 เมตร'));
  atObjective(flight);
  flight.h = 5;
  assert.ok(pressMissionKey(flight, 2).includes('1.5–3.5'));
  atObjective(flight);
  flight.vz = 1;
  assert.ok(pressMissionKey(flight, 2).includes('หยุดเคลื่อน'));
  assert.equal(objectiveIndex(flight), 0);
  atObjective(flight);
  assert.ok(pressMissionKey(flight, 2).startsWith('✓'));
  assert.equal(flight.carrying, true);
  atObjective(flight);
  pressMissionKey(flight, 3);
  assert.equal(flight.carrying, true);
  assert.equal(flight.winch,'lower');
  tickObjective(flight,10);
  pressMissionKey(flight,3);
  assert.equal(flight.carrying,false);
  assert.equal(flight.winch,'raise');
  tickObjective(flight,10);
  assert.equal(flight.winch,'idle');
});

test('a camera objective rejects an off-axis photo and accepts the correctly framed subject', () => {
  for (const id of ['river-missing-boat', 'river-bridge-inspection']) {
    const flight = airborne(id);
    const objective = currentObjective(flight);
    const goal = objectivePosition(flight, objective);
    Object.assign(flight, { x: goal.x, z: goal.z, h: goal.h, yaw: (goal.yaw ?? 0) + 90, gimbalPitch: goal.pitch });
    assert.ok(pressMissionKey(flight, 4).includes('จัดเป้า'));
    assert.equal(objectiveIndex(flight), 0);
    flight.yaw = goal.yaw ?? 0;
    assert.ok(pressMissionKey(flight, 4).startsWith('✓'));
    assert.equal(flight.pendingPhoto, objective.label);
  }
});

test('legacy waypoints accept forward speed and observe retains the map-report action', () => {
  const { map, mission } = scenarios[0];
  const route = resolveScenario(map, { ...mission, type: 'route', objectives: [
    { kind: 'pass_waypoint', target: 'poi:medical-cache', label: 'ผ่านจุด', radius: 3, altitude: [5,9], key: 5 },
    { kind: 'observe', target: 'poi:medical-cache', label: 'ส่งพิกัด', radius: 3, altitude: [5,9], key: 10 },
    mission.objectives.at(-1)!,
  ] });
  const flight = prepareFlight(route);
  startMission(flight);
  flight.phase = 'flight';
  atObjective(flight);
  flight.vx = 1;
  assert.ok(pressMissionKey(flight, 5).startsWith('✓'));
  atObjective(flight);
  assert.ok(pressMissionKey(flight, 10).startsWith('✓'));
  assert.ok(flight.report.includes('ส่งพิกัด'));
});

test('sampling requires K8, a steady hold and then K9', () => {
  const flight = airborne('river-water-sample');
  const duration = sampleHold(currentObjective(flight));
  atObjective(flight);
  assert.equal(expectedKey(flight), 8);
  pressMissionKey(flight, 8);
  assert.equal(expectedKey(flight), 9);
  assert.ok(pressMissionKey(flight, 9).includes('รอเก็บตัวอย่าง'));
  flight.x += 4;
  tickObjective(flight, duration);
  assert.equal(expectedKey(flight), 8);
  assert.equal(flight.transfer, 0);
  atObjective(flight);
  pressMissionKey(flight, 8);
  tickObjective(flight, duration);
  assert.ok(pressMissionKey(flight, 9).startsWith('✓'));
  assert.equal(flight.carrying, true);
  assert.equal(flight.bottleDown, false);
});

test('landing outside home does not score and signal loss follows the mission policy', () => {
  const { map, mission } = scenarios[0];
  const flight = prepareFlight(resolveScenario(map, { ...mission, failConditions: [] }));
  startMission(flight);
  flight.phase = 'flight';
  for (const key of [2, 3]) {
    atObjective(flight);
    pressMissionKey(flight, key);
  }
  completeTouchdown(flight);
  assert.deepEqual(flight.mission.status, 'active');
  assert.equal(disconnectRemote(flight), true);
  assert.deepEqual(flight.phase, 'landing');
  assert.deepEqual(flight.mission.status, 'active');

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


test('all riverside missions share a terrain and have reachable objective centers', () => {
  const river = scenarios.filter(({ mission }) => mission.mapId === 'river');
  assert.equal(river.length, 7);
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
  assert.match(flight.contactReason, /พื้นสูงขึ้น/);
  assert.equal(flight.impacts.length, 0);
  assert.equal(flight.mission.status, 'active');

  const land = flight.scenario.map.poi['shore-team'];
  const surface = terrain.surfaceAt(land.x, land.z);
  Object.assign(flight, land, { h: surface + .1, phase: 'landing' });
  flightStep(flight, .05, 150);
  flightStep(flight, .05, 200);
  assert.equal(flight.h, surface);
  assert.deepEqual(flight.phase, 'ground');
});


test('grid coverage advances by visited cell and reporting rejects a wrong classification', () => {
  const survey = airborne('forest-three-altitudes');
  const step = currentObjective(survey);
  assert.equal(step.kind, 'survey_grid');
  for (const point of surveyCells(step)) {
    Object.assign(survey, point, { h: survey.terrain.surfaceAt(point.x,point.z)+10 });
    tickObjective(survey,.05);
  }
  assert.equal(objectiveIndex(survey),1);

  const route = airborne('village-evacuation-route');
  atObjective(route);
  assert.ok(pressMissionKey(route,6).includes('ลองมอง'));
  assert.equal(route.hazardMistakes,1);
  assert.ok(pressMissionKey(route,8).startsWith('✓'));
});

test('relay loses hold time on interruption and monitoring enforces the sampling cadence', () => {
  const relay = airborne('forest-field-radio');
  const target = objectivePosition(relay,currentObjective(relay));
  Object.assign(relay,target);
  tickObjective(relay,3);
  assert.equal(relay.holdTime,3);
  relay.x += 15;
  tickObjective(relay,1);
  assert.equal(relay.holdTime,0);
  Object.assign(relay,target);
  tickObjective(relay,9);
  assert.equal(objectiveIndex(relay),1);

  const monitor = airborne('river-water-level');
  atObjective(monitor);
  assert.ok(pressMissionKey(monitor,6).startsWith('✓'));
  atObjective(monitor);
  assert.ok(pressMissionKey(monitor,6).includes('รอรอบอ่านค่า'));
  monitor.missionTime += 13;
  assert.ok(pressMissionKey(monitor,6).startsWith('✓'));
  assert.equal(monitor.readings.length,2);
});

test('mission failure enforces deadlines, charge and restricted airspace', () => {
  const timeout = airborne('river-first-aid');
  timeout.missionTime = timeout.scenario.mission.constraints!.timeLimit;
  flightStep(timeout,.05,100);
  assert.deepEqual(timeout.mission,{ status:'fail', objectiveIndex:0, reason:'timeout' });
  const battery = airborne('river-first-aid');
  battery.batteryPct = 1;
  battery.h += 4;
  flightStep(battery,.05,100);
  assert.deepEqual(battery.mission,{ status:'fail', objectiveIndex:0, reason:'low_battery' });
  assert.equal(battery.phase, 'landing');
  assert.equal(battery.lastImpact, null);
  assert.equal(battery.impacts.length, 0);
  const industry = airborne('industry-grid-survey');
  const zone = industry.scenario.map.noFlyZones[0];
  Object.assign(industry,{ x:(zone.minX+zone.maxX)/2, z:(zone.minZ+zone.maxZ)/2,h:3 });
  flightStep(industry,.05,100);
  assert.deepEqual(industry.mission,{ status:'fail', objectiveIndex:0, reason:'enter_no_fly' });
});

test('tree proximity, grazing damage, and a high-speed motor crash use the same collider', () => {
  for (const speed of [0.38, 1.6]) {
    const flight = airborne('river-first-aid');
    flight.terrain = { ...flight.terrain, heightAt: () => 0, surfaceAt: () => 0,
      solids: [{ x: 0, z: 0, radius: 1, height: 8, kind: 'tree' }],
      bridge: undefined, docks: [], assetColliders: [] };
    Object.assign(flight, { x: -1.3, z: 0, h: 4, vx: speed, stick: { ...NEUTRAL_STICK, right: 1 } });
    const alert = proximity(flight.terrain, flight.x, flight.z, flight.h, 0, speed, 0);
    assert.equal(alert?.danger, true);
    assert.equal(alert?.text,'ต้นไม้ด้านขวา');
    flightStep(flight, .05, 1000);
    assert.equal(flight.impacts.length, 1);
    assert.equal(flight.lastImpact?.obstacle, 'ต้นไม้');
    assert.equal(flight.impacts[0].part, speed > 1 ? 'motor' : 'propeller');
    assert.equal(flight.mission.status, speed > 1 ? 'fail' : 'active');
    flightStep(flight, .05, 1050);
    assert.equal(flight.impacts.length, 1);
  }
});

test('heavier rescue loads climb more slowly and use more battery on the same stick input', () => {
  const flights = [0, 7.5, 15].map(mass => {
    const f = airborne('river-first-aid');
    f.h += 3;
    f.payloadKg = mass;
    f.stick = { ...NEUTRAL_STICK, up:.75, forward:.35 };
    for (let i=0;i<22;i++) flightStep(f,.05,i*50);
    return f;
  });
  for (let i=1;i<flights.length;i++) {
    assert.ok(flights[i].h < flights[i-1].h);
    assert.ok(flights[i].batteryPct < flights[i-1].batteryPct);
    assert.ok(Math.abs(flights[i].vz) < Math.abs(flights[i-1].vz));
  }
});

test('pickup enforces the rescue load limit without changing the current objective', () => {
  const flight = airborne('river-first-aid');
  const objective = currentObjective(flight);
  assert.ok(objective.kind === 'pick_up');
  flight.scenario = { ...flight.scenario, objectives: flight.scenario.objectives.map((step,i) =>
    i === 0 ? {...objective,massKg:15.1} : step) };
  atObjective(flight);
  assert.match(pressMissionKey(flight,2), /15 กก/);
  assert.equal(flight.carrying, false);
  assert.equal(objectiveIndex(flight), 0);
  const pickup = currentObjective(flight);
  assert.ok(pickup.kind === 'pick_up');
  pickup.massKg = 15;
  pressMissionKey(flight,2);
  assert.equal(flight.payloadKg, 15);
});


test('flying beside a tree below the crown does not hit the old invisible margin', () => {
  const flight = airborne('river-first-aid');
  flight.terrain = { ...flight.terrain, heightAt: () => 0, surfaceAt: () => 0,
    solids: [{ x: 0, z: 0, radius: 1, height: 8, kind: 'tree' }],
    bridge: undefined, docks: [], assetColliders: [] };
  Object.assign(flight, { x: -1.7, z: 0, h: 1, vx: 1.6, stick: { ...NEUTRAL_STICK, right: 1 } });
  flightStep(flight, .05, 100);
  assert.ok(flight.x > -1.7);
  assert.equal(flight.impacts.length, 0);
  assert.equal(flight.mission.status, 'active');
});
