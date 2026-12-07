export const servoPorts = [
  { number: 1, name: 'PORT1', pin: 'D10' },
  { number: 2, name: 'PORT2', pin: 'D9' },
  { number: 3, name: 'PORT3', pin: 'D11' },
  { number: 4, name: 'PORT4', pin: 'D3' },
  { number: 5, name: 'PORT5', pin: 'A1' },
  { number: 6, name: 'PORT6', pin: 'A0' },
] as const;

export type ServoPortNumber = (typeof servoPorts)[number]['number'];
export type ServoPortName = (typeof servoPorts)[number]['name'];

const servoPortArgs: Record<string, number[]> = {
  servoRelease: [0], servoReleaseDual: [0, 2], servoAngle: [0], servoAngleCustom: [0],
  servoAngleDual: [0, 2], servoAngleDualCustom: [0, 4],
};
/** True when argument `index` of a command is a servo port (PORT1 to PORT6). */
export const isServoPortArg = (name: string, index: number) => servoPortArgs[name]?.includes(index) ?? false;

export function servoPortNumber(value: string): ServoPortNumber | null {
  const port = servoPorts.find(item => item.name === value);
  return port?.number ?? null;
}
