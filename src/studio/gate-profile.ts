import { readExtra } from './firmware-profiles';
import type { StudioConfig } from './catalog';
import type { ServoCurve } from '@/flight/servo-gates';

export function servoCurves(config: StudioConfig, files: Record<string, string> | null) {
  const extra = readExtra(files ?? {});
  const curves: Record<number, ServoCurve> = {};
  for (let port = 1; port <= 6; port++) {
    const key = 'port' + port;
    const reverse = extra[key + 'Reverse'];
    curves[port] = extra[key + 'Enabled']
      ? {
          min: extra[key + (reverse ? 'Max' : 'Min')],
          max: extra[key + (reverse ? 'Min' : 'Max')],
          center: extra[key + 'Center'],
          low: extra[key + 'AngleMin'],
          mid: extra[key + 'AngleCenter'],
          high: extra[key + 'AngleMax'],
        }
      : { min: config.SERVO_DEGREE_MIN_PULSE, max: config.SERVO_DEGREE_MAX_PULSE };
  }
  return curves;
}
