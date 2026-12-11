import { buildFirmwareResult } from '../../../src/studio/build';
import { defaultConfig } from '../../../src/studio/catalog';
import { resolve, join } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { verifyArduinoProject } from './arduino-project';
const desktop = process.argv.includes('--desktop');
function assertOfflineLogs(logs: string[]) {
  if (desktop && logs.some(line => /Downloading|Error initializing instance|read-only file system/i.test(line))) {
    throw new Error(`Bundled compiler failed offline initialization:\n${logs.join('\n')}`);
  }
}
const data = desktop ? await mkdtemp(join(tmpdir(), 'studio-compile-desktop-')) : undefined;
if (desktop) {
  delete process.env.STUDIO_ARDUINO_CLI;
  delete process.env.STUDIO_ARDUINO_CONFIG;
  process.env.DRONE_STUDIO_RESOURCES = resolve('.desktop-resources');
  process.env.DRONE_STUDIO_USER_DATA = data;
} else {
  process.env.STUDIO_ARDUINO_CLI = resolve('.desktop-resources/arduino/bin/arduino-cli');
  process.env.STUDIO_ARDUINO_CONFIG = resolve('.desktop-resources/arduino/arduino-cli.yaml');
}
try {
  await verifyArduinoProject(resolve('.desktop-resources'));
  const result=await buildFirmwareResult({source:'#include "Custom.hpp"\n#include <math.h>\nvoid setup(){drone.beginDefault();customColor();for(int i=0;i<3;i++){float r=127.5*(sin(i*.01)+1);drone.ledColor(PORT5,(int)r,255,0);delay(10);}}\nvoid loop(){drone.poll();}\n'},defaultConfig,{'Custom.hpp':'#pragma once\nvoid customColor();\n','src/Custom.cpp':'#include "../DroneEasy.hpp"\n#include "../Custom.hpp"\nvoid customColor(){drone.ledColor(PORT5,0,255,0);}\n'},'workspace-integration-test');
  if(!result.hex.startsWith(':'))throw new Error('Arduino build did not produce Intel HEX');
  assertOfflineLogs(result.logs);
  console.log(result.logs.filter(line=>/Compile time|Sketch uses|Global variables/.test(line)).join('\n'));
  console.log('Multi-file C++ compiled for the real Nano toolchain; no upload was performed.');

  // The restored 1.14 Blockly editor still generates missions through printProgram.
  // Exercise the same parser/build path as the blocks upload API, not only raw C++.
  const { parseProgram, printProgram } = await import('../../../src/studio/program');
  const blockSource = printProgram([
    { key: 1, doubleTap: false, setupSteps: [{ name: 'beginDefault', args: [] }, { name: 'beep', args: [3] }], steps: [
      { name: 'ledColor', args: [5, 0, 255, 0] },
      { name: 'servoRelease', args: [1, 1520] },
      { name: 'calibration', args: [] },
      { name: 'wait', args: [3000] },
      { name: 'takeOff', args: [] },
      { name: 'wait', args: [3000] },
      { name: 'setHeight', args: [30] },
      { name: 'posHold', args: [] },
      { name: 'autoLand', args: [] },
    ] },
    { key: 1, doubleTap: true, steps: [{ name: 'ledColor', args: [5, 255, 0, 0] }] },
  ]);
  const blocks = await buildFirmwareResult(parseProgram(blockSource), defaultConfig, undefined, 'legacy-blocks-integration-test');
  if (!blocks.hex.startsWith(':')) throw new Error('Blockly build did not produce Intel HEX');
  assertOfflineLogs(blocks.logs);
  console.log(blocks.logs.filter(line => /Compile time|Sketch uses|Global variables/.test(line)).join('\n'));
  console.log('Legacy Blockly missions compiled for the real Nano toolchain; no upload was performed.');

  // Compile exactly the C++ visible in Studio; switching between blocks and Code must
  // not rewrite setup(), key bindings or user-edited files at compile time.
  const visibleBlocks = await buildFirmwareResult({ source: blockSource }, defaultConfig, undefined, 'visible-blocks-integration-test');
  if (!visibleBlocks.hex.startsWith(':')) throw new Error('Visible Blockly C++ did not produce Intel HEX');
  assertOfflineLogs(visibleBlocks.logs);
  console.log(visibleBlocks.logs.filter(line => /Compile time|Sketch uses|Global variables/.test(line)).join('\n'));
  console.log(`${desktop ? 'Bundled desktop' : 'Configured web'} compiler passed: multi-file C++, legacy missions and visible Blockly C++.`);
} finally {
  if (data) await rm(data, { recursive: true, force: true });
}
