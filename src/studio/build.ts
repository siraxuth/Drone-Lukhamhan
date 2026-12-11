import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, mkdir, writeFile, readdir, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { validateProjectFiles, validProjectFilename } from '@/language/files';
import { promisify } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import { isCallStep, isIfStep, isRepeatStep, keyName, printStep, remoteBindings, type Mission, type Step } from './program';
import { type StudioConfig } from './catalog';
import { firmwareFiles, openFirmware } from './firmware-bundle';
import { prepareLocalToolchain } from './local-toolchain';

const run = promisify(execFile);
const commandOptions = { timeout: 75_000, maxBuffer: 256 * 1024, windowsHide: true };

/** The desktop installer ships its own arduino-cli and AVR core. Without these paths the
 * app compiled with whatever the machine had, so upload failed on a clean computer. */
async function compiler() {
  const local = process.env.DRONE_STUDIO_LOCAL === '1';
  if (!local && process.env.STUDIO_ARDUINO_CLI) return { cli: process.env.STUDIO_ARDUINO_CLI, options: commandOptions };
  if (!process.env.DRONE_STUDIO_RESOURCES) {
    if (local) throw new Error('ไม่พบเครื่องมือ Arduino ที่ติดตั้งมากับแอป');
    return { cli: 'arduino-cli', options: commandOptions };
  }
  const root = join(process.env.DRONE_STUDIO_RESOURCES, 'arduino');
  const cli = join(root, 'bin', process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli');
  if (!existsSync(cli)) throw new Error('ไม่พบ Arduino CLI ที่ติดตั้งมากับแอป');
  const userData = process.env.DRONE_STUDIO_USER_DATA || tmpdir();
  const data = await prepareLocalToolchain(process.env.DRONE_STUDIO_RESOURCES, userData);
  return { cli, options: { ...commandOptions, env: {
    ...process.env,
    ARDUINO_DIRECTORIES_DATA: data,
    ARDUINO_DIRECTORIES_USER: join(root, 'user'),
    // the install folder may be read only
    ARDUINO_DIRECTORIES_DOWNLOADS: join(userData, 'arduino-downloads'),
  } } };
}
export const fqbn = 'arduino:avr:nano:cpu=atmega328old';
const cliArgs = (args: string[]) => process.env.DRONE_STUDIO_LOCAL !== '1' && process.env.STUDIO_ARDUINO_CONFIG
  ? ['--config-file', process.env.STUDIO_ARDUINO_CONFIG, ...args]
  : args;

const bridge = '#include "DroneEasy.hpp"\nvoid studioService() { pArduino->service(); }\nbool studioCancelled() { return pArduino->cancelled(); }\n';

async function writeIfChanged(path: string, content: string) {
  try { if (await readFile(path, 'utf8') === content) return; }
  catch { /* Create the file on first build. */ }
  await writeFile(path, content, { mode: 0o600 });
}

async function trimBuildCache(cacheRoot: string, activeDirectory: string) {
  const entries = await readdir(cacheRoot, { withFileTypes: true }).catch(() => []);
  const folders = await Promise.all(entries.filter(entry => entry.isDirectory()).map(async entry => {
    const path = join(cacheRoot, entry.name);
    const info = await stat(path).catch(() => null);
    return info ? { path, modified: info.mtimeMs } : null;
  }));
  const recentFolders = folders.filter((folder): folder is NonNullable<typeof folder> => folder !== null)
    .sort((a, b) => b.modified - a.modified);
  for (const folder of recentFolders.slice(8)) {
    if (folder.path !== activeDirectory) await rm(folder.path, { recursive: true, force: true });
  }
}

export function firmwareSketch(missions: Mission[], portable = false) {
  const aborted = portable ? 'studioCancelled()' : 'pArduino->cancelled()';
  const service = portable ? 'studioService()' : 'pArduino->service()';
  const header = portable ? '#include <Wire.h>\n#include <StudioDrone.h>' : '#include "DroneEasy.hpp"';
  const routineName = (mission: Mission) => mission.name ?? keyName(mission);
  const emitStep = (step: Step, depth: number): string[] => {
    const pad = '  '.repeat(depth);
    if (isIfStep(step)) {
      return [
        `${pad}if (${aborted}) return;`,
        `${pad}if (${portable ? '' : 'drone.heightKnown() && '}drone.${step.sensor}() ${step.operator} ${step.value}) {`,
        ...step.then.flatMap(child => emitStep(child, depth + 1)),
        ...(step.otherwise.length ? [`${pad}} else {`, ...step.otherwise.flatMap(child => emitStep(child, depth + 1))] : []),
        `${pad}}`,
      ];
    }
    if (isRepeatStep(step)) {
      return [
        `${pad}for (uint8_t studioRepeat = 0; studioRepeat < ${step.count}; studioRepeat++) {`,
        ...step.steps.flatMap(child => emitStep(child, depth + 1)),
        `${pad}}`,
      ];
    }
    if (isCallStep(step)) return [`${pad}if (${aborted}) return;`, `${pad}${step.name}();`];
    const line = step.name !== 'heightCm' ? printStep(step)
      : portable ? 'Serial.println(drone.heightCm());' : 'if (drone.heightKnown()) Serial.println(drone.heightCm());';
    return [`${pad}if (${aborted}) return;`, `${pad}${line}`];
  };
  const routines = missions.map(mission => {
    const body = mission.steps.flatMap(step => emitStep(step, 1));
    return `static void ${routineName(mission)}() {\n${body.join('\n')}\n}`;
  });
  const userFunctions = [...new Map(missions.flatMap(mission => mission.functions ?? []).map(fn => [fn.name, fn])).values()];
  const helpers = userFunctions.map(fn => `static void ${fn.name}() {\n${fn.steps.flatMap(step => emitStep(step, 1)).join('\n')}\n}`);
  const declarations = [...new Set([...userFunctions.map(fn => fn.name), ...missions.map(routineName)])].map(name => `static void ${name}();`).join('\n');
  const startupSteps = missions.find(mission => mission.setupSteps?.length)?.setupSteps ?? [];
  const startupBody = startupSteps.flatMap(step => emitStep(step, 1)).join('\n');
  return `${header}
${declarations}
${helpers.length ? `${helpers.join('\n\n')}\n` : ''}${routines.join('\n\n')}
void setup() {
  drone.beginDefault();
${startupBody}
}
void loop() {
  ${service};
  drone.ledService();
${remoteBindings(missions, routineName, portable ? '' : undefined)}
}
`;
}

type SketchProgram = Mission[] | { source: string };

// These defaults are linked only when the sketch does not define its own entry points.
const keyHandlers = Array.from({ length: 12 }, (_, index) => index + 1);
const sketchDefaults = `#include "DroneEasy.hpp"
void studioServoTuneService();
${keyHandlers.map(key => `void key${key}() __attribute__((weak));\nvoid key${key}Double() __attribute__((weak));`).join('\n')}

void setup() __attribute__((weak));
void setup() {
  drone.beginDefault();
}

void loop() __attribute__((weak));
void loop() {
  pArduino->service();
  drone.ledService();
${keyHandlers.map(key => `  if (key${key}Double) drone.onKeyTap(Arduino::KEY_${key}, key${key}, key${key}Double);
  else if (key${key}) drone.onKey${key}(key${key});`).join('\n')}
}
`;

export async function readStudioFirmwareFiles() {
  const bundlePath = process.env.STUDIO_FIRMWARE_BUNDLE
    || (process.env.DRONE_STUDIO_RESOURCES && join(process.env.DRONE_STUDIO_RESOURCES, 'firmware', 'studio.avr.aes'))
    || join(process.cwd(), 'firmware', 'studio.avr.aes');
  return openFirmware(await readFile(/* turbopackIgnore: true */ bundlePath));
}

function applyFirmwareOverrides(base: Record<string, string>, overrides?: Record<string, string>) {
  if (!overrides) return base as Record<string,string>;
  validateProjectFiles(overrides);
  const files:Record<string,string> = {...base};
  for (const [name, source] of Object.entries(overrides)) {
    if (name === 'FcAttitudeFrame.hpp' || name === 'GroundRangeGuard.hpp') continue;  // removed; old saves may hold them
    if (!validProjectFilename(name) || typeof source !== 'string' || source.length > 1_000_000) {
      throw new Error(`Invalid firmware source file: ${name}`);
    }
    // Saved copies from before the height relay refer to files and functions that no longer exist.
    const needs = { 'protocol.cpp': 'relayHeight', 'protocol.hpp': 'heightFresh', 'DroneEasy.cpp': 'heightKnown', 'DroneEasy.hpp': 'heightKnown' }[name];
    if (needs && !source.includes(needs)) throw new Error(`${name} เป็นไฟล์รุ่นเก่าที่บันทึกไว้ · เปิดแท็บนี้แล้วกด “คืนไฟล์นี้” (คัดลอกส่วนที่แก้เองออกก่อน)`);
    files[name] = source;
  }
  return files;
}

async function withFirmware<T>(config: StudioConfig, action: (workspace: {
  sketch: string; dir: string; publicHeader: string; cli: string; options: Awaited<ReturnType<typeof compiler>>['options']; servoSource: string;
}) => Promise<T>, firmwareSource?: Record<string, string>, persistent = false, namespace = 'local'): Promise<T> {
  const files = applyFirmwareOverrides(await readStudioFirmwareFiles(), firmwareSource);
  for (const [key, value] of Object.entries(config)) {
    const file = key.startsWith('SERVO_') ? 'Servo.ino' : 'config.hpp';
    const declaration = new RegExp(`(\\b${key}\\s*=\\s*)[^;]+`);
    if (!declaration.test(files[file])) {
      // A saved copy of older firmware source has no low-altitude settings; build it as it is.
      if (key.startsWith('SERVO_') || ['MIN_HEIGHT_CM', 'LOW_HEIGHT_CM', 'LOW_BRAKE_MS', 'LAND_APPROACH_CM', 'LAND_DESCEND_MS'].includes(key)) continue;
      throw new Error('Missing firmware config field');
    }
    files[file] = files[file].replace(declaration, (_, prefix: string) => prefix + String(value));
  }
  const cacheRoot = process.env.DRONE_STUDIO_USER_DATA
    ? join(process.env.DRONE_STUDIO_USER_DATA, 'studio-build-cache')
    : join(tmpdir(), 'drone-studio-build-cache');
  const toolchainManifest = process.env.DRONE_STUDIO_RESOURCES
    ? await readFile(join(process.env.DRONE_STUDIO_RESOURCES, 'arduino', 'toolchain.json'), 'utf8').catch(() => '')
    : '';
  // Keep the build path stable as missions and config values change. Arduino's
  // dependency cache can then rebuild only changed translation units.
  const buildKey = createHash('sha256').update(JSON.stringify({ fqbn, toolchainManifest, namespace, fileNames:Object.keys(files).sort() })).digest('hex').slice(0, 24);
  const dir = persistent ? join(cacheRoot, buildKey) : await mkdtemp(join(tmpdir(), 'drone-studio-'));
  try {
    const sketch = join(dir, 'Studio');
    await mkdir(sketch, { recursive: true });
    await Promise.all(Object.entries(files).map(async ([name,text])=>{const target=join(sketch,name);await mkdir(dirname(target),{recursive:true});await writeIfChanged(target,text);}));
    const publicHeader = files['DroneEasy.hpp'].replace('#include "protocol.hpp"', 'class Arduino;') +
      '\nvoid studioService();\nbool studioCancelled();\nvoid studioServoTuneService();\n';
    const { cli, options } = await compiler();
    return await action({ dir, sketch, publicHeader, cli, options, servoSource: files['Servo.ino'] });
  } finally {
    if (persistent) {
      const now = new Date();
      await utimes(dir, now, now).catch(() => {});
      await trimBuildCache(cacheRoot, dir);
    }
    else await rm(dir, { recursive: true, force: true });
  }
}

export async function buildFirmwareResult(program: SketchProgram, config: StudioConfig, firmwareSource?: Record<string, string>, cacheNamespace = 'local'): Promise<{ hex: string; logs: string[] }> {
  return withFirmware(config, async ({ dir, sketch, cli, options }) => {
    const output = join(dir, 'output');
    await mkdir(output, { recursive: true });
    const source = Array.isArray(program)
      ? firmwareSketch(program)
      : `#include "DroneEasy.hpp"\nvoid studioServoTuneService();\n#line 1 "Main.ino"\n${program.source}\n`;
    await Promise.all([
      writeIfChanged(join(sketch, 'Studio.ino'), source),
      writeIfChanged(join(sketch, 'StudioSketchDefaults.cpp'), sketchDefaults),
    ]);
    const startedAt = performance.now();
    try {
      const result = await run(cli, cliArgs(['compile', '--fqbn', fqbn, '--jobs', process.env.DRONE_STUDIO_LOCAL === '1' ? '2' : '0', '--build-path', join(dir, 'objects'), '--output-dir', output, sketch]), options);
      const logs = [result.stdout, result.stderr].filter(Boolean).join('\n').split(/\r?\n/).filter(Boolean);
      logs.unshift(`Compile time: ${((performance.now() - startedAt) / 1000).toFixed(2)} s`);
      return { hex: await readFile(join(output, 'Studio.ino.hex'), 'ascii'), logs };
    } catch (cause) {
      const error = cause as Error & { stdout?: string; stderr?: string };
      const logs = [error.stdout, error.stderr].filter(Boolean).join('\n').split(/\r?\n/).filter(Boolean);
      logs.unshift(`Compile time: ${((performance.now() - startedAt) / 1000).toFixed(2)} s`);
      throw Object.assign(new Error(error.message), { logs });
    }
  }, firmwareSource, true, cacheNamespace);
}

export async function buildFirmware(missions: Mission[], config: StudioConfig) {
  return (await buildFirmwareResult(missions, config)).hex;
}

export function exportArduino(missions: Mission[], config: StudioConfig) {
  return withFirmware(config, async ({ dir, sketch, cli, options, publicHeader, servoSource }) => {
    const buildPath = join(dir, 'objects');
    const archive = join(dir, 'libDroneStudioRuntime.a');
    await writeFile(join(sketch, 'StudioRuntime.cpp'), bridge);
    await writeFile(join(sketch, 'ServoRuntime.cpp'), `#include "DroneEasy.hpp"\n#include "config.hpp"\n${servoSource}`);
    // The export helper compiles Servo.ino into ServoRuntime.cpp for the precompiled
    // library; don't also let Arduino merge the original .ino into its placeholder sketch.
    await rm(join(sketch, 'Servo.ino'));
    await writeFile(join(sketch, 'Studio.ino'), '#include "DroneEasy.hpp"\nvoid setup() {}\nvoid loop() {}\n');
    const compile = ['compile', '--fqbn', fqbn];
    const { stdout } = await run(cli, cliArgs([...compile, '--show-properties=expanded', sketch]), options);
    const tools = /^compiler\.path=(.+)$/m.exec(stdout)?.[1]?.trim();
    if (!tools) throw new Error('Arduino AVR compiler path was not resolved');
    await run(cli, cliArgs([...compile, '--build-path', buildPath, '--build-property=compiler.cpp.extra_flags=-fno-lto -g0', sketch]), options);
    const objects = ['DroneEasy', 'protocol', 'ledStrip', 'StudioRuntime', 'ServoRuntime'].map(file => join(buildPath, 'sketch', `${file}.cpp.o`));
    await run(join(tools, 'avr-ar'), ['rcs', archive, ...objects], commandOptions);
    const library = zipSync({
      'DroneStudioRuntime/library.properties': strToU8(`name=Drone Studio Runtime
version=1.0.0
author=Lukhamhan Drone Club
maintainer=Lukhamhan Drone Club
sentence=Compiled runtime for an exported Drone Studio mission.
paragraph=Arduino Nano with ATmega328P, using the Studio configuration from export time.
category=Device Control
url=https://drone.dekgp.com
architectures=avr
precompiled=full
includes=StudioDrone.h
`),
      'DroneStudioRuntime/src/StudioDrone.h': strToU8(publicHeader),
      'DroneStudioRuntime/src/ledStrip.hpp': await readFile(join(sketch, 'ledStrip.hpp')),
      'DroneStudioRuntime/src/atmega328p/libDroneStudioRuntime.a': await readFile(archive),
    });
    return zipSync({
      'DroneStudio/DroneStudio.ino': strToU8(firmwareSketch(missions, true)),
      'DroneStudioRuntime.zip': library,
      'README.txt': strToU8(`1. Extract this archive.
2. In Arduino IDE, use Sketch > Include Library > Add .ZIP Library and select DroneStudioRuntime.zip.
3. Open DroneStudio/DroneStudio.ino. Select Arduino Nano with ATmega328P (Old Bootloader) for the club board. Then Verify or Upload.

The .ino contains the editable missions and remote key bindings. The library contains the compiled runtime and its public declarations. Its calibration and settings match the selected Studio profile at export time. Replace the installed DroneStudioRuntime library when changing to an export with different settings. Arduino AVR Boards must already be installed to compile without internet.
`),
    });
  });
}
