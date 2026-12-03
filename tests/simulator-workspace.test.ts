import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readWorkspace } from '../src/flight/workspace';
import { parseBlockProgram } from '../src/flight/parser';
import { blockCommandLineMap, blockProgramKeys, generateBlockProgram } from '../src/flight/block-program';

test('simulator workspace restores code and selected block mode from account data', () => {
  const saved = readWorkspace({
    slug: 'grid-hoops', style: 'parduino', editorMode: 'blocks',
    drafts: { 'grid-hoops': 'void setup() { drone.onKey1(fly); }' },
    blockPrograms: { 'grid-hoops': { selectedKey: 1, scripts: { 1: [{ kind: 'command', command: 'move_forward', args: [420] }] } } },
  });
  assert.equal(saved?.editorMode, 'blocks');
  assert.equal(saved?.style, 'parduino');
  assert.equal(saved?.drafts['grid-hoops'], 'void setup() { drone.onKey1(fly); }');
  assert.deepEqual(saved?.blockPrograms['grid-hoops'].scripts[1]?.[0].args, [420]);
});

test('block programs round-trip each key with its own commands and preserve empty handlers', () => {
  const code = `void setup() {
    drone.onKey1(runKey1);
    drone.onKey2(runKey2);
    drone.onKey11(empty);
  }
  void loop() {}
  void runKey1() {
    calibration();
    delay(3000);
    take_off();
    delay(3000);
    auto_land();
  }
  void runKey2() { auto_land(); }
  void empty() {}
  `;
  const imported = parseBlockProgram(code);
  const { program } = imported;
  assert.equal(imported.skipped, 0);
  assert.deepEqual(blockProgramKeys(program), [1, 2, 11]);
  assert.deepEqual(program.scripts[1]?.map(({ command, args }) => [command, args]), [
    ['calibration', []], ['delay', [3000]], ['take_off', []], ['delay', [3000]], ['auto_land', []],
  ]);
  assert.deepEqual(program.scripts[2], [{ kind: 'command', command: 'auto_land', args: [] }]);
  assert.deepEqual(program.scripts[11], []);

  const generated = generateBlockProgram(program);
  assert.deepEqual(parseBlockProgram(generated), imported);
  const lines = generated.split('\n');
  assert.deepEqual(blockCommandLineMap(program, 2).map((line) => lines[line - 1].trim()), ['auto_land();']);
});

test('a previously saved selected key with no commands remains an empty handler', () => {
  const program = { selectedKey: 2, scripts: {} };
  assert.deepEqual(parseBlockProgram(generateBlockProgram(program)), {
    program: { selectedKey: 2, scripts: { 2: [] } },
    skipped: 0,
  });
});
