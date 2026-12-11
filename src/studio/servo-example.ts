import type { ServoTuneSettings } from './servo-settings';

export function servoExampleCode({ port, pulse, minimum, maximum }: ServoTuneSettings) {
  const angle = Math.round((pulse - minimum) * 180 / Math.max(1, maximum - minimum));
  return `#include "DroneEasy.hpp"

// SG90 · ${port} · ${pulse} µs · ประมาณ ${angle}°
void servoTuneExample() {
  drone.servoRelease(${port}, ${pulse});
}

void setup() {
  drone.beginDefault();
  // เปิดบอร์ดแล้วขยับไปค่าจูนนี้หนึ่งครั้ง ไม่ต้องกดรีโมท
  servoTuneExample();
}

void loop() {
  drone.poll();
}

// ถ้าต้องการขยับสองช่องพร้อมกัน:
// drone.servoReleaseDual(PORT3, ${pulse}, PORT6, ${pulse});
`;
}
