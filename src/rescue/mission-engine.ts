import type { RescueFlight } from './flight';
import { keyActions } from './keys';
import { objectives } from './objectives';

export type MissionFailure = 'signal_lost';
export type MissionState =
  | { status: 'idle' }
  | { status: 'briefing' }
  | { status: 'active'; objectiveIndex: number }
  | { status: 'success' }
  | { status: 'fail'; objectiveIndex: number; reason: MissionFailure };

export function openBriefing(flight: RescueFlight) {
  if (flight.mission.status === 'idle') flight.mission = { status: 'briefing' };
}

export function startMission(flight: RescueFlight) {
  if (flight.mission.status === 'briefing') flight.mission = { status: 'active', objectiveIndex: 0 };
}

export function failMission(flight: RescueFlight, reason: MissionFailure) {
  if (flight.mission.status === 'active' && flight.scenario.mission.failConditions?.includes(reason)) {
    flight.mission = { ...flight.mission, status: 'fail', reason };
  }
}

export function objectiveIndex(flight: RescueFlight) {
  const mission = flight.mission;
  if (mission.status === 'success') return flight.scenario.objectives.length;
  return mission.status === 'active' || mission.status === 'fail' ? mission.objectiveIndex : 0;
}

export function currentObjective(flight: RescueFlight) {
  const steps = flight.scenario.objectives;
  return steps[Math.min(objectiveIndex(flight), steps.length - 1)];
}

function advance(flight: RescueFlight) {
  if (flight.mission.status !== 'active') return;
  const next = flight.mission.objectiveIndex + 1;
  flight.mission = next === flight.scenario.objectives.length
    ? { status: 'success' }
    : { status: 'active', objectiveIndex: next };
}

export function approach(flight: RescueFlight) {
  const step = currentObjective(flight);
  const dx = step.position.x - flight.x;
  const dz = step.position.z - flight.z;
  const distance = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, -dz) * 180 / Math.PI - flight.yaw;
  const turn = ((angle % 360 + 540) % 360) - 180;
  const steady = Math.hypot(flight.vx, flight.vz) * 5 < 0.7 && Math.abs(flight.vh) * 3 < 0.45;
  const requiresSteady = objectives[step.kind].requireSteady !== false;
  const [min, max] = step.altitude;
  const altitude = flight.h - flight.terrain.surfaceAt(flight.x, flight.z);
  const ready = distance <= step.radius && altitude >= min && altitude <= max && (!requiresSteady || steady);
  return { distance, turn, steady, requiresSteady, altitude, ready };
}

export function expectedKey(flight: RescueFlight) {
  if (flight.mission.status === 'success' || flight.mission.status === 'fail') return undefined;
  const step = currentObjective(flight);
  return objectives[step.kind].key?.(flight, step) ?? step.key;
}

export function pressMissionKey(flight: RescueFlight, key: number) {
  if (flight.phase !== 'flight' || flight.mission.status !== 'active') return '';
  const step = currentObjective(flight);
  const expected = expectedKey(flight);
  if (!expected) return '';
  if (key !== expected) return `จุดนี้ใช้ K${expected} · ${keyActions[expected]}`;
  const { distance, steady, requiresSteady, altitude } = approach(flight);
  if (distance > step.radius) return `เข้าใกล้เครื่องหมายให้เหลือไม่เกิน ${step.radius} เมตร แล้วกดอีกครั้ง`;
  const [min, max] = step.altitude;
  if (altitude < min || altitude > max) return `ปรับความสูงให้อยู่ที่ ${min}–${max} ม. แล้วกดอีกครั้ง`;
  if (requiresSteady && !steady) return 'ผ่อนก้านให้โดรนหยุดเคลื่อน แล้วกดอีกครั้ง';

  const result = objectives[step.kind].press?.(flight, step);
  if (result?.complete === false) return result.message ?? '';
  advance(flight);
  return `✓ ${step.label}แล้ว`;
}

export function tickObjective(flight: RescueFlight, seconds: number) {
  if (flight.mission.status !== 'active') return;
  const plugin = objectives[currentObjective(flight).kind];
  if (plugin.tick) plugin.tick(flight, seconds, approach(flight).ready);
}

export function completeTouchdown(flight: RescueFlight) {
  if (flight.mission.status !== 'active') return;
  const step = currentObjective(flight);
  if (objectives[step.kind].touchdown?.(approach(flight).distance, step)) advance(flight);
}
