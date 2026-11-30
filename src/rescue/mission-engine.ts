import type { RescueFlight } from './flight';
import { keyActions } from './keys';
import { objectives, objectiveTarget } from './objectives';
import type { MissionFailure } from './content';
export type { MissionFailure } from './content';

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

function advance(flight: RescueFlight, quality: number) {
  if (flight.mission.status !== 'active') return;
  flight.accuracy.push(quality);
  flight.holdTime = 0;
  flight.gridCells.length = 0;
  const next = flight.mission.objectiveIndex + 1;
  flight.mission = next === flight.scenario.objectives.length
    ? { status: 'success' }
    : { status: 'active', objectiveIndex: next };
}

export function approach(flight: RescueFlight) {
  const step = currentObjective(flight);
  const target = objectiveTarget(flight, step);
  const dx = target.x - flight.x;
  const dz = target.z - flight.z;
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
  return objectives[step.kind].key?.(flight) ?? step.key;
}

export function pressMissionKey(flight: RescueFlight, key: number) {
  if (flight.mission.status !== 'active') return '';
  const step = currentObjective(flight);
  const groundDelivery = step.kind === 'drop_off' && step.delivery === 'land';
  if (groundDelivery && flight.phase !== 'ground') return 'ลงจอดและรอมอเตอร์หยุดก่อนส่งของ';
  if (!groundDelivery && flight.phase !== 'flight') return '';
  const expected = expectedKey(flight);
  if (!expected) return '';
  const plugin = objectives[step.kind];
  if (key !== expected && !plugin.keys?.some(option => option === key)) return `จุดนี้ใช้ K${expected} · ${keyActions[expected]}`;
  const { distance, steady, requiresSteady, altitude } = approach(flight);
  if (distance > step.radius) return `เข้าใกล้เครื่องหมายให้เหลือไม่เกิน ${step.radius} เมตร แล้วกดอีกครั้ง`;
  const [min, max] = step.altitude;
  if (altitude < min || altitude > max) return `ปรับความสูงให้อยู่ที่ ${min}–${max} ม. แล้วกดอีกครั้ง`;
  if (requiresSteady && !steady) return 'ผ่อนก้านให้โดรนหยุดเคลื่อน แล้วกดอีกครั้ง';

  const result = plugin.press?.(flight, step, key);
  if (result?.complete === false) return result.message ?? '';
  advance(flight, result?.quality ?? Math.round(100 - 22 * distance / step.radius));
  return `✓ ${step.label}แล้ว`;
}

export function tickObjective(flight: RescueFlight, seconds: number) {
  if (flight.mission.status !== 'active') return;
  const step = currentObjective(flight);
  const result = objectives[step.kind].tick?.(flight, step, seconds, approach(flight).ready);
  if (result?.complete) advance(flight, result.quality ?? 100);
}

export function completeTouchdown(flight: RescueFlight) {
  if (flight.mission.status !== 'active') return;
  const step = currentObjective(flight);
  if (step.kind !== 'return_and_land') return;
  const { distance } = approach(flight);
  if (distance <= step.radius && flight.touchdownSpeed <= (step.maxSpeed ?? Infinity)) {
    advance(flight, Math.round(100 - distance / step.radius * 25));
  }
}
