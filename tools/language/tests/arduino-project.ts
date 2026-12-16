import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { unzipSync } from 'fflate';
import { arduinoProjectSources } from '../../../src/studio/arduino-project';
import { buildFirmwareResult, fqbn } from '../../../src/studio/build';
import { defaultConfig } from '../../../src/studio/catalog';
import { downloadStudioBundle } from '../../../src/studio/download';
import { openFirmware } from '../../../src/studio/firmware-bundle';
import { prepareLocalToolchain } from '../../../src/studio/local-toolchain';
import { starter } from '../../../src/studio/program';
import { servoExampleCode } from '../../../src/studio/servo-example';
import { defaultServoTuneSettings } from '../../../src/studio/servo-settings';

export async function verifyArduinoProject(resources: string) {
  const ledOnly = 'void setup() { drone.beginDefault(); drone.ledBrightness(PORT5, 24); drone.ledFlow(PORT5); }\nvoid loop() {}';
  for (const source of [starter, starter.replace(/^#include "DroneEasy\.hpp"\n\n/, ''), servoExampleCode({ ...defaultServoTuneSettings, port: 'PORT4' }), ledOnly]) {
    const result = await buildFirmwareResult({ source }, defaultConfig, undefined, 'arduino-starter-regression');
    if (!result.hex.startsWith(':')) throw new Error('The actual starter did not compile');
  }
  for (const header of ['', '#include "DroneEasy.hpp"\n']) {
    try {
      await buildFirmwareResult({ source: `${header}void setup() {}\nvoid loop() {}\nvoid key1(){missing_test_symbol();}` }, defaultConfig, undefined, 'arduino-diagnostic-regression');
      throw new Error('Expected a compiler diagnostic');
    } catch (error) {
      const lines = (error as Error & { logs?: string[] }).logs ?? [];
      if (!lines.some(line => line.includes(`Main.ino:${header ? 4 : 3}:`))) throw error;
    }
  }
  const temporary = await mkdtemp(join(tmpdir(), 'studio-arduino-export-'));
  try {
    const data = await prepareLocalToolchain(resources, temporary);
    const bundle = process.env.STUDIO_FIRMWARE_BUNDLE ?? join(resources, 'firmware', 'studio.avr.aes');
    const code = openFirmware(await readFile(bundle));
    // Reproduce the old project cache: commands ACK, but neither polling hook drives PWM.
    const legacy = {
      ...code,
      'protocol.cpp': code['protocol.cpp'].replace('  studioServoTuneService();\n', ''),
      'DroneEasy.cpp': code['DroneEasy.cpp'].replace('void DroneEasy::poll() const { pArduino->service(); serviceStudioLedStrip(); }', 'void DroneEasy::poll() const { serviceStudioLedStrip(); }'),
    };
    const liveTune = await buildFirmwareResult({ source: servoExampleCode({ ...defaultServoTuneSettings, port: 'PORT4' }) }, defaultConfig, legacy, 'legacy-servo-polling-regression');
    if (!liveTune.hex.startsWith(':')) throw new Error('Legacy saved servo project did not compile');
    const files = arduinoProjectSources(starter, legacy, { ...defaultConfig, MIN_HEIGHT_CM: 30, SERVO_MOVE_STEPS: 17 });
    if (!files['protocol.cpp'].includes('  studioServoTuneService();') || !files['DroneEasy.cpp'].includes('void DroneEasy::poll() const { pArduino->service();')) throw new Error('Export omitted live PWM polling');
    if (!files['protocol.cpp'].includes('studioRestoreLedSetup();\n    studioStartServoRecovery();')) throw new Error('Export omitted setup LED and servo recovery');
    let blob: Blob | undefined;
    const oldDocument = globalThis.document;
    const oldCreate = URL.createObjectURL;
    const oldRevoke = URL.revokeObjectURL;
    try {
      globalThis.document = { createElement: () => ({ click() {}, download: '', href: '' }) } as unknown as Document;
      URL.createObjectURL = value => { blob = value as Blob; return 'blob:arduino-test'; };
      URL.revokeObjectURL = () => {};
      await downloadStudioBundle(Object.entries(files).map(([name, content]) => ({ name, content })), 'ino', 'Actual Arduino');
    } finally {
      globalThis.document = oldDocument;
      URL.createObjectURL = oldCreate;
      URL.revokeObjectURL = oldRevoke;
    }
    if (!blob) throw new Error('Arduino project download is empty');
    const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    for (const [name, bytes] of Object.entries(archive)) {
      const target = join(temporary, name);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
    }
    const sketch = join(temporary, 'Actual_Arduino');
    if (await readFile(join(sketch, 'Actual_Arduino.ino'), 'utf8') !== starter) throw new Error('Export changed the visible sketch');
    const cli = join(resources, 'arduino/bin', process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
    // Plain Arduino CLI, an empty user library directory, and no Studio preprocessing.
    const result = await promisify(execFile)(cli, ['compile', '--fqbn', fqbn, '--output-dir', join(temporary, 'output'), sketch], {
      timeout: 75_000, maxBuffer: 256 * 1024, windowsHide: true,
      env: { ...process.env, ARDUINO_DIRECTORIES_DATA: data, ARDUINO_DIRECTORIES_USER: join(temporary, 'empty-user'), ARDUINO_DIRECTORIES_DOWNLOADS: join(temporary, 'downloads'), ARDUINO_NETWORK_PROXY: 'http://127.0.0.1:9' },
    });
    if (/Downloading|Error initializing instance/.test(result.stdout + result.stderr)) throw new Error('Export needed missing dependencies');
    if (!(await readFile(join(temporary, 'output/Actual_Arduino.ino.hex'), 'utf8')).startsWith(':')) throw new Error('Plain Arduino export did not compile');
    console.log('Actual starter, legacy servo polling repair, source diagnostics and downloaded full Arduino project passed. No upload performed.');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
