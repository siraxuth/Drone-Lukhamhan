import {effectiveRules} from './flight-rules';
import type { Frame } from '@/flight/engine';
import { commands, motionConfig, type ModelConfig, type StudioConfig } from './catalog';
import { isCallStep, isIfStep, isRepeatStep, type Step, type UserFunction } from './program';

const directions = ['FWD', 'BACK', 'LEFT', 'RIGHT'] as const;
const moves = new Map([
  ['fw', 0], ['bw', 1], ['ml', 2], ['mr', 3],
  ['moveForward', 0], ['moveBackward', 1], ['moveLeft', 2], ['moveRight', 3],
  ['moveFastForward', 0], ['moveFastBackward', 1], ['moveFastLeft', 2], ['moveFastRight', 3],
]);
const speedFactor = [0, 0.65, 1, 1.22];
const limitMs = 180_000;
const gravity = 981; // cm/s²
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function simulateStudio(steps: Step[], config: StudioConfig, model: ModelConfig, functions: UserFunction[] = []) {
  const rules=effectiveRules(config);
  const frame: Frame = { t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, rpm: 0 };
  const frames: Frame[] = [{ ...frame }];
  const warnings = new Set<string>();
  let vx = 0, vy = 0, vz = 0;
  let height = 0, yaw = 0, smoothHeight = 85;
  let forward = 0, right = 0, vertical = 0;
  let armed = false, landing = false, falling = false;

  function advance(ms: number) {
    const end = Math.min(limitMs, frame.t + Math.round(ms));
    while (frame.t < end) {
      const elapsed = Math.min(20, end - frame.t);
      const dt = elapsed / 1000;
      const response = 1 - Math.exp(-elapsed / model.responseMs);
      const heading = frame.yaw * Math.PI / 180;
      const dx = right * Math.cos(heading) + forward * Math.sin(heading);
      const dy = forward * Math.cos(heading) - right * Math.sin(heading);
      vx += ((armed ? dx : 0) - vx) * response;
      vy += ((armed ? dy : 0) - vy) * response;
      if (falling) vz -= gravity * dt;
      else {
        const target = vertical || clamp((height - frame.z) * 3, -model.descentSpeed, model.climbSpeed);
        vz += ((armed ? target : 0) - vz) * response;
      }
      frame.x += vx * dt;
      frame.y += vy * dt;
      frame.z = Math.max(0, frame.z + vz * dt);
      if (frame.z === 0 && vz < 0) vz = 0;
      if (frame.z <= 0.5 && (landing || falling)) {
        frame.z = 0; vz = 0; landing = false; falling = false; armed = false;
      }
      if (armed) frame.yaw += clamp(yaw - frame.yaw, -elapsed / model.yawMsPerDegree, elapsed / model.yawMsPerDegree);
      frame.pitch = armed ? clamp(forward / 6, -22, 22) * Math.min(1, Math.hypot(vx, vy) / 28) : 0;
      frame.roll = armed ? clamp(right / 6, -22, 22) * Math.min(1, Math.hypot(vx, vy) / 28) : 0;
      frame.rpm = armed ? 1 : 0;
      frame.t += elapsed;
      frames.push({ ...frame });
    }
  }

  function direction(dir: number, speed: number) {
    forward = right = vertical = 0;
    if (!armed && dir !== 7) warnings.add('พบคำสั่งเคลื่อนที่ก่อนขึ้นบิน');
    // Stock speed levels are discrete. Distance timing comes from the real Nano
    // calibration, while the change across speed levels is a model estimate.
    if (dir >= 1 && dir <= 4) {
      const suffix = directions[dir - 1];
      const rate = speed === 3 ? 1000 / motionConfig[`MS_PER_CM_${suffix}_FAST`]
        : (1000 / motionConfig[`MS_PER_CM_${suffix}`]) * speedFactor[speed];
      if (dir < 3) forward = dir === 1 ? rate : -rate;
      else right = dir === 4 ? rate : -rate;
    } else if (dir === 5 || dir === 6) {
      vertical = dir === 5 ? model.climbSpeed * speedFactor[speed] : -model.descentSpeed * speedFactor[speed];
    }
    if (dir !== 5 && dir !== 6 && height === 0 && armed && !landing) height = frame.z;
  }

  function move(dir: number, speed: number, ms: number, settle = 0) {
    direction(dir, speed);
    advance(ms);
    if (vertical) height = frame.z;
    direction(7, speed);
    advance(settle);
  }

  function runSteps(items: Step[]) {
  for (const step of items) {
    if (isIfStep(step)) {
      const value = frame.z;
      const passed = step.operator === '>' ? value > step.value : step.operator === '>=' ? value >= step.value
        : step.operator === '<' ? value < step.value : step.operator === '<=' ? value <= step.value
          : step.operator === '==' ? value === step.value : value !== step.value;
      runSteps(passed ? step.then : step.otherwise);
      continue;
    }
    if (isRepeatStep(step)) {
      for (let index = 0; index < step.count && frame.t < limitMs; index++) runSteps(step.steps);
      continue;
    }
    if (isCallStep(step)) {
      const fn = functions.find(item => item.name === step.name);
      if (fn) runSteps(fn.steps);
      else warnings.add(`ไม่พบฟังก์ชัน ${step.name}()`);
      continue;
    }
    const { name, args } = step;
    if (frame.t >= limitMs) break;
    const [a, b, c, d] = args;
    const index = moves.get(name);
    if (index !== undefined) {
      const fast = name.startsWith('moveFast');
      const rate = config[`MS_PER_CM_${directions[index]}${fast ? '_FAST' : ''}`];
      move(index + 1, b ?? (fast ? 3 : 2), a * rate, name.length === 2 ? 400 : 0);
      continue;
    }

    if (commands.get(name)?.preview === false) warnings.add(`${name}() ใช้กับบอร์ดจริง ผลของคำสั่งนี้ไม่อยู่ในแบบจำลอง`);
    switch (name) {
      case 'takeOff':
        armed = true; landing = falling = false; height = model.takeoffHeight;
        break;
      case 'autoLand':
        if(rules.first) direction(7, 2);
        advance(rules.firstMs);
        // Same order as the board: come down low while still holding position, settle, then land.
        const approach = Math.max(config.LAND_APPROACH_CM, config.MIN_HEIGHT_CM);
        if (armed && rules.approach && height > approach) {
          height = approach;
          advance(config.LAND_DESCEND_MS);
          if(rules.last) direction(7, 2);
          advance(rules.finalMs);
        }
        height = 0; landing = true;
        break;
      case 'servoRelease': case 'servoReleaseDual': case 'servoAngle': case 'servoAngleDual':
      case 'servoAngleCustom': case 'servoAngleDualCustom':
        // The board blocks while the servo eases into place.
        advance(rules.servoDelay + (config.SERVO_MOVE_STEPS + config.SERVO_HOLD_FRAMES) * 20);
        break;
      case 'stopMotor':
        armed = false; falling = frame.z > 0; landing = false;
        forward = right = vertical = height = 0;
        break;
      case 'wait':
      case 'calibrateAndDelay':
        advance(a);
        break;
      case 'beep':
        advance((a || 1) * 300);
        break;
      case 'settle':
        direction(7, 2); advance(a ?? 220);
        break;
      case 'posHold':
        if (vertical) height = frame.z;
        direction(7, a ?? 2);
        break;
      case 'direction':
        if (vertical) height = frame.z;
        direction(a, b);
        break;
      case 'moveTimeDir':
        move(a, d ?? 2, b * c, 220);
        break;
      case 'up':
      case 'down':
        move(name === 'up' ? 5 : 6, a ?? 3, b ?? 500);
        break;
      case 'setYaw':
        yaw = frame.yaw + (a === 1 ? b : -b);
        break;
      case 'yawBy':
        yaw = frame.yaw + (a === 1 ? b : -b);
        advance(b * config.YAW_MS_PER_DEG + rules.yawExtra);
        break;
      case 'smartYaw': {
        const sign = a < 0 ? -1 : 1;
        const first = Math.trunc(Math.abs(a) * 0.7);
        const segments = [
          { angle: sign * first, settle: config.YAW_SETTLE_MS },
          { angle: a - sign * first, settle: Math.trunc(config.YAW_SETTLE_MS / 2) },
        ];
        if (config.YAW_TRIM_DEG) segments.push({ angle: -sign * config.YAW_TRIM_DEG, settle: config.YAW_SETTLE_MS });
        for (const segment of segments) {
          yaw = frame.yaw + segment.angle;
          advance(Math.abs(segment.angle) * config.YAW_MS_PER_DEG + rules.yawExtra);
          direction(7, 3);
          advance(segment.settle);
        }
        break;
      }
      case 'holdHeight':
        direction(7, b ?? 2); height = a;
        break;
      case 'sh':
      case 'setHeight':
        height = a; vertical = 0;
        if (name === 'sh') advance(400);
        break;
      case 'smoothSetHeight': {
        const step = b ?? 10;
        const delay = c ?? 200;
        while (smoothHeight !== a && frame.t < limitMs) {
          smoothHeight += clamp(a - smoothHeight, -step, step);
          height = smoothHeight;
          if (delay > 0) advance(delay);
        }
        vertical = 0;
        break;
      }
    }
  }
  }

  runSteps(steps);

  advance(landing ? Math.max(1800, frame.z / model.descentSpeed * 1000 + 1400) : falling ? 2000 : 1200);
  if (frame.t === limitMs) warnings.add('แสดงการจำลองสูงสุด 180 วินาที');
  if (armed) warnings.add('จบโปรแกรมขณะที่โดรนยังอยู่ในโหมดบิน');
  return { frames, warnings: [...warnings], duration: frame.t };
}
