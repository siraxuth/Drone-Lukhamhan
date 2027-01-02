import { defaultFan, defaultGates, dualCommand, validGates } from '../flight/servo-gates';
import { deliveryCount, laneCount, teamNames } from '@/field/duel';
import type { ScenarioConfig } from '@/lib/scenarios';

// Studio's preview and C++ parser both understand these DroneEasy commands.
// Distances are measured along the axes of the south-facing launch pad.
export function duelSketch(config: ScenarioConfig, gates = defaultGates, singleGate?: number, fan = defaultFan) {
  if (!validGates(gates)) return null;
  const gateCommand = (state: 'open' | 'closed') =>
    singleGate ? `drone.servoAngle(PORT${singleGate}, ${fan[state]});` : dualCommand(gates, state);
  if (!config.duel || config.start?.yaw !== 180) return null;
  const { side, stage, holdMs = 1000 } = config.duel;
  const team = config.objects.filter((o) => o.team === side);
  const check = team.find((o) => o.type === 'pad' && o.role === 'checkpoint');
  const home = team.find((o) => o.type === 'pad' && o.role === 'takeoff');
  const reload = team.find((o) => o.type === 'pad' && o.role === 'reload');
  const bonus = config.objects.find((o) => o.team === 'green' && o.type === 'platform');
  if (check?.type !== 'pad' || home?.type !== 'pad' || reload?.type !== 'pad' || !bonus) return null;
  const lines = ['drone.calibrateAndDelay(3000);', 'drone.takeOff();', 'drone.wait(3000);', 'drone.sh(30);'];
  if (deliveryCount[stage - 1]) lines.unshift(gateCommand('closed'));
  let x = config.start.x,
    y = config.start.y;
  function move(direction: 'Forward' | 'Backward' | 'Left' | 'Right', cm: number) {
    // posHold takes a speed. The following wait sets the duration.
    lines.push(`drone.moveFast${direction}(${Math.abs(cm)});`, 'drone.posHold();', 'drone.wait(500);');
  }
  function go(nx: number, ny: number) {
    const dx = Math.round((nx - x) * 100),
      dy = Math.round((ny - y) * 100);
    if (dx) move(dx > 0 ? 'Left' : 'Right', dx);
    if (dy) move(dy > 0 ? 'Backward' : 'Forward', dy);
    x = nx;
    y = ny;
  }
  function deliver() {
    lines.push(gateCommand('open'), 'drone.wait(1200);', gateCommand('closed'));
  }
  const wait = 'drone.wait(' + (holdMs + 600) + ');';
  const high = (height: number, deck = 15) => 'drone.sh(' + Math.max(30, Math.round(height - deck - 7)) + ');';
  lines.push('// Check Point');
  go(check.x, check.y);
  lines.push(wait);
  const count = laneCount[stage - 1];
  for (const lane of [2, 1, 3].slice(0, count)) {
    const gate = team.find((o) => o.type === 'hoop' && o.lane === lane);
    const target = team.find((o) => o.type === 'platform' && o.lane === lane);
    if (gate?.type !== 'hoop' || !target) return null;
    const center = ((gate.zMin ?? 70) + (gate.zMax ?? 160)) / 2;
    lines.push('// Ring ' + lane, high(center, check.height));
    go(gate.x, gate.y - 0.65);
    go(target.x, target.y);
    if (deliveryCount[stage - 1]) deliver();
    const refill = deliveryCount[stage - 1] && (lane !== [2, 1, 3][count - 1] || stage >= 7);
    if (refill) {
      lines.push('// Reload');
      go(reload.x, reload.y);
      lines.push('drone.sh(30);', wait, high(center, reload.height));
    }
    go(gate.x, check.y);
    go(check.x, check.y);
  }
  if (stage >= 7) {
    lines.push('// Green bonus');
    go(bonus.x, bonus.y);
    deliver();
  } else if (count) lines.push('drone.sh(30);');
  go(home.x, home.y);
  lines.push('drone.autoLand();');
  return `// Drone Studio · ทีม${teamNames[side]} · ด่าน ${stage} · ใช้กับสนามจำลองเท่านั้น
// KEY 1 เริ่มบิน / หันหัว 180 องศา / เติมบอลอัตโนมัติในตัวจำลอง
// ${singleGate ? 'ก้านเดียว PORT' + singleGate : `ซ้าย PORT${gates.left.port} · ขวา PORT${gates.right.port}`} · ตรวจพอร์ตและมุมก่อนสั่งงาน
#include "DroneEasy.hpp"

void setup() {
  drone.beginDefault();
}

void loop() {
  drone.onKey1(flyMission);
}

void flyMission() {
  ${lines.join('\n  ')}
}
`;
}
