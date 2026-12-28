import {effectiveRules,isSwitch,landingSource} from './flight-rules';
import type { StudioConfig } from './catalog';
import { upgradeLegacyServoSources } from './servo-source-upgrade';

export const droneInclude = '#include "DroneEasy.hpp"';

/** Keep legacy snippets usable; complete sketches keep their own includes and line layout. */
export function arduinoSketchSource(source: string) {
  return /^[\t ]*#[\t ]*include[\t ]*[<"]DroneEasy\.hpp[>"]/m.test(source)
    ? source : `${droneInclude}\n\n${source}`;
}

export function applyArduinoConfig(input: Record<string, string>, config: StudioConfig) {
  const files = { ...input };
  const plan=effectiveRules(config);
  if(files['protocol.cpp'] && config.LAND_ASSIST_ENABLED!==undefined)files['protocol.cpp']=landingSource(files['protocol.cpp'],config);
  for (const [key, raw] of Object.entries(config)) {
    if(isSwitch(key)||key==='LAND_FINAL_HOLD_MS')continue;
    const value=key==='LAND_APPROACH_CM'&&!plan.approach||key==='LOW_HEIGHT_CM'&&config.LOW_BRAKE_ENABLED===0?0:
      key==='YAW_EXTRA_MS'?plan.yawExtra:key==='SERVO_PRE_MOVE_DELAY_MS'?plan.servoDelay:raw;
    const file = key.startsWith('SERVO_') ? 'Servo.ino' : 'config.hpp';
    const declaration = new RegExp(`^([ \\t]*(?:static\\s+)?(?:constexpr|const)\\s+[\\w ]+\\s+${key}\\s*=\\s*)([0-9]+(?:\\.[0-9]+)?[fFuUlL]*)(?=\\s*;)`,'gm');
    const matches=Array.from((files[file]??'').matchAll(declaration));
    if(matches.length>1 || (!matches.length && new RegExp(`\\b${key}\\s*=`).test(files[file]??'')))throw Error(file+' · '+key+' มีการแก้เอง กรุณาตรวจโค้ดก่อนปรับอัตโนมัติ');
    if (!declaration.test(files[file] ?? '')) {
      if (key.startsWith('SERVO_') || ['MIN_HEIGHT_CM', 'LOW_HEIGHT_CM', 'LOW_BRAKE_MS', 'LAND_APPROACH_CM', 'LAND_DESCEND_MS'].includes(key)) continue;
      throw new Error(`Missing config field: ${key}`);
    }
    if (parseFloat(matches[0][2]) !== value) files[file] = files[file].replace(declaration, (_, prefix: string) => prefix + String(value));
  }
  return files;
}

const keyHandlers = Array.from({ length: 12 }, (_, index) => index + 1);
// Backward-compatible entry points for old mission-only sketches. Explicit setup/loop win.
export const sketchDefaults = `${droneInclude}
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

export function arduinoProjectSources(source: string, code: Record<string, string>, config: StudioConfig): Record<string, string> {
  for (const required of ['DroneEasy.hpp', 'DroneEasy.cpp', 'protocol.hpp', 'protocol.cpp', 'config.hpp', 'Servo.ino', 'ledStrip.hpp', 'ledStrip.cpp']) {
    if (!(required in code)) throw new Error(`ชุดโค้ดไม่ครบ: ไม่พบ ${required} · โหลดซอร์สโค้ดอีกครั้ง`);
  }
  return {
    ...applyArduinoConfig(upgradeLegacyServoSources(code), config),
    'Main.ino': arduinoSketchSource(source),
    'StudioSketchDefaults.cpp': sketchDefaults,
  };
}

export function arduinoSketchName(title: string) {
  const cleaned = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '').slice(0, 59);
  const name = cleaned || 'DroneStudio';
  return /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name) ? `Drone_${name}` : name;
}

export type ArduinoFile = { name: string; content: string };

export function arduinoArchiveFiles(files: ArduinoFile[], title: string) {
  const base = arduinoSketchName(title);
  let name = base;
  for (let suffix = 1; files.some(file => file.name !== 'Main.ino' && file.name.toLowerCase() === `${name}.ino`.toLowerCase()); suffix++) {
    name = `${base.slice(0, 55)}_${suffix}`;
  }
  if (!files.some(file => file.name === 'Main.ino') || !files.some(file => file.name === 'DroneEasy.hpp')) {
    throw new Error('ต้องส่งออกทั้งโปรเจกต์ รวมสเก็ตช์และ DroneEasy.hpp');
  }
  const entries = files.map(file => {
    if (!/^[\w./-]+$/.test(file.name) || file.name.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error(`ชื่อไฟล์ไม่ถูกต้อง: ${file.name}`);
    }
    const path = file.name === 'Main.ino' ? `${name}.ino` : file.name;
    return { name: `${name}/${path}`, content: file.content };
  });
  return { name, files: entries };
}
