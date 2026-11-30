import type { MissionFailure } from './content';
import type { RescueFlight } from './flight';

export const failureReasons: Record<MissionFailure, string> = {
  signal_lost: 'สัญญาณรีโมทขาด',
  timeout: 'หมดเวลาปฏิบัติภารกิจ',
  battery_empty: 'แบตเตอรี่หมด',
  low_battery: 'แบตเตอรี่ต่ำกว่าเกณฑ์ภารกิจ',
  enter_no_fly: 'เข้าเขตห้ามบิน',
  crash: 'โดรนเสียหายจากการชน',
};

export function flightFailure(flight: RescueFlight) {
  if (flight.mission.status !== 'fail') return '';
  const { reason } = flight.mission;
  const impact = flight.lastImpact;
  return reason === 'crash' && impact
    ? `ชน${impact.obstacle} · ความเร็วขณะชน ${impact.speed.toFixed(1)} ม./วิ`
    : failureReasons[reason];
}

export function missionResult(flight: RescueFlight) {
  const { constraints, scoring } = flight.scenario.mission;
  const weights = scoring ?? { accuracy: 75, time: 10, battery: 15 };
  const accuracy = flight.accuracy.reduce((sum, value) => sum + value, 0) / Math.max(1, flight.accuracy.length);
  const time = Math.max(0, 1 - flight.missionTime / (constraints?.timeLimit ?? 300));
  const score = Math.round((accuracy * weights.accuracy + time * 100 * weights.time +
    flight.batteryPct * weights.battery) / (weights.accuracy + weights.time + weights.battery));
  return { score, accuracy: Math.round(accuracy), stars: score >= 88 ? 3 : score >= 72 ? 2 : 1,
    seconds: Math.round(flight.missionTime), battery: Math.round(flight.batteryPct) };
}
