import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as Blockly from 'blockly';
import { Language, Parser } from 'web-tree-sitter';
import {
  blockState,
  generate,
  templateState,
  variableState,
  type Shape,
  type State,
} from '../src/language/cpp-blocks';
import { registerBlocks, type VisualBlock } from '../src/language/cpp-block-ui';
import { categories } from '../src/language/cpp-toolbox';
import { buildFirmwareResult } from '../src/studio/build';
import { defaultConfig } from '../src/studio/catalog';
import { readHex } from '../src/studio/serial';
import { timedExample } from '../src/studio/timed-example';
import { previewProgram } from '../src/studio/preview-program';

function signature(state: State) {
  const shape: Shape = state.extraState;
  return [
    state.type,
    shape.kind,
    ...shape.parts
      .map((p) => (p.kind === 'token' ? p.text.replace(/\s/g, '') : p.kind === 'field' ? p.role : p.kind))
      .filter(Boolean),
  ].join(' ');
}

test(
  'the toolbox alone can assemble the timed sketch through Blockly connections',
  { timeout: 90_000 },
  async () => {
    await Parser.init({ locateFile: () => resolve('public/language/web-tree-sitter.wasm') });
    const parser = new Parser();
    parser.setLanguage(await Language.load(resolve('public/language/tree-sitter-cpp.wasm')));
    registerBlocks(Blockly);
    const workspace = new Blockly.Workspace();
    function parse(code: string) {
      const tree = parser.parse(code)!;
      try {
        assert.equal(tree.rootNode.hasError, false, code);
        return blockState(tree.rootNode, code);
      } finally {
        tree.delete();
      }
    }
    const add = (state: State) => Blockly.serialization.blocks.append(state, workspace);
    const print = (block: Blockly.Block) => generate(Blockly.serialization.blocks.save(block)!);
    try {
      const blueprint = parse(timedExample);
      const imported = add(blueprint);
      assert.equal(print(imported), timedExample);
      workspace.clear();
      const library = new Map<string, State>();
      for (const group of categories(false)) {
        for (const item of group.items) {
          const template = templateState(parser, item);
          library.set(signature(template), template);
        }
      }
      // Only use the sketch to select shapes, set individual fields and connect
      // sockets. No source fragments from the sketch enter the new workspace.
      function build(plan: State): Blockly.Block {
        const template = plan.type === 'cpp_program' ? parse('') : library.get(signature(plan));
        assert.ok(template, 'Missing toolbox block: ' + signature(plan));
        const block = add({ ...template, inputs: {}, next: undefined });
        const fields = Object.values(plan.fields ?? {});
        let index = 0;
        const shape: Shape = template.extraState;
        const inputs = Object.values(plan.inputs ?? {});
        let slot = 0;
        for (const part of shape.parts) {
          if (part.kind === 'field') block.setFieldValue(fields[index++], part.name);
          if (part.kind !== 'value' && part.kind !== 'stack') continue;
          const child = inputs[slot++]?.block;
          if (!child) continue;
          const nested = build(child);
          const connection = part.kind === 'value' ? nested.outputConnection : nested.previousConnection;
          assert.ok(block.getInput(part.name)!.connection!.connect(connection!));
        }
        if (plan.next?.block)
          assert.ok(block.nextConnection!.connect(build(plan.next.block).previousConnection!));
        return block;
      }
      const program = build(blueprint);
      const result = print(program);
      parse(result);
      assert.equal(result.replace(/\s/g, ''), timedExample.replace(/\s/g, ''));
      assert.deepEqual(previewProgram(result), previewProgram(timedExample));
      if (process.env.STUDIO_TEST_AVR) {
        const { hex } = await buildFirmwareResult({ source: result }, defaultConfig);
        assert.ok(readHex(hex).length > 1000);
      }
      const blocks: VisualBlock[] = program.getDescendants(false);
      const comparison = blocks.find(
        (b) => b.shape?.kind === 'binary_expression' && print(b) === 'elapsed >= nextLed',
      )!;
      const right = comparison.inputList.filter((i) => i.connection).at(-1)!.connection!;
      right.disconnect();
      assert.throws(() => print(program), /เติมช่อง/);
      const replacement = add(variableState('nextServo'));
      right.connect(replacement.outputConnection!);
      assert.match(print(program), /elapsed >= nextServo/);
      const op = comparison.shape!.parts.find((p) => p.kind === 'field' && p.role === 'binary_expression');
      assert.ok(op?.kind === 'field');
      comparison.setFieldValue('<', op.name);
      assert.match(print(program), /elapsed < nextServo/);

      const product = add(templateState(parser, { value: true, code: '5 * 2' }));
      const socket = product.inputList.find((i) => i.connection)!.connection!;
      socket.disconnect();
      socket.connect(add(templateState(parser, { value: true, code: 'a + b' })).outputConnection!);
      assert.equal(print(product), '(a + b) * 2');
    } finally {
      workspace.dispose();
      parser.delete();
    }
  },
);

test('flight commands keep their names and attach editable waits, time and distance', async () => {
  await Parser.init({ locateFile: () => resolve('public/language/web-tree-sitter.wasm') });
  const parser = new Parser();
  parser.setLanguage(await Language.load(resolve('public/language/tree-sitter-cpp.wasm')));
  registerBlocks(Blockly);
  const workspace = new Blockly.Workspace();
  try {
    const [basics, timed] = categories(false);
    assert.equal(basics.name, 'บินพื้นฐาน');
    assert.equal(timed.items.length, 4);
    const load = (code: string) =>
      Blockly.serialization.blocks.append(templateState(parser, { code }), workspace);
    for (const code of ['drone.autoLand();', 'autoLand();', 'delay(1000);', 'drone.moveForward(100, 2);']) {
      const block = load(code);
      const field = block.inputList.flatMap((input) => input.fieldRow).find((f) => f.name);
      assert.ok(field instanceof Blockly.FieldLabelSerializable);
      assert.equal(field.isClickable(), false);
      assert.equal(generate(Blockly.serialization.blocks.save(block)!), code);
    }
    assert.ok(load('myMission();').inputList[0].fieldRow.some((f) => f instanceof Blockly.FieldTextInput));
    const height = load(basics.items.find((i) => i.code.includes('setHeight'))!.code);
    assert.match(height.toString(), /ความสูง .*120/);
    assert.equal(height.getNextBlock(), null);
    assert.match(height.toString(), /รอ .*1500/);
    const print = (block: Blockly.Block) => generate(Blockly.serialization.blocks.save(block)!);
    height.getInputTargetBlock('WAIT')!.setFieldValue('2100', 'F0');
    assert.equal(print(height), 'drone.setHeight(120);\ndrone.wait(2100);');
    for (const name of ['calibration', 'takeOff', 'posHold', 'setYaw', 'holdHeight']) {
      const template = categories(false)
        .flatMap((g) => g.items)
        .find((i) => i.code.startsWith('drone.' + name + '('))!;
      const command = load(template.code);
      assert.equal(command.getNextBlock(), null);
      assert.ok(command.getInputTargetBlock('WAIT'));
      assert.equal(print(command), template.code);
    }
    if (process.env.STUDIO_TEST_AVR) {
      const route = ['calibration', 'takeOff', 'setHeight', 'posHold', 'autoLand'].map((name) =>
        print(load(basics.items.find((item) => item.code.startsWith('drone.' + name + '('))!.code)),
      );
      const source = [
        '#include "DroneEasy.hpp"',
        'void key1() {', ...route, '}',
        'void setup() { drone.beginDefault(); }',
        'void loop() { drone.onKey1(key1); drone.poll(); }',
      ].join('\n');
      const { hex } = await buildFirmwareResult({ source }, defaultConfig);
      assert.ok(readHex(hex).length > 1000);
    }
    const original =
      'void key1(){ drone.setHeight(h); delay(ms + 10); drone.posHold(2); drone.wait(800); drone.wait(99); }';
    const imported = load(original);
    assert.equal(print(imported), original);
    const pair = imported.getDescendants(false).filter((b) => b.getInput('WAIT'));
    assert.equal(pair.length, 2);
    assert.match(pair[0].toString(), /ms.*10/);
    const single = load('if (ok) drone.setHeight(85);');
    assert.equal(print(single).replace(/\s+/g, ' '), 'if (ok) drone.setHeight(85);');
    single
      .getDescendants(false)
      .find((b) => b.getInput('WAIT'))!
      .getInputTargetBlock('WAIT')!
      .setFieldValue('2200', 'F0');
    assert.match(print(single), /if \(ok\) \{.*setHeight\(85\);\s*drone.wait\(2200\);\s*\}/s);
    const move = load(basics.items.find((i) => i.code.includes('moveForward'))!.code);
    assert.match(move.toString(), /ระยะ .*100 .*สปีด .*2/);
    assert.equal(move.getNextBlock(), null);
    for (const [i, item] of timed.items.entries()) {
      const block = load(item.code);
      assert.ok(block.toString().includes(['เดินหน้า', 'ถอยหลัง', 'ซ้าย', 'ขวา'][i]));
      assert.equal(block.getNextBlock(), null);
      assert.match(block.toString(), /บินนาน .*1000.*หยุดนิ่ง/);
      assert.equal(print(block), item.code);
    }
  } finally {
    workspace.dispose();
    parser.delete();
  }
});
