import { LIGHTS_OFF } from '../src/flight/environment';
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
    const copy = readMission(JSON.parse(JSON.stringify(templates.find((t) => t.slug === 'local-template-' + m.slug))));
    assert.deepEqual(copy.config, m.config);
    assert.equal(copy.config.objects.length, 21);
    const flight = buildScenarioConfig(copy.config);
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
  const dup = simulate(red.solution.replace('move_right(125);', '').replace('move_left(125);', ''), cfg);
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
    assert.equal(
      source,
      readFileSync('public/downloads/duel/' + m.slug.replace('local-template-', '') + '.ino', 'utf8'),
    );
    const code = simulatorSource(parseProgram(source), 120, defaultConfig.MIN_HEIGHT_CM);
    const r = simulate(
      code,
      {
        ...buildScenarioConfig(m.config),
        motionMultipliers: {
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
