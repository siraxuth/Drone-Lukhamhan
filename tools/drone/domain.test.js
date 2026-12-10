import { test, expect } from 'bun:test';
import 'fake-indexeddb/auto';
import {
  blueprintMass,
  blueprintSchema,
  createModule,
  rcsaBlueprint,
} from '../../src/drone/blueprint';
import { packWorkspace, unpackWorkspace } from '../../src/drone/archive';
import { runPhysical } from '../../src/drone/physical-engine';
import { simulate } from '../../src/flight/engine';
import { buildConfig } from '../../src/flight/config';
import { Parser, Language } from 'web-tree-sitter';
import { sourceTree, printSourceBlock } from '../../src/language/source-tree';
import { resolve } from 'node:path';
test('mass and center of gravity include the actual loaded cargo', () => {
  const blueprint = rcsaBlueprint();
  expect(blueprintMass(blueprint).massKg).toBeCloseTo(0.31);
  const cargo = createModule('cargo', 'cargo');
  cargo.position = [0.1, 0, 0];
  blueprint.modules.push(cargo);
  const mass = blueprintMass(blueprint);
  expect(mass.massKg).toBeCloseTo(0.35);
  expect(mass.center[0]).toBeCloseTo((0.04 * 0.1) / 0.35);
});
test('invalid geometry and duplicated component identities are rejected', () => {
  const drone = rcsaBlueprint();
  drone.modules.push(drone.modules[0]);
  expect(blueprintSchema.safeParse(drone).success).toBe(false);
});
test('archive can round trip a blueprint without depending on local paths', async () => {
  const blueprint = rcsaBlueprint();
  const result = await unpackWorkspace(
    await packWorkspace(blueprint, { workspace: { source: '// original' } }),
  );
  expect(result.blueprint).toEqual(blueprint);
  expect(result.studio.workspace.source).toBe('// original');
});
test('C++ source mapping round trips comments, nested conditions and UTF-16 text exactly', async () => {
  await Parser.init({
    locateFile: () => resolve('public/language/web-tree-sitter.wasm'),
  });
  const parser = new Parser();
  parser.setLanguage(
    await Language.load(resolve('public/language/tree-sitter-cpp.wasm')),
  );
  const source =
    '// โดรน 🚁\n#include "Custom.hpp"\nvoid fly() {\n  for(int i=0;i<3;i++){\n    if(i>1){ drone.takeOff(); } else { delay(100); }\n  }\n}\n// เก็บท้ายไฟล์\n';
  const tree = parser.parse(source);
  const mapped = sourceTree(tree.rootNode, source, 1);
  expect(mapped.error).toBeUndefined();
  expect(mapped.blocks.map(printSourceBlock).join('') + mapped.tail).toBe(
    source,
  );
  tree.delete();
  parser.delete();
});
test('physical simulation produces bounded frames and keeps a balanced quad upright', async () => {
  const drone = rcsaBlueprint();
  const cfg = buildConfig('mission');
  const reference = simulate(
    'void setup(){drone.onKey1(fly);} void fly(){calibration();delay(3000);takeOff();delay(3000);sh(100);delay(1000);autoLand();}',
    cfg,
    0,
    1,
  );
  const run = await runPhysical(drone, reference, cfg);
  expect(run.frames.length).toBeGreaterThan(1);
  expect(
    run.frames.every((f) =>
      [f.x, f.y, f.z, f.pitch, f.roll].every(Number.isFinite),
    ),
  ).toBe(true);
  expect(
    Math.max(...run.frames.map((f) => Math.abs(f.roll ?? 0))),
  ).toBeLessThan(60);
  expect(run.massStartKg).toBeCloseTo(0.31, 2);
}, 30000);

test('custom cargo does not depend on the lesson magazine and loses actual payload mass', async () => {
  const drone = rcsaBlueprint();
  const cargo = createModule('cargo', 'cargo-test');
  cargo.position = [0, -0.06, 0];
  cargo.loaded = 3;
  cargo.capacity = 3;
  cargo.port = 1;
  cargo.pulse = cargo.minPulse;
  drone.modules.push(cargo);
  const cfg = { ...buildConfig('mission'), blueprint: drone };
  const reference = simulate(
    'void setup(){drone.onKey1(test);} void test(){dropAll();delay(2000);}',
    cfg,
    0,
    1,
  );
  expect(reference.events.some((e) => e.actuation?.type === 'mechanism')).toBe(
    true,
  );
  const run = await runPhysical(drone, reference, cfg);
  expect(run.mechanisms.at(-1).modules['cargo-test'].loaded).toBe(0);
  expect(run.massStartKg - run.massEndKg).toBeCloseTo(0.003, 5);
  expect(run.mechanisms.at(-1).particles.length).toBe(3);
});
test('live physics preserves integrators and matches the same uninterrupted flight', async () => {
  const { createPhysicalSession } =
    await import('../../src/drone/physical-engine');
  const drone = rcsaBlueprint();
  const cfg = buildConfig('mission');
  const reference = simulate(
    'void setup(){drone.onKey1(fly);} void fly(){calibration();delay(3000);takeOff();delay(3000);sh(100);delay(500);}',
    cfg,
    0,
    1,
  );
  const full = await runPhysical(drone, reference, cfg);
  const session = await createPhysicalSession(drone, reference, cfg);
  try {
    session.advance(reference, 1000);
    session.advance(reference, 4000);
    const stepped = session.advance(reference);
    expect(stepped.frames).toEqual(full.frames);
  } finally {
    session.dispose();
  }
});
test('archive verifies model content hashes and packs the actual bytes', async () => {
  const { putAsset, getAsset } = await import('../../src/drone/assets');
  const bytes = new Uint8Array(134);
  new DataView(bytes.buffer).setUint32(80, 1, true);
  const hash = Buffer.from(
    await crypto.subtle.digest('SHA-256', bytes),
  ).toString('hex');
  await putAsset({ hash, name: 'example.stl', type: 'stl', bytes });
  const drone = rcsaBlueprint();
  drone.modules.push({ ...createModule('decoration', 'model'), asset: hash });
  const loaded = await unpackWorkspace(await packWorkspace(drone));
  expect(loaded.assets[0].hash).toBe(hash);
  expect((await getAsset(hash)).bytes).toEqual(bytes);
  await expect(
    putAsset({ hash: '0'.repeat(64), name: 'changed.stl', type: 'stl', bytes }),
  ).rejects.toThrow('SHA-256');
});
test('group transforms preserve offsets and leave locked components in place', async () => {
  const { transformGroup } = await import('../../src/drone/transforms');
  const drone = rcsaBlueprint();
  drone.modules[0].group = 'body';
  drone.modules[1].group = 'body';
  const next = transformGroup(drone, 'frame', { position: [0.1, 0, 0] });
  expect(next.modules[1].position[0]).toBeCloseTo(0.1);
  drone.modules[1].locked = true;
  expect(
    transformGroup(drone, 'frame', { position: [0.1, 0, 0] }).modules[1]
      .position,
  ).toEqual(drone.modules[1].position);
});
test('source validation rejects traversal and oversized workspaces', async () => {
  const { validateProjectFiles } = await import('../../src/language/files');
  expect(() => validateProjectFiles({ '../oops.hpp': '' })).toThrow();
  expect(() =>
    validateProjectFiles(
      Object.fromEntries(
        Array.from({ length: 101 }, (_, i) => [`F${i}.hpp`, '']),
      ),
    ),
  ).toThrow();
});

test('legacy JSON projects migrate to an editable package without losing their C++', async () => {
  const { createStudioProject, parseStudioProject } =
    await import('../../src/studio/project-file');
  const { defaultConfig, setupDefaults } =
    await import('../../src/studio/catalog');
  const { defaultServoTuneSettings } =
    await import('../../src/studio/servo-settings');
  const source = '// ต้นฉบับ\nvoid setup(){ delay(10); }\nvoid loop(){}';
  const project = createStudioProject({
    name: 'เดิม',
    workspace: {
      source,
      blockDraft: [],
      config: defaultConfig,
      model: setupDefaults,
      servoTune: defaultServoTuneSettings,
      mode: 'cpp',
      firmwareSource: { 'Custom.hpp': '#pragma once\n' },
    },
  });
  project.version = 1;
  delete project.workspace.blueprint;
  const envelope = await unpackWorkspace(
    new TextEncoder().encode(JSON.stringify(project)),
  );
  const migrated = parseStudioProject(JSON.stringify(envelope.studio));
  expect(migrated.version).toBe(2);
  expect(migrated.workspace.source).toBe(source);
  expect(migrated.workspace.firmwareSource['Custom.hpp']).toBe(
    '#pragma once\n',
  );
});
test('bad syntax reports a map error and incremental edits retain exact Unicode source', async () => {
  const { Edit } = await import('web-tree-sitter');
  await Parser.init({
    locateFile: () => resolve('public/language/web-tree-sitter.wasm'),
  });
  const parser = new Parser();
  parser.setLanguage(
    await Language.load(resolve('public/language/tree-sitter-cpp.wasm')),
  );
  const before = '// 🚁\nvoid f(){delay(10);}\n';
  const old = parser.parse(before);
  const start = before.indexOf('10');
  const after = before.replace('10', '200');
  old.edit(
    new Edit({
      startIndex: start,
      oldEndIndex: start + 2,
      newEndIndex: start + 3,
      startPosition: { row: 1, column: start - 6 },
      oldEndPosition: { row: 1, column: start - 4 },
      newEndPosition: { row: 1, column: start - 3 },
    }),
  );
  const tree = parser.parse(after, old);
  const mapped = sourceTree(tree.rootNode, after, 2);
  expect(mapped.blocks.map(printSourceBlock).join('') + mapped.tail).toBe(
    after,
  );
  const bad = parser.parse('void f(){ if (');
  expect(sourceTree(bad.rootNode, 'void f(){ if (', 3).error).toBeDefined();
  old.delete();
  tree.delete();
  bad.delete();
  parser.delete();
});

test('a live flight waiting on the pad is not prematurely scored as a completed landing', async () => {
  const { evaluatePhysical } = await import('../../src/drone/evaluate');
  const { createPhysicalSession } =
    await import('../../src/drone/physical-engine');
  const drone = rcsaBlueprint();
  const cfg = buildConfig('mission');
  const reference = simulate(
    'void setup(){drone.onKey1(fly);} void fly(){calibration();delay(3000);takeOff();delay(3000);sh(80);}',
    cfg,
    0,
    1,
  );
  const session = await createPhysicalSession(drone, reference, cfg);
  try {
    const result = evaluatePhysical(
      reference,
      session.advance(reference, 125),
      drone,
      cfg,
    );
    expect(result.landedOnPad).toBe(false);
    expect(result.events.some((e) => e.kind === 'land')).toBe(false);
  } finally {
    session.dispose();
  }
});

test('group resizing follows the selected part local axes after rotation', async () => {
  const { transformGroup } = await import('../../src/drone/transforms');
  const drone = rcsaBlueprint();
  const part = drone.modules[0];
  part.group = 'body';
  part.rotation = [0, Math.PI / 2, 0];
  drone.modules[1].group = 'body';
  drone.modules[1].position = [0, 0, 0.1];
  const next = transformGroup(drone, part.id, {
    size: [part.size[0] * 2, part.size[1], part.size[2]],
  });
  expect(next.modules[1].position[2]).toBeCloseTo(0.2);
});

test('custom servo ranges map both ports to the actual configured pulses', async () => {
  const { simulatorSource } =
    await import('../../src/studio/simulator-adapter');
  const source = simulatorSource([
    {
      key: 1,
      doubleTap: false,
      steps: [
        {
          name: 'servoAngleDualCustom',
          args: [1, 90, 500, 2500, 6, 180, 600, 2400],
        },
      ],
    },
  ]);
  const cfg = { ...buildConfig('mission'), blueprint: rcsaBlueprint() };
  const result = simulate(source, cfg, 0, 1);
  const event = result.events.find((e) => e.actuation?.type === 'servo');
  expect(event.actuation.ports).toEqual([
    { port: 1, pulse: 1500 },
    { port: 6, pulse: 2400 },
  ]);
});

test('block color edits preserve the receiver and selected PORT and leave expressions untouched', async () => {
  const { ledColorCommand } = await import('../../src/language/color-command');
  expect(
    ledColorCommand('drone.ledColor(PORT1, 0, 255, 0);').apply('#ff00ff'),
  ).toBe('drone.ledColor(PORT1, 255, 0, 255);');
  expect(
    ledColorCommand('pArduino->ledColor(PORT6, 1, 2, 3);').apply('#ffffff'),
  ).toBe('pArduino->ledColor(PORT6, 255, 255, 255);');
  expect(ledColorCommand('ledColor(1, 2, 3);').hex).toBe('#010203');
  expect(ledColorCommand('drone.ledColor(PORT5, r, g, b);')).toBeNull();
});

test('applying servo calibration preserves classes, comments and unrelated missions', async () => {
  const { appendCppStatement } =
    await import('../../src/language/cpp-mutation');
  await Parser.init({
    locateFile: () => resolve('public/language/web-tree-sitter.wasm'),
  });
  const parser = new Parser();
  parser.setLanguage(
    await Language.load(resolve('public/language/tree-sitter-cpp.wasm')),
  );
  const source =
    '// เก็บทั้งหมด\nstruct Payload { int count = 2; };\nvoid key1(){ drone.takeOff(); return; }\nvoid key2(){ drone.beep(2); }\n';
  const tree = parser.parse(source);
  const mapped = sourceTree(tree.rootNode, source, 1);
  const result = appendCppStatement(
    source,
    mapped,
    'key1',
    'drone.servoRelease(PORT1, 1520);',
  );
  expect(
    result.source.replace('\n  drone.servoRelease(PORT1, 1520);\n', ''),
  ).toBe(source);
  expect(result.source.indexOf('servoRelease')).toBeLessThan(
    result.source.indexOf('return;'),
  );
  tree.delete();
  parser.delete();
});
