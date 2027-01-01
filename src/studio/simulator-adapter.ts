import { isCallStep, isIfStep, isRepeatStep, type Mission, type Step, type UserFunction } from './program';

const commandForSimulator = (step: Step): string | null => {
  if (isIfStep(step) || isRepeatStep(step) || isCallStep(step)) return null;
  const [a = 0, b = 0] = step.args;
  switch (step.name) {
    case 'takeOff': return 'drone.take_off();';
    case 'autoLand': return 'drone.auto_land();';
    case 'stopMotor': return 'drone.stop_motor();';
    case 'calibration': return 'drone.calibration();';
    case 'calibrateAndDelay': return `drone.calibrate_and_delay(${a});`;
    case 'wait': return `drone.delay(${a});`;
    case 'beep': return `drone.beep(${a || 1});`;
    case 'settle': return `drone.settle(${a || 220});`;
    case 'posHold': return 'drone.poshold();';
    case 'fw': case 'bw': case 'ml': case 'mr': return `drone.${step.name}(${a});`;
    case 'moveForward': case 'moveBackward': case 'moveLeft': case 'moveRight':
    case 'moveFastForward': case 'moveFastBackward': case 'moveFastLeft': case 'moveFastRight':
      return `drone.${step.name}(${a}, ${b || (step.name.startsWith('moveFast') ? 3 : 2)});`;
    case 'setHeight': case 'sh': case 'holdHeight': case 'smoothSetHeight': return `drone.set_height(${a});`;
    case 'setYaw': return `drone.yaw(${a === 2 ? -b : b});`;
    case 'yawBy': return `drone.yaw(${a === 2 ? -b : b});`;
    case 'smartYaw': return `drone.yaw(${a});`;
    case 'moveForwardTime': return `drone.move_forward_time(${a});`;
    case 'moveBackwardTime': return `drone.move_backward_time(${a});`;
    case 'moveLeftTime': return `drone.move_left_time(${a});`;
    case 'moveRightTime': return `drone.move_right_time(${a});`;
    case 'servoAngleCustom': return `drone.servoRelease(${a}, ${step.args[2]+(b/180)*(step.args[3]-step.args[2])});`;
    case 'servoAngleDualCustom': return `drone.servoReleaseDual(${a}, ${step.args[2]+(b/180)*(step.args[3]-step.args[2])}, ${step.args[4]}, ${step.args[6]+(step.args[5]/180)*(step.args[7]-step.args[6])});`;
    case 'servoRelease': case 'servoReleaseDual': case 'servoAngle': case 'servoAngleDual': return `drone.${step.name}(${step.args.join(', ')});`;
    case 'ledColor': case 'ledClear': return `drone.${step.name}(${step.args.join(', ')});`;
    case 'fire_dart_1_only': return 'shoots1();';
    case 'fire_dart_2_only': return 'shoots2();';
    default: return null;
  }
};

function previewSteps(steps: Step[], takeoffHeight: number, startingHeight = 0, functions: UserFunction[] = []): { lines: string[]; unsupported: string[]; height: number } {
  const lines: string[] = [], unsupported: string[] = [];
  let height = startingHeight;
  for (let index=0;index<steps.length;index++) {
    const step=steps[index];
    const duration=steps[index+1], stop=steps[index+2];
    // A timed position hold is one simulator event, without the default 1200 ms hold on top.
    if ('args' in step && step.name === 'posHold' && duration && 'args' in duration &&
        duration.name === 'wait' && duration.args[0] > 0) {
      lines.push(`drone.poshold(${duration.args[0]});`);
      index++;
      continue;
    }
    if ('args' in step && step.name==='direction' && step.args[0]>=1 && step.args[0]<=4 &&
        duration && 'args' in duration && duration.name==='wait' && stop && 'args' in stop && stop.name==='posHold') {
      const dir=['forward','backward','left','right'][step.args[0]-1];
      lines.push(`drone.move_${dir}_time(${duration.args[0]}, ${step.args[1]});`, 'drone.poshold();');
      index+=2;
      continue;
    }
    if (isIfStep(step)) {
      const passed = step.operator === '>' ? height > step.value : step.operator === '>=' ? height >= step.value
        : step.operator === '<' ? height < step.value : step.operator === '<=' ? height <= step.value
          : step.operator === '==' ? height === step.value : height !== step.value;
      const branch = previewSteps(passed ? step.then : step.otherwise, takeoffHeight, height, functions);
      lines.push(...branch.lines); unsupported.push(...branch.unsupported); height = branch.height;
      continue;
    }
    if (isRepeatStep(step)) {
      for (let index = 0; index < step.count && lines.length < 240; index++) {
        const repeated = previewSteps(step.steps, takeoffHeight, height, functions);
        lines.push(...repeated.lines);
        unsupported.push(...repeated.unsupported);
        height = repeated.height;
      }
      continue;
    }
    if (isCallStep(step)) {
      const fn = functions.find(item => item.name === step.name);
      if (!fn) { unsupported.push(`${step.name}()`); continue; }
      const called = previewSteps(fn.steps, takeoffHeight, height, functions);
      lines.push(...called.lines); unsupported.push(...called.unsupported); height = called.height;
      continue;
    }
    const line = commandForSimulator(step);
    if (line) lines.push(line); else unsupported.push(step.name);
    if (step.name === 'takeOff') height = takeoffHeight;
    if (['setHeight', 'sh', 'holdHeight', 'smoothSetHeight'].includes(step.name)) height = step.args[0] ?? height;
    if (step.name === 'autoLand' || step.name === 'stopMotor') height = 0;
  }
  return { lines, unsupported, height };
}

export function simulatorSource(missions: Mission[], takeoffHeight = 120, minHeight = 0) {
  const routines = missions.map(mission => {
    const name = `studioKey${mission.key}${mission.doubleTap ? 'Double' : ''}`;
    const body = previewSteps(mission.steps, takeoffHeight, 0, mission.functions);
    return { mission, name, body: body.lines.map(line => line.replace(/^drone\.set_height\((\d+)\);$/, (_, cm: string) => `drone.set_height(${Math.max(Number(cm), minHeight)});`)) };
  });
  const setup = previewSteps(missions[0]?.setupSteps??[], takeoffHeight, 0, missions[0]?.functions).lines.map(line=>'  '+line).join('\n');
  const keys = [...new Set(routines.map(({ mission }) => mission.key))];
  const bindings = keys.map(key => {
    const single = routines.find(({ mission }) => mission.key === key && !mission.doubleTap)?.name ?? 'nullptr';
    const double = routines.find(({ mission }) => mission.key === key && mission.doubleTap)?.name ?? 'nullptr';
    return `  drone.onKeyTap(Arduino::KEY_${key}, ${single}, ${double});`;
  }).join('\n');
  const functions = routines.map(({ name, body }) => `void ${name}() {\n${body.map(line => `  ${line}`).join('\n')}\n}`).join('\n\n');
  return `void setup() {\n${setup}\n}\nvoid loop() {\n${bindings}\n}\n\n${functions}\n`;
}

export function simulatorUnsupportedSteps(mission: Mission, takeoffHeight = 120) {
  return [...new Set(previewSteps(mission.steps, takeoffHeight, 0, mission.functions).unsupported)];
}

