import type { StudioConfig } from './catalog';

export const ruleSwitches = {
  LAND_ASSIST_ENABLED: ['ช่วยลงจอด', 'Assisted landing'],
  LAND_FIRST_ENABLED: ['หยุดนิ่งก่อนลง', 'Hold before descent'],
  LAND_APPROACH_ENABLED: ['ลดระดับก่อนลง', 'Approach before landing'],
  LAND_FINAL_ENABLED: ['หยุดนิ่งหลังลดระดับ', 'Hold after approach'],
  LOW_BRAKE_ENABLED: ['เบรกเมื่อบินต่ำ', 'Brake at low altitude'],
  YAW_EXTRA_ENABLED: ['เพิ่มเวลาหลังหมุน', 'Extra turn delay'],
  SERVO_DELAY_ENABLED: ['รอก่อนขยับเซอร์โว', 'Delay before servo movement'],
} as const;
export type RuleSwitch = keyof typeof ruleSwitches;
export const isSwitch = (key: string): key is RuleSwitch => Object.hasOwn(ruleSwitches, key);

// Keep the user's values intact when bypassing a step.
export function effectiveRules(c: StudioConfig) {
  const assisted = c.LAND_ASSIST_ENABLED !== 0;
  const first = assisted && c.LAND_FIRST_ENABLED !== 0;
  const approach = assisted && c.LAND_APPROACH_ENABLED !== 0 && c.LAND_APPROACH_CM > 0;
  const last = approach && c.LAND_FINAL_ENABLED !== 0;
  return {
    first,
    approach,
    last,
    firstMs: first ? c.AUTO_LAND_HOLD_MS : 0,
    approachCm: approach ? Math.max(c.MIN_HEIGHT_CM, c.LAND_APPROACH_CM) : 0,
    finalMs: last ? (c.LAND_FINAL_HOLD_MS ?? c.AUTO_LAND_HOLD_MS) : 0,
    yawExtra: c.YAW_EXTRA_ENABLED === 0 ? 0 : c.YAW_EXTRA_MS,
    servoDelay: c.SERVO_DELAY_ENABLED === 0 ? 0 : c.SERVO_PRE_MOVE_DELAY_MS,
  };
}

// Apply only to the two normal landing holds. Never change cancellation,
// fallback landing on send failure, or the final native F_AUTO_LAND.
export function landingSource(source: string, c: StudioConfig) {
  const rule = effectiveRules(c);
  const start = source.indexOf('void Arduino::auto_land() {');
  const end = source.indexOf('\n}', start);
  const fail = () => {
    throw Error('โค้ด auto_land ไม่ตรงกับรุ่นที่รองรับ กรุณาคืนค่า protocol.cpp ก่อนปรับกฎลงจอด');
  };
  if (start < 0 || end < 0) {
    if (rule.first && (!rule.approach || (rule.last && rule.finalMs === rule.firstMs))) return source;
    return fail();
  }
  let body = source.slice(start, end);
  // Strip our own generated settings before applying a new project config.
  body = body
    .replace(/\/\* studio-hold (?:on|off) \*\/ (?:false && )?/g, '')
    .replace(/\/\* studio-final \*\/ \d+/g, 'AUTO_LAND_HOLD_MS');
  const command = 'if (!sendFlightCommand(F_DIRECTION, 7, 2))';
  const wait = 'if (!wait(AUTO_LAND_HOLD_MS)) return;';
  if (body.split(command).length !== 3 || body.split(wait).length !== 3) {
    if (rule.first && (!rule.approach || (rule.last && rule.finalMs === rule.firstMs))) return source;
    return fail();
  }
  let n = 0;
  body = body.replaceAll(command, () => {
    const enabled = n++ === 0 ? rule.first : rule.last;
    return enabled ? command : 'if (/* studio-hold off */ false && !sendFlightCommand(F_DIRECTION, 7, 2))';
  });
  n = 0;
  body = body.replaceAll(wait, () => {
    const first = n++ === 0,
      enabled = first ? rule.first : rule.last;
    const ms = first || (rule.last && rule.finalMs === c.AUTO_LAND_HOLD_MS)
      ? 'AUTO_LAND_HOLD_MS' : '/* studio-final */ ' + rule.finalMs;
    return 'if (' + (enabled ? '' : '/* studio-hold off */ false && ') + '!wait(' + ms + ')) return;';
  });
  return source.slice(0, start) + body + source.slice(end);
}
