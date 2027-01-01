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
  drone.wait(1600);
  // Ring 2
  drone.sh(103);
  drone.fw(190);
  drone.fw(268);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.bw(166);
  drone.sh(30);
  drone.wait(1600);
  drone.sh(103);
  drone.bw(292);
  drone.wait(450);
  // Ring 1
  drone.sh(78);
  drone.ml(125);
  drone.fw(190);
  drone.fw(268);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.mr(125);
  drone.bw(166);
  drone.sh(30);
  drone.wait(1600);
  drone.sh(78);
  drone.ml(125);
  drone.bw(292);
  drone.mr(125);
  drone.wait(450);
  // Ring 3
  drone.sh(128);
  drone.mr(125);
  drone.fw(190);
  drone.fw(268);
  drone.wait(500);
  drone.servoAngleDual(PORT1, 110, PORT4, 110);
  drone.wait(1200);
  drone.servoAngleDual(PORT1, 0, PORT4, 0);
  // Reload
  drone.ml(125);
  drone.bw(166);
  drone.sh(30);
  drone.wait(1600);
  drone.sh(128);
  drone.mr(125);
  drone.bw(292);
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
