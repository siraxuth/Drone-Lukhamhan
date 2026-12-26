import { commandGroups, retiredCommands } from './catalog';

const names = [
  'calibration',
  'takeOff',
  'setHeight',
  'moveForward',
  'moveBackward',
  'moveLeft',
  'moveRight',
  'posHold',
  'up',
  'down',
  'setYaw',
  'autoLand',
  'wait',
];
const commands = commandGroups.flatMap((group) => group.commands);
export const flightBasics = names.map((name) => commands.find((command) => command.name === name)!);
export const flightWaits = new Map([
  ['calibration', 3000],
  ['takeOff', 3000],
  ['setHeight', 1500],
  ['holdHeight', 1500],
  ['setYaw', 1500],
  ['posHold', 500],
]);
export const moreGroups = commandGroups
  .map((group) => ({
    ...group,
    label: group.label === 'ขึ้นบินและลงจอด' ? 'ปรับเทียบและหยุด' : group.label,
    commands: group.commands.filter((c) => !names.includes(c.name) && !retiredCommands[c.name]),
  }))
  .filter((group) => group.commands.length);
export const flightLabel = (en: boolean) => (en ? 'Flight basics' : 'บินพื้นฐาน');
export const directions = ['หน้า', 'หลัง', 'ซ้าย', 'ขวา'];
