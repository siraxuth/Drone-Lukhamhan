import { servoPorts, type ServoPortName } from './servo-ports';

type Argument = { label: string; min: number; max: number; value: number; optional?: boolean; decimal?: boolean };
const arg = (label: string, min: number, max: number, value: number, optional = false, decimal = false): Argument =>
  ({ label, min, max, value, optional, decimal });
const distance = arg('ระยะ (ซม.)', 0, 32767, 100);
// The flight controller reads one byte of centimetres: anything above 255 would wrap around.
const height = arg('ความสูง (ซม.)', 0, 255, 120);
const speed = arg('ระดับความเร็ว', 1, 3, 2, true);
const fastSpeed = { ...speed, value: 3 };
const direction = arg('ทิศทาง (1–7)', 1, 7, 1);
const duration = arg('เวลา (ms)', 0, 30000, 1000);
const degrees = arg('มุม (°)', 0, 360, 90);

type Command = { name: string; label: string; description: string; args: Argument[]; preview: boolean };
const command = (name: string, label: string, description: string, args: Argument[] = [], preview = true): Command =>
  ({ name, label, description, args, preview });

export const commandGroupEnglish: Record<string, string> = {
  'ปรับเทียบและหยุด': 'Calibrate / Stop', 'ขึ้นบินและลงจอด': 'Takeoff / Land', 'การเคลื่อนที่': 'Move',
  'ความสูงและเซนเซอร์': 'Height / Sensors', 'โหมดบินและกล้อง': 'Flight / Camera',
  'เซอร์โวและกลไก': 'Servo / Mechanism', 'ไฟ LED · NeoPixel': 'LED / NeoPixel',
};

export const commandGroups = [
  {
    label: 'ขึ้นบินและลงจอด',
    commands: [
      command('takeOff', 'ขึ้นบิน', 'ส่งคำสั่งขึ้นบินไปยัง Flight Controller'),
      command('autoLand', 'ลงจอด', 'สั่งค้างตำแหน่งก่อนให้ Flight Controller ลงจอดอัตโนมัติ'),
      command('stopMotor', 'ตัดมอเตอร์', 'หยุดมอเตอร์ทันที ใช้เมื่อจำเป็น'),
      command('calibration', 'ปรับเทียบ', 'สั่งปรับเทียบเซนเซอร์บนพื้นราบ', [], false),
      command('calibrateAndDelay', 'ปรับเทียบแล้วรอ', 'สั่งปรับเทียบและรอตามเวลาที่กำหนด', [duration]),
      command('wait', 'รอ', 'รอตามเวลาที่กำหนดโดยยังตรวจคำสั่งรีโมท', [duration]),
      command('settle', 'เบรกแล้วรอ', 'สั่งค้างตำแหน่งแล้วรอให้โดรนนิ่ง', [{ ...duration, value: 220, optional: true }]),
      command('posHold', 'ค้างตำแหน่ง', 'สั่งให้ Flight Controller ค้างตำแหน่ง', [speed]),
    ],
  },
  {
    label: 'การเคลื่อนที่',
    commands: [
      ...([
        ['fw', 'moveForward', 'moveFastForward', 'หน้า'],
        ['bw', 'moveBackward', 'moveFastBackward', 'หลัง'],
        ['ml', 'moveLeft', 'moveFastLeft', 'ซ้าย'],
        ['mr', 'moveRight', 'moveFastRight', 'ขวา'],
      ] as const).flatMap(([alias, normal, fast, label]) => [
        command(alias, `ไปด้าน${label}แล้วนิ่ง`, 'เคลื่อนตามระยะด้วยค่าคาลิเบรตปกติ แล้วค้างอีก 400 ms', [distance]),
        command(normal, `ไปด้าน${label}`, 'เคลื่อนตามระยะด้วยค่าคาลิเบรตปกติ', [distance, speed]),
        command(fast, `ไปด้าน${label}แบบเร็ว`, 'เคลื่อนตามระยะด้วยค่าคาลิเบรตโหมดเร็ว', [distance, fastSpeed]),
      ]),
      command('direction', 'เคลื่อนต่อเนื่อง', '1 หน้า, 2 หลัง, 3 ซ้าย, 4 ขวา, 5 ขึ้น, 6 ลง, 7 ค้าง', [direction, { ...speed, optional: false }]),
      command('moveTimeDir', 'เคลื่อนด้วยตัวคูณ', 'คำนวณเวลาจากระยะ × ms/ซม. แล้วค้างตำแหน่ง', [direction, distance, arg('ตัวคูณ (ms/ซม.)', 0.01, 100, 15.83, false, true), speed]),
      command('setPos', 'กำหนดตำแหน่ง X/Y (ยังใช้ไม่ได้)', 'ส่งพิกัด X/Y แบบมีเครื่องหมายไปยังตัวควบคุมการบิน', [arg('X (ซม.)', -32768, 32767, 0), arg('Y (ซม.)', -32768, 32767, 0)], false),
      command('setYaw', 'หมุนตามมุม', 'สั่งหมุน 1 ขวา หรือ 2 ซ้าย ตามองศา แล้วทำคำสั่งถัดไปทันที', [arg('ด้าน (1 ขวา / 2 ซ้าย)', 1, 2, 1), degrees]),
      command('yawBy', 'หมุนแล้วรอ', 'สั่งหมุนแล้วรอตามเวลาต่อองศาใน config', [arg('ด้าน (1 ขวา / 2 ซ้าย)', 1, 2, 1), degrees]),
      command('smartYaw', 'หมุนแล้วผ่อน', 'แบ่งการหมุนเป็นสองช่วงแล้วหมุนชดเชยตาม config', [arg('มุม (°) ค่าลบหมุนซ้าย', -360, 360, 90)]),
      command('up', 'ไต่ขึ้นตามเวลา', 'ไต่ขึ้นตามเวลาแล้วค้าง', [fastSpeed, { ...duration, value: 500, optional: true }]),
      command('down', 'ลดระดับตามเวลา', 'ลดระดับตามเวลาแล้วค้าง', [fastSpeed, { ...duration, value: 500, optional: true }]),
    ],
  },
  {
    label: 'ความสูงและเซนเซอร์',
    commands: [
      command('setHeight', 'ตั้งความสูง', 'กำหนดเป้าหมายเป็นเซนติเมตรเหนือผิวฐาน/พื้นใต้โดรน (ฐานสีเขียว = 0) แล้วคืนค่าทันที ไม่ได้รอจนถึงระดับนั้น · อย่าสั่ง posHold() ต่อเร็ว เพราะอาจเขียนทับเป้าความสูง', [height]),
      command('sh', 'ตั้งความสูงแล้วรอ', 'ส่งค่าเป้าหมายความสูง แล้วรอ 400 ms', [height]),
      command('holdHeight', 'ค้างที่ความสูง', 'ตั้งความสูงและสั่งค้างตำแหน่ง', [height, speed]),
      command('smoothSetHeight', 'ไต่ทีละขั้น', 'ปรับความสูงทีละขั้นและรอทุกครั้งที่เปลี่ยนเป้าหมาย', [height, arg('ขั้น (ซม.)', 1, 65535, 10, true), { ...duration, value: 200, optional: true }]),
      command('poll', 'อ่านเฟรมเซนเซอร์', 'ขอข้อมูลเซนเซอร์จาก Flight Controller', [], false),
      command('heightCm', 'บันทึกความสูง', 'พิมพ์ความสูงลง Serial · ต้องใช้รีโมตที่ลงเฟิร์มแวร์ Studio เปิดอยู่ในโหมดโปรแกรม · ละเอียด 2 ซม. สูงสุด 222', [], false),
      command('readGroundDistanceCm', 'อ่านระยะจากพื้น', 'พิมพ์ค่าระยะจากพื้นลง Serial เมื่อมีข้อมูลใหม่', [], false),
      command('readStableGroundDistanceCm', 'อ่านระยะนิ่งจากพื้น', 'พิมพ์ค่าระยะจากพื้นหลังผ่านตัวกรองความนิ่ง', [], false),
    ],
  },
  {
    label: 'โหมดบินและกล้อง',
    commands: [
      command('rotate', 'หมุนในโหมดสำเร็จรูป', 'ใช้ท่าหมุนสำเร็จรูปของ Flight Controller', [], false),
      command('flip', 'เรียก flip', 'ฟังก์ชันนี้ไม่มีผลในโค้ดบนบอร์ดรุ่นที่นำมาใช้', [], false),
      command('circle360', 'บินเป็นวง', 'เรียกโหมดบินเป็นวงของ Flight Controller', [], false),
      command('jump', 'เปิดโหมดกระโดด', 'เปิดโหมดกระโดดของ Flight Controller', [], false),
      command('jumpEnd', 'ปิดโหมดกระโดด', 'ออกจากโหมดกระโดดของ Flight Controller', [], false),
      command('beep', 'บี๊บ', 'สั่งบัซเซอร์บน Flight Controller และเล่นเสียงบี๊บในสนามจำลอง', [arg('จำนวนครั้ง', 1, 10, 1)]),
      command('picture', 'ถ่ายภาพ', 'ส่งคำสั่งถ่ายภาพไปยัง Flight Controller', [], false),
      command('videoBegin', 'เริ่มบันทึกวิดีโอ', 'ส่งคำสั่งเริ่มบันทึกภาพ', [], false),
      command('videoEnd', 'หยุดบันทึกวิดีโอ', 'ส่งคำสั่งหยุดบันทึกภาพ', [], false),
      command('motor', 'ทดสอบมอเตอร์', 'ส่งคำสั่งทดสอบมอเตอร์รายตัว', [arg('หมายเลขมอเตอร์', 1, 4, 1), arg('ระดับกำลัง', 0, 100, 0)], false),
    ],
  },
  {
    label: 'เซอร์โวและกลไก',
    commands: [
      command('servoRelease', 'ตั้งพัลส์เซอร์โว', 'ตั้งตำแหน่งเซอร์โวหนึ่งช่อง · เลือกได้ PORT1–PORT6', [arg('พอร์ต (1–6)', 1, 6, 3), arg('พัลส์ (µs)', 300, 3000, 1500)], false),
      command('servoReleaseDual', 'ตั้งพัลส์เซอร์โวสองช่อง', 'ตั้งตำแหน่งเซอร์โวสองช่องพร้อมกัน · แต่ละช่องเลือก PORT1–PORT6', [arg('พอร์ต 1 (1–6)', 1, 6, 3), arg('พัลส์ 1 (µs)', 300, 3000, 1500), arg('พอร์ต 2 (1–6)', 1, 6, 6), arg('พัลส์ 2 (µs)', 300, 3000, 1500)], false),
      command('servoAngle', 'หมุนเซอร์โวเป็นองศา', '0–180° · ใช้ช่วงพัลส์จากบล็อกกฎเซอร์โว', [arg('พอร์ต (1–6)', 1, 6, 3), arg('มุม (°)', 0, 180, 90)], false),
      command('servoAngleDual', 'หมุนเซอร์โวสองช่องเป็นองศา', 'สองช่องเริ่มและหยุดพร้อมกัน', [arg('พอร์ต 1 (1–6)', 1, 6, 3), arg('มุม 1 (°)', 0, 180, 90), arg('พอร์ต 2 (1–6)', 1, 6, 6), arg('มุม 2 (°)', 0, 180, 90)], false),
      command('servoAngleCustom', 'หมุนองศา กำหนดช่วงพัลส์เอง', 'สำหรับเซอร์โวที่ช่วงไม่เท่าตัวอื่น', [arg('พอร์ต (1–6)', 1, 6, 3), arg('มุม (°)', 0, 180, 90), arg('พัลส์ที่ 0° (µs)', 300, 3000, 490), arg('พัลส์ที่ 180° (µs)', 300, 3000, 2550)], false),
      command('servoAngleDualCustom', 'สองช่องเป็นองศา กำหนดช่วงเอง', 'กำหนดช่วงพัลส์แยกของแต่ละตัว', [arg('พอร์ต 1 (1–6)', 1, 6, 3), arg('มุม 1 (°)', 0, 180, 90), arg('พัลส์ 1 ที่ 0°', 300, 3000, 490), arg('พัลส์ 1 ที่ 180°', 300, 3000, 2550), arg('พอร์ต 2 (1–6)', 1, 6, 6), arg('มุม 2 (°)', 0, 180, 90), arg('พัลส์ 2 ที่ 0°', 300, 3000, 490), arg('พัลส์ 2 ที่ 180°', 300, 3000, 2550)], false),
    ],
  },
  {
    label: 'ไฟ LED · NeoPixel',
    commands: [
      command('ledColor', 'ตั้งสีทั้งแถบ', 'ตั้งสี NeoPixel ทั้ง 20 ดวงที่เลือกได้บน PORT1–PORT6 แล้วแสดงผลทันที', [arg('พอร์ต (1–6)', 1, 6, 5), arg('แดง (0–255)', 0, 255, 255), arg('เขียว (0–255)', 0, 255, 0), arg('น้ำเงิน (0–255)', 0, 255, 0)], false),
      command('ledPixel', 'ตั้งสี LED รายดวง', 'ตั้งสี LED รายดวงบน PORT1–PORT6 · index เริ่มจาก 0 ถึง 19', [arg('พอร์ต (1–6)', 1, 6, 5), arg('index (0–19)', 0, 19, 0), arg('แดง (0–255)', 0, 255, 255), arg('เขียว (0–255)', 0, 255, 0), arg('น้ำเงิน (0–255)', 0, 255, 0)], false),
      command('ledBrightness', 'ปรับความสว่าง', 'ปรับความสว่างแถบ LED ที่เลือกบน PORT1–PORT6 · 0–255 · เริ่มต้นจำกัดไว้ที่ 24 เพื่อลดกระแส', [arg('พอร์ต (1–6)', 1, 6, 5, true), arg('ความสว่าง (0–255)', 0, 255, 24)], false),
      command('ledShow', 'แสดงเฟรม LED', 'ส่งเฟรมที่ตั้งไว้ไปยัง LED บนพอร์ตที่เลือก · ค่าเริ่มต้น PORT5', [arg('พอร์ต (1–6)', 1, 6, 5, true)], false),
      command('ledClear', 'ปิด LED ทั้งแถบ', 'ล้างและปิด LED บนพอร์ตที่เลือก · ค่าเริ่มต้น PORT5', [arg('พอร์ต (1–6)', 1, 6, 5, true)], false),
      command('ledRainbow', 'แสดงสีรุ้ง', 'แสดงสีรุ้งบน LED 20 ดวงในพอร์ตที่เลือก · ค่าเริ่มต้น PORT5', [arg('พอร์ต (1–6)', 1, 6, 5, true)], false),
      command('ledFlow', 'ไล่สีเคลื่อนไหว', 'ไล่เฉดสีรุ้งต่อเนื่องบนพอร์ตที่เลือก · ค่าเริ่มต้น PORT5 · ต้องเรียก drone.poll() ใน loop()', [arg('พอร์ต (1–6)', 1, 6, 5, true)], false),
      command('ledDemo', 'ทดสอบสี LED', 'ทดสอบ LED 20 ดวงบนพอร์ตที่เลือกด้วยสีแดง เขียว น้ำเงิน แล้วปิดไฟ · ค่าเริ่มต้น PORT5', [arg('พอร์ต (1–6)', 1, 6, 5, true)], false),
    ],
  },
];

export const commands = new Map(commandGroups.flatMap(group => group.commands).map(entry => [entry.name, entry]));

const englishNames: Record<string, string> = {
  fw: 'Move Forward and Hover', bw: 'Move Backward and Hover', ml: 'Move Left and Hover', mr: 'Move Right and Hover',
  sh: 'Set Height and Wait', up: 'Climb by Time', down: 'Descend by Time', posHold: 'Position Hold',
  setYaw: 'Turn by Angle', yawBy: 'Turn and Wait', smartYaw: 'Smooth Turn', setPos: 'Set X/Y Position', servoAngle: 'Servo Angle', servoAngleDual: 'Dual Servo Angle', servoAngleCustom: 'Servo Angle (own range)', servoAngleDualCustom: 'Dual Servo Angle (own range)',
  heightCm: 'Read Height', readGroundDistanceCm: 'Read Ground Distance', readStableGroundDistanceCm: 'Read Stable Ground Distance',
  beep: 'Beep', videoBegin: 'Start Video', videoEnd: 'Stop Video', jumpEnd: 'End Jump Mode',
  ledColor: 'Strip Color', ledPixel: 'Pixel Color', ledBrightness: 'Brightness',
  ledShow: 'Show Frame', ledClear: 'Clear LEDs', ledRainbow: 'Rainbow', ledFlow: 'Flowing Rainbow', ledDemo: 'LED Test',
};

export function commandEnglish(name: string) {
  return englishNames[name] ?? name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase());
}

/** A compact view of the public Arduino calls behind each Studio command. */
export function commandImplementation(name: string, values: Array<number | string> = []) {
  const value = (index: number, fallback: string) => values[index] ?? `<${fallback}>`;
  const port = (index: number, fallback: ServoPortName) => servoPorts.find(item => item.number === values[index])?.name ?? fallback;
  const mappings: Record<string, string> = {
    takeOff: 'pArduino->take_off();', autoLand: 'pArduino->auto_land();', stopMotor: 'pArduino->stop_motor();',
    calibration: 'pArduino->calibration();', calibrateAndDelay: `pArduino->calibrateAndDelay(${value(0, 'milliseconds')});`,
    wait: `pArduino->wait(${value(0, 'milliseconds')});`,
    settle: `pArduino->set_direction(7, 2);\npArduino->wait(${value(0, 'milliseconds')});`,
    fw: `pArduino->move_forward_cm(${value(0, 'distance_cm')});\npArduino->set_direction(7, 2);\npArduino->wait(400);`,
    bw: `pArduino->move_backward_cm(${value(0, 'distance_cm')});\npArduino->set_direction(7, 2);\npArduino->wait(400);`,
    ml: `pArduino->move_left_cm(${value(0, 'distance_cm')});\npArduino->set_direction(7, 2);\npArduino->wait(400);`,
    mr: `pArduino->move_right_cm(${value(0, 'distance_cm')});\npArduino->set_direction(7, 2);\npArduino->wait(400);`,
    direction: `pArduino->set_direction(${value(0, 'direction')}, ${value(1, 'speed')});`,
    moveTimeDir: `pArduino->set_direction(${value(0, 'direction')}, ${value(3, 'speed')});\nif (!pArduino->wait(ms_round(${value(1, 'distance_cm')} * ${value(2, 'ms_per_cm')}))) return;\npArduino->set_direction(7, 1);\npArduino->wait(220);`,
    setHeight: `pArduino->set_height(${value(0, 'height_cm')});`,
    sh: `pArduino->set_height(${value(0, 'height_cm')});\npArduino->wait(400);`,
    holdHeight: `pArduino->poshold_heights(${value(0, 'height_cm')}, ${value(1, 'speed')});`,
    smoothSetHeight: `pArduino->smooth_set_height(${value(0, 'height_cm')}, ${value(1, 'step_cm')}, ${value(2, 'delay_ms')});`,
    setYaw: `pArduino->set_yaw(${value(0, 'direction')}, ${value(1, 'degrees')});`,
    yawBy: `pArduino->set_yaw(${value(0, 'direction')}, ${value(1, 'degrees')});\npArduino->wait(YAW_MS_PER_DEG * ${value(1, 'degrees')} + YAW_EXTRA_MS);`,
    smartYaw: `smart_yaw(${value(0, 'degrees')});`,
    up: `pArduino->up(${value(0, 'speed')}, ${value(1, 'milliseconds')});`,
    down: `pArduino->down(${value(0, 'speed')}, ${value(1, 'milliseconds')});`,
    posHold: `pArduino->poshold(${value(0, 'speed')});`,
    poll: 'drone.poll();', heightCm: 'Serial.println(pArduino->get_height_cm());',
    rotate: 'pArduino->rotate();', circle360: 'pArduino->circle_360();',
    jump: 'pArduino->jump();', jumpEnd: 'pArduino->jump_end();', picture: 'pArduino->picture();',
    beep: `pArduino->beep(${value(0, 'times')});`,
    videoBegin: 'pArduino->video_begin();', videoEnd: 'pArduino->video_end();',
    motor: `pArduino->motor(${value(0, 'motor_number')}, ${value(1, 'power')});`,
    servoRelease: `drone.servoRelease(${port(0, 'PORT3')}, ${value(1, 'pulse_us')});`,
    servoAngle: `drone.servoAngle(${port(0, 'PORT3')}, ${value(1, 'degrees')});`,
    servoAngleDual: `drone.servoAngleDual(${port(0, 'PORT3')}, ${value(1, 'degrees_1')}, ${port(2, 'PORT6')}, ${value(3, 'degrees_2')});`,
    servoAngleCustom: `drone.servoAngleCustom(${port(0, 'PORT3')}, ${value(1, 'degrees')}, ${value(2, 'pulse_min')}, ${value(3, 'pulse_max')});`,
    servoAngleDualCustom: `drone.servoAngleDualCustom(${port(0, 'PORT3')}, ${value(1, 'degrees_1')}, ${value(2, 'min_1')}, ${value(3, 'max_1')}, ${port(4, 'PORT6')}, ${value(5, 'degrees_2')}, ${value(6, 'min_2')}, ${value(7, 'max_2')});`,
    servoReleaseDual: `drone.servoReleaseDual(${port(0, 'PORT3')}, ${value(1, 'pulse_1_us')}, ${port(2, 'PORT6')}, ${value(3, 'pulse_2_us')});`,
    ledColor: `drone.ledColor(${port(0, 'PORT5')}, ${value(1, 'red')}, ${value(2, 'green')}, ${value(3, 'blue')});`,
    ledPixel: `drone.ledPixel(${port(0, 'PORT5')}, ${value(1, 'index_0_to_19')}, ${value(2, 'red')}, ${value(3, 'green')}, ${value(4, 'blue')});`,
    ledBrightness: `drone.ledBrightness(${port(0, 'PORT5')}, ${value(1, 'brightness_0_to_255')});`,
    ledShow: `drone.ledShow(${port(0, 'PORT5')});`, ledClear: `drone.ledClear(${port(0, 'PORT5')});`,
    ledRainbow: `drone.ledRainbow(${port(0, 'PORT5')});`,
    ledFlow: `drone.ledFlow(${port(0, 'PORT5')});`,
    ledDemo: `drone.ledDemo(${port(0, 'PORT5')});`,
  };
  const directMove = /^(move|moveFast)(Forward|Backward|Left|Right)$/.exec(name);
  if (directMove) {
    const directionName = { Forward: 'forward', Backward: 'backward', Left: 'left', Right: 'right' }[directMove[2] as 'Forward' | 'Backward' | 'Left' | 'Right'];
    const functionName = directMove[1] === 'moveFast' ? `move_${directionName}_fast` : `move_${directionName}_cm`;
    return `pArduino->${functionName}(${value(0, 'distance_cm')}${directMove[1] === 'moveFast' ? '' : `, ${value(1, 'speed')}`});`;
  }
  if (name === 'moveForwardTime' || name === 'moveBackwardTime' || name === 'moveLeftTime' || name === 'moveRightTime') {
    return 'No direct Arduino implementation is available in this firmware bundle.';
  }
  return mappings[name] ?? 'No direct Arduino implementation is available in this firmware bundle.';
}

export const motionConfig = {
  MS_PER_CM_FWD: 15.83, MS_PER_CM_BACK: 15.88, MS_PER_CM_LEFT: 15.80, MS_PER_CM_RIGHT: 15.80,
  MS_PER_CM_FWD_FAST: 13.00, MS_PER_CM_BACK_FAST: 12.75, MS_PER_CM_LEFT_FAST: 12.70, MS_PER_CM_RIGHT_FAST: 12.70,
  AUTO_LAND_HOLD_MS: 700, YAW_MS_PER_DEG: 42, YAW_EXTRA_MS: 120, YAW_SETTLE_MS: 220, YAW_TRIM_DEG: 4,
  MIN_HEIGHT_CM: 30, LOW_HEIGHT_CM: 80, LOW_BRAKE_MS: 500,
  LAND_APPROACH_CM: 30, LAND_DESCEND_MS: 2500,
  SERVO_PRE_MOVE_DELAY_MS: 300, SERVO_MOVE_STEPS: 100, SERVO_HOLD_FRAMES: 15,
  SERVO_DEGREE_MIN_PULSE: 490, SERVO_DEGREE_MAX_PULSE: 2550,
};
// Kept so that older projects still open; flight-check refuses to build them.
export const retiredCommands: Record<string, string> = {
  setPos: 'บอร์ดอ่านค่า X/Y เป็นความสูง ใช้ moveForward/moveLeft แทน',
  flip: 'โค้ดบนบอร์ดไม่ได้ทำอะไรเลย',
  readGroundDistanceCm: 'ไม่มีข้อมูลระยะส่งมาถึง Nano ใช้ heightCm() แทน',
  readStableGroundDistanceCm: 'ไม่มีข้อมูลระยะส่งมาถึง Nano ใช้ heightCm() แทน',
};
export const configUnit = (name: string) => name.startsWith('MS_PER_CM') ? 'ms/ซม.' : name === 'YAW_MS_PER_DEG' ? 'ms/°' : name === 'YAW_TRIM_DEG' ? '°' : name.endsWith('_CM') ? 'ซม.' : name.endsWith('_PULSE') ? 'µs' : name.endsWith('_STEPS') || name.endsWith('_FRAMES') ? '×20 ms' : 'ms';
export const defaultConfig = { ...motionConfig,
  LAND_ASSIST_ENABLED: 1, LAND_FIRST_ENABLED: 1, LAND_APPROACH_ENABLED: 1, LAND_FINAL_ENABLED: 1,
  LAND_FINAL_HOLD_MS: motionConfig.AUTO_LAND_HOLD_MS,
  LOW_BRAKE_ENABLED: 1, YAW_EXTRA_ENABLED: 1, SERVO_DELAY_ENABLED: 1,
};
export type StudioConfig = typeof defaultConfig;
export const setupDefaults = {
  // FC firmware sets these behaviours. The Nano does not report their calibration.
  takeoffHeight: 120, climbSpeed: 65, descentSpeed: 50, yawMsPerDegree: 42, responseMs: 160,
};
export type ModelConfig = typeof setupDefaults;
