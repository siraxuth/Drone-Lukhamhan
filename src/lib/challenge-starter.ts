const START_NOTE = '// วางโดรนบนฐานนิ่ง ๆ ก่อนกด KEY 1';

export function missionSketch(body: string, instructions = '') {
  const mission = body.split('\n').map(line => line ? `  ${line}` : '').join('\n');
  return `${START_NOTE}
${instructions ? `${instructions}\n` : ''}void setup() {
  onKey1(runMission);
  onKey2(land);
}

void loop() {
}

void runMission() {
${mission}
}

void land() {
  auto_land();
}
`;
}

export const DEFAULT_CHALLENGE_STARTER = missionSketch(`calibration();
delay(3000);
take_off();
delay(3000);

// เพิ่มคำสั่งเดินทางและทำภารกิจตรงนี้

auto_land();`);
