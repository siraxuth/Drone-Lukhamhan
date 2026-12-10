import { buildFirmwareResult } from '../../../src/studio/build';
import { defaultConfig } from '../../../src/studio/catalog';
import { resolve } from 'node:path';
process.env.STUDIO_ARDUINO_CLI=resolve('.desktop-resources/arduino/bin/arduino-cli');
process.env.STUDIO_ARDUINO_CONFIG=resolve('.desktop-resources/arduino/arduino-cli.yaml');
const result=await buildFirmwareResult({source:'#include "Custom.hpp"\n#include <math.h>\nvoid setup(){drone.beginDefault();customColor();for(int i=0;i<3;i++){float r=127.5*(sin(i*.01)+1);drone.ledColor(PORT5,(int)r,255,0);delay(10);}}\nvoid loop(){drone.poll();}\n'},defaultConfig,{'Custom.hpp':'#pragma once\nvoid customColor();\n','src/Custom.cpp':'#include "../DroneEasy.hpp"\n#include "../Custom.hpp"\nvoid customColor(){drone.ledColor(PORT5,0,255,0);}\n'},'workspace-integration-test');
if(!result.hex.startsWith(':'))throw new Error('Arduino build did not produce Intel HEX');
console.log(result.logs.filter(line=>/Compile time|Sketch uses|Global variables/.test(line)).join('\n'));
console.log('Multi-file C++ compiled for the real Nano toolchain; no upload was performed.');
