// Drone Studio · ทีมน้ำเงิน · ด่าน 1 · ใช้กับสนามจำลองเท่านั้น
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
  drone.bw(208);
  drone.autoLand();
}
