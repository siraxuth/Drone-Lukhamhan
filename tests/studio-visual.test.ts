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
