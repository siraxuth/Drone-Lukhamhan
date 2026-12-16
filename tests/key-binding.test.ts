import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateBlockProgram } from '../src/flight/block-program';
import { hybridStarter } from '../src/flight/hybrid-program';
import { bindStarterToKey, SIMPLE_FLIGHT_EXAMPLE } from '../src/flight/key-program';
import { simulate } from '../src/flight/engine';
import { buildScenarioConfig } from '../src/flight/config';
import { parse, parseBlockProgram } from '../src/flight/parser';
import { getScenarios } from '../src/lib/scenario-data';
import { scenarioSeeds } from '../src/lib/scenario-seeds';
import { gradeCode } from '../src/learn/grade';

test('simulator starters and block output register their keys in setup()', () => {
  const blocks = generateBlockProgram({ selectedKey: 1, scripts: { 1: [{ kind: 'command', command: 'take_off', args: [] }] } });
  const bare = bindStarterToKey('void setup() {\n  take_off();\n}\n');
  const withLoop = bindStarterToKey('void setup() {\n  take_off();\n}\n\nvoid loop() {\n}\n');
  const hybrid = hybridStarter({ config: scenarioSeeds[0].config } as Parameters<typeof hybridStarter>[0]);
  for (const code of [blocks, bare, withLoop, hybrid, SIMPLE_FLIGHT_EXAMPLE]) {
    assert.match(code, /void setup\(\) \{\n  onKey\d+\(/);
    assert.match(code, /void loop\(\) \{\s*\}/);
    assert.doesNotMatch(code, /drone\.onKey/);
    assert.deepEqual(parse(code, 'any').errors, []);
  }
  assert.deepEqual(parse(bare, 'any', 1).calls.map(call => call.name), ['takeOff']);
  assert.deepEqual(parse(bare, 'any', 2).calls.map(call => call.name), ['autoLand']);
});

test('blocks read bare bindings and keep accepting existing prefixed sketches', () => {
  for (const code of [
    'void setup() { onKey2(go); }\nvoid loop() {}\nvoid go() { take_off(); }',
    'void setup() {}\nvoid loop() { drone.poll(); drone.onKey2(go); }\nvoid go() { take_off(); }',
    'void setup() { drone.beginDefault(); drone.onKey2(go); }\nvoid loop() {}\nvoid go() { take_off(); }',
  ]) {
    const { program, skipped } = parseBlockProgram(code);
    assert.equal(skipped, 0, code);
    assert.deepEqual(program.scripts[2], [{ kind: 'command', command: 'take_off', args: [] }]);
  }
});

test('the shared flight example flies and converts to blocks', () => {
  const config = { pattern: 'blank' as const, event: 'mission' as const, objects: [] };
  const result = simulate(SIMPLE_FLIGHT_EXAMPLE, buildScenarioConfig(config), 0, 1);
  assert.equal(result.landedOnPad, true);
  assert.deepEqual(result.events.filter(event => event.kind === 'error'), []);
  assert.equal(gradeCode(SIMPLE_FLIGHT_EXAMPLE, config, 0, ['takeOff', 'fw', 'autoLand']).passed, true);

  const { program, skipped } = parseBlockProgram(SIMPLE_FLIGHT_EXAMPLE);
  assert.equal(skipped, 0);
  assert.equal(program.scripts[1]?.length, 10);
  assert.deepEqual(program.scripts[2], [{ kind: 'command', command: 'auto_land', args: [] }]);
  const bare = 'calibration(); delay(3000); take_off(); delay(3000); auto_land();';
  assert.equal(parseBlockProgram(bare).skipped, 0);
  assert.equal(simulate(bare, buildScenarioConfig(config)).landedOnPad, true);
});

test('built-in challenges share the wrapper, including those with older key bindings or deliberate bugs', async () => {
  const previousLocalMode = process.env.DRONE_STUDIO_LOCAL;
  process.env.DRONE_STUDIO_LOCAL = '1';
  try {
    const scenarios = await getScenarios();
    assert.ok(scenarios.length > scenarioSeeds.length);
    for (const { starter, slug } of scenarios) {
      assert.match(starter, /void setup\(\) \{\n  onKey1\(runMission\);\n  onKey2\(land\);\n\}/, slug);
      assert.match(starter, /void loop\(\) \{\n\}/, slug);
      assert.equal(bindStarterToKey(starter), starter, slug);
      assert.deepEqual(parse(starter, 'full', 2).calls.map(call => call.name), ['autoLand'], slug);
    }
    assert.match(scenarios.find(scenario => scenario.slug === 'first-hoop')!.starter, /ถอยกลับฐาน/);
  } finally {
    if (previousLocalMode === undefined) delete process.env.DRONE_STUDIO_LOCAL;
    else process.env.DRONE_STUDIO_LOCAL = previousLocalMode;
  }
});
