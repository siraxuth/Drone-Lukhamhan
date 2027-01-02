import { validFan, type FanTune, validGates, type GatePair } from '../flight/servo-gates';
import { servoPorts, type ServoPortName } from './servo-ports';
export type ServoTuneSettings = {
  fan?: FanTune;
  gates?: GatePair;
  singleGate?: ServoPortName;
  armId: 'A1' | 'A2' | 'A3';
  port: ServoPortName;
  minimum: number;
  maximum: number;
  pulse: number;
  savedValues: Array<{
    armId: 'A1' | 'A2' | 'A3';
    port: ServoPortName;
    angle: number;
    pulse: number;
    minimum: number;
    maximum: number;
  }>;
};
export const defaultServoTuneSettings: ServoTuneSettings = {
  armId: 'A1',
  port: 'PORT3',
  minimum: 490,
  maximum: 2550,
  pulse: 1520,
  savedValues: [],
};

export function readServoTuneSettings(value: unknown): ServoTuneSettings {
  if (!value || typeof value !== 'object') return defaultServoTuneSettings;
  const item = value as Partial<ServoTuneSettings>;
  const armId = ['A1', 'A2', 'A3'].includes(item.armId ?? '') ? item.armId! : defaultServoTuneSettings.armId;
  const port = servoPorts.some((output) => output.name === item.port) ? item.port! : defaultServoTuneSettings.port;
  const minimum =
    Number.isInteger(item.minimum) && item.minimum! >= 300 && item.minimum! < (item.maximum ?? 0)
      ? item.minimum!
      : defaultServoTuneSettings.minimum;
  const maximum =
    Number.isInteger(item.maximum) && item.maximum! > minimum && item.maximum! <= 3000
      ? item.maximum!
      : defaultServoTuneSettings.maximum;
  const pulse = Number.isInteger(item.pulse)
    ? Math.max(minimum, Math.min(maximum, item.pulse!))
    : defaultServoTuneSettings.pulse;
  const savedValues = Array.isArray(item.savedValues)
    ? item.savedValues.flatMap((value) => {
        if (
          !value ||
          !Number.isInteger(value.pulse) ||
          value.pulse < 300 ||
          value.pulse > 3000 ||
          !Number.isInteger(value.angle) ||
          value.angle < 0 ||
          value.angle > 180
        )
          return [];
        const savedMinimum =
          Number.isInteger(value.minimum) && value.minimum >= 300 && value.minimum < value.pulse
            ? value.minimum
            : minimum;
        const savedMaximum =
          Number.isInteger(value.maximum) && value.maximum > value.pulse && value.maximum <= 3000
            ? value.maximum
            : maximum;
        return [
          {
            armId: ['A1', 'A2', 'A3'].includes(value.armId) ? value.armId : armId,
            port: servoPorts.some((output) => output.name === value.port) ? value.port : port,
            angle: value.angle,
            pulse: value.pulse,
            minimum: savedMinimum,
            maximum: savedMaximum,
          },
        ];
      })
    : [];
  const fan = item.fan && Number(item.fan.capacity) === 30 ? { ...item.fan, capacity: 20 as const } : item.fan;
  return {
    armId,
    port,
    minimum,
    maximum,
    pulse,
    savedValues,
    ...(fan && validFan(fan) ? { fan } : {}),
    ...(servoPorts.some((p) => p.name === item.singleGate) ? { singleGate: item.singleGate } : {}),
    ...(item.gates && validGates(item.gates) ? { gates: item.gates } : {}),
  };
}
