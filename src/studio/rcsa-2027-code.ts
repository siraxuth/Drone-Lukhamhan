import type { FlightConfig } from '@/flight/engine';
import { defaultFan, dualCommand } from '@/flight/servo-gates';

type Point = { x: number; y: number };

export function rcsa2027Sketch(flight: FlightConfig) {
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

  const spinUp = ['drone.calibrateAndDelay(3000);', 'drone.takeOff();', 'drone.wait(3000);'];
  const settle = ['drone.posHold();', 'drone.wait(500);'];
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
  const high = Math.round(ringCenter - (check.height ?? 20) - 7);
  const before = ring2.y - 75;
  const after = ring2.y + 75;
  const k1 = [
    ...spinUp, 'drone.sh(30);',
    ...travel(flight.start, [check]),
    `drone.wait(${(flight.duel?.holdMs ?? 1000) + 250});`,
    ...land,
  ];
  const k2 = [
    ...spinUp, `drone.sh(${high});`,
    ...travel(check, [
      { x: ring2.x, y: after }, { x: ring1.x, y: after }, { x: ring1.x, y: before },
      { x: ring3.x, y: before }, { x: ring3.x, y: reload.y }, reload,
    ]),
    ...land,
  ];
  const drop = (index: number) => [
    '// PORT3 ซ้าย 5 ลูก + PORT6 ขวา 5 ลูก',
    open(index), 'drone.wait(1600);', closed,
  ];
  const afterReturn = { x: ring3.x, y: bonus.y };
  const k3 = [
    closed, ...spinUp, `drone.sh(${high});`,
    ...travel(reload, [target1]), ...drop(0),
    ...travel(target1, [target2]), ...drop(1),
    ...travel(target2, [target3]), ...drop(2),
    '// ถอยผ่านห่วง 3 จากฝั่งบ่อ แล้วเลื่อนไปบ่อเขียว',
    ...travel(target3, [{ x: ring3.x, y: target3.y }, { x: ring3.x, y: ring3.y + 75 }, afterReturn, bonus]), ...drop(3),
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
