import { defaultConfig, configUnit } from './catalog';
import { isSwitch, ruleSwitches } from './flight-rules';
import { extraFields, stable, type Field } from './firmware-profiles';

const nanoNames: Record<string, [string, string]> = {
  AUTO_LAND_HOLD_MS: ['หยุดนิ่งก่อนลง', 'Hold before landing'],
  LAND_APPROACH_CM: ['ความสูงก่อนลง', 'Approach height'],
  LAND_DESCEND_MS: ['เวลาลดระดับ', 'Descent duration'],
  LAND_FINAL_HOLD_MS: ['หยุดนิ่งช่วงสุดท้าย', 'Final hold'],
  MIN_HEIGHT_CM: ['ความสูงขั้นต่ำของคำสั่ง', 'Minimum height command'],
  LOW_HEIGHT_CM: ['เกณฑ์บินต่ำ', 'Low flight threshold'],
  LOW_BRAKE_MS: ['เวลาเบรกเมื่อบินต่ำ', 'Low-altitude brake'],
  YAW_MS_PER_DEG: ['เวลาต่อองศา', 'Turn time per degree'],
  YAW_EXTRA_MS: ['เวลาเพิ่มหลังหมุน', 'Extra yaw delay'],
  YAW_SETTLE_MS: ['รอให้นิ่งหลังหมุน', 'Yaw settling time'],
  YAW_TRIM_DEG: ['มุมชดเชย Smart Yaw', 'Smart yaw trim'],
  SERVO_PRE_MOVE_DELAY_MS: ['หน่วงก่อนขยับ', 'Pre-move delay'],
  SERVO_MOVE_STEPS: ['จำนวนขั้น', 'Motion steps'],
  SERVO_HOLD_FRAMES: ['ค้างที่ปลายทาง', 'Hold frames'],
  SERVO_DEGREE_MIN_PULSE: ['พัลส์ต่ำสุด', 'Minimum pulse'],
  SERVO_DEGREE_MAX_PULSE: ['พัลส์สูงสุด', 'Maximum pulse'],
};
const directions: Record<string, string> = { FWD: 'หน้า', BACK: 'หลัง', LEFT: 'ซ้าย', RIGHT: 'ขวา' };
export const nanoFields: Field[] = Object.entries(defaultConfig)
  .map(([key, initial]) => {
    const dir = key.split('_')[3],
      fast = key.endsWith('_FAST'),
      ms = key.startsWith('MS_PER_CM');
    const [th, en] = isSwitch(key)
      ? ruleSwitches[key]
      : (nanoNames[key] ?? ['ไป' + directions[dir] + (fast ? ' · เร็ว' : ''), dir + (fast ? ' · Fast' : '')]);
    const group = key.includes('LAND_')
      ? 'land'
      : key.startsWith('SERVO')
        ? 'servo'
        : key.startsWith('YAW')
          ? 'yaw'
          : 'motion';
    const min = key.endsWith('_PULSE') ? 300 : key === 'SERVO_MOVE_STEPS' ? 1 : ms ? 0.01 : 0;
    const max = isSwitch(key)
      ? 1
      : ms
        ? 100
        : key.endsWith('_PULSE')
          ? 3000
          : /_STEPS|_FRAMES/.test(key)
            ? 250
            : key.endsWith('_CM') || key === 'YAW_TRIM_DEG'
              ? 255
              : key === 'YAW_MS_PER_DEG'
                ? 1000
                : 30000;
    return {
      key,
      initial,
      group,
      th,
      en,
      min,
      max,
      step: ms ? 0.01 : 1,
      unit: isSwitch(key) ? '' : ms ? 'ms/cm' : configUnit(key),
    };
  })
  .concat(extraFields);
const fcNames: Record<keyof typeof stable, [string, string, string]> = {
  low: ['height', 'บินต่ำ 25 ซม.', 'Low altitude · 25 cm'],
  takeoffXy: ['xy', 'จับตำแหน่ง X/Y เมื่อขึ้นบิน', 'Capture X/Y at takeoff'],
  heightXy: ['xy', 'จับตำแหน่ง X/Y เมื่อเปลี่ยนความสูง', 'Capture X/Y on height command'],
  calibration: ['xy', 'ล้างตำแหน่งเดิมหลังปรับเทียบ', 'Reset after calibration'],
  recovery: ['xy', 'กู้ตำแหน่งเมื่อลำกลับมาตั้งตรง', 'Recover after a flip'],
  stableMs: ['xy', 'เวลารอให้ลำนิ่ง', 'Stable time'],
  timeoutMs: ['xy', 'เวลารอหลังปรับเทียบสำเร็จ', 'Post-calibration timeout'],
  buzzer: ['sound', 'เสียงเตือนเมื่อลำเอียง', 'Tilt buzzer'],
  logResets: ['sound', 'บันทึกการล้างสถานะ', 'Log position resets'],
  logEvents: ['sound', 'บันทึกการปรับเทียบและกู้สถานะ', 'Log calibration and recovery'],
};
export const fcFields: Field[] = Object.entries(stable).map(([key, value]) => {
  const [group, th, en] = fcNames[key as keyof typeof stable];
  const timing = typeof value === 'number',
    wait = key === 'stableMs';
  return {
    key,
    initial: Number(value),
    group,
    th,
    en,
    min: timing ? (wait ? 2500 : 10000) : 0,
    max: timing ? (wait ? 5000 : 30000) : 1,
    step: timing ? (wait ? 500 : 1000) : 1,
    unit: timing ? 'ms' : '',
  };
});
