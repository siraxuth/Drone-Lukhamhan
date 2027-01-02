import { defaultFan, dualCommand, type GatePair, type FanTune } from '@/flight/servo-gates';

const defaultSketch = `// Studio · ทีมน้ำเงิน ด่าน 8 · ชุดปล่อย SolidCraft 2×2 + I2
// โหมดฝึก 10 ลูกต่อบ่อ · ตั้งหัว 180° ที่ RCSA · ซ้าย PORT3 ขวา PORT6
#include "DroneEasy.hpp"

void setup() {
  drone.beginDefault();
}

void loop() {
  drone.onKey1(flyMission);
  drone.onKey2(key2);
  drone.onKey3(key3);
}

void flyMission() {
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  drone.wait(200);
  drone.moveFastForward(208);
  drone.posHold();
  drone.wait(1500);
  drone.autoLand();
}

void key2() {
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(100);
  drone.wait(250);
  // ห่วง 2 แล้วกลับเหนือแนวห่วงก่อนเข้าห่วง 3
  drone.moveFastForward(200);
  drone.posHold();
  drone.wait(250);
  drone.sh(180);
  drone.moveFastBackward(200);
  drone.posHold();
  drone.wait(250);
  drone.sh(100);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(250);
  drone.moveFastForward(200);
  drone.posHold();
  drone.wait(250);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(250);
  drone.sh(180);
  drone.moveFastBackward(200);
  drone.posHold();
  drone.wait(250);
  drone.sh(100);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(250);
  drone.moveFastForward(292);
  drone.posHold();
  drone.wait(250);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(250);
  drone.autoLand();
}

// K3 · กด Load 40 ลูกหลัง K2 ลงที่ Reload · หัว 180°
void key3() {
  drone.servoAngleDual(PORT3, 90, PORT6, 90);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  // เป้า 2 → 1 → 3 → โบนัสเขียว
  drone.sh(100);
  drone.moveFastForward(166);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT6, 49);
  drone.wait(1600);
  drone.servoAngleDual(PORT3, 90, PORT6, 90);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT3, 49);
  drone.wait(1600);
  drone.servoAngleDual(PORT3, 90, PORT6, 90);
  drone.moveFastRight(250);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT6, 131);
  drone.wait(1600);
  drone.servoAngleDual(PORT3, 90, PORT6, 90);
  drone.moveFastRight(83);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(666);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT3, 131);
  drone.wait(1600);
  drone.servoAngleDual(PORT3, 90, PORT6, 90);
  drone.moveFastLeft(208);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}
`;

export function blueStage8I2Sketch(tune: FanTune = defaultFan) {
  return defaultSketch
    .replaceAll('PORT3, 90, PORT6, 90', `PORT3, ${tune.closed}, PORT6, ${tune.closed}`)
    .replace(/servoAngle\((PORT[36]), (49|131)\)/g, (_, port, angle) => `servoAngle(${port}, ${angle === '49' ? tune.right : tune.left})`);
}

export function blueStage8K3DualSketch(gates: GatePair) {
  return defaultSketch
    .replace('ชุดปล่อย SolidCraft 2×2 + I2', 'ชุดปล่อยเซอร์โวคู่')
    .replaceAll('drone.servoAngleDual(PORT3, 90, PORT6, 90);', dualCommand(gates, 'closed'))
    .replace(/drone\.servoAngle\(PORT([36]), (49|131)\);/g, (_, port) => {
      const gate = port === '3' ? gates.left : gates.right;
      return `drone.servoAngle(PORT${gate.port}, ${gate.open});`;
    });
}
