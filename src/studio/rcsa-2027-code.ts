import { RCSA_LEGS_CM, type FlightConfig } from '@/flight/engine';
import { defaultFan, dualCommand } from '@/flight/servo-gates';

type Point = { x: number; y: number };

export const rcsaRouteFields = {
  calibrateMs: { label: 'เวลาคาลิเบรต (ms)', value: 3000, min: 0, max: 10000 },
  takeoffWaitMs: { label: 'รอหลังขึ้นบิน (ms)', value: 3000, min: 0, max: 10000 },
  settleMs: { label: 'พักหลังเคลื่อน (ms)', value: 500, min: 0, max: 5000 },
  checkHeightCm: { label: 'สูงเหนือจุดตรวจ (ซม.)', value: 30, min: 15, max: 55 },
  checkMarginMs: { label: 'เผื่อเวลาค้างจุดตรวจ (ms)', value: 250, min: 0, max: 3000 },
  ringBufferCm: { label: 'ระยะออกพ้นแนวห่วง (ซม.)', value: 75, min: 25, max: 150 },
  k2HeightCm: { label: 'ความสูง K2 (ซม. · 0 = ตามห่วง)', value: 0, min: 0, max: 250 },
  k3HeightCm: { label: 'ความสูง K3 (ซม. · 0 = ตามห่วง)', value: 0, min: 0, max: 250 },
  releaseWaitMs: { label: 'รอเพิ่มหลังเปิดเซอร์โว (ms)', value: 0, min: 0, max: 6000 },
} as const;
export type RcsaRouteTuning = Partial<Record<keyof typeof rcsaRouteFields, number>>;

export function readRcsaRouteTuning(value: unknown): RcsaRouteTuning {
  const tuning: RcsaRouteTuning = {};
  if (typeof value !== 'object' || !value) return tuning;
  for (const key of Object.keys(rcsaRouteFields) as (keyof typeof rcsaRouteFields)[]) {
    const n = (value as RcsaRouteTuning)[key];
    const field = rcsaRouteFields[key];
    if (typeof n === 'number' && Number.isFinite(n) && n >= field.min && n <= field.max) tuning[key] = Math.round(n);
  }
  return tuning;
}

export function rcsa2027Sketch(flight: FlightConfig, overrides: RcsaRouteTuning = {}) {
  const tuning = readRcsaRouteTuning(overrides);
  const value = (key: keyof typeof rcsaRouteFields) => tuning[key] ?? rcsaRouteFields[key].value;
  const side = flight.duel?.side;
  const pads = flight.platforms.filter(pad => pad.team === side);
  const check = pads.find(pad => pad.padRole === 'checkpoint');
  const reload = pads.find(pad => pad.reload);
  const bonus = flight.platforms.find(pad => pad.team === 'green');
  const targets = [1, 2, 3].map(lane => pads.find(pad => pad.lane === lane));
  const rings = [1, 2, 3].map(lane => flight.hoops?.find(hoop => hoop.team === side && hoop.lane === lane));
  const [target1, target2, target3] = targets;
  const [ring1, ring2, ring3] = rings;
  const gates = flight.servoGates;
  if (!check || !reload || !bonus || !target1 || !target2 || !target3 || !ring1 || !ring2 || !ring3 || !gates) {
    return '';
  }

  const i2 = flight.stage8Rig === 'i2';
  const fan = flight.fan ?? defaultFan;
  const closed = i2 ? `drone.servoAngleDual(PORT3, ${fan.closed}, PORT6, ${fan.closed});` : dualCommand(gates, 'closed');
  const open = (index: number) => {
    if (!i2) return dualCommand(gates, 'open');
    const angle = index < 2 ? fan.right : fan.left;
    return `drone.servoAngleDual(PORT3, ${angle}, PORT6, ${angle});`;
  };

  const spinUp = [`drone.calibrateAndDelay(${value('calibrateMs')});`, 'drone.takeOff();', `drone.wait(${value('takeoffWaitMs')});`];
  const settle = ['drone.posHold();', `drone.wait(${value('settleMs')});`];
  const land = [...settle, 'drone.autoLand();'];
  function travel(start: Point, stops: Point[]) {
    let position = start;
    const commands: string[] = [];
    for (const stop of stops) {
      // Heading 180° in Studio: +x is left and +y is forward.
      const left = Math.round(stop.x - position.x);
      const forward = Math.round(stop.y - position.y);
      if (left) commands.push(`drone.moveFast${left > 0 ? 'Left' : 'Right'}(${Math.abs(left)});`, ...settle);
      if (forward) commands.push(`drone.moveFast${forward > 0 ? 'Forward' : 'Backward'}(${Math.abs(forward)});`, ...settle);
      position = stop;
    }
    return commands;
  }

  const ringCenter = (ring2.zMin + ring2.zMax) / 2;
  // Both sorties measure setHeight from their own launch surface.
  const heightAbove = (pad: typeof check) => Math.max(1, Math.floor(ringCenter - (pad.height ?? 20) - RCSA_LEGS_CM - 1));
  const buffer = value('ringBufferCm');
  const before = Math.min(...[ring1, ring2, ring3].map(ring => ring.y)) - buffer;
  const after = Math.max(...[ring1, ring2, ring3].map(ring => ring.y)) + buffer;
  const k1 = [
    ...spinUp, `drone.sh(${value('checkHeightCm')});`,
    ...travel(flight.start, [check]),
    `drone.wait(${(flight.duel?.holdMs ?? 1000) + value('checkMarginMs')});`,
    ...land,
  ];
  const k2 = [
    ...spinUp, `drone.sh(${value('k2HeightCm') || heightAbove(check)});`,
    ...travel(check, [
      { x: ring2.x, y: after }, { x: ring1.x, y: after }, { x: ring1.x, y: before },
      { x: ring3.x, y: before }, { x: ring3.x, y: reload.y }, reload,
    ]),
    ...land,
  ];
  const releaseWaitMs = value('releaseWaitMs');
  const drop = (index: number) => [
    '// PORT3 ซ้าย 5 ลูก + PORT6 ขวา 5 ลูก',
    open(index), ...(releaseWaitMs ? [`drone.wait(${releaseWaitMs});`] : []), closed,
  ];
  const afterReturn = { x: ring3.x, y: bonus.y };
  const k3 = [
    closed, ...spinUp, `drone.sh(${value('k3HeightCm') || heightAbove(reload)});`,
    ...travel(reload, [target1]), ...drop(0),
    ...travel(target1, [target2]), ...drop(1),
    ...travel(target2, [target3]), ...drop(2),
    '// ถอยผ่านห่วง 3 จากฝั่งบ่อ แล้วเลื่อนไปบ่อเขียว',
    ...travel(target3, [{ x: ring3.x, y: target3.y }, { x: ring3.x, y: ring3.y + buffer }, afterReturn, bonus]), ...drop(3),
    ...travel(bonus, [flight.start]), ...land,
  ];
  const body = (name: string, commands: string[]) => `void ${name}() {\n${commands.map(command => '  ' + command).join('\n')}\n}`;
  return `// Drone Studio · RCSA 2027 · เริ่มที่ Takeoff หัว 180°
// เลือก K1, K2 แล้วกด Load 40 ลูกที่ Reload ก่อน K3
// จำนวนลูกต่อมุมเปิดในสนามจำลองใช้ค่าของภารกิจนี้
#include "DroneEasy.hpp"

void setup() {
  drone.beginDefault();
}

void loop() {
  drone.onKey1(flyMission);
  drone.onKey2(key2);
  drone.onKey3(key3);
}

${body('flyMission', k1)}

${body('key2', k2)}

${body('key3', k3)}
`;
}
