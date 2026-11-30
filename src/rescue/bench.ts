import { modules } from './airframe';

export const benchParts = [{ id: 'FRAME', label: 'โครงลำกลาง' }, ...modules];
export const partFamily = (id: string) => (id === 'GIMBAL_HEAD' ? 'GIMBAL' : id.split('_')[0]);
export const station = (id: string) => Number(id.split('_')[1]);
export const clockwise = (id: string) => station(id) % 2 === 0;
export const handed = (id: string) => ['MOTOR', 'PROP'].includes(partFamily(id));
export const rotationMark = (id: string) => (clockwise(id) ? 'CW ↻' : 'CCW ↺');
export const partName = (id: string) => benchParts.find((p) => p.id === id)?.label ?? id;

export const equipment: Record<string, { name: string; purpose: string; operation: string }> = {
  FRAME: {
    name: 'โครงลำ',
    purpose: 'เป็นจุดอ้างอิงของชิ้นส่วนทั้งลำและปกป้องชุดควบคุมภายใน',
    operation: 'แรงจากแขนและขาสกีส่งผ่านโครงกลาง วางโครงบนแท่นโดยให้หัวลำตรงกับเครื่องหมายด้านหน้า',
  },
  SKID: {
    name: 'ขาสกี',
    purpose: 'รองรับน้ำหนักลำเมื่อจอดและเว้นช่องให้กล้องกับสัมภาระใต้ท้อง',
    operation: 'ปลายค้ำสองด้านแนบฐานใต้ลำ แรงกดจากลำกระจายลงรางยาวทั้งสองข้าง',
  },
  ARM: {
    name: 'แขน',
    purpose: 'รับแรงจากมอเตอร์และเว้นระยะระหว่างใบพัด',
    operation: 'โคนแขนเข้ารับกับฐานของมุมนั้น ส่วนปลายแขนเป็นแท่นยึดมอเตอร์',
  },
  MOTOR: {
    name: 'มอเตอร์',
    purpose: 'หมุนดุมเพื่อให้ใบพัดสร้างแรงยก',
    operation:
      'ในซิมมองจากด้านบน M1 และ M3 หมุนตามเข็ม ส่วน M2 และ M4 หมุนทวนเข็ม คู่ที่หมุนสวนกันช่วยหักล้างแรงบิดรอบลำ',
  },
  PROP: {
    name: 'ใบพัด',
    purpose: 'ผลักอากาศลงด้านล่างขณะหมุน ทำให้เกิดแรงยก',
    operation:
      'ใบพัดสองแบบมีมุมใบกลับด้านกัน จับคู่สัญลักษณ์ CW หรือ CCW กับมอเตอร์ที่ดุม แล้วเลื่อนตัวล็อก',
  },
  GIMBAL: {
    name: 'กล้อง',
    purpose: 'ช่วยค้นหาเป้าหมายและบันทึกภาพจากด้านหน้าลำ',
    operation: 'กล้องหมุนบนกิมบอลเพื่อก้มมองพื้นที่ โดยฐานกิมบอลยึดกับส่วนหน้าของโครง',
  },
  WINCH: {
    name: 'รอก',
    purpose: 'ลดระดับกล่องกู้ภัยจากใต้ท้องลำ',
    operation: 'ดรัมเก็บหรือคลายสายผ่านช่องกลางท้อง ตำแหน่งใกล้กึ่งกลางช่วยให้สัมภาระอยู่ใต้ลำ',
  },
  BATTERY: {
    name: 'แบตเตอรี่',
    purpose: 'จ่ายพลังงานให้มอเตอร์ บอร์ดควบคุม และอุปกรณ์กู้ภัย',
    operation: 'ชุดแบตเตอรี่คู่เลื่อนเข้ารางด้านหลัง เมื่อเข้าที่แล้วปิดสลักเพื่อกันชุดแบตเลื่อนออก',
  },
};
export function requiredPart(id: string) {
  if (partFamily(id) === 'MOTOR') return 'ARM_' + station(id);
  if (partFamily(id) === 'PROP') return 'MOTOR_' + station(id);
  return id === 'FRAME' ? undefined : 'FRAME';
}
export function matchesSocket(piece: string, socket: string) {
  return (
    piece === socket ||
    (handed(piece) && partFamily(piece) === partFamily(socket) && clockwise(piece) === clockwise(socket))
  );
}
// Model-space screw heads in metres (Three.js Y-up, front is negative Z).
export function screwPoints(id: string): [number, number, number][] {
  const i = station(id),
    x = i === 0 || i === 3 ? -1 : 1,
    z = i < 2 ? -1 : 1;
  switch (partFamily(id)) {
    case 'SKID':
      return [-1, 1].map((s) => [(i === 0 ? -1 : 1) * 0.16, 0.49, s * 0.17]);
    case 'ARM':
      return [-1, 1].map((s) => [x * 0.2 + s * 0.015, 0.606, z * 0.2 - s * 0.015 * x * z]);
    case 'MOTOR':
      return [
        [-1, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
      ].map(([a, b]) => [x * 0.515 + a * 0.044, 0.632, z * 0.485 + b * 0.044]);
    case 'GIMBAL':
      return [-1, 1].map((s) => [s * 0.078, 0.453, -0.235]);
    case 'WINCH':
      return [-1, 1].map((s) => [s * 0.091, 0.438, 0.067]);
    default:
      return [];
  }
}
