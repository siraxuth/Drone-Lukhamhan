import type { ResolvedObjective } from './content';
import type { RescueFlight } from './flight';
import type { MissionKey } from './keys';

export const SAMPLE_LOWER_SECONDS = 1.4;

type Action = { complete: boolean; message?: string };
type ObjectivePlugin = {
  requireSteady?: boolean;
  key?: (flight: RescueFlight, step: ResolvedObjective) => MissionKey;
  press?: (flight: RescueFlight, step: ResolvedObjective) => Action;
  tick?: (flight: RescueFlight, seconds: number, ready: boolean) => void;
  touchdown?: (distance: number, step: ResolvedObjective) => boolean;
};

const complete = { complete: true };

export const objectives: Record<ResolvedObjective['kind'], ObjectivePlugin> = {
  pick_up: {
    press(flight) {
      flight.carrying = true;
      return complete;
    },
  },
  drop_off: {
    press(flight) {
      flight.carrying = false;
      return complete;
    },
  },
  observe: {
    press(flight, step) {
      if (step.key === 4) flight.pendingPhoto = step.label;
      if (step.key === 10) {
        flight.report = `ส่งพิกัดให้ทีมแล้ว · X ${flight.x.toFixed(1)} ม. / Z ${flight.z.toFixed(1)} ม.`;
      }
      return complete;
    },
  },
  pass_waypoint: { requireSteady: false },
  collect_sample: {
    key: flight => flight.bottleDown ? 9 : 8,
    press(flight) {
      if (!flight.bottleDown) {
        flight.bottleDown = true;
        flight.transfer = 0;
        return { complete: false, message: 'กำลังหย่อนขวดลงน้ำ' };
      }
      if (flight.transfer < SAMPLE_LOWER_SECONDS) {
        return { complete: false, message: 'รอขวดแตะน้ำ แล้วกด K9 ดึงขึ้น' };
      }
      flight.carrying = true;
      flight.bottleDown = false;
      flight.transfer = 0;
      return complete;
    },
    tick(flight, seconds, ready) {
      if (!flight.bottleDown) return;
      flight.transfer = ready ? Math.min(SAMPLE_LOWER_SECONDS, flight.transfer + seconds) : 0;
      if (!ready) flight.bottleDown = false;
    },
  },
  return_and_land: {
    touchdown: (distance, step) => distance <= step.radius,
  },
};
