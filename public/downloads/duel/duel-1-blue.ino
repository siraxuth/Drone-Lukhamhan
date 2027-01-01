// Drone Studio · ทีมน้ำเงิน · ด่าน 1 · ใช้กับสนามจำลองเท่านั้น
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
  drone.calibrateAndDelay(3000);
  drone.takeOff();
  drone.wait(3000);
  drone.sh(30);
  // Check Point
  drone.moveFastForward(208);
  drone.posHold();
  drone.wait(500);
  drone.wait(1600);
  drone.moveFastBackward(208);
  drone.posHold();
  drone.wait(500);
  drone.autoLand();
}
