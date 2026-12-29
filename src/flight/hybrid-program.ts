import type { ScenarioView } from '@/lib/scenarios';

export function hybridStarter(scenario: ScenarioView): string {
  const hasBall = scenario.config.requiresPayload;
  return `// ขึ้นบินใน Manual แล้วกด M บนคีย์บอร์ด หรือ K1 บนรีโมท เพื่อเข้า Coding
void setup() {
  onKey2(hover);
  onKey3(forward);
  onKey4(backward);
  onKey5(left);
  onKey6(right);
  onKey7(turnRight);
  onKey8(raiseToHoop);
  onKey9(${hasBall ? 'releaseBall' : 'turnLeft'});
  onKey10(land);
}

void loop() {
}

void hover() { poshold(); }
void forward() { move_forward(100); }
void backward() { move_backward(100); }
void left() { move_left(100); }
void right() { move_right(100); }
void turnRight() { set_yaw(1, 90); }
void raiseToHoop() { set_height(110); }
${hasBall ? 'void releaseBall() { drop(); }' : 'void turnLeft() { set_yaw(2, 90); }'}
void land() { auto_land(); }
`;
}
