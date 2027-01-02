import { LIGHTS_OFF, type FlightEnvironment } from '../src/flight/environment';
import { twinPayload, loadStage8, blueStage8Practice, blueStage8Sketch } from '../src/studio/blue-stage8';
import { blueStage8I2Sketch, blueStage8K3DualSketch } from '../src/studio/blue-stage8-i2';
import { rcsa2027Course, rcsa2027Mat } from '../src/field/rcsa-2027';
import { rcsa2027Sketch, readRcsaRouteTuning } from '../src/studio/rcsa-2027-code';
import { bankDuelFlight, duelRawScore, stage8PracticeScore } from '../src/flight/duel-judge';
import test from 'node:test';
import assert from 'node:assert/strict';
import { expandedMissions } from '../src/lib/mission-expansion';
import { maxScore, parseConfigStrict } from '../src/lib/scenarios';
import { buildScenarioConfig } from '../src/flight/config';
import { bindStarterToKey } from '../src/flight/key-program';
import { kitPayload } from '../src/flight/practice-kit';
import { simulate } from '../src/flight/engine';
import { templates, readMission } from '../src/studio/mission-files';
import { moveObject } from '../src/studio/mission-design';

const courses = expandedMissions.filter((m) => m.config.duel);
const red = courses.find((c) => c.slug === 'duel-8-red')!;
const cfg = buildScenarioConfig(red.config);

test('both teams and all stages survive Studio sharing and fly with either payload configuration', () => {
  assert.equal(courses.length, 16);
  for (const m of courses) {
    assert.ok(parseConfigStrict(m.config).ok);
    const moves = m.solution.match(/moveFast\w+\(\d+, 3\);/g) ?? [];
    assert.ok(moves.length > 0);
    assert.equal(m.solution.match(/moveFast\w+\(\d+, 3\);\s+poshold\(500\);/g)?.length, moves.length);
    const copy = readMission(JSON.parse(JSON.stringify(templates.find((t) => t.slug === 'local-template-' + m.slug))));
    assert.deepEqual(copy.config, rcsa2027Course(m.config));
    assert.equal(copy.config.objects.length, 21);
    const flight = buildScenarioConfig(m.config);
    for (const initialPayload of [flight.initialPayload, kitPayload(copy.kit)]) {
      const r = simulate(bindStarterToKey(m.solution), { ...flight, initialPayload }, 0, 1);
      assert.ok(r.ok && r.landedOnPad && !r.timedOut, m.slug);
      assert.equal(r.score, maxScore(m.config), m.slug);
      if (m.config.duel?.stage === 8) {
        assert.equal(r.score, 100);
        assert.equal(r.events.filter((e) => e.id === 'reload').length, 3);
        assert.equal(r.visits.length, 9);
      }
    }
  }
});

test('all centres match the reference within 3 cm and home edits move the launch point', () => {
  const coords = red.config.objects.map((o) => [480 + 96 * o.x, 480 - 96 * o.y]);
  const expected = [[480, 160]];
  for (const d of [-1, 1]) {
    for (const y of [160, 260, 360, 640]) expected.push([480 + 200 * d, y]);
    for (const delta of [80, 200, 320]) for (const y of [480, 800]) expected.push([480 + delta * d, y]);
  }
  for (const [x, y] of expected) assert.ok(coords.some(([u, v]) => Math.hypot(x - u, y - v) <= 2.88));
  const moved = moveObject(red.config, 'แดง RCSA', { x: -2, y: 3 });
  assert.deepEqual(buildScenarioConfig(moved).start, { x: 300, y: 200 });
  assert.deepEqual(buildScenarioConfig(moved).padAt, { x: 300, y: 200 });
});

const fly = (body: string) =>
  simulate('void setup(){calibration();delay(3000);take_off();delay(3000);set_height(23);' + body + '}', cfg);
test('high bypass, rim contact, incorrect direction and incomplete checkpoint hold', () => {
  const bypass = fly('set_height(100);move_forward(208);delay(1400);');
  assert.equal(bypass.score, 0);
  const crash = fly('move_right(38);move_forward(208);');
  assert.equal(crash.ok, false);
  assert.ok(crash.breakdown.some((b) => b.points === -3));
  assert.equal(crash.score, 0);
  const miss = fly('move_forward(208);set_height(93);move_forward(458);drop_all();');
  assert.equal(miss.score, 5);
  assert.equal(miss.events.find((e) => e.kind === 'drop')?.ok, false);
  const reverse = fly(
    'move_forward(208);delay(1300);set_height(93);move_forward(250);move_right(125);move_backward(250);',
  );
  assert.equal(reverse.score, 15);
  assert.ok(reverse.events.some((e) => e.text.includes('ย้อนทาง')));
});

test('short reload, duplicate deliveries and early bonus cannot earn extra points', () => {
  const short = simulate(red.solution.replaceAll('delay(1300);', 'delay(10);'), cfg);
  assert.equal(short.events.filter((e) => e.id === 'reload').length, 0);
  const dup = simulate(red.solution.replace('moveFastRight(125, 3);', '').replace('moveFastLeft(125, 3);', ''), cfg);
  assert.ok(dup.score < 100);
  assert.ok(dup.events.some((e) => e.text.includes('ครบจำนวนแล้ว')));
  const early = fly('move_left(208);drop_all();');
  assert.equal(early.score, 0);
  assert.ok(early.events.some((e) => e.text.includes('60 ลูก')));
});

test('white line ends flight, overheight and wrong side are assessed once per entry', () => {
  const out = fly('move_right(300);auto_land();');
  assert.equal(out.ok, false);
  assert.ok(Math.abs(out.finalPosition.x - 71.78) < 1);
  const r = fly('set_height(190);move_left(310);delay(2000);move_right(310);auto_land();');
  assert.equal(r.breakdown.filter((b) => b.points === -5).length, 2);
  assert.equal(r.score, 0);
  const wrong = fly('move_left(416);auto_land();take_off();delay(3000);');
  assert.equal(wrong.landedOnPad, false);
  assert.equal(wrong.stopTime, wrong.duration);
});
test('limit starts at liftoff and preserves points at timeout', () => {
  const r = fly('move_forward(208);delay(1300);' + 'delay(10000);'.repeat(19) + 'auto_land();');
  assert.ok(r.timedOut);
  assert.equal(r.duration - r.events.find((e) => e.kind === 'takeoff')!.t, 180000);
  assert.equal(r.score, 10);
});
test('easy mode uses nominal movement with random session seeds and Studio motor response', () => {
  for (const m of courses) {
    const r = simulate(
      m.solution,
      {
        ...buildScenarioConfig(m.config),
        motionModel: { responseMs: 160, climbSpeedCmPerSec: 65, descentSpeedCmPerSec: 50 },
      },
      17432,
      undefined,
      { difficulty: 'easy', lights: LIGHTS_OFF },
    );
    assert.equal(r.score, maxScore(m.config), m.slug);
  }
});

import { duelSketch } from '../src/studio/duel-sketch';
import { parseProgram } from '../src/studio/program';
import { simulatorSource } from '../src/studio/simulator-adapter';
import { defaultConfig } from '../src/studio/catalog';
import { readFileSync } from 'node:fs';

test('Studio KEY 1 sketches round trip and solve all two-colour layouts with real command timing', () => {
  const layouts = templates.filter((m) => m.config.duel);
  assert.equal(layouts.length, 24);
  for (const original of layouts) {
    const m = readMission(JSON.parse(JSON.stringify(original)));
    const source = duelSketch(m.config)!;
    assert.doesNotMatch(source, /drone\.(fw|bw|ml|mr|moveForward|moveBackward|moveLeft|moveRight)\(/);
    const moves = source.match(/drone\.moveFast\w+\(\d+\);/g) ?? [];
    assert.ok(moves.length > 0);
    assert.equal(
      source.match(/drone\.moveFast\w+\(\d+\);\s+drone\.posHold\(\);\s+drone\.wait\(500\);/g)?.length,
      moves.length,
    );
    assert.equal(
      m.surface === 'duel2027' ? duelSketch(courses.find(course => 'local-template-' + course.slug === m.slug)!.config) : source,
      readFileSync('public/downloads/duel/' + m.slug.replace('local-template-', '') + '.ino', 'utf8'),
    );
    const code = simulatorSource(parseProgram(source), 120, defaultConfig.MIN_HEIGHT_CM);
    const r = simulate(
      code,
      {
        ...buildScenarioConfig(m.config),
        servoMoveMs: 2600,
        motionMultipliers: {
          fwFast: defaultConfig.MS_PER_CM_FWD_FAST,
          bwFast: defaultConfig.MS_PER_CM_BACK_FAST,
          mlFast: defaultConfig.MS_PER_CM_LEFT_FAST,
          mrFast: defaultConfig.MS_PER_CM_RIGHT_FAST,
          fw: defaultConfig.MS_PER_CM_FWD,
          bw: defaultConfig.MS_PER_CM_BACK,
          ml: defaultConfig.MS_PER_CM_LEFT,
          mr: defaultConfig.MS_PER_CM_RIGHT,
        },
        motionModel: { responseMs: 160, climbSpeedCmPerSec: 65, descentSpeedCmPerSec: 50 },
      },
      1723,
      1,
      { difficulty: 'easy', lights: LIGHTS_OFF },
    );
    assert.equal(r.events.filter((e) => e.kind === 'hold' && e.dur === 500).length, moves.length, m.slug);
    assert.ok(r.ok && r.landedOnPad, m.slug);
    assert.equal(r.score, maxScore(m.config), m.slug);
  }
});
test('Studio stores custom rules and applies gate, landing and time settings', () => {
  const draft = structuredClone(templates.find((t) => t.slug === 'local-template-duel-8-blue')!);
  const rules = draft.config.duel!;
  Object.assign(rules, { seconds: 240, gatePoints: 8, landingPoints: 15, holdMs: 1700, ceiling: 180, radius: 25 });
  const { config } = readMission(JSON.parse(JSON.stringify(draft)));
  assert.deepEqual(config.duel, rules);
  const code = simulatorSource(parseProgram(duelSketch(config)!), 120, 30);
  assert.equal(maxScore(config), 117);
  assert.equal(simulate(code, buildScenarioConfig(config), 0, 1).score, 117);
  config.duel!.seconds = 30;
  assert.equal(simulate(code, buildScenarioConfig(config), 0, 1).timedOut, true);
  rules.seconds = -1;
  assert.throws(() => readMission(draft));
});

import { readServoTuneSettings } from '../src/studio/servo-settings';
import { servoCurves } from '../src/studio/gate-profile';
import { pulseAt, validGates, type GatePair } from '../src/flight/servo-gates';

test('USB port assignment, reversed right horn and both ball gates agree with generated firmware calls', () => {
  const gates: GatePair = { left: { port: 2, closed: 0, open: 110 }, right: { port: 6, closed: 145, open: 20 } };
  assert.deepEqual(readServoTuneSettings({ gates }).gates, gates);
  assert.equal(validGates({ ...gates, right: { ...gates.right, port: 2 } }), false);
  assert.equal(readServoTuneSettings({ gates: { ...gates, left: { ...gates.left, open: 0 } } }).gates, undefined);
  const curves = servoCurves(defaultConfig, null);
  assert.equal(pulseAt(110, curves[2]), 1748);
  assert.equal(pulseAt(20, curves[6]), 718);
  assert.equal(pulseAt(20, { min: 2550, center: 1520, max: 490 }), 2322);
  const source = duelSketch(red.config, gates)!;
  assert.ok(source.includes('drone.servoAngleDual(PORT2, 110, PORT6, 20);'));
  assert.ok(source.indexOf('drone.servoAngleDual(PORT2, 0, PORT6, 145);') < source.indexOf('drone.takeOff();'));
  const config = { ...cfg, servoGates: gates, servoCurves: curves, servoMoveMs: 2600 };
  const run = (s: string) => simulate(simulatorSource(parseProgram(s), 120, 30), config, 0, 1);
  const result = run(source);
  assert.equal(result.score, 100);
  assert.ok(result.events.some((e) => e.gatePositions?.[1] === 1 && e.gatePositions[4] === 1));
  assert.ok(run(source.replaceAll('PORT6, 20', 'PORT5, 20')).score < 100);
  assert.ok(run(source.replaceAll('PORT6, 20', 'PORT6, 145')).score < 100);
});

import { frameAt } from '../src/flight/engine';
import { CEILING_LIGHTS_ON, LIGHTS_ON } from '../src/flight/environment';

test('hard mode repeats every Studio route within 5 cm of the first flight', () => {
  for (const m of templates.filter((item) => item.config.duel)) {
    const code = simulatorSource(parseProgram(duelSketch(m.config)!), 120, 30);
    const cfg = {
      ...buildScenarioConfig(m.config),
      servoMoveMs: 2600,
      motionMultipliers: {
        fwFast: defaultConfig.MS_PER_CM_FWD_FAST,
        bwFast: defaultConfig.MS_PER_CM_BACK_FAST,
        mlFast: defaultConfig.MS_PER_CM_LEFT_FAST,
        mrFast: defaultConfig.MS_PER_CM_RIGHT_FAST,
      },
    };
    const run = (seed: number) =>
      simulate(code, cfg, seed, 1, {
        difficulty: 'hard',
        lights: LIGHTS_ON,
        ceilingLights: CEILING_LIGHTS_ON,
      });
    const first = run(99);
    assert.ok(first.ok && first.landedOnPad, m.slug);
    for (const seed of [1, 49759, 1_000_000_000]) {
      const next = run(seed);
      assert.ok(next.ok && next.landedOnPad, m.slug);
      assert.equal(next.score, first.score);
      for (const a of first.frames) {
        const b = frameAt(next.frames, a.t);
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= 5, m.slug + ' at ' + a.t);
      }
    }
  }
});

import { restingLaunch } from '../src/flight/placement';
import { fanLayout, defaultFan } from '../src/flight/servo-gates';

test('blue KEY 2 resumes at KEY 1 checkpoint touchdown with the exact heading', () => {
  const config = buildScenarioConfig(courses.find((m) => m.slug === 'duel-8-blue')!.config);
  const source = `void setup(){drone.beginDefault();}
 void loop(){drone.onKey1(flyMission);drone.onKey2(key2);}
 void flyMission(){drone.calibrateAndDelay(3000);drone.takeOff();drone.wait(3000);drone.sh(30);
 delay(200);drone.moveFastForward(208);drone.posHold();delay(300);drone.autoLand();}
 void key2(){drone.calibrateAndDelay(3000);drone.takeOff();delay(3000);drone.sh(120);delay(250);
 drone.moveFastRight(100);drone.posHold();delay(250);drone.moveFastForward(200);drone.posHold();delay(250);
 drone.moveFastLeft(100);drone.posHold();delay(250);drone.moveFastBackward(200);drone.posHold();delay(250);
 drone.moveFastLeft(100);drone.posHold();delay(250);drone.moveFastForward(250);drone.posHold();delay(250);
 drone.moveFastRight(100);drone.posHold();delay(250);drone.autoLand();}`;
  const code = simulatorSource(parseProgram(source), 120, 30);
  const env = { difficulty: 'easy' as const, lights: LIGHTS_OFF };
  const first = simulate(code, config, 0, 1, env);
  const launch = restingLaunch(first, () => 0.2202);
  assert.ok(launch);
  assert.equal(launch.yaw, 180);
  assert.ok(Math.abs(launch.y - config.start.y - 208) < 0.001);
  const second = simulate(code, config, 0, 2, { ...env, launch });
  assert.deepEqual(second.frames[0], { ...first.finalPosition, t: 0 });
  assert.ok(second.events.some((e) => e.kind === 'takeoff'));
});

test('one horizontal arm switches outlets and full delivery works on a single port', () => {
  assert.deepEqual(
    [0, 49, 90, 131, 180].map((a) => fanLayout(a, { ...defaultFan, capacity: 10 }).tubes.filter((_, i) => i % 2 === 0).map((t) => t.clear)),
    [
      [true, true],
      [false, true],
      [false, false],
      [true, false],
      [true, true],
    ],
  );
  const code = duelSketch(red.config, undefined, 3)!;
  assert.ok(!code.includes('servoAngleDual'));
  const result = simulate(
    simulatorSource(parseProgram(code), 120, 30),
    { ...cfg, singleGate: 3, servoMoveMs: 2600 },
    0,
    1,
  );
  assert.equal(result.score, 100);
});

test('one port drives four fixed outlets with independent calibration', () => {
  assert.equal(readServoTuneSettings({fan: {...defaultFan, capacity: 30}}).fan?.capacity, 20);
  for (const capacity of [10, 20] as const) {
    const fan = { ...defaultFan, capacity, linked: false, left: 134, right: 57, closed: 93, open: 12 };
    assert.deepEqual(readServoTuneSettings({ fan, singleGate: 'PORT6' }).fan, fan);
    for (const angle of [fan.closed, fan.left, fan.right, fan.open]) {
      const { tubes } = fanLayout(angle, fan);
      assert.equal(tubes.length, 4);
      for (const tube of tubes)
        assert.equal(tube.clear, angle === fan.open || angle === (tube.x < 0 ? fan.left : fan.right));
      assert.ok(Math.abs(Math.hypot(tubes[1].x - tubes[0].x, tubes[1].z - tubes[0].z) - 24) < 0.001);
    }
    const source = duelSketch(red.config, undefined, 6, fan)!;
    assert.ok(source.includes('servoAngle(PORT6, 12)') && source.includes('servoAngle(PORT6, 93)'));
    const result = simulate(
      simulatorSource(parseProgram(source), 120, 30),
      { ...cfg, singleGate: 6, fan, servoMoveMs: 2600 },
      0,
      1,
    );
    if (capacity !== 10) assert.equal(result.score, 100);
    const drops = result.events.filter((e) => e.kind === 'drop');
    assert.equal(
      drops.reduce((sum, e) => sum + (e.n ?? 0), 0),
      Math.min(capacity, 20) * 4,
    );
  }
});

test('Studio blue stage 8 K1–K4 refills only at Reload and scores 10 balls per target including green', () => {
  const mission = courses.find(item => item.slug === 'duel-8-blue')!;
  const gates = { left: { port: 2, closed: 10, open: 130 }, right: { port: 6, closed: 15, open: 127 } } as const;
  const flight = blueStage8Practice({ ...buildScenarioConfig(mission.config), singleGate: 3, servoGates: gates, servoMoveMs: 2600 }, "dual", false);
  const code = simulatorSource(parseProgram(blueStage8Sketch(gates)), 120, 30);
  const expected = [[], ['น้ำเงิน เป้า 2', 'น้ำเงิน เป้า 1'], ['น้ำเงิน เป้า 3'], ['โบนัสเขียว']];
  let completed: NonNullable<FlightEnvironment['completed']> = { balls: [], balloons: [], platforms: [], boards: [], visits: [] };
  const landings: NonNullable<ReturnType<typeof restingLaunch>>[] = [];
  let payload = flight.initialPayload;
  let elapsed = 0;
  for (let key = 1; key <= 4; key++) {
    const launch = landings.at(-1);
    const result = simulate(code, { ...flight, initialPayload: payload }, 0, key, {
      difficulty: 'easy', lights: LIGHTS_OFF, launch: launch ?? undefined, completed, timeLimitMs: 180_000 - elapsed,
    });
    if (launch) assert.deepEqual(result.frames[0], { ...launch, t: 0, z: 22.02 });
    assert.equal(result.frames[0].yaw, 180);
    assert.equal(result.events.filter(event => event.id === 'reload').length, key === 1 ? 0 : 1);
    const drops = result.events.filter(event => event.kind === 'drop');
    assert.deepEqual([...new Set(drops.map(event => event.id))], expected[key - 1]);
    assert.ok(drops.every(event => event.ok));
    assert.equal(drops.reduce((sum, event) => sum + (event.n ?? 0), 0), expected[key - 1].length * 10);
    completed = bankDuelFlight(completed, result);
    payload = result.payloadRemaining;
    if (key === 1) assert.equal(payload.L + payload.R, 0);
    const landing = restingLaunch(result, () => 0.2202);
    assert.ok(landing);
    landings.push(landing);
    elapsed += result.duration - result.events.find(event => event.kind === 'takeoff')!.t;
  }
  assert.deepEqual(completed.balls.map(ball => ball.count), [10, 10, 10, 10]);
  assert.equal(completed.duelScore, 67.5);
});

for (const mechanism of ['i2', 'dual'] as const) {
  test('blue stage 8 K3 completes four deliveries using ' + mechanism, () => {
    const mission = courses.find(item => item.slug === 'duel-8-blue')!;
    const servoGates = { left: { port: 2, closed: 11, open: 130 }, right: { port: 6, closed: 23, open: 127 } } as const;
    const flight = blueStage8Practice({ ...buildScenarioConfig(mission.config), singleGate: 5, servoGates, servoMoveMs: 2600 }, mechanism);
    const source = mechanism === 'i2' ? blueStage8I2Sketch(flight.fan) : blueStage8K3DualSketch(flight.servoGates!);
    assert.equal(source.includes('servoAngleDual'), true);
    assert.deepEqual([...new Set(source.match(/PORT\d/g))], ['PORT3', 'PORT6']);
    if (mechanism === 'dual') {
      assert.ok(source.includes('servoAngle(PORT3, 130)'));
      assert.ok(source.includes('servoAngle(PORT6, 130)'));
    }
    const code = simulatorSource(parseProgram(source), 120, 30);
    let completed: NonNullable<FlightEnvironment['completed']> = { balls: [], balloons: [], platforms: [], boards: [], visits: [] };
    let elapsed = 0;
    let payload = flight.initialPayload;
    const landings: NonNullable<ReturnType<typeof restingLaunch>>[] = [];
    for (const key of [1, 2, 3]) {
      const launch = landings.at(-1);
      const result = simulate(code, { ...flight, initialPayload: payload }, 0, key, {
        difficulty: 'easy', lights: LIGHTS_OFF, launch, completed, timeLimitMs: 180_000 - elapsed,
      });
      assert.equal(result.events.findLast(e=>e.kind==="land")?.ok,true);
      const landing = restingLaunch(result, () => 0.209);
      assert.ok(landing);
      assert.equal(landing.yaw, 180);
      if (launch) assert.deepEqual(result.frames[0], { ...launch, t: 0, z: 15 + 5.9 });
      const reloads = result.events.filter(event => event.id === 'reload');
      assert.equal(reloads.length, 0);
      completed = bankDuelFlight(completed, result);
      payload = result.payloadRemaining;
      if (key === 3) {
        assert.equal(payload.L+payload.R, 0);
        assert.deepEqual(result.events.findLast(e=>e.kind==='drop')?.tubeStock,Array(8).fill(0));
      }
      if (key === 2) {
        assert.equal(loadStage8(flight,null,payload),null);
        assert.equal(loadStage8(flight,landings[0],payload),null);
        assert.equal(loadStage8({...flight,bareAirframe:true},landing,payload),null);
        payload = loadStage8(flight,landing,payload)!;
        assert.ok(payload);
        assert.deepEqual([payload.L,payload.R],[20,20]);
        assert.equal(loadStage8(flight,landing,payload),null);
      }
      landings.push(landing);
      elapsed += result.duration - result.events.find(event => event.kind === 'takeoff')!.t;
    }
    assert.ok(Math.hypot(landings[2].x - flight.start.x, landings[2].y - flight.start.y) < 0.001);
    assert.deepEqual(completed.balls, ['น้ำเงิน เป้า 2', 'น้ำเงิน เป้า 1', 'น้ำเงิน เป้า 3', 'โบนัสเขียว'].map(id => ({ id, count: 10 })));
    assert.equal(completed.duelScore, 67.5);
  });
}

test('RCSA 2027 keeps the artwork orientation and applies the measured field spacing', () => {
  const mission = templates.find(item => item.slug === 'local-template-duel-8-blue')!;
  const { objects, start } = mission.config;
  assert.equal(rcsa2027Mat.width, 10);
  assert.equal(rcsa2027Mat.length, 10);
  assert.equal(objects.length, 21);
  assert.deepEqual(start, { x: 2.1, y: 3.5, yaw: 180 });
  assert.deepEqual(
    [...new Set(objects.filter(object => object.team === 'blue').map(object => object.y))].sort((a, b) => b - a),
    [3.5, 2.5, 1.5, 0.1, -1.7, -3.5],
  );
  const buckets = objects.filter(object => object.type === 'platform');
  assert.equal(Math.max(...buckets.map(object => object.x)) - Math.min(...buckets.map(object => object.x)), 7);
});

for (const rig of ['dual', 'i2'] as const) {
  test(`RCSA 2027 releases five balls per port at each target without a wait after opening (${rig})`, () => {
    const mission = templates.find(item => item.slug === 'local-template-duel-8-blue')!;
    const flight = blueStage8Practice({
      ...buildScenarioConfig(mission.config), rcsa2027: true, fieldSize: { width: rcsa2027Mat.width, length: rcsa2027Mat.length }, servoMoveMs: rig === 'dual' ? 0 : 2600,
    }, rig);
    const code = simulatorSource(parseProgram(rcsa2027Sketch(flight)), 120, 30);
    let completed: NonNullable<FlightEnvironment['completed']> = { visits: [], balls: [], balloons: [], platforms: [], boards: [] };
    let launch: ReturnType<typeof restingLaunch> = null;
    let payload = flight.initialPayload;
    let elapsed = 0;
    const ring1 = flight.hoops!.find(hoop => hoop.team === 'blue' && hoop.lane === 1)!;
    const ring3 = flight.hoops!.find(hoop => hoop.team === 'blue' && hoop.lane === 3)!;
    for (const key of [1, 2, 3]) {
      const result = simulate(code, { ...flight, initialPayload: payload }, 0, key, {
        difficulty: 'easy', lights: LIGHTS_OFF, completed, launch: launch ?? undefined, timeLimitMs: 180_000 - elapsed,
      });
      assert.ok(result.ok, result.events.find(event => event.kind === 'error')?.text ?? `K${key} failed`);
      launch = restingLaunch(result, () => 0.259);
      assert.ok(launch);
      const livePoints = duelRawScore(result, result.duration, completed.duelScore ?? 0);
      assert.equal(livePoints, result.breakdown.reduce((sum, row) => sum + row.points, 0));
      completed = bankDuelFlight(completed, result);
      assert.equal(completed.duelScore, livePoints);
      payload = result.payloadRemaining;
      elapsed += result.duration - result.events.find(event => event.kind === 'takeoff')!.t;
      const crossesBackward = (ring: typeof ring1) => result.frames.some((frame, i) =>
        i > 0 && result.frames[i - 1].y > ring.y && frame.y <= ring.y && Math.abs(frame.x - ring.x) < 2);
      if (key === 2) {
        assert.ok(crossesBackward(ring1));
        assert.ok(result.visits.some(visit => visit.id === ring1.id));
        payload = loadStage8(flight, launch, payload)!;
        assert.deepEqual([payload.L, payload.R], [20, 20]);
      }
      if (key === 3) {
        const openings = result.events.filter(event => event.kind === 'servo' && event.gatePositions?.[1] === 1 && event.gatePositions?.[4] === 1);
        assert.equal(openings.length, 4);
        const drops = new Map<string, { L: number; R: number }>();
        for (const event of result.events.filter(event => event.kind === 'drop')) {
          assert.ok(event.id && event.from);
          const previous = drops.get(event.id) ?? { L: 0, R: 0 };
          drops.set(event.id, { L: previous.L + event.from.L, R: previous.R + event.from.R });
        }
        assert.deepEqual([...drops], ['น้ำเงิน เป้า 1', 'น้ำเงิน เป้า 2', 'น้ำเงิน เป้า 3', 'โบนัสเขียว'].map(id => [id, { L: 5, R: 5 }]));
        for (const opening of openings) {
          const falling = result.events.filter(event => event.kind === 'drop' && event.line === opening.line);
          assert.equal(falling[0]?.t, opening.t);
          assert.ok(falling.length > 1 && falling.at(-1)!.t > opening.t);
        }
        assert.ok(crossesBackward(ring3));
        assert.ok(result.landedOnPad);
        assert.deepEqual([payload.L, payload.R], [0, 0]);
        assert.equal(result.score, 67.5);
        assert.equal(stage8PracticeScore(result.score, flight.duel!), 100);
        assert.ok(stage8PracticeScore(result.score - 0.75, flight.duel!) < 100);
      }
    }
  });
}

test('stage 8 does not grant final landing points for returning empty', () => {
  const mission = templates.find(item => item.slug === 'local-template-duel-8-blue')!;
  const flight = blueStage8Practice(buildScenarioConfig(mission.config));
  const result = simulate('drone.calibrateAndDelay(3000); drone.takeOff(); drone.wait(3000); drone.autoLand();', flight, 0);
  assert.equal(result.landedOnPad, true);
  assert.equal(result.events.find(event => event.kind === 'land')?.points, 0);
  assert.equal(result.score, 0);
});

test('recovering in mid-flight banks only points and credited balls through the recovery time', () => {
  const prior = { visits: [], balls: [], balloons: [], platforms: [], boards: [], duelScore: -5 };
  const result = simulate('', cfg, 0);
  result.events = [
    { t: 100, kind: 'drop', text: '', ok: true, id: 'เป้า 1', n: 15, creditedBalls: 10, points: 7.5 },
    { t: 200, kind: 'warn', text: '', points: -5 },
    { t: 300, kind: 'drop', text: '', ok: true, id: 'เป้า 2', creditedBalls: 10, points: 7.5 },
  ];
  const recovered = bankDuelFlight(prior, result, 250);
  assert.equal(recovered.duelScore, -2.5);
  assert.deepEqual(recovered.balls, [{ id: 'เป้า 1', count: 10 }]);
});

test('RCSA route preview uses edited timings and rejects invalid stored values', () => {
  const mission = templates.find(item => item.slug === 'local-template-duel-8-blue')!;
  const flight = blueStage8Practice(buildScenarioConfig(mission.config));
  const tuning = readRcsaRouteTuning({ releaseWaitMs: 1950, settleMs: 600, ringBufferCm: -1 });
  assert.deepEqual(tuning, { settleMs: 600, releaseWaitMs: 1950 });
  const code = rcsa2027Sketch(flight, tuning);
  assert.equal(code.match(/drone.wait\(1950\);/g)?.length, 4);
  assert.ok(code.includes('drone.wait(600);'));
});

test('Stage 8 loads at the Reload pad without needing any hoop visits', () => {
  const reload = { id: 'Blue Reload', x: 400, y: 600, r: 35, gates: 'any', reload: true, square: true, team: 'blue' } as const;
  const redReload = { ...reload, id: 'Red Reload', x: 700, team: 'red' } as const;
  const flight = blueStage8Practice({ ...cfg, duel: { ...cfg.duel!, side: 'blue' }, platforms: [reload, redReload], hoops: [] });
  const payload = twinPayload(false);
  const corner = { x: reload.x + 33, y: reload.y + 33 };
  assert.deepEqual(loadStage8(flight, corner, payload), twinPayload(true));
  assert.equal(loadStage8(flight, { ...corner, x: reload.x + 36 }, payload), null);
  assert.equal(loadStage8(flight, redReload, payload), null);
  assert.equal(loadStage8(flight, reload, twinPayload(true)), null);
});

test('raw PWM uses each calibrated port and animates the same gate as a degree command', () => {
  const flight = {
    ...cfg,
    servoBench: true,
    initialPayload: { L: 5, R: 5 },
    servoGates: { left: { port: 3, closed: 0, open: 110 }, right: { port: 6, closed: 0, open: 110 } } as const,
    servoCurves: { 3: { min: 490, max: 2550 }, 6: { min: 2550, max: 490 } },
  };
  const result = simulate('drone.servoReleaseDual(PORT3, 1748, PORT6, 2550); delay(500); drone.servoReleaseDual(PORT3, 490, PORT6, 1292); delay(500);', flight, 0);
  const states = result.events.filter(event => event.gatePositions).map(event => event.gatePositions);
  assert.deepEqual(states, [{ 1: 1, 4: 0 }, { 1: 0, 4: 1 }]);
  const drops = result.events.filter(event => event.kind === 'drop');
  assert.equal(drops.reduce((n, event) => n + (event.from?.L ?? 0), 0), 5);
  assert.equal(drops.reduce((n, event) => n + (event.from?.R ?? 0), 0), 5);
});

test('dual calibration limits each recorded angle independently for angle and PWM commands', () => {
  const gates = {
    left: { port: 3, closed: 0, open: 110, drops: { 68: 5 } },
    right: { port: 6, closed: 0, open: 110, drops: { 52: 7, 1: 20 } },
  } as const;
  assert.deepEqual(readServoTuneSettings({ gates }).gates, gates);
  const source = 'drone.servoAngle(PORT3, 68); drone.servoRelease(PORT6, 1085); delay(900); drone.servoAngle(PORT6, 1); delay(900);';
  const result = simulate(source, { ...cfg, servoBench: true, initialPayload: { L: 10, R: 10 }, servoGates: gates }, 0);
  const drops = result.events.filter(event => event.kind === 'drop');
  assert.equal(drops.reduce((sum, event) => sum + (event.from?.L ?? 0), 0), 5);
  assert.equal(drops.filter(event => event.t < 900).reduce((sum, event) => sum + (event.from?.R ?? 0), 0), 7);
  assert.equal(drops.reduce((sum, event) => sum + (event.from?.R ?? 0), 0), 10);
});


test('Studio free field I2 retains eight outlets and only releases on the selected port', () => {
  const mission = templates.find(item => item.slug === 'local-template-duel-8-blue')!;
  const flight = blueStage8Practice(buildScenarioConfig(mission.config),'i2');
  const practice = {...flight, duel:undefined, stage8Rig:undefined, practiceI2:true, servoBench:true};
  const left = 'drone.servoAngle(PORT3, 49); delay(1000); drone.servoAngle(PORT3,90);';
  const right = 'drone.servoAngle(PORT6, 131); delay(1000); drone.servoAngle(PORT6,90);';
  const empty = simulate(left,{...practice,initialPayload:twinPayload(false)},0);
  assert.equal(empty.events.some(e=>e.kind==='drop'),false);
  const first = simulate(left,{...practice,initialPayload:twinPayload(true)},0);
  assert.deepEqual(first.payloadRemaining.stage8Tubes,[5,5,0,0,5,5,5,5]);
  const second = simulate(right,{...practice,initialPayload:first.payloadRemaining},0);
  assert.deepEqual(second.payloadRemaining.stage8Tubes,[5,5,0,0,0,0,5,5]);
});
