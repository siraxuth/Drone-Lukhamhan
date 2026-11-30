// Dimensions in metres, measured from the skid sole.
export const maxPayloadKg = 15;
export const fairleadHeight = 0.326;
export const caseHeight = 0.23;
export const cargoBottomHeight = fairleadHeight - caseHeight;
export const benchUrl = '/rescue/models/rescue-lifter-workshop.glb';
export const flightUrl = '/rescue/models/rescue-lifter.glb';

const corners = ['หน้าซ้าย', 'หน้าขวา', 'หลังขวา', 'หลังซ้าย'];
function cornersOf(prefix: string, label: string, legacy: (arm: number) => string[]) {
  return corners.map((corner, i) => ({
    id: prefix + '_' + i,
    label: label + corner,
    legacy: legacy(i + 1),
  }));
}

// Older saves are event logs. A completed former subassembly earns credit for
// its corresponding module; individually fitted legacy fasteners remain saved.
export const modules = [
  { id: 'SKID_0', label: 'ขาสกีซ้าย', legacy: ['leg-1', 'leg-4'] },
  { id: 'SKID_1', label: 'ขาสกีขวา', legacy: ['leg-2', 'leg-3'] },
  ...cornersOf('ARM', 'แขน', (i) => ['beam-' + i]),
  ...cornersOf('MOTOR', 'มอเตอร์', (i) => ['motor-' + i]),
  { id: 'GIMBAL_HEAD', label: 'กล้องค้นหาและไฟส่องพื้นที่', legacy: ['bracket-1', 'bracket-2'] },
  { id: 'WINCH', label: 'ชุดรอกใต้ท้อง', legacy: ['bracket-3', 'bracket-4'] },
  { id: 'BATTERY', label: 'ชุดแบตเตอรี่คู่', legacy: ['battery', 'plug'] },
  ...cornersOf('PROP', 'ใบพัด', (i) => ['mscrew-' + i + '-0', 'mscrew-' + i + '-1']),
];
export function fittedModules(mounts: readonly string[]) {
  return modules.filter(
    (part) => mounts.includes(part.id) || part.legacy.every((id) => mounts.includes(id)),
  );
}
