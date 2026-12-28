import { defaultConfig, type StudioConfig } from './catalog';
import { readConfig } from './program';
import { applyArduinoConfig } from './arduino-project';
import { isSwitch } from './flight-rules';

export const stable = {
  low: true,
  takeoffXy: true,
  heightXy: true,
  calibration: true,
  recovery: true,
  buzzer: true,
  logResets: true,
  logEvents: true,
  stableMs: 2500,
  timeoutMs: 30000,
};
export type FcProfile = typeof stable;
export type FcMode = 'install' | 'restore' | 'custom';
export type FcCapabilities = { stable: boolean; factoryBackup: boolean; custom: boolean };
export type FcDiagnostics = { pilot: boolean; flow: boolean; safe: boolean; events: string };
export type FcStatus = {
  serial: string;
  hash: string;
  state: 'studio' | 'stock' | 'custom' | null;
  profile: FcProfile | null;
  capabilities: FcCapabilities;
  diagnostics: FcDiagnostics;
  backups: string[];
};
export type FcFlashPlan = {
  serial: string;
  currentHash: string;
  action: FcMode | 'backup' | 'rollback';
  backupId?: string;
  profile?: FcProfile;
};
// A ready-made image never inherits the Custom draft, even after switching views.
export function fcFlashPlan(
  fc: Pick<FcStatus, 'serial' | 'hash'>,
  action: FcFlashPlan['action'],
  draft: FcProfile,
  backupId?: string,
): FcFlashPlan {
  return {
    serial: fc.serial,
    currentHash: fc.hash,
    action,
    ...(action === 'custom' ? { profile: { ...draft } } : {}),
    ...(action === 'rollback' ? { backupId } : {}),
  };
}

export type Field = {
  key: string;
  group: string;
  th: string;
  en: string;
  initial: number;
  min: number;
  max: number;
  step: number;
  unit: string;
};
export const extraFields: Field[] = [];
function add(
  group: string,
  key: string,
  th: string,
  en: string,
  initial: number,
  min = 0,
  max = 1,
  unit = '',
  step = 1,
) {
  extraFields.push({ key, group, th, en, initial, min, max, step, unit });
}
const directions = { FWD: 'หน้า', BACK: 'หลัง', LEFT: 'ซ้าย', RIGHT: 'ขวา' };
for (const [key, th] of Object.entries(directions))
  add('motion', 'scale' + key, 'ตัวคูณเวลาบิน' + th, key + ' time multiplier', 100, 50, 150, '%');
add('motion', 'brake', 'รอให้นิ่งหลังเบรกแนวราบ', 'Pause after horizontal braking', 0);
add('motion', 'brakeWait', 'เวลารอหลังเบรก', 'Brake settling time', 400, 0, 3000, 'ms', 50);
add('yaw', 'smartYaw', 'ใช้ Smart Yaw เมื่อเรียก smartYaw', 'Smart Yaw correction', 1);
add('outputs', 'debugKey', 'รายงานปุ่มรีโมตทาง Serial', 'Serial remote key logging', 0);
add('outputs', 'debugMission', 'รายงานสถานะภารกิจทาง Serial', 'Serial mission status', 0);
add('motion', 'speed', 'ความเร็วเริ่มต้น', 'Default move speed', 2, 1, 3);
add('motion', 'settle', 'เวลาหยุดหลัง fw / bw / ml / mr', 'Pause after short moves', 400, 0, 3000, 'ms', 50);
add('motion', 'calibrate', 'ปรับเทียบก่อนเรียก takeOff', 'Calibrate before takeOff', 0);
add('motion', 'calDelay', 'เวลารอหลังปรับเทียบ', 'Calibration wait', 3000, 3000, 10000, 'ms', 100);
add('motion', 'liftWait', 'เวลารอหลังขึ้นบิน', 'Takeoff wait', 0, 0, 10000, 'ms', 100);
add('motion', 'liftHeight', 'กำหนดความสูงหลังขึ้นบิน (0 ใช้ค่า FC)', 'Takeoff target (0 uses FC)', 0, 0, 255, 'cm');
add('motion', 'heightWait', 'เวลารอหลังสั่ง setHeight', 'Wait after setHeight', 0, 0, 10000, 'ms', 100);
add('motion', 'startDelay', 'หน่วงหลังเริ่มระบบ', 'Startup delay', 0, 0, 10000, 'ms', 100);
add('outputs', 'led', 'ไฟ LED เมื่อเริ่มระบบ', 'Startup LEDs', 0);
add('outputs', 'count', 'จำนวนดวง', 'LED count', 20, 1, 40);
add('outputs', 'brightness', 'ความสว่างเริ่มต้น', 'Brightness', 24, 0, 255);
add('outputs', 'rgb', 'สลับจาก GRB เป็น RGB', 'Use RGB in place of GRB', 0);
add('outputs', 'flow', 'เอฟเฟกต์ไล่สีเมื่อเริ่มระบบ', 'Startup rainbow flow', 0);
for (const [key, label] of [
  ['red', 'แดง'],
  ['green', 'เขียว'],
  ['blue', 'น้ำเงิน'],
])
  add('outputs', key, label, key, key === 'blue' ? 255 : 0, 0, 255);
add('outputs', 'frame', 'ช่วงเวลาเอฟเฟกต์', 'LED animation interval', 50, 20, 500, 'ms', 5);
add('outputs', 'startBeep', 'จำนวนเสียงเมื่อเริ่มภารกิจ', 'Mission start beeps', 0, 0, 5);
add('outputs', 'endBeep', 'จำนวนเสียงเมื่อจบภารกิจ', 'Mission end beeps', 0, 0, 5);
add('outputs', 'bootBeep', 'จำนวนเสียงเมื่อเปิดเครื่อง', 'Power-on beeps', 0, 0, 5);
add('outputs', 'debug', 'รายงานความสูงทาง Serial', 'Serial height logging', 0);
add('outputs', 'debugMs', 'รอบการส่งข้อมูล', 'Serial interval', 1000, 250, 5000, 'ms', 50);
for (let i = 1; i <= 6; i++) {
  const g = 'port' + i;
  add(g, g + 'Enabled', 'ใช้ค่ารายพอร์ต', 'Per-port calibration', 0);
  add(g, g + 'AngleMin', 'มุมต่ำสุด', 'Minimum angle', 0, 0, 178, '°');
  add(g, g + 'AngleCenter', 'มุมกึ่งกลาง', 'Center angle', 90, 1, 179, '°');
  add(g, g + 'AngleMax', 'มุมสูงสุด', 'Maximum angle', 180, 2, 180, '°');
  add(g, g + 'Min', 'พัลส์ต่ำสุด', 'Minimum pulse', 490, 300, 2999, 'µs');
  add(g, g + 'Center', 'พัลส์กึ่งกลาง', 'Center pulse', 1520, 301, 2999, 'µs');
  add(g, g + 'Max', 'พัลส์สูงสุด', 'Maximum pulse', 2550, 302, 3000, 'µs');
  add(g, g + 'Reverse', 'กลับทิศ', 'Reverse direction', 0);
  add(g, g + 'Grab', 'มุมจับ', 'Grab angle', 90, 0, 180, '°');
  add(g, g + 'Release', 'มุมปล่อย', 'Release angle', 0, 0, 180, '°');
  add(g, g + 'Lift', 'มุมยก', 'Lift angle', 135, 0, 180, '°');
}
for (let i = 1; i <= 12; i++) {
  add(
    'keys',
    'key' + i,
    'ปุ่มจริงที่เรียกภารกิจ ' + i + ' (0 ปิด)',
    'Physical key for mission ' + i + ' (0 off)',
    i,
    0,
    12,
  );
  add('keys', 'double' + i, 'อนุญาตกดสองครั้ง · ' + i, 'Allow double tap · ' + i, 1);
}
export type Extra = Record<string, number>;
export const initialExtra: Extra = Object.fromEntries(extraFields.map((f) => [f.key, f.initial]));
export function validateExtra(input: Extra) {
  const out: Extra = {};
  for (const f of extraFields) {
    const n = input[f.key] === undefined ? f.initial : input[f.key];
    if (!Number.isInteger(n) || n < f.min || n > f.max) throw Error(f.th + ' · ' + f.min + '–' + f.max);
    out[f.key] = n;
  }
  for (let i = 1; i <= 6; i++) {
    const g = 'port' + i;
    if (!(out[g + 'AngleMin'] < out[g + 'AngleCenter'] && out[g + 'AngleCenter'] < out[g + 'AngleMax']))
      throw Error('PORT' + i + ' · Minimum angle < Center angle < Maximum angle');
    if (!(out[g + 'Min'] < out[g + 'Center'] && out[g + 'Center'] < out[g + 'Max']))
      throw Error('PORT' + i + ' · Min < Center < Max');
  }
  const buttons = Array.from({ length: 12 }, (_, i) => out['key' + (i + 1)]).filter(Boolean);
  if (new Set(buttons).size !== buttons.length) throw Error('กำหนดปุ่มรีโมตซ้ำกัน');
  if (out.liftHeight && (out.liftHeight < 25 || out.liftWait < 3000))
    throw Error('กำหนดความสูงตั้งแต่ 25 ซม. และรอขึ้นบินอย่างน้อย 3000 ms');
  return out;
}
export type Profile = {
  version: 1;
  mode: FcMode;
  fc: FcProfile;
  nano: StudioConfig;
  extra: Extra;
  remote: 'install' | 'restore' | 'keep';
};
export function readProfile(raw: unknown): Profile {
  const p = raw as Profile;
  if (
    p?.version !== 1 ||
    !['install', 'restore', 'custom'].includes(p.mode) ||
    !['install', 'restore', 'keep'].includes(p.remote) ||
    !p.fc ||
    !p.extra
  )
    throw Error('ไฟล์โปรไฟล์ไม่ตรงรุ่น');
  if (
    typeof p.extra !== 'object' ||
    Array.isArray(p.extra) ||
    !p.nano ||
    Object.keys(defaultConfig).some((k) => !Object.hasOwn(p.nano, k)) ||
    Object.keys(initialExtra).some((k) => !Object.hasOwn(p.extra, k))
  )
    throw Error('โปรไฟล์ Nano ไม่ครบ');
  const fc = { ...stable };
  for (const k of Object.keys(fc) as (keyof FcProfile)[]) {
    if (typeof p.fc[k] !== typeof fc[k]) throw Error('FC · ' + k);
    Object.assign(fc, { [k]: p.fc[k] });
  }
  if (
    ![2500, 3000, 3500, 4000, 4500, 5000].includes(fc.stableMs) ||
    fc.timeoutMs % 1000 !== 0 ||
    fc.timeoutMs < 10000 ||
    fc.timeoutMs > 30000
  )
    throw Error('FC timing');
  const nano = readConfig(p.nano);
  validateNano(nano);
  return { version: 1, mode: p.mode, fc, nano, extra: validateExtra(p.extra), remote: p.remote };
}

export function validateNano(config: StudioConfig) {
  readConfig(config);
  if (config.SERVO_DEGREE_MIN_PULSE >= config.SERVO_DEGREE_MAX_PULSE) throw Error('Servo · Min < Max');
  if (config.MIN_HEIGHT_CM > 255 || config.LOW_HEIGHT_CM > 255) throw Error('ความสูงเกิน 255 cm');
}

type Files = Record<string, string>;
const marker = '// Studio tuning v1 ';
export function readExtra(files: Files) {
  const source = files['DroneEasy.cpp'] ?? '';
  const markers = source.split('\n').filter((line) => line.startsWith(marker));
  if (markers.length > 1) conflict('DroneEasy.cpp', marker);
  const values = markers.length ? JSON.parse(markers[0].slice(marker.length)) : { ...initialExtra };
  for (const [name, field] of [
    ['studioLedCount', 'count'],
    ['studioLedDefaultBrightness', 'brightness'],
  ]) {
    const matches = Array.from(
      source.matchAll(new RegExp('^[ \t]*constexpr uint8_t ' + name + ' = ([0-9]+);', 'gm')),
    );
    if (matches.length === 1) values[field] = Number(matches[0][1]);
  }
  return validateExtra(values);
}

// Each edit owns an exact fragment. A modified fragment must be resolved by its author.
function fragments(e: Extra) {
  const changes: [string, string, string][] = [];
  const easy = (old: string, next: string) => changes.push(['DroneEasy.cpp', old, next]);
  const protocol = (old: string, next: string) => changes.push(['protocol.cpp', old, next]);
  const smart = 'void DroneEasy::smartYaw(int16_t angle) const { smart_yaw(angle); }';
  easy(
    smart,
    e.smartYaw
      ? smart
      : 'void DroneEasy::smartYaw(int16_t angle) const { yaw_block(angle >= 0 ? 1 : 2, (uint16_t)abs((long)angle)); }',
  );
  const stop = '  poshold(speed);\n  // Up and down (5, 6) are not horizontal moves.';
  protocol(stop, e.brake ? stop + '\n  if (direction <= 4 && !wait(' + e.brakeWait + ')) return;' : stop);
  for (const key of Object.keys(directions)) {
    const scale = e['scale' + key];
    for (const suffix of ['', '_FAST']) {
      const factor = 'distance_cm * MS_PER_CM_' + key + suffix;
      protocol(
        'ms_round(' + factor + ')',
        'ms_round(' + factor + (scale === 100 ? '' : ' * ' + scale + ' / 100.0f') + ')',
      );
    }
  }
  const begin = '  pinMode(PORT5, OUTPUT);';
  const lines = [begin];
  if (e.startDelay) lines.push('  if (!pArduino->wait(' + e.startDelay + ')) return;');
  if (e.led) lines.push(e.flow ? '  ledFlow(PORT5);' : `  ledColor(PORT5, ${e.red}, ${e.green}, ${e.blue});`);
  if (e.bootBeep) lines.push(`  beep(${e.bootBeep});`);
  easy(begin, lines.join('\n'));
  const take = 'void DroneEasy::takeOff() const { pArduino->take_off(); }';
  const lift = [
    e.calibrate ? `pArduino->calibrateAndDelay(${e.calDelay}); if (pArduino->cancelled()) return;` : '',
    'pArduino->take_off();',
    e.liftWait ? `if (!pArduino->wait(${e.liftWait})) return;` : '',
    e.liftHeight ? `if (!pArduino->cancelled()) pArduino->set_height(${e.liftHeight});` : '',
  ].filter(Boolean);
  easy(take, 'void DroneEasy::takeOff() const { ' + lift.join(' ') + ' }');
  const height = 'void DroneEasy::setHeight(int z) const { pArduino->set_height(z);';
  easy(height + ' }', height + (e.heightWait ? ` pArduino->wait(${e.heightWait});` : '') + ' }');
  for (const direction of ['Forward', 'Backward', 'Left', 'Right']) {
    const fn = 'void move' + direction + '(int cm, uint8_t speed = ';
    changes.push(['DroneEasy.hpp', fn + '2)', fn + e.speed + ')']);
    const lowLevel = 'void move_' + direction.toLowerCase() + '_cm(uint16_t distance_cm, uint8_t speed = ';
    changes.push(['protocol.hpp', lowLevel + '2);', lowLevel + e.speed + ');']);
    const prefix = 'pArduino->move_' + direction.toLowerCase() + '_cm(cm);';
    easy(prefix + ' settle(400);', prefix + (e.settle ? ` settle(${e.settle});` : ''));
  }
  easy('studioLedCount = 20;', `studioLedCount = ${e.count};`);
  easy('studioLedDefaultBrightness = 24;', `studioLedDefaultBrightness = ${e.brightness};`);
  easy('NEO_GRB + NEO_KHZ800', e.rgb ? 'NEO_RGB + NEO_KHZ800' : 'NEO_GRB + NEO_KHZ800');
  easy('studioLedLastFrame >= 50)', `studioLedLastFrame >= ${e.frame})`);
  const mission = '  if (!cancelled()) func();';
  protocol(
    mission,
    [
      e.startBeep ? `  if (!cancelled()) beep(${e.startBeep});` : '',
      mission,
      e.endBeep ? `  if (!cancelled()) beep(${e.endBeep});` : '',
    ]
      .filter(Boolean)
      .join('\n'),
  );
  const service = 'void Arduino::service() {\n  serviceAbort();';
  const reports = [
    e.debug ? '    if (heightFresh()) { Serial.print(F("height=")); Serial.println(get_height_cm()); }' : '',
    e.debugKey ? '    Serial.print(F("key=")); Serial.println(m_remoteKey);' : '',
    e.debugMission ? '    Serial.print(F("mission=")); Serial.println(missionActive);' : '',
  ].filter(Boolean);
  protocol(
    service,
    service +
      (reports.length
        ? `\n  static unsigned long reported = 0;
  if (millis() - reported >= ${e.debugMs} && Serial.availableForWrite() >= 48) {
    reported = millis();
${reports.join('\n')}
  }`
        : ''),
  );
  const mapKeys = Array.from({ length: 12 }, (_, i) => i + 1)
    .filter((i) => e['key' + i] !== i)
    .map((i) => `case KEY_${i}: ${e['key' + i] ? 'key = KEY_' + e['key' + i] + '; break;' : 'return;'}`);
  for (const signature of [
    'void Arduino::keyDo(uint8_t key, void (*func)()) {',
    'void Arduino::keyDoTap(uint8_t key, void (*singlePress)(), void (*doublePress)()) {',
  ]) {
    let code = signature;
    if (signature.includes('keyDoTap'))
      for (let i = 1; i <= 12; i++)
        if (!e['double' + i])
          code += `\n  if (key == KEY_${i}) { if (singlePress) keyDo(key, singlePress); return; }`;
    if (mapKeys.length) code += '\n  switch (key) { ' + mapKeys.join(' ') + ' }';
    protocol(signature, code);
  }
  const ports: string[] = [];
  for (let i = 1; i <= 6; i++) {
    const k = 'port' + i;
    if (e[k + 'Enabled'])
      ports.push(
        `    case PORT${i}: angle = constrain(angle,${e[k + 'AngleMin']},${e[k + 'AngleMax']}); return angle <= ${e[k + 'AngleCenter']} ? map(angle,${e[k + 'AngleMin']},${e[k + 'AngleCenter']},${e[k + (e[k + 'Reverse'] ? 'Max' : 'Min')]},${e[k + 'Center']}) : map(angle,${e[k + 'AngleCenter']},${e[k + 'AngleMax']},${e[k + 'Center']},${e[k + (e[k + 'Reverse'] ? 'Min' : 'Max')]});`,
      );
  }
  const single =
    'void release_servo_degree(uint8_t pin, int angle) {\n  release_servo_degree_custom(pin, angle, SERVO_DEGREE_MIN_PULSE, SERVO_DEGREE_MAX_PULSE);';
  const dual =
    'release_dual_servo_degree_custom(pin1, angle1, SERVO_DEGREE_MIN_PULSE, SERVO_DEGREE_MAX_PULSE,\n                                   pin2, angle2, SERVO_DEGREE_MIN_PULSE, SERVO_DEGREE_MAX_PULSE);';
  changes.push([
    'Servo.ino',
    single,
    ports.length
      ? `static int studioPortPulse(uint8_t pin, int angle) {
  angle = constrain(angle, 0, 180);
  switch(pin) {
${ports.join('\n')}
    default: return servoPulseAt(angle, SERVO_DEGREE_MIN_PULSE, SERVO_DEGREE_MAX_PULSE);
  }
}

void release_servo_degree(uint8_t pin, int angle) {
  release_servo_angle(pin, studioPortPulse(pin, angle));`
      : single,
  ]);
  changes.push([
    'Servo.ino',
    dual,
    ports.length
      ? 'release_dual_servo_angle(pin1, studioPortPulse(pin1, angle1), pin2, studioPortPulse(pin2, angle2));'
      : dual,
  ]);
  return changes;
}

function conflict(file: string, key: string): never {
  throw Error(file + ' · ' + key + ' มีการแก้เอง กรุณาตรวจโค้ดก่อนปรับอัตโนมัติ');
}
export function tuneFiles(files: Files, config: StudioConfig, extra: Extra): Files {
  validateNano(config);
  const old = readExtra(files),
    next = validateExtra(extra);
  const before = fragments(old),
    after = fragments(next);
  const updated = { ...files };
  for (const [i, [file, anchor, original]] of before.entries()) {
    const replacement = after[i][2];
    if (original === replacement) continue;
    if (updated[file]?.split(original).length !== 2) conflict(file, anchor.slice(0, 45));
    updated[file] = updated[file].replace(original, () => replacement);
  }
  if (JSON.stringify(old) !== JSON.stringify(next)) {
    const clean = updated['DroneEasy.cpp'].replace(/^\/\/ Studio tuning v1 .*\n/m, '');
    updated['DroneEasy.cpp'] =
      JSON.stringify(next) === JSON.stringify(initialExtra)
        ? clean
        : marker + JSON.stringify(next) + '\n' + clean;
  }
  return applyArduinoConfig(updated, config);
}

export function readEditedConfig(files: Files, current: StudioConfig): StudioConfig {
  const result = { ...current };
  for (const k of Object.keys(defaultConfig) as (keyof StudioConfig)[]) {
    if (isSwitch(k) || k === 'LAND_FINAL_HOLD_MS') continue;
    const source = files[k.startsWith('SERVO_') ? 'Servo.ino' : 'config.hpp'];
    const matches = source?.matchAll(
      new RegExp(
        '^\\s*(?:static\\s+)?(?:constexpr|const)\\s+[\\w ]+\\s+' + k + '\\s*=\\s*([0-9.]+)[fFuUlL]*\\s*;',
        'gm',
      ),
    );
    const values = Array.from(matches ?? []);
    if (values.length !== 1) continue;
    const value = Number(values[0][1]);
    if (!Number.isFinite(value)) continue;
    if (
      value === 0 &&
      ((k === 'LOW_HEIGHT_CM' && !current.LOW_BRAKE_ENABLED) ||
        (k === 'YAW_EXTRA_MS' && !current.YAW_EXTRA_ENABLED) ||
        (k === 'SERVO_PRE_MOVE_DELAY_MS' && !current.SERVO_DELAY_ENABLED) ||
        (k === 'LAND_APPROACH_CM' && (!current.LAND_ASSIST_ENABLED || !current.LAND_APPROACH_ENABLED)))
    )
      continue;
    result[k] = value;
  }
  const final = files['protocol.cpp']?.match(/\/\* studio-final \*\/ (\d+)/);
  if (final) result.LAND_FINAL_HOLD_MS = Number(final[1]);
  return result;
}

export function flightSamples(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rows: number[][] = [];
  for (let i = 0; i + 59 <= bytes.length; i++) {
    if (bytes[i] !== 0xab || bytes[i + 1] !== 0xcd || bytes[i + 2] !== 3) continue;
    const row = Array.from({ length: 14 }, (_, j) => v.getFloat32(i + 3 + 4 * j, true));
    if (row.every(Number.isFinite) && row[0] >= 0 && row.slice(10).every((n) => Math.abs(n) <= 1.01)) {
      rows.push(row);
      i += 58;
    }
  }
  return rows;
}
