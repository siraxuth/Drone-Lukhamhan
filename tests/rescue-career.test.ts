import { matchesSocket } from '../src/rescue/bench';
import { fittedModules, modules } from '../src/rescue/airframe';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyCareer,
  applyCareer,
  mergeCareer,
  replay,
  firstFirmwareStep,
  lastFirmwareStep,
  firmwareComplete,
  type CareerAction,
} from '../src/rescue/career';
import { sockets } from '../src/parts/mounts';
import { loadRescueContent } from '../src/rescue/load-content';
import { flightStep, prepareFlight } from '../src/rescue/flight';
import { startMission } from '../src/rescue/mission-engine';
const event = (action: CareerAction) => ({ id: crypto.randomUUID(), action });

test('commissioning resumes from the last fitted part and requires every flash check', () => {
  const state = emptyCareer();
  assert.equal(applyCareer(state, { kind: 'mount', socket: 'plug' }), false);
  assert.equal(applyCareer(state, { kind: 'training', step: 0 }), false);
  for (const socket of sockets) assert.equal(applyCareer(state, { kind: 'mount', socket }), true);
  assert.equal(applyCareer(state, { kind: 'training', step: firstFirmwareStep + 1 }), false);
  for (let step = firstFirmwareStep; step <= lastFirmwareStep; step++) {
    assert.ok(applyCareer(state, { kind: 'training', step }));
  }
  assert.equal(state.step, firmwareComplete);
  assert.ok(applyCareer(state, { kind: 'training', step: 8 }));
  assert.equal(state.step, firmwareComplete);
});
test('legacy workshop events sync safely and have no effect on setup progress', () => {
  const oldEvents = [
    event({ kind: 'award', score: 95 }),
    event({ kind: 'battery' }),
    event({ kind: 'impact', part: 'motor', damage: 85 }),
    event({ kind: 'service', part: 'propeller', method: 'repair' }),
  ];
  const frame = event({ kind: 'mount', socket: 'FRAME' });
  const merged = mergeCareer([], [], [...oldEvents, frame, frame]);
  assert.equal(merged.events.length, 5);
  assert.deepEqual(merged.rejected, []);
  assert.deepEqual(replay(merged.events), { mounts: ['FRAME'], step: 0 });
});
test('photo review freezes battery, pose, winch and the mission clock', () => {
  const flight = prepareFlight(loadRescueContent()[0]);
  startMission(flight);
  flight.phase = 'flight';
  flight.paused = true;
  const before = [flight.x, flight.z, flight.h, flight.missionTime, flight.batteryPct, flight.cable];
  assert.equal(flightStep(flight, 0.05, 5000), 0);
  assert.deepEqual(
    [flight.x, flight.z, flight.h, flight.missionTime, flight.batteryPct, flight.cable],
    before
  );
});

test('a partial legacy airframe resumes with rescue modules and an intact training log', () => {
  const state = emptyCareer();
  applyCareer(state, {kind:'mount', socket:'beam-1'});
  assert.equal(fittedModules(state.mounts)[0].id, 'ARM_0');
  assert.equal(applyCareer(state, {kind:'mount', socket:'PROP_0'}), false);
  for (const part of modules) assert.ok(applyCareer(state, {kind:'mount', socket:part.id}));
  assert.equal(fittedModules(state.mounts).length, modules.length);
  assert.ok(applyCareer(state, {kind:'training', step:0}));
});

test('rescue bench accepts independent stations and requires the matching arm and motor', () => {
  const state = emptyCareer();
  const fit = (socket: string) => applyCareer(state, {kind:'mount', socket});
  assert.ok(fit('FRAME'));
  assert.ok(fit('SKID_1'));
  assert.ok(fit('ARM_3'));
  assert.equal(fit('MOTOR_2'), false);
  assert.ok(fit('MOTOR_3'));
  assert.equal(fit('PROP_2'), false);
  assert.ok(fit('PROP_3'));
  assert.equal(applyCareer(state, {kind:'training',step:0}),false);
});

test('a reversed rotor is rejected and matching rotors can share a diagonal', () => {
  assert.equal(matchesSocket('MOTOR_0','MOTOR_1'),false);
  assert.equal(matchesSocket('MOTOR_0','MOTOR_2'),true);
  assert.equal(matchesSocket('PROP_3','PROP_1'),true);
  assert.equal(matchesSocket('PROP_3','MOTOR_1'),false);
  assert.equal(matchesSocket('SKID_1','SKID_0'),false);
});

test('saved firmware events resume at the same step with or without old propeller steps', () => {
  const fitted = sockets.map(socket => event({ kind: 'mount', socket }));
  const checks = Array.from({ length: 9 }, (_, step) => event({ kind: 'training', step }));
  assert.equal(replay([...fitted, ...checks.slice(0, 4)]).step, 4);
  assert.equal(replay([...fitted, ...checks]).step, firmwareComplete);
});
