// Drone Studio · ทีมน้ำเงิน · ด่าน 8 · ใช้กับสนามจำลองเท่านั้น
// KEY 1 เริ่มบิน / หันหัว 180 องศา / เติมบอลอัตโนมัติในตัวจำลอง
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
  drone.fw(208);
  drone.wait(1800);
  // Ring 2
  drone.sh(73);
  drone.fw(218);
  drone.fw(192);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.bw(130);
  drone.sh(30);
  drone.wait(1800);
  drone.sh(73);
  drone.bw(280);
  drone.wait(450);
  // Ring 1
  drone.sh(123);
  drone.ml(125);
  drone.fw(158);
  drone.fw(302);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.mr(125);
  drone.bw(180);
  drone.sh(30);
  drone.wait(1800);
  drone.sh(123);
  drone.ml(125);
  drone.bw(280);
  drone.mr(125);
  drone.wait(450);
  // Ring 3
  drone.sh(103);
  drone.mr(125);
  drone.fw(158);
  drone.fw(302);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.ml(125);
  drone.bw(180);
  drone.sh(30);
  drone.wait(1800);
  drone.sh(103);
  drone.mr(125);
  drone.bw(280);
  drone.ml(125);
  drone.wait(450);
  // Green bonus
  drone.mr(208);
  drone.bw(208);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  drone.ml(208);
  drone.autoLand();
}
