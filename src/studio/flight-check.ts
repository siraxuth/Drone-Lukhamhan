import { retiredCommands } from './catalog';
import { CALIB_MS, SPINUP_MS } from '@/flight/engine';
import { isCallStep, isIfStep, isRepeatStep, missionName, type Mission, type Step, type UserFunction } from './program';

/**
 * Checks the order of a mission before it can be simulated or uploaded:
 * calibrate (and wait) → takeOff (and wait) → height / movement.
 * Only explicit waits count, so anything accepted here also passes the simulator's timing.
 */
type State = {
  calibrated: number | null; // milliseconds waited since calibration, null = not calibrated
  airborne: number | null; // milliseconds waited since takeOff, null = on the ground
  heightNeedsWait: boolean;
  heightWaitMs: number | null;
};

const WAITS = new Set(['wait', 'settle', 'calibrateAndDelay']);
const NEEDS_FLIGHT = new Set([
  'sh', 'fw', 'bw', 'ml', 'mr', 'setHeight', 'holdHeight', 'smoothSetHeight', 'posHold', 'direction', 'moveTimeDir', 'setPos',
  'setYaw', 'yawBy', 'smartYaw', 'up', 'down', 'rotate', 'flip', 'circle360', 'jump', 'autoLand',
  'moveForward', 'moveBackward', 'moveLeft', 'moveRight', 'moveFastForward', 'moveFastBackward', 'moveFastLeft', 'moveFastRight',
  'moveForwardTime', 'moveBackwardTime', 'moveLeftTime', 'moveRightTime',
]);
/** These return at once, so the next flight command would replace them without a wait. */
const HEIGHT_WITHOUT_WAIT = new Set(['setHeight', 'holdHeight']);

const worse = (a: number | null, b: number | null) => a === null || b === null ? null : Math.min(a, b);

function walk(steps: Step[], state: State, functions: UserFunction[], depth: number): State {
  for (const step of steps) {
    if (isIfStep(step)) {
      const then = walk(step.then, { ...state }, functions, depth);
      const other = walk(step.otherwise, { ...state }, functions, depth);
      state = { calibrated: worse(then.calibrated, other.calibrated), airborne: worse(then.airborne, other.airborne), heightNeedsWait: then.heightNeedsWait || other.heightNeedsWait, heightWaitMs: then.heightWaitMs === null || other.heightWaitMs === null ? null : Math.min(then.heightWaitMs, other.heightWaitMs) };
      continue;
    }
    if (isRepeatStep(step)) {
      // The second pass catches an order that only breaks when the loop comes round again.
      for (let pass = 0; pass < Math.min(2, step.count); pass++) state = walk(step.steps, state, functions, depth);
      continue;
    }
    if (isCallStep(step)) {
      const body = functions.find(item => item.name === step.name)?.steps;
      if (body && depth < 10) state = walk(body, state, functions, depth + 1);
      continue;
    }
    const { name, args } = step;
    if (retiredCommands[name]) throw new Error(`${name}() ถูกถอดออกแล้ว: ${retiredCommands[name]}`);
    if (name === 'calibration' || name === 'calibrateAndDelay') {
      if (state.airborne !== null) throw new Error(`${name}() ใช้ตอนบินไม่ได้ ต้อง calibrate ก่อน takeOff`);
      state.calibrated = name === 'calibrateAndDelay' ? args[0] ?? 0 : 0;
    } else if (WAITS.has(name)) {
      const ms = args[0] ?? (name === 'settle' ? 220 : 0);
      if (state.airborne !== null) state.airborne += ms;
      else if (state.calibrated !== null) state.calibrated += ms;
      state.heightNeedsWait = false;
      if (state.heightWaitMs !== null) state.heightWaitMs += ms;
    } else if (name === 'takeOff') {
      if (state.calibrated === null) throw new Error('takeOff() มาก่อน calibrate · ใส่ drone.calibrateAndDelay(3000) ไว้ก่อน');
      if (state.calibrated < CALIB_MS) throw new Error(`หลัง calibrate ต้องรออย่างน้อย ${CALIB_MS} ms ก่อน takeOff() (ตอนนี้รอ ${state.calibrated} ms)`);
      if (state.airborne !== null) throw new Error('สั่ง takeOff() ซ้ำขณะบินอยู่');
      state.airborne = 0;
    } else if (name === 'stopMotor') {
      state = { calibrated: null, airborne: null, heightNeedsWait: false, heightWaitMs: null };
    } else if (NEEDS_FLIGHT.has(name)) {
      if (state.airborne === null) throw new Error(`${name}() ต้องอยู่หลัง calibrate และ takeOff()`);
      if (state.airborne < SPINUP_MS) throw new Error(`หลัง takeOff() ต้องรออย่างน้อย ${SPINUP_MS} ms ก่อน ${name}() (ตอนนี้รอ ${state.airborne} ms)`);
      if (state.heightNeedsWait) throw new Error(`หลังตั้งความสูงต้องมี drone.wait(...) ก่อน ${name}()`);
      if (name === 'posHold' && state.heightWaitMs !== null && state.heightWaitMs < 1000) throw new Error(`รอหลัง setHeight() เพียง ${state.heightWaitMs} ms แล้วเรียก posHold() · คำสั่งค้างตำแหน่งอาจแทนเป้าความสูงก่อนโดรนจะลงถึงระดับที่สั่ง แนะนำให้นำ posHold() ที่ตามหลังออก หรือรออย่างน้อย 1000 ms แล้วตรวจผลจริง`);
      state.heightNeedsWait = HEIGHT_WITHOUT_WAIT.has(name);
      if (HEIGHT_WITHOUT_WAIT.has(name)) state.heightWaitMs = 0;
      else if (name === 'autoLand') state.heightWaitMs = null;
      if (name === 'autoLand') state = { calibrated: null, airborne: null, heightNeedsWait: false, heightWaitMs: null };
    }
  }
  return state;
}

/** The first ordering mistake in each mission, in words the user can act on. */
export function checkFlightOrder(missions: Mission[]): string[] {
  return missions.flatMap(mission => {
    try {
      walk(mission.steps, { calibrated: null, airborne: null, heightNeedsWait: false, heightWaitMs: null }, mission.functions ?? [], 0);
      return [];
    } catch (error) {
      return [`ลำดับการบินใน ${missionName(mission)}: ${(error as Error).message}`];
    }
  });
}
