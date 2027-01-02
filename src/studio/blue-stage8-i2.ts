import { defaultFan, defaultGates, dualCommand, type GatePair, type FanTune, type GatePort } from '@/flight/servo-gates';

const defaultSketch = `// Studio · ทีมน้ำเงิน ด่าน 8 · ชุดปล่อย SolidCraft 2×2 + I2
// โหมดฝึก 10 ลูกต่อบ่อ · ตั้งหัว 180° ที่ RCSA · เซอร์โวเดียว PORT3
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
  drone.wait(300);
  drone.autoLand();
}

void key2() {
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(100);
  drone.wait(250);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(250);
  drone.moveFastForward(200);
  drone.posHold();
  drone.wait(250);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(250);
  drone.moveFastBackward(200);
  drone.posHold();
  drone.wait(250);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(250);
  drone.moveFastForward(300);
  drone.posHold();
  drone.wait(250);
  drone.moveFastRight(115);
  drone.posHold();
  drone.wait(250);
  drone.autoLand();
}

// K3 · เริ่มหลัง K2 ลงที่ Reload · หัว 180°
void key3() {
  drone.servoAngle(PORT3, 90);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  // จัดเข้ากลาง Reload จากจุดลงของ K2
  drone.moveFastRight(10);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(8);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.posHold();
  drone.wait(500);
  drone.wait(1500);
  // กลับด้าน Check Point เหนือห่วง แล้วลดระดับก่อนบินไปเป้า 2
  drone.sh(170);
  drone.moveFastBackward(292);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.posHold();
  drone.wait(500);
  drone.wait(1500);
  drone.sh(93);
  drone.moveFastForward(458);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT3, 49);
  drone.wait(1600);
  drone.servoAngle(PORT3, 90);
  // เป้า 1
  drone.moveFastBackward(458);
  drone.posHold();
  drone.wait(500);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(458);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT3, 131);
  drone.wait(1600);
  drone.servoAngle(PORT3, 90);
  // เติมรอบสองที่ Reload
  drone.moveFastBackward(166);
  drone.posHold();
  drone.wait(500);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.posHold();
  drone.wait(500);
  drone.wait(1500);
  // เป้า 3
  drone.sh(170);
  drone.moveFastBackward(292);
  drone.posHold();
  drone.wait(500);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.sh(93);
  drone.moveFastForward(458);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT3, 49);
  drone.wait(1600);
  drone.servoAngle(PORT3, 90);
  // บินกลับผ่านห่วง 3 แล้วไปบ่อเขียว
  drone.moveFastBackward(458);
  drone.posHold();
  drone.wait(500);
  drone.moveFastRight(83);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(208);
  drone.posHold();
  drone.wait(500);
  drone.servoAngle(PORT3, 131);
  drone.wait(1600);
  drone.servoAngle(PORT3, 90);
  // ลง RCSA
  drone.moveFastLeft(208);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}
`;

export function blueStage8I2Sketch(port: GatePort = 3, tune: FanTune = defaultFan) {
  const angles: Record<string, number> = { '90': tune.closed, '49': tune.right, '131': tune.left };
  return defaultSketch
    .replace(/servoAngle\(PORT3, (90|49|131)\)/g, (_, angle: string) => `servoAngle(PORT${port}, ${angles[angle]})`)
    .replace('เซอร์โวเดียว PORT3', `เซอร์โวเดียว PORT${port}`);
}

export function blueStage8K3DualSketch(gates: GatePair = defaultGates) {
  return defaultSketch
    .replace('ชุดปล่อย SolidCraft 2×2 + I2', 'ชุดปล่อยเซอร์โวคู่')
    .replace('เซอร์โวเดียว PORT3', `ซ้าย PORT${gates.left.port} · ขวา PORT${gates.right.port}`)
    .replace(/drone\.servoAngle\(PORT3, (90|49|131)\);/g, (_, angle: string) => {
      if (angle === '90') return dualCommand(gates, 'closed');
      const gate = angle === '49' ? gates.right : gates.left;
      return `drone.servoAngle(PORT${gate.port}, ${gate.open});`;
    });
}
