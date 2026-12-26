import { isSwitch } from './flight-rules';
import { isServoPortArg } from './servo-ports';
import { commands, defaultConfig, motionConfig, type StudioConfig } from './catalog';

export type CommandStep = { name: string; args: number[] };
export type IfStep = { kind: 'if'; sensor: 'heightCm'; operator: '>' | '>=' | '<' | '<=' | '==' | '!='; value: number; then: Step[]; otherwise: Step[] };
export type RepeatStep = { kind: 'repeat'; count: number; steps: Step[] };
export type CallStep = { kind: 'call'; name: string };
export type Step = CommandStep | IfStep | RepeatStep | CallStep;
export type UserFunction = { name: string; steps: Step[] };
export const isIfStep = (step: Step): step is IfStep => (step as IfStep).kind === 'if';
export const isRepeatStep = (step: Step): step is RepeatStep => (step as RepeatStep).kind === 'repeat';
export const isCallStep = (step: Step): step is CallStep => (step as CallStep).kind === 'call';
export type Mission = { key: number; doubleTap: boolean; name?: string; steps: Step[]; setupSteps?: Step[]; setupOnly?: boolean; functions?: UserFunction[] };
export const maxSourceLength = 1_000_000;
export const previousStarter = `void key1() {
  drone.takeOff();
  drone.wait(2200);
  drone.sh(120);
  drone.fw(100);
  drone.wait(500);
  drone.bw(100);
  drone.autoLand();
}`;
export const starter = `#include "DroneEasy.hpp"

void setup() {
  drone.beginDefault();
}

void loop() {
  drone.onKeyTap(Arduino::KEY_1, key1, key1Double);
  // ตัวอย่างผูกปุ่มอื่น: drone.onKey2(key2); · drone.onKey3(key3);
}

void key1() {
  // ภารกิจตัวอย่างที่รันได้: ขึ้นบิน → ตั้งความสูง → ไปหน้า/กลับ → ลงจอด
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(120);
  drone.fw(100);
  drone.wait(500);
  drone.bw(100);
  drone.autoLand();

  // ตัวอย่างคำสั่งการบินและการเคลื่อนที่จาก DroneEasy.hpp
  // drone.calibration();
  // drone.calibrateAndDelay(3000);
  // drone.settle(400);
  // drone.posHold(2);
  // drone.moveForward(100, 2); · drone.moveBackward(100, 2);
  // drone.moveLeft(100, 2); · drone.moveRight(100, 2);
  // drone.moveFastForward(100, 3); · drone.moveFastBackward(100, 3);
  // drone.moveFastLeft(100, 3); · drone.moveFastRight(100, 3);
  // drone.direction(1, 2); // ทิศ 1–7, ความเร็ว 1–3
  // drone.moveTimeDir(1, 100, 15.83, 2);
  // drone.setYaw(1, 90); // หมุนตามเข็ม 90°
  // drone.up(3, 500); · drone.down(3, 500);
  // drone.setHeight(120); · drone.holdHeight(120, 2);
  // drone.smoothSetHeight(120, 10, 200);

  // ตัวอย่างภารกิจตามความสูงและข้อมูลเซนเซอร์
  // if (drone.heightCm() > 100) { drone.posHold(); } else { drone.setHeight(100); }
  // uint16_t groundCm = 0;
  // drone.ensureShootHeight(); · drone.reachShootHeightStable();
  // drone.reachShootHeightFast(); · drone.reachShootHeightFast2();

  // ตัวอย่างเซอร์โว/ปล่อยบอล — พัลส์และพอร์ตเลือกตามชุดกลไกที่ติดตั้ง
  // drone.servoRelease(PORT3, 1200); // ปิดชุดเซอร์โวช่อง 1/2
  // drone.servoRelease(PORT3, 450);  // ตัวอย่างพัลส์เปิดช่อง
  // drone.servoReleaseDual(PORT3, 450, PORT6, 500); // เปิดสองฝั่งพร้อมกัน
  // release_servo_angle(PORT3, 1200);
  // release_dual_servo_angle(PORT3, 450, PORT6, 500);
  // release_the_ball(); · mission_drop_ch1_ch4(); · mission_drop_ch2_ch3();
  // mission_drop_all();

  // ตัวอย่างท่าบิน กล้อง และอุปกรณ์เสริม
  // drone.rotate(); · drone.circle360();
  // drone.jump(); · drone.jumpEnd();
  // drone.picture(); · drone.videoBegin(); · drone.videoEnd();
  // drone.motor(1, 20); // ทดสอบมอเตอร์หมายเลข 1 ที่ระดับ 20
  // drone.fire_dart_1_only(); · drone.fire_dart_2_only();

  // ตัวอย่างแถบ NeoPixel 20 ดวง · เลือก PORT1–PORT6 ตามช่องที่ต่อสาย
  // drone.ledBrightness(24); // จำกัดความสว่างเริ่มต้น
  // drone.ledColor(PORT5, 255, 0, 0); // แดงทั้งแถบ · เปลี่ยน PORT5 เป็นพอร์ตที่ต่อ LED
  // drone.ledPixel(PORT5, 0, 255, 255, 255); // ตั้งดวงแรก · index ใช้ 0–19
  // drone.ledRainbow(); · drone.ledClear();
  // drone.ledDemo(); // แดง → เขียว → น้ำเงิน → ปิดไฟ
}

void key1Double() {
  // ภารกิจเมื่อกด K1 สองครั้ง — เพิ่มคำสั่งที่ต้องการแล้วคงคำสั่งอื่นเป็น //
  // drone.posHold();
  // drone.picture();
  // drone.servoReleaseDual(PORT3, 450, PORT6, 500);
}`;

const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[fF]?$/;
export const commandAliases: Record<string, string> = {
  delay: 'wait', take_off: 'takeOff', auto_land: 'autoLand', stop_motor: 'stopMotor',
  set_height: 'setHeight', set_heights: 'setHeight', poshold_heights: 'holdHeight',
  move_forward: 'moveForward', move_backward: 'moveBackward', move_left: 'moveLeft', move_right: 'moveRight',
  move_forward_cm: 'moveForward', move_backward_cm: 'moveBackward',
  move_left_cm: 'moveLeft', move_right_cm: 'moveRight', move_forward_fast: 'moveFastForward',
  move_backward_fast: 'moveFastBackward', move_left_fast: 'moveFastLeft', move_right_fast: 'moveFastRight',
  set_direction: 'direction', set_yaw: 'setYaw', poshold: 'posHold', smooth_set_height: 'smoothSetHeight',
  set_pos: 'setPos', circle_360: 'circle360', jump_end: 'jumpEnd', video_begin: 'videoBegin',
  video_end: 'videoEnd', get_height_cm: 'heightCm', move_time_dir: 'moveTimeDir',
  move_forward_time: 'moveForwardTime', move_backward_time: 'moveBackwardTime',
  move_left_time: 'moveLeftTime', move_right_time: 'moveRightTime',
};

export function parseProgram(source: string): Mission[] {
  if (source.length > maxSourceLength) throw new Error('โปรแกรมยาวเกินกำหนด');
  // The flight parser ignores the Arduino sketch header while keeping original line numbers.
  const editorSource = source.replace(/^[\t ]*#include[\t ]*[<"](?:DroneEasy\.hpp|StudioDrone\.h)[>"][\t ]*\r?$/gm, line => ' '.repeat(line.length));
  const token = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|->|\+\+|--|\+=|>=|<=|==|!=|[A-Za-z_]\w*|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[fF]?|[{}().;,:<>=]/y;
  const tokens: { value: string; offset: number }[] = [];
  const fail = (message: string, offset: number): never => {
    const line = source.slice(0, offset).split('\n').length;
    throw new Error(`บรรทัด ${line} · ${message}`);
  };
  while (token.lastIndex < editorSource.length) {
    const offset = token.lastIndex;
    const result = token.exec(editorSource);
    if (!result) fail('พบอักขระที่ Studio ไม่รองรับ', offset);
    const value = result![0];
    if (!/^\s|^\//.test(value)) tokens.push({ value, offset });
  }
  let i = 0;
  const current = () => tokens[i]?.value;
  const error = (message: string): never => fail(message, tokens[i]?.offset ?? source.length);
  const expect = (value: string) => {
    if (current() !== value) error(`ควรพบ ${value}`);
    i++;
  };
  function parseCallTarget() {
    if (current() === 'drone') { i++; expect('.'); }
    else if (current() === 'pArduino') { i++; expect('->'); }
    const name = current() ?? '';
    i++;
    return name;
  }
  const routines = new Map<string, Step[]>();
  const bindings: { key: number; doubleTap: boolean; name: string }[] = [];
  let stepCount = 0;
  let hasLoop = false;
  let hasSetup = false;
  let setupSteps: Step[] = [];

  function parseBindings() {
    if (hasLoop) error('มี loop() มากกว่าหนึ่งตัว');
    hasLoop = true;
    while (current() !== '}') {
      const method = parseCallTarget();
      expect('(');
      if (method === 'service' || method === 'poll') {
        expect(')');
        expect(';');
        continue;
      }
      parseBinding(method);
    }
    expect('}');
  }

  function parseBinding(method: string) {
    let match: RegExpExecArray | null;
    const tap = method === 'onKeyTap' || method === 'keyDoTap';
    if (tap || method === 'onKey' || method === 'keyDo') {
      expect('Arduino'); expect(':'); expect(':');
      match = /^KEY_([1-9]|1[0-2])$/.exec(current() ?? '');
      i++;
      expect(',');
    } else {
      match = /^onKey([1-9]|1[0-2])$/.exec(method ?? '');
    }
    if (!match) error('ผูกได้เฉพาะปุ่ม K1 ถึง K12');
    const key = Number(match![1]);
    const single = current() ?? '';
    i++;
    if (single !== 'nullptr') bindings.push({ key, doubleTap: false, name: single });
    if (tap) {
      expect(',');
      const double = current() ?? '';
      i++;
      if (double !== 'nullptr') bindings.push({ key, doubleTap: true, name: double });
    }
    expect(')');
    expect(';');

  }

  function parseSteps(depth = 0, setup = false): Step[] {
    if (depth > 8) error('if ซ้อนได้ไม่เกิน 8 ชั้น');
    const steps: Step[] = [];
    while (current() !== '}') {
      const offset = tokens[i]?.offset ?? source.length;
      if (current() === 'if') {
        i++;
        expect('(');
        const sensor = parseCallTarget();
        if (!['heightCm', 'get_height_cm'].includes(sensor)) error('if รองรับการตรวจ drone.heightCm() หรือ pArduino->get_height_cm()');
        expect('('); expect(')');
        const operator = current();
        if (!['>', '>=', '<', '<=', '==', '!='].includes(operator ?? '')) error('เงื่อนไขรองรับตัวเปรียบเทียบ >, >=, <, <=, == และ !=');
        i++;
        const raw = current() ?? '';
        if (!numberPattern.test(raw)) error('ค่าความสูงใน if ต้องเป็นตัวเลข');
        const value = Number(raw.replace(/[fF]$/, ''));
        if (!Number.isFinite(value) || value < 0 || value > 500) error('ค่าความสูงต้องอยู่ระหว่าง 0 ถึง 500 ซม.');
        i++;
        expect(')'); expect('{');
        const then = parseSteps(depth + 1);
        expect('}');
        let otherwise: Step[] = [];
        if (current() === 'else') { i++; expect('{'); otherwise = parseSteps(depth + 1); expect('}'); }
        steps.push({ kind: 'if', sensor: 'heightCm', operator: operator as IfStep['operator'], value, then, otherwise });
        continue;
      }
      if (current() === 'for') {
        i++;
        expect('(');
        if (['int', 'long', 'byte', 'uint8_t', 'uint16_t'].includes(current() ?? '')) i++;
        const variable = current();
        if (!variable || !/^[A-Za-z_]\w*$/.test(variable)) error('ระบุตัวนับใน for ไม่ถูกต้อง');
        i++;
        expect('=');
        const start = Number((current() ?? '').replace(/[fF]$/, ''));
        if (start !== 0) error('ลูป for ในบล็อกต้องเริ่มตัวนับที่ 0');
        i++;
        expect(';');
        if (current() !== variable) error('ชื่อตัวนับใน for ต้องตรงกัน');
        i++;
        const operator = current();
        if (operator !== '<' && operator !== '<=') error('ลูป for รองรับ i < จำนวน หรือ i <= จำนวน');
        i++;
        const rawCount = current() ?? '';
        if (!numberPattern.test(rawCount)) error('จำนวนรอบใน for ต้องเป็นตัวเลข');
        const count = Number(rawCount.replace(/[fF]$/, '')) + (operator === '<=' ? 1 : 0);
        i++;
        expect(';');
        if (current() === '++') { i++; if (current() !== variable) error('ชื่อตัวนับใน for ต้องตรงกัน'); i++; }
        else {
          if (current() !== variable) error('ชื่อตัวนับใน for ต้องตรงกัน');
          i++;
          if (current() === '++') i++;
          else if (current() === '+=') { i++; if (current() !== '1') error('for รองรับการเพิ่มตัวนับครั้งละ 1'); i++; }
          else error('for รองรับ i++, ++i หรือ i += 1');
        }
        expect(')');
        expect('{');
        if (!Number.isInteger(count) || count < 0 || count > 100) error('จำนวนรอบใน for ต้องอยู่ระหว่าง 0 ถึง 100');
        const body = parseSteps(depth + 1);
        expect('}');
        steps.push({ kind: 'repeat', count, steps: body });
        continue;
      }
      const method = parseCallTarget();
      if (setup && /^(onKey|keyDo)/.test(method)) {
        expect('(');
        parseBinding(method);
        continue;
      }
      const entry = commands.get(method) ?? commands.get(commandAliases[method] ?? '');
      expect('(');
      if (!entry) {
        expect(')'); expect(';');
        steps.push({ kind: 'call', name: method });
        if (++stepCount > 240) fail('ใช้ได้สูงสุด 240 คำสั่งต่อโปรเจกต์', offset);
        continue;
      }
      const callEnd = tokens.findIndex((token, index) => index >= i && token.value === ')');
      const suppliedArgumentCount = current() === ')' ? 0 : tokens.slice(i, callEnd < 0 ? tokens.length : callEnd).filter(token => token.value === ',').length + 1;
      const legacyLedSignature = (entry.name === 'ledColor' && suppliedArgumentCount === 3)
        || (entry.name === 'ledPixel' && suppliedArgumentCount === 4)
        || (entry.name === 'ledBrightness' && suppliedArgumentCount === 1);
      const args: number[] = [];
      if (current() !== ')') {
        do {
          const index = args.length;
          const raw = current() ?? '';
          const argumentIndex = index + (legacyLedSignature ? 1 : 0);
          const servoPortArg = isServoPortArg(entry!.name, index);
          const ledPortArg = entry!.name.startsWith('led') && index === 0 && !legacyLedSignature;
          const portArg = servoPortArg || ledPortArg;
          const parsedRaw = portArg && /^PORT[1-6]$/.test(raw) ? raw.slice(4) : raw;
          if (!numberPattern.test(parsedRaw)) error(servoPortArg ? 'พอร์ตเซอร์โวใช้ PORT1 ถึง PORT6' : ledPortArg ? 'พอร์ต LED ใช้ PORT1 ถึง PORT6' : 'ใส่ค่าพารามิเตอร์เป็นตัวเลข');
          const argument = entry!.args[argumentIndex];
          const value = Number(parsedRaw.replace(/[fF]$/, ''));
          if (!argument) error('จำนวนพารามิเตอร์เกินที่กำหนด');
          if (portArg && (!Number.isInteger(value) || value < 1 || value > 6)) error(servoPortArg ? 'พอร์ตเซอร์โวใช้ PORT1 ถึง PORT6' : 'พอร์ต LED ใช้ PORT1 ถึง PORT6');
          if (!Number.isFinite(value) || value < argument!.min || value > argument!.max || (!argument!.decimal && !Number.isInteger(value))) {
            error(`${argument!.label} ต้องอยู่ระหว่าง ${argument!.min} ถึง ${argument!.max}`);
          }
          args.push(value);
          i++;
          if (current() !== ',') break;
          i++;
        } while (true);
      }
      expect(')'); expect(';');
      if (legacyLedSignature) args.unshift(5);
      if (entry!.args.slice(args.length).some(argument => !argument.optional)) fail('กรอกพารามิเตอร์ให้ครบ', offset);
      steps.push({ name: entry!.name, args });
      if (++stepCount > 240) fail('ใช้ได้สูงสุด 240 คำสั่งต่อโปรเจกต์', offset);
    }
    return steps;
  }

  while (current() !== undefined) {
    expect('void');
    const name = current() ?? '';
    if (!/^[A-Za-z][A-Za-z_0-9]{0,63}$/.test(name) || name === 'nullptr') error('ตั้งชื่อฟังก์ชันด้วยตัวอักษรอังกฤษ ตัวเลข หรือ _');
    i++;
    expect('(');
    expect(')');
    expect('{');
    if (name === 'loop') {
      parseBindings();
      continue;
    }
    if (name === 'setup') {
      if (hasSetup) error('มี setup() มากกว่าหนึ่งตัว');
      hasSetup = true;
      const steps = current() === '}' ? [] : parseSteps(0, true);
      const allowed = (step: Step): boolean => {
        if (isIfStep(step)) return step.then.every(allowed) && step.otherwise.every(allowed);
        if (isRepeatStep(step)) return step.steps.every(allowed);
        if (isCallStep(step)) return step.name === 'beginDefault' || step.name === 'begin';
        return step.name.startsWith('led') || step.name.startsWith('servo') || step.name === 'beep' || step.name === 'wait';
      };
      const blocked = steps.find(step => !allowed(step));
      if (blocked) {
        const label = 'name' in blocked ? `${blocked.name}()` : 'คำสั่งใน if/for';
        error(`setup() ใช้ได้เฉพาะเริ่มระบบ, LED, servo, beep และ wait · ย้าย ${label} ไปไว้ในฟังก์ชันที่ผูกกับปุ่ม เช่น key1()`);
      }
      setupSteps = steps.filter(step => !isCallStep(step) || !['beginDefault', 'begin'].includes(step.name));
      expect('}');
      continue;
    }
    if (routines.has(name)) error('ชื่อฟังก์ชันซ้ำ');
    const steps = parseSteps();
    expect('}');
    routines.set(name, steps);
  }

  if (!hasLoop && !bindings.length) {
    for (const name of routines.keys()) {
      const match = /^key([1-9]|1[0-2])(Double)?$/.exec(name);
      if (!match) continue;
      bindings.push({ key: Number(match![1]), doubleTap: Boolean(match![2]), name });
    }
  }
  if (!bindings.length && !setupSteps.length) error('เพิ่ม loop() เพื่อผูกภารกิจกับปุ่ม หรือใส่คำสั่ง LED ใน setup() เพื่อทดสอบตอนเริ่มบอร์ด');
  if (!bindings.length && setupSteps.length) {
    const startupName = 'studioSetup';
    routines.set(startupName, []);
    bindings.push({ key: 1, doubleTap: false, name: startupName });
  }
  const usedKeys = new Set<string>();
  const usedNames = new Set<string>();
  const missions = bindings.map(({ key, doubleTap, name }) => {
    const steps = routines.get(name);
    if (!steps) error(`ไม่พบฟังก์ชัน ${name}`);
    const id = keyName({ key, doubleTap });
    if (usedKeys.has(id) || usedNames.has(name)) error('ปุ่มหรือฟังก์ชันมีการผูกซ้ำ');
    usedKeys.add(id);
    usedNames.add(name);
    return { key, doubleTap, ...(name !== id && { name }), steps: steps!, ...(setupSteps.length ? { setupSteps } : {}), ...(name === 'studioSetup' ? { setupOnly: true } : {}) };
  });
  const functions = [...routines].filter(([name]) => !usedNames.has(name)).map(([name, steps]) => ({ name, steps }));
  const functionMap = new Map([...routines]);
  const expandedCount = (steps: Step[], stack: string[] = []): number => steps.reduce((total, step) => {
    const count = isIfStep(step)
      ? Math.max(expandedCount(step.then, stack), expandedCount(step.otherwise, stack))
      : isRepeatStep(step) ? Math.min(241, step.count * Math.max(1, expandedCount(step.steps, stack)))
        : isCallStep(step) ? countFunction(step.name, stack) : 1;
    return Math.min(241, total + count);
  }, 0);
  const countFunction = (name: string, stack: string[]): number => {
    const body = functionMap.get(name);
    if (!body) error(`ไม่พบฟังก์ชัน ${name} ที่ถูกเรียกใช้`);
    if (stack.includes(name)) error(`ฟังก์ชันเรียกวนซ้ำกัน: ${[...stack, name].join(' → ')}`);
    return expandedCount(body!, [...stack, name]);
  };
  const totalExpanded = missions.reduce((total, mission) => Math.min(241, total + countFunction(missionName(mission), [])), 0);
  if (totalExpanded > 240) error('ลูปและฟังก์ชันรวมกันต้องไม่ทำงานเกิน 240 ครั้งต่อโปรเจกต์');
  return missions.map(mission => ({ ...mission, functions }));
}

/** Parse for UI affordances without ever making a failed conversion destructive. */
export function inspectProgram(source: string): { ok: true; missions: Mission[] } | { ok: false; error: string } {
  try {
    return { ok: true, missions: parseProgram(source) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export const keyName = ({ key, doubleTap }: Pick<Mission, 'key' | 'doubleTap'>) => `key${key}${doubleTap ? 'Double' : ''}`;
export const missionName = (mission: Mission) => mission.name ?? keyName(mission);
export function printStep(step: Step): string {
  if (isCallStep(step)) return `${step.name}();`;
  if (isRepeatStep(step)) {
    const body = step.steps.map(child => indent(printStep(child), 2)).join('\n');
    return `for (uint8_t i = 0; i < ${step.count}; i++) {\n${body}\n}`;
  }
  if (isIfStep(step)) {
    const then = step.then.map(child => indent(printStep(child), 2)).join('\n');
    const otherwise = step.otherwise.map(child => indent(printStep(child), 2)).join('\n');
    return `if (drone.${step.sensor}() ${step.operator} ${step.value}) {\n${then}\n}${step.otherwise.length ? ` else {\n${otherwise}\n}` : ''}`;
  }
  const args = step.args.map(String);
  args.forEach((value, index) => { if (isServoPortArg(step.name, index)) args[index] = `PORT${value}`; });
  if (step.name.startsWith('led') && args.length) args[0] = `PORT${args[0]}`;
  return `drone.${step.name}(${args.join(', ')});`;
}

function indent(text: string, spaces: number) {
  const prefix = ' '.repeat(spaces);
  return text.split('\n').map(line => prefix + line).join('\n');
}

export function remoteBindings(missions: Mission[], name: (mission: Mission) => string, prefix = 'Arduino::KEY_') {
  const active = missions.filter(mission => !mission.setupOnly || mission.steps.length > 0);
  return [...new Set(active.map(mission => mission.key))].map(key => {
    const single = active.find(mission => mission.key === key && !mission.doubleTap);
    const double = active.find(mission => mission.key === key && mission.doubleTap);
    if (double) return `  drone.onKeyTap(${prefix}${key}, ${single ? name(single) : 'nullptr'}, ${name(double)});`;
    return single ? `  drone.onKey${key}(${name(single)});` : '';
  }).filter(Boolean).join('\n');
}

export function printProgram(missions: Mission[]) {
  const functions = [...new Map(missions.flatMap(mission => mission.functions ?? []).map(fn => [fn.name, fn])).values()];
  const helpers = functions.map(fn => `void ${fn.name}() {\n${fn.steps.map(step => `  ${printStep(step)}\n`).join('')}}`).join('\n\n');
  const setupSteps = missions.find(mission => mission.setupSteps?.length)?.setupSteps ?? [];
  const setup = `void setup() {\n  drone.beginDefault();\n${setupSteps.map(step => `  ${printStep(step)}\n`).join('')}}`;
  const activeMissions = missions.filter(mission => !mission.setupOnly || mission.steps.length > 0);
  const body = activeMissions.map(mission =>
    `void ${missionName(mission)}() {\n${mission.steps.map(step => `  ${printStep(step)}\n`).join('')}}`).join('\n\n');
  const loop = `void loop() {\n${remoteBindings(activeMissions, missionName)}\n  drone.poll();\n}`;
  return ['#include "DroneEasy.hpp"', helpers, body, setup, loop].filter(Boolean).join('\n\n');
}

export function readConfig(value: unknown): StudioConfig {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('อ่านค่า config ไม่ได้');
  const inputs = value as Record<string, unknown>;
  const config = { ...defaultConfig };
  for (const key of Object.keys(defaultConfig) as (keyof StudioConfig)[]) {
    const number = inputs[key];
    if (number === undefined) continue;
    const valid = typeof number === 'number' && (
      key.startsWith('MS_PER_CM') ? number >= 0.01 && number <= 100 :
      isSwitch(key) ? number === 0 || number === 1 :
      (key in motionConfig || key==='LAND_FINAL_HOLD_MS') && Number.isInteger(number) && number >= (key === 'SERVO_MOVE_STEPS' ? 1 : key.endsWith('_PULSE') ? 300 : 0) &&
        number <= (key === 'SERVO_MOVE_STEPS' || key === 'SERVO_HOLD_FRAMES' ? 250 : key.endsWith('_PULSE') ? 3000 : key === 'YAW_TRIM_DEG' || key === 'LAND_APPROACH_CM' ? 255 : key === 'YAW_MS_PER_DEG' ? 1000 : 30000)
    );
    if (!valid) throw new Error(`${key} มีค่าเกินช่วงที่รองรับ`);
    config[key] = number;
  }
  if (inputs.LAND_FINAL_HOLD_MS === undefined) config.LAND_FINAL_HOLD_MS=config.AUTO_LAND_HOLD_MS;
  return config;
}
