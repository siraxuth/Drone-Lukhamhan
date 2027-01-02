import type { FlightConfig } from '@/flight/engine';
import { defaultFan, defaultGates, dualCommand, type GatePair } from '@/flight/servo-gates';
const standardSketch = `// Drone Studio · ทีมน้ำเงิน ด่าน 8 · เริ่มหัว 180°
// เซอร์โวสองตัว · ซ้าย PORT1 ขวา PORT4 · เติมที่ Reload
#include "DroneEasy.hpp"

void setup() {
  drone.beginDefault();
}

void loop() {
  drone.onKey1(key1);
  drone.onKey2(key2);
  drone.onKey3(key3);
  drone.onKey4(key4);
}

// K1 · ขึ้นจาก RCSA แบบถังเปล่า ผ่าน Check Point และลงที่ Reload
void key1() {
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  drone.moveFastForward(208);
  drone.posHold();
  drone.wait(500);
  drone.wait(1100);
  drone.sh(93);
  drone.moveFastForward(292);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}

// K2 · ขึ้นจากจุดลงของ K1 · เป้า 2 ใช้ฝั่งขวา เป้า 1 ใช้ฝั่งซ้าย
void key2() {
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  drone.posHold();
  drone.wait(500);
  drone.wait(1400);
  drone.sh(170);
  drone.moveFastBackward(500);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.moveFastForward(208);
  drone.posHold();
  drone.wait(500);
  drone.wait(1100);
  drone.sh(93);
  drone.moveFastForward(458);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT4, 110);
  drone.wait(1600);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.moveFastBackward(458);
  drone.posHold();
  drone.wait(500);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(458);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT1, 110);
  drone.wait(1600);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.moveFastBackward(166);
  drone.posHold();
  drone.wait(500);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}

// K3 · เป้า 3 แล้วลงเติมที่ Reload
void key3() {
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  drone.posHold();
  drone.wait(500);
  drone.wait(1400);
  drone.sh(170);
  drone.moveFastBackward(500);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.moveFastForward(208);
  drone.posHold();
  drone.wait(500);
  drone.wait(1100);
  drone.sh(93);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(458);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT4, 110);
  drone.wait(1600);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.moveFastBackward(166);
  drone.posHold();
  drone.wait(500);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}

// K4 · โบนัสเขียว แล้วจอดที่ RCSA
void key4() {
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  drone.posHold();
  drone.wait(500);
  drone.wait(1400);
  drone.sh(93);
  drone.moveFastBackward(500);
  drone.posHold();
  drone.wait(500);
  drone.moveFastRight(208);
  drone.posHold();
  drone.wait(500);
  drone.sh(75);
  drone.servoAngle(PORT4, 110);
  drone.wait(1600);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.moveFastLeft(208);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}
`;

export function blueStage8Practice(flight: FlightConfig, mechanism: 'dual' | 'i2' = 'dual', manualBallReload = false): FlightConfig {
  return {
    ...flight,
    duelK1K4: true,
    manualBallReload,
    servoGates: manualBallReload && mechanism === 'dual' ? {
      left: { ...(flight.servoGates ?? defaultGates).left, port: 3 },
      right: { ...(flight.servoGates ?? defaultGates).right, port: 6 },
    } : flight.servoGates,
    singleGate: mechanism === 'i2' ? flight.singleGate ?? 3 : undefined,
    fan: mechanism === 'i2' ? { ...(flight.fan ?? defaultFan), capacity: 20 } : flight.fan,
    initialPayload: { L: 0, R: 0, installed: { 1: 10, 3: 0, 4: 10, 6: 0 } },
    platforms: flight.platforms.map(platform => platform.requiredBalls === undefined
      ? platform : { ...platform, requiredBalls: 10 }),
  };
}

export function blueStage8Sketch(gates: GatePair = defaultGates) {
  return standardSketch.replace(/drone\.servoAngleDual\(PORT1, 0, PORT4, 0\);|drone\.servoAngle\(PORT[14], 110\);/g, command => {
    if (command.startsWith('drone.servoAngleDual')) return dualCommand(gates, 'closed');
    const gate = command.includes('PORT1') ? gates.left : gates.right;
    return `drone.servoAngle(PORT${gate.port}, ${gate.open});`;
  }).replace('ซ้าย PORT1 ขวา PORT4', `ซ้าย PORT${gates.left.port} ขวา PORT${gates.right.port}`);
}
