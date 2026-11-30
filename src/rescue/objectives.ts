import { maxPayloadKg, cargoBottomHeight } from './airframe';
import { blocked } from '@/flight/rescue-landscape';
import type { ResolvedObjective } from './content';
import type { RescueFlight } from './flight';
import type { MissionKey } from './keys';

export const SAMPLE_LOWER_SECONDS = 1.4;
export const CAMERA_PITCHES = [0, 15, 35, 55] as const;
export const HAZARDS = { flooded: 'น้ำท่วม', dead_end: 'ทางตัน', clear: 'ผ่านได้' } as const;
type CameraTask = Extract<ResolvedObjective, { kind: 'find_target' | 'inspect_photo' }>;
type GridTask = Extract<ResolvedObjective, { kind: 'survey_grid' }>;
type RelayTask = Extract<ResolvedObjective, { kind: 'relay_hold' }>;
type Point = { x: number; z: number };
type Action = { complete: boolean; message?: string; quality?: number };
type Plugin = {
  requireSteady?: boolean;
  key?: (flight: RescueFlight) => MissionKey;
  keys?: readonly MissionKey[];
  press?: (flight: RescueFlight, step: ResolvedObjective, key: number) => Action;
  tick?: (flight: RescueFlight, step: ResolvedObjective, dt: number, ready: boolean) => Action | void;
  target?: (flight: RescueFlight, step: ResolvedObjective) => Point;
  status?: (flight: RescueFlight, step: ResolvedObjective) => string;
};
const complete = { complete: true };
const rejected = (message: string): Action => ({ complete: false, message });
const pct = (n: number) => Math.round(Math.max(0, Math.min(100, n)));
export const sampleHold = (step: ResolvedObjective) => step.kind === 'collect_sample' ? step.hold ?? SAMPLE_LOWER_SECONDS : SAMPLE_LOWER_SECONDS;
export function visibility(flight: RescueFlight) {
  return flight.scenario.mission.conditions === 'mist' ? Math.min(28, flight.scenario.map.visibility) : flight.scenario.map.visibility;
}

function sightLine(flight: RescueFlight, point: Point, y: number) {
  const { x, h, z, terrain } = flight;
  const distance = Math.hypot(point.x - x, y - h, point.z - z);
  for (let d = 1; d < distance - 1.1; d += .75) {
    const t = d / distance;
    const px = x + (point.x - x) * t;
    const pz = z + (point.z - z) * t;
    const py = h + (y - h) * t;
    if (py <= terrain.heightAt(px, pz) || blocked(terrain, px, pz, py)) return false;
  }
  return true;
}

export function cameraReading(flight: RescueFlight, step: CameraTask) {
  const subject = flight.scenario.map.poi[step.subject.slice(4)];
  const y = flight.terrain.surfaceAt(subject.x, subject.z) + step.subjectHeight;
  const dx = subject.x - flight.x, dz = subject.z - flight.z, dy = y - (flight.h + .3);
  const distance = Math.hypot(dx, dz, dy);
  const horizontally = Math.atan2(dx, -dz) * 180 / Math.PI;
  const turn = ((horizontally - flight.yaw) % 360 + 540) % 360 - 180;
  const pitch = Math.atan2(-dy, Math.hypot(dx, dz)) * 180 / Math.PI;
  const aim = Math.hypot(turn, pitch - flight.gimbalPitch);
  const angleError = Math.abs(pitch - step.aimDeg);
  const clear = distance <= visibility(flight) && sightLine(flight, subject, y);
  const ready = clear && distance >= step.range[0] && distance <= step.range[1] &&
    Math.abs(turn) <= 17 && aim <= step.tolerance && (step.kind === 'find_target' || angleError <= step.tolerance);
  return { ready, distance, turn, pitch, clear, accuracy: pct(100 - aim * 2.1 - (step.kind === 'inspect_photo' ? angleError * 1.3 : 0)) };
}

export function surveyCells(step: GridTask) {
  return Array.from({ length: step.rows * step.columns }, (_, i) => {
    const row = Math.floor(i / step.columns);
    const column = i % step.columns;
    return {
      x: step.position.x + (row % 2 ? step.columns - 1 - column : column) * step.spacing,
      z: step.position.z - row * step.spacing,
    };
  });
}

export function relaySignal(flight: RescueFlight, step: RelayTask) {
  const receiver = flight.scenario.map.poi[step.receiver.slice(4)];
  const floor = flight.terrain.surfaceAt(receiver.x, receiver.z) + 2;
  const range = Math.hypot(flight.x - receiver.x, flight.z - receiver.z, flight.h - floor);
  return pct((100 - range * 1.3) * (sightLine(flight, receiver, floor) ? 1 : .27));
}

const camera: Plugin = {
  press(flight, step) {
    if (step.kind !== 'find_target' && step.kind !== 'inspect_photo') return complete;
    const reading = cameraReading(flight, step);
    if (!reading.clear) return rejected('เป้าหมายถูกบังหรืออยู่ไกลเกินระยะมองเห็น');
    if (!reading.ready) return rejected('จัดเป้าไว้กลางภาพ แล้วปรับมุมกล้องและระยะตามโจทย์');
    flight.pendingPhoto = step.label;
    if (step.kind === 'find_target') flight.report = 'พบเป้าหมายและบันทึกตำแหน่งแล้ว';
    return { complete: true, quality: reading.accuracy };
  },
  status(flight, step) {
    if (step.kind !== 'find_target' && step.kind !== 'inspect_photo') return '';
    const reading = cameraReading(flight, step);
    return reading.ready ? 'เป้าอยู่ในเฟรม กด K4 เพื่อบันทึกภาพ' :
      `เปิดกล้องสำรวจ · ก้มประมาณ ${step.aimDeg}° · กด K4 เมื่อเห็นเป้ากลางภาพ`;
  },
};

export const objectives: Record<ResolvedObjective['kind'], Plugin> = {
  pick_up: {
    press(flight, step) {
      if (step.kind !== 'pick_up') return rejected('เลือกจุดรับสัมภาระ');
      const mass = step.massKg ?? 0;
      if (mass > maxPayloadKg) return rejected('สัมภาระเกินพิกัด 15 กก.');
      flight.carrying = true;
      flight.payloadKg = mass;
      return complete;
    },
  },
  drop_off: {
    status(flight,step) {
      if (step.kind !== 'drop_off') return '';
      if (step.delivery === 'land') return 'ลงจอดบนลาน รอมอเตอร์หยุด แล้วกด K3 ส่งของ';
      const clearance=Math.max(0,flight.h+cargoBottomHeight-flight.terrain.surfaceAt(flight.x,flight.z)-flight.cable);
      return flight.winch === 'idle' ? 'กด K3 หย่อนของลงลานรับ' : 'รักษาตำแหน่ง · ของสูงจากพื้น '+clearance.toFixed(1)+' ม. · '+(flight.winch === 'raise'?'กำลังเก็บสาย':clearance < .05?'กด K3 ปลดของ':'กำลังลดสาย');
    },
    tick(flight,step,dt,ready) {
      if (step.kind !== 'drop_off' || step.delivery !== 'winch' || flight.winch === 'idle') return;
      if (flight.winch === 'raise' || !ready) {
        flight.cable=Math.max(0,flight.cable-dt*2.5);
        if (!flight.cable) { flight.winch='idle'; if (!flight.carrying) return complete; }
      } else flight.cable=Math.min(flight.h+cargoBottomHeight-flight.terrain.surfaceAt(flight.x,flight.z),flight.cable+dt*1.5);
    },
    press(flight,step) {
      if (step.kind === 'drop_off' && step.delivery === 'winch') {
        if (flight.winch === 'idle') { flight.winch='lower'; return rejected('กำลังหย่อนของ'); }
        if (flight.winch === 'raise' || flight.h+cargoBottomHeight-flight.terrain.surfaceAt(flight.x,flight.z)-flight.cable > .05) return rejected('รักษาตำแหน่งจนของถึงลาน');
        flight.carrying=false; flight.payloadKg=0; flight.winch='raise'; return rejected('ส่งของแล้ว กำลังเก็บสาย');
      }
      flight.carrying = false;
      flight.payloadKg = 0;
      return complete;
    },
  },
  observe: {
    press(flight, step) {
      if (step.key === 4) flight.pendingPhoto = step.label;
      if (step.key === 10) flight.report = `ส่งพิกัดให้ทีมแล้ว · X ${flight.x.toFixed(1)} ม. / Z ${flight.z.toFixed(1)} ม.`;
      return complete;
    },
  },
  pass_waypoint: { requireSteady: false },
  find_target: camera,
  inspect_photo: camera,
  survey_grid: {
    requireSteady: false,
    target(flight, step) {
      return step.kind === 'survey_grid' ? surveyCells(step)[flight.gridCells.length] ?? step.position : step.position;
    },
    tick(flight, step, _, ready) {
      if (step.kind !== 'survey_grid' || !ready) return;
      flight.gridCells.push(flight.gridCells.length);
      const coverage = flight.gridCells.length / (step.columns * step.rows);
      if (coverage >= step.coverage) return { complete: true, quality: pct(coverage * 100) };
    },
    status(flight, step) {
      if (step.kind !== 'survey_grid') return '';
      const coverage = pct(flight.gridCells.length * 100 / (step.columns * step.rows));
      return `ครอบคลุม ${coverage}% จาก ${Math.round(step.coverage * 100)}% · บินผ่านช่องตามลูกศร`;
    },
  },
  collect_sample: {
    key: flight => flight.bottleDown ? 9 : 8,
    press(flight, step) {
      if (!flight.bottleDown) {
        flight.bottleDown = true;
        flight.transfer = 0;
        return rejected('กำลังหย่อนขวดลงน้ำ');
      }
      if (flight.transfer < sampleHold(step)) return rejected('รอเก็บตัวอย่างให้ครบเวลา แล้วกด K9 ดึงขึ้น');
      flight.carrying = true;
      flight.payloadKg = .35;
      flight.bottleDown = false;
      flight.transfer = 0;
      return complete;
    },
    tick(flight, step, seconds, ready) {
      if (!flight.bottleDown) return;
      flight.transfer = ready ? Math.min(sampleHold(step), flight.transfer + seconds) : 0;
      if (!ready) flight.bottleDown = false;
    },
    status(flight, step) {
      if (!flight.bottleDown) return 'กด K8 เพื่อหย่อนขวด';
      const remaining = sampleHold(step) - flight.transfer;
      return remaining > 0 ? `รักษาตำแหน่งอีก ${remaining.toFixed(1)} วิ` : 'เก็บตัวอย่างครบแล้ว กด K9';
    },
  },
  relay_hold: {
    tick(flight, step, dt, ready) {
      if (step.kind !== 'relay_hold') return;
      const signal = relaySignal(flight, step);
      flight.holdTime = ready && signal >= step.minSignal ? flight.holdTime + dt : 0;
      if (flight.holdTime >= step.duration) return { complete: true, quality: signal };
    },
    status(flight, step) {
      return step.kind === 'relay_hold'
        ? `สัญญาณ ${relaySignal(flight, step)}% · ต้องถึง ${step.minSignal}% · ค้าง ${flight.holdTime.toFixed(1)}/${step.duration} วิ` : '';
    },
  },
  monitor_read: {
    status(flight, step) {
      return step.kind === 'monitor_read' ? `อ่านแล้ว ${flight.readings.length} ค่า · กด K6 เมื่อครบเวลา` : '';
    },
    press(flight, step) {
      if (step.kind !== 'monitor_read') return complete;
      const previous = flight.readings.at(-1);
      const remaining = previous ? step.interval - (flight.missionTime - previous.time) : 0;
      if (remaining > .005) return rejected(`รอรอบอ่านค่าอีก ${Math.ceil(remaining)} วิ`);
      const value = step.value + Math.sin(flight.missionTime / 14) * (step.unit === 'm' ? .28 : 2);
      flight.readings.push({ time: flight.missionTime, value, label: step.label, unit: step.unit });
      flight.report = `อ่านได้ ${value.toFixed(2)} ${step.unit} · ${flight.readings.length} จุด`;
      return complete;
    },
  },
  mark_hazard: {
    keys: [6, 7, 8],
    status: () => 'ระบุสิ่งที่เห็น · K6 น้ำท่วม / K7 ทางตัน / K8 ผ่านได้',
    press(flight, step, key) {
      if (step.kind === 'mark_hazard') {
        const expected = { flooded: 6, dead_end: 7, clear: 8 }[step.hazard];
        if (key !== expected) {
          flight.hazardMistakes++;
          return rejected('ลองมองเส้นทางจากมุมสูงแล้วระบุอีกครั้ง');
        }
        flight.hazards.push({ label: step.label, hazard: step.hazard });
        flight.report = `${step.label} · ${HAZARDS[step.hazard]}`;
      }
      return complete;
    },
  },
  send_report: {
    press(flight) {
      if (!flight.hazards.length) return rejected('สำรวจเส้นทางก่อนส่งรายงาน');
      flight.report = `ส่งรายงานแล้ว · ${flight.hazards.map(entry => HAZARDS[entry.hazard]).join(' / ')}`;
      return { complete: true, quality: pct(80 + flight.hazards.length * 7 - flight.hazardMistakes * 11) };
    },
  },
  return_and_land: {},
};

export function objectiveTarget(flight: RescueFlight, step: ResolvedObjective) {
  return objectives[step.kind].target?.(flight, step) ?? step.position;
}

export function objectiveHint(flight: RescueFlight, step: ResolvedObjective) {
  return objectives[step.kind].status?.(flight, step);
}
