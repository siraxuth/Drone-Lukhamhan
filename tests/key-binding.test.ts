import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateBlockProgram } from '../src/flight/block-program';
import { hybridStarter } from '../src/flight/hybrid-program';
import { bindStarterToKey, KEY_FUNCTION_EXAMPLE } from '../src/flight/key-program';
import { parse, parseBlockProgram } from '../src/flight/parser';

const loopBody = (code: string) => /void\s+loop\s*\(\s*\)\s*\{([^}]*)\}/.exec(code)?.[1] ?? '';

test('generated sketches bind keys in loop(), where the real drone can see them', () => {
  const blocks = generateBlockProgram({ selectedKey: 1, scripts: { 1: [{ kind: 'command', command: 'take_off', args: [] }] } });
  const bare = bindStarterToKey('void setup() {\n  take_off();\n}\n');
  const withLoop = bindStarterToKey('void setup() {\n  take_off();\n}\n\nvoid loop() {\n}\n');
  const hybrid = hybridStarter({ config: { requiresPayload: false } } as never);
  for (const code of [blocks, bare, withLoop, hybrid, KEY_FUNCTION_EXAMPLE]) {
    assert.match(loopBody(code), /drone\.onKey\d+\(/, code);
    assert.doesNotMatch(/void setup\(\) \{([^}]*)\}/.exec(code)![1], /onKey/);
    assert.deepEqual(parse(code, 'any').errors, []);
  }
  assert.deepEqual(parse(bare, 'any', 1).calls.map(call => call.name), ['takeOff']);
});

test('blocks read bindings from loop() and still accept older setup() bindings', () => {
  for (const code of [
    'void setup() {\n}\nvoid loop() {\n  drone.poll();\n  drone.onKey2(go);\n}\nvoid go() {\n  take_off();\n}\n',
    'void setup() {\n  drone.beginDefault();\n  drone.onKey2(go);\n}\nvoid loop() {\n}\nvoid go() {\n  take_off();\n}\n',
  ]) {
    const { program, skipped } = parseBlockProgram(code);
    assert.equal(skipped, 0, code);
    assert.deepEqual(program.scripts[2], [{ kind: 'command', command: 'take_off', args: [] }]);
  }
});
