import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFirmware, exportArduino, firmwareSketch } from '../src/studio/build';
import { defaultConfig, setupDefaults } from '../src/studio/catalog';
import { inspectProgram, parseProgram, printProgram } from '../src/studio/program';
import { flashNano, readHex, readNano } from '../src/studio/serial';
import { firmwareFiles, openFirmware, sealFirmware, type FirmwareFiles } from '../src/studio/firmware-bundle';
import { unzipSync } from 'fflate';
import { simulateStudio } from '../src/studio/simulation';
import { simulatorSource } from '../src/studio/simulator-adapter';
import { parse as parseFlight } from '../src/flight/parser';
import { studioCompletionChoices, studioCompletionContext, studioMemberCommands } from '../src/studio/completion';
import { indexFiles } from '../src/studio/symbols';

describe('Studio C++ completion', () => {
  const declarations = {
    'DroneEasy.hpp': 'class DroneEasy { void calibrationPrivate(); public: void calibration(); void ledRainbow(); protected: void ledReset(); };\nextern DroneEasy drone;',
    'protocol.hpp': 'class Arduino { public: void calibrateAndDelay(int ms); private: void calibrateHidden(); };\nextern Arduino* pArduino;',
    'Auxiliary.cpp': 'namespace { void calibrateInternal() {} }',
    'Main.ino': 'class Helper { public: void calibrateHelper(); };',
  };
  const choices = (before: string, after = '', freeFunction = '') => {
    const symbols = indexFiles({ ...declarations, 'Main.ino': freeFunction + declarations['Main.ino'] });
    const context = studioCompletionContext(before, after);
    if (!context) return [];
    return studioCompletionChoices(context, studioMemberCommands([], symbols), [], symbols, 'Main.ino');
  };

  test('offers public methods only for their own receiver and offers declared free functions by name', () => {
    assert.deepEqual(choices('calibr'), []);
    assert.deepEqual(choices('drone . calibr').map(item => item.name), ['calibration']);
    assert.deepEqual(choices('pArduino -> calibr').map(item => item.name), ['calibrateAndDelay']);
    assert.deepEqual(choices('obj. calibr'), []);
    assert.deepEqual(choices('drone->calibr'), []);
    assert.deepEqual(choices('other.drone.calibr'), []);
    assert.deepEqual(choices('calibr', '', 'void calibrateBench() {}\n').map(item => item.name), ['calibrateBench']);
    assert.equal(choices('dro')[0].insert, 'drone.');
    assert.equal(choices('pArd')[0].insert, 'pArduino->');
  });

  test('replaces the full identifier and keeps the existing argument list and semicolon', () => {
    const before = '  drone.ledRa';
    const after = 'inbowOld(LED_PORT, 24);';
    const context = studioCompletionContext(before, after)!;
    const [item] = choices(before, after);
    const source = before + after;
    assert.equal(source.slice(0, context.start) + item.insert + source.slice(context.end), '  drone.ledRainbow(LED_PORT, 24);');
    assert.equal(choices('drone.ledRa', '();')[0].insert, 'ledRainbow');
    assert.equal(choices('drone.ledRa', ' /* current port */ (LED_PORT);')[0].insert, 'ledRainbow');
    assert.equal(choices('drone.ledRa')[0].insert, 'ledRainbow()');
    const contextWithTerminator = studioCompletionContext('drone.ledRa', ';')!;
    const catalog = [{
      name: 'ledRainbow', owner: 'drone', insert: 'drone.ledRainbow();',
      sig: 'void ledRainbow()', desc: '', group: 'ภารกิจ' as const,
    }];
    assert.equal(studioCompletionChoices(contextWithTerminator, catalog, [], undefined, 'Main.ino')[0].insert, 'ledRainbow()');
  });

  test('does not show code suggestions inside comments or string literals', () => {
    assert.deepEqual(choices('// drone.ledRa'), []);
    assert.deepEqual(choices('/* previous line\n drone.ledRa'), []);
    assert.deepEqual(choices('Serial.print("drone.ledRa'), []);
    assert.equal(choices('/* note */ drone.ledRa')[0].name, 'ledRainbow');
  });
});

describe('Studio program', () => {
  test('keeps unsupported C++ authoritative and reports why Blocks cannot represent it', () => {
    const source = '#include "DroneEasy.hpp"\nvoid setup() { drone.beginDefault(); }\nvoid key1() { for (int i = 0; i < 6000; i++) { drone.ledColor(PORT5, i, 0, 0); delay(10); } }\nvoid loop() { drone.onKey1(key1); }';
    const result = inspectProgram(source);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /บรรทัด/);
    assert.equal(source.includes('for (int i = 0; i < 6000; i++)'), true);
  });

  test('parses the actual starter sketch as a block round trip', () => {
    const source = `#include "DroneEasy.hpp"
void setup() { drone.beginDefault(); drone.ledBrightness(24); }
void key1() { drone.calibrateAndDelay(3000); drone.takeOff(); drone.setHeight(80); if (drone.heightCm() > 100) { drone.posHold(); } else { drone.setHeight(30); } }
void key1Double() { drone.ledColor(PORT5, 255, 0, 0); }
void loop() { drone.onKeyTap(Arduino::KEY_1, key1, key1Double); drone.poll(); }`;
    const missions = parseProgram(source);
    assert.deepEqual(parseProgram(printProgram(missions)), missions);
  });

  test('Studio simulator distinguishes single and double remote taps', () => {
    const missions = parseProgram(`void key1() { drone.beep(1); }
      void key1Double() { drone.beep(2); }
      void loop() { drone.onKeyTap(Arduino::KEY_1, key1, key1Double); }`);
    const simulator = simulatorSource(missions);
    assert.match(simulator, /onKeyTap\(Arduino::KEY_1, studioKey1, studioKey1Double\)/);
    assert.equal(parseFlight(simulator, 'any', 1, 'single').calls.find(call => call.name === 'beep')?.args[0], 1);
    assert.equal(parseFlight(simulator, 'any', 1, 'double').calls.find(call => call.name === 'beep')?.args[0], 2);
  });

  test('round-trips the same commands across C++ and blocks and binds both tap types', () => {
    const missions = parseProgram(`// A flight
      void key2() { drone.takeOff(); drone.wait(1500); drone.moveTimeDir(1, 50, 15.83f); drone.autoLand(); }
      void key2Double() { drone.setPos(-20, +12); }`);
    assert.deepEqual(parseProgram(printProgram(missions)), missions);
    const sketch = firmwareSketch(missions);
    assert.ok(sketch.includes('onKeyTap(Arduino::KEY_2, key2, key2Double)'));
    assert.ok(sketch.includes('if (pArduino->cancelled()) return;'));
  });

  test('maps named original-style handlers in loop and preserves their key choices when round-tripping', () => {
    const missions = parseProgram(`void climb() { drone.up(); }
      void land() { drone.autoLand(); }
      void loop() {
        drone.onKeyTap(Arduino::KEY_4, nullptr, land);
        drone.onKey2(climb);
      }`);
    assert.deepEqual(missions.map(({ key, doubleTap, name }) => ({ key, doubleTap, name })), [
      { key: 4, doubleTap: true, name: 'land' },
      { key: 2, doubleTap: false, name: 'climb' },
    ]);
    assert.deepEqual(parseProgram(printProgram(missions)), missions);
    assert.throws(() => parseProgram('void loop() { drone.onKey1(unknown); }'), /unknown/);
    assert.throws(() => parseProgram('void arm() {} void loop() { drone.onKey1(arm); drone.onKey2(arm); }'), /ซ้ำ/);
  });

  test('firmware bundle rejects the wrong key and modified ciphertext', () => {
    const files = Object.fromEntries(firmwareFiles.map(file => [file, 'fixture text'])) as FirmwareFiles;
    const key = Buffer.alloc(32, 17);
    const bundle = sealFirmware(files, key);
    assert.equal(bundle.includes('fixture text'), false);
    assert.deepEqual(openFirmware(bundle, key), files);
    assert.throws(() => openFirmware(bundle, Buffer.alloc(32, 18)));
    bundle[20] ^= 1;
    assert.throws(() => openFirmware(bundle, key));
  });

  for (const source of [
    '#include <stdio.h>',
    'void key14() { drone.takeOff(); }',
    'void key1() { drone.raw(); }',
    'void key1() { drone.wait(10 + 30); }',
    'void key1() { drone.up(99); }',
    'void key1() { drone.moveForward(20,); }',
  ]) {
    test(`rejects input outside the Studio grammar (${source})`, () => {
      assert.throws(() => parseProgram(source));
    });
  }

  test('changing the real movement multiplier adjusts the elapsed time', () => {
    const [{ steps }] = parseProgram('void key1() { drone.takeOff(); drone.moveForward(100); }');
    const original = simulateStudio(steps, defaultConfig, setupDefaults);
    const changed = simulateStudio(steps, { ...defaultConfig, MS_PER_CM_FWD: 20 }, setupDefaults);
    assert.equal(changed.duration - original.duration, 417);
    assert.ok(changed.frames.at(-1)!.y > original.frames.at(-1)!.y);
  });

  test('builds a valid Nano application with Arduino CLI', { skip: !process.env.STUDIO_TEST_AVR, timeout: 90_000 }, async () => {
    const missions = parseProgram('void key1() { drone.takeOff(); drone.fw(80); drone.smartYaw(90); drone.autoLand(); }');
    const binary = readHex(await buildFirmware(missions, defaultConfig));
    assert.ok(binary.length > 1000);
    assert.ok(binary.length <= 30_720);
  });

  test('exports editable missions with a compiled library', { skip: !process.env.STUDIO_TEST_AVR, timeout: 90_000 }, async () => {
    const missions = parseProgram(`void setup() { drone.beginDefault(); drone.servoRelease(PORT4, 1700); }
void check() { drone.fw(50); }
void loop() { drone.onKey2(check); }`);
    const project = unzipSync(await exportArduino(missions, defaultConfig));
    const sketch = Buffer.from(project['DroneStudio/DroneStudio.ino']).toString();
    const library = unzipSync(project['DroneStudioRuntime.zip']);
    assert.match(sketch, /drone\.onKey2\(check\)/);
    assert.match(sketch, /drone\.servoRelease\(PORT4, 1700\)/);
    assert.ok(library['DroneStudioRuntime/src/atmega328p/libDroneStudioRuntime.a'].length > 1000);
    assert.equal(Object.keys(library).some(name => name.endsWith('.cpp') || name.includes('/protocol.')), false);
  });
});

describe('Studio USB transport', () => {
  test('rejects a damaged HEX record', () => {
    assert.throws(() => readHex(':0100000012EC\n:00000001FF'), /Checksum/);
  });

  test('writes and reads back a full page using word addressing', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const flash = new Uint8Array(256).fill(0xff);
    let offset = 0;
    const readable = new ReadableStream<Uint8Array>({ start(value) { controller = value; } });
    // One write may carry several STK500 commands; answer each like the bootloader does.
    const board = {
      write(bytes: Uint8Array) {
        for (let at = 0; at < bytes.length;) {
          const length = bytes[at] === 0x55 ? 4 : bytes[at] === 0x64 ? 5 + (bytes[at + 1] << 8 | bytes[at + 2]) : bytes[at] === 0x74 ? 5 : bytes.length - at;
          const command = bytes.slice(at, at + length);
          at += length;
          assert.equal(command.at(-1), 0x20);
          let data: number[] = [];
          switch (command[0]) {
            case 0x75: data = [0x1e, 0x95, 0x0f]; break;
            case 0x55: offset = (command[1] | command[2] << 8) * 2; break;
            case 0x64: flash.set(command.slice(4, -1), offset); break;
            case 0x74: data = Array.from({ length: command[2] }, (_, index) => flash[offset + index] ?? 0xff); break;
          }
          controller.enqueue(Uint8Array.of(0x14, ...data, 0x10));
        }
      },
    };
    const writable = new WritableStream<Uint8Array>(board);
    const progress: number[] = [];
    const port = { open: async () => {}, close: async () => {}, setSignals: async () => {}, readable, writable };
    const binary = readHex(':0100000012ED\n:01008000344B\n:00000001FF');
    await flashNano(port, binary, 57600, percent => progress.push(percent));
    assert.deepEqual(flash, binary);
    assert.equal(progress.at(-1), 100);
    // The same board can then be read back for a backup. Streams were locked once, so give the port new ones.
    const again = { ...port,
      readable: new ReadableStream<Uint8Array>({ start(value) { controller = value; } }),
      writable: new WritableStream<Uint8Array>(board) };
    assert.deepEqual(await readNano(again, 57600, () => {}), binary);
  });
});
