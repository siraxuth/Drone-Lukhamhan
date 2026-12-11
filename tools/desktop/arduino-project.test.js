import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { strFromU8, unzipSync } from 'fflate';
import { arduinoArchiveFiles, arduinoProjectSources, arduinoSketchName, arduinoSketchSource } from '../../src/studio/arduino-project';
import { downloadStudioBundle } from '../../src/studio/download';
import { parseProgram, printProgram, starter } from '../../src/studio/program';

const code = Object.fromEntries(['DroneEasy.hpp', 'DroneEasy.cpp', 'protocol.hpp', 'protocol.cpp', 'config.hpp', 'Servo.ino', 'ledStrip.hpp', 'ledStrip.cpp'].map(name => [name, '// ' + name]));
code['config.hpp'] = 'const int MIN_HEIGHT_CM = 50;';
code['Servo.ino'] = 'const int SERVO_MOVE_STEPS = 20;';

test('starter and block output expose the required Arduino header', () => {
  expect(starter.startsWith('#include "DroneEasy.hpp"\n')).toBe(true);
  expect(printProgram(parseProgram(starter)).startsWith('#include "DroneEasy.hpp"\n')).toBe(true);
  expect(arduinoSketchSource(starter)).toBe(starter);
});

test('project export includes code, runtime defaults and the selected config without modifying drafts', () => {
  const files = arduinoProjectSources(starter, { ...code, 'src/Custom.cpp': 'void helper() {}' }, { MIN_HEIGHT_CM: 25, SERVO_MOVE_STEPS: 12 });
  expect(files['Main.ino']).toBe(starter);
  expect(files['config.hpp']).toContain('MIN_HEIGHT_CM = 25;');
  expect(files['Servo.ino']).toContain('SERVO_MOVE_STEPS = 12;');
  expect(files['src/Custom.cpp']).toBe('void helper() {}');
  expect(files['StudioSketchDefaults.cpp']).toContain('__attribute__((weak))');
  expect(code['config.hpp']).toContain('= 50;');
  expect(() => arduinoProjectSources(starter, {}, {})).toThrow('ไม่พบ DroneEasy.hpp');
});

test('portable sketch names match their folders, including Thai names and reserved Windows names', () => {
  expect(arduinoSketchName('ภารกิจหลัก')).toBe('DroneStudio');
  expect(arduinoSketchName('My Drone')).toBe('My_Drone');
  expect(arduinoSketchName('CON')).toBe('Drone_CON');
  const bundle = arduinoArchiveFiles([{ name: 'Main.ino', content: starter }, { name: 'DroneEasy.hpp', content: 'header' }, { name: 'Servo.ino', content: 'servo' }], 'servo');
  expect(bundle.name).toBe('servo_1');
  expect(bundle.files.map(file => file.name)).toContain('servo_1/servo_1.ino');
  expect(bundle.files.map(file => file.name)).toContain('servo_1/Servo.ino');
  expect(() => arduinoArchiveFiles([{ name: 'Main.ino', content: starter }], 'test')).toThrow('ทั้งโปรเจกต์');
});

test.each(['ino', 'zip', 'tar.gz', 'tar.xz'])('the %s download includes a complete Arduino project', async format => {
  const nested = `src/${'nested'.repeat(13)}/Config.hpp`;
  const files = arduinoProjectSources(starter, { ...code, [nested]: '// nested header' }, {});
  let blob, saved;
  const oldDocument = globalThis.document;
  const oldCreate = URL.createObjectURL;
  const oldRevoke = URL.revokeObjectURL;
  const anchor = { href: '', download: '', click() { saved = this.download; } };
  globalThis.document = { createElement: () => anchor };
  URL.createObjectURL = value => { blob = value; return 'blob:export-test'; };
  URL.revokeObjectURL = () => {};
  try {
    const filename = await downloadStudioBundle(Object.entries(files).map(([name, content]) => ({ name, content })), format, 'Mission Test');
    expect(filename).toBe(format === 'ino' ? 'Mission_Test-arduino.zip' : `Mission_Test.${format}`);
    expect(saved).toBe(filename);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (format === 'ino' || format === 'zip') {
      const archive = unzipSync(bytes);
      expect(strFromU8(archive['Mission_Test/Mission_Test.ino'])).toBe(starter);
      for (const name of Object.keys(code)) expect(archive[`Mission_Test/${name}`]).toBeDefined();
      expect(archive['Mission_Test/StudioSketchDefaults.cpp']).toBeDefined();
      expect(strFromU8(archive[`Mission_Test/${nested}`])).toBe('// nested header');
    } else {
      const compression = format === 'tar.gz' ? '-z' : '-J';
      const listing = execFileSync('tar', ['-t', '-f', '-', compression], { input: bytes, encoding: 'utf8' }).split('\n');
      expect(listing).toContain('Mission_Test/Mission_Test.ino');
      for (const name of Object.keys(code)) expect(listing).toContain(`Mission_Test/${name}`);
      expect(listing).toContain('Mission_Test/StudioSketchDefaults.cpp');
      expect(listing).toContain(`Mission_Test/${nested}`);
      expect(execFileSync('tar', ['-x', '-O', '-f', '-', compression, 'Mission_Test/Mission_Test.ino'], { input: bytes, encoding: 'utf8' })).toBe(starter);
    }
  } finally {
    globalThis.document = oldDocument;
    URL.createObjectURL = oldCreate;
    URL.revokeObjectURL = oldRevoke;
  }
});
