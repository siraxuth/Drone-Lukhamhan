// Drone Studio · ทีมน้ำเงิน · ด่าน 8 · ใช้กับสนามจำลองเท่านั้น
// KEY 1 เริ่มบิน / หันหัว 180 องศา / เติมบอลอัตโนมัติในตัวจำลอง
// ซ้าย PORT1 · ขวา PORT4 · ตรวจพอร์ตและมุมก่อนสั่งงาน
#include "DroneEasy.hpp"

void setup() {
  drone.beginDefault();
}

void loop() {
  drone.onKey1(flyMission);
}

void flyMission() {
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  // Check Point
  drone.moveFastForward(208);
  drone.posHold();
  drone.wait(500);
  drone.wait(1600);
  // Ring 2
  drone.sh(103);
  drone.moveFastForward(190);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(268);
  drone.posHold();
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.moveFastBackward(166);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.wait(1600);
  drone.sh(103);
  drone.moveFastBackward(292);
  drone.posHold();
  drone.wait(500);
  // Ring 1
  drone.sh(78);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(190);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(268);
  drone.posHold();
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(166);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.wait(1600);
  drone.sh(78);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(292);
  drone.posHold();
  drone.wait(500);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  // Ring 3
  drone.sh(128);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(190);
  drone.posHold();
  drone.wait(500);
  drone.moveFastForward(268);
  drone.posHold();
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(166);
  drone.posHold();
  drone.wait(500);
  drone.sh(30);
  drone.wait(1600);
  drone.sh(128);
  drone.moveFastRight(125);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(292);
  drone.posHold();
  drone.wait(500);
  drone.moveFastLeft(125);
  drone.posHold();
  drone.wait(500);
  // Green bonus
  drone.moveFastRight(208);
  drone.posHold();
  drone.wait(500);
  drone.moveFastBackward(208);
  drone.posHold();
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.moveFastLeft(208);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}
