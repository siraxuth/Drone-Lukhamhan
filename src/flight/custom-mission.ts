import type { MissionRules } from '@/lib/mission-rules';
import type { FlightConfig, Frame, Result, SimEvent } from './engine';
import { insideFootprint } from './engine';
import { payloadWithCounts, type Payload } from './payload';

export type MissionProgress = { next: number; delivered: number; penalty: number };
export const emptyMissionProgress: MissionProgress = { next: 0, delivered: 0, penalty: 0 };

export function missionInventory(rules: MissionRules, full: boolean) {
  const installed = { 1: rules.left, 3: 0, 4: rules.right, 6: 0 };
  return payloadWithCounts(full ? installed : { 1: 0, 3: 0, 4: 0, 6: 0 }, installed);
}

export function prepareMissionLoad(flight: FlightConfig, pose: { x: number; y: number } | null, payload: Payload, expectedPad?: string) {
  const rules = flight.missionRules;
  if (!rules || !pose || flight.bareAirframe) return null;
  const pad = flight.platforms.find(item => item.reload && insideFootprint(item, pose.x, pose.y));
  if (!pad || (pad.id !== expectedPad && payload.L >= rules.left && payload.R >= rules.right)) return null;
  return { pad, payload: missionInventory(rules, true) };
}

export function missionPoints(flight: FlightConfig, progress: MissionProgress) {
  const steps = flight.missionRules?.steps ?? [];
  const weight = steps.reduce((sum, step) => sum + (step.action === 'reload' ? 0 : step.weight), 0);
  if (!weight) return 0;
  const done = steps.slice(0, progress.next).reduce((sum, step) => sum + (step.action === 'reload' ? 0 : step.weight), 0);
  const next = steps[progress.next];
  const capacity = flight.platforms.find(pad => pad.id === next?.objectId)?.requiredBalls ?? flight.ballCap;
  const partial = next?.action === 'deliver' ? next.weight * progress.delivered / capacity : 0;
  return Math.max(0, Math.floor((done + partial) * 100 / weight) - progress.penalty);
}

export function missionProgressAt(result: Result | null, time: number, initial: MissionProgress) {
  return result?.events.findLast(event => event.t <= time && event.missionProgress)?.missionProgress ?? initial;
}

/** Judge the ordered objectives using actual crossings, landed positions and deliveries. */
export function judgeCustomMission(flight: FlightConfig, events: SimEvent[], visits: Result['visits'], frames: Frame[], initial = emptyMissionProgress) {
  const rules = flight.missionRules!;
  let progress = { ...initial };
  const candidates: SimEvent[] = [
    ...events.filter(event => event.kind === 'land' || event.kind === 'drop'),
    ...visits.map(visit => ({ kind: 'info' as const, t: visit.t, id: visit.id, text: visit.id })),
  ].sort((a, b) => a.t - b.t);
  const breakdown: Result['breakdown'] = [];
  const previous = missionPoints(flight, initial);
  if (previous) breakdown.push({ label: 'คะแนนจากเที่ยวก่อน', points: previous });
  for (const event of candidates) {
    const step = rules.steps[progress.next];
    event.points = 0;
    if (!step) continue;
    const before = missionPoints(flight, progress);
    const pad = flight.platforms.find(item => item.id === step.objectId);
    if (event.kind === 'land' && step.action === 'land' && event.at && pad && insideFootprint(pad, event.at.x, event.at.y)) {
      const landed = frames.findLast(frame => frame.t <= event.t);
      if (!landed || Math.abs(landed.z - (event.at.z ?? 0)) > 1) continue;
      progress = { ...progress, next: progress.next + 1, delivered: 0 };
      event.text = `ลงจอดที่ ${pad.id}`;
    } else if (event.kind === 'info' && step.action === 'pass' && event.id === step.objectId) {
      progress = { ...progress, next: progress.next + 1, delivered: 0 };
      event.text = `บินผ่าน ${step.objectId}`;
    } else if (event.kind === 'drop' && event.ok && step.action === 'deliver' && event.id === step.objectId) {
      const capacity = pad?.requiredBalls ?? flight.ballCap;
      const credit = Math.min(event.n ?? 0, capacity - progress.delivered);
      const total = progress.delivered + credit;
      event.creditedBalls = credit;
      event.text = `${step.objectId} · ${total}/${capacity} ลูก`;
      progress = {
        next: progress.next + (total === capacity ? 1 : 0),
        delivered: total === capacity ? 0 : total,
        penalty: progress.penalty + Math.max(0, (event.n ?? 0) - credit) * rules.excessPenalty,
      };
    } else if (event.kind === 'drop' && event.ok) {
      event.creditedBalls = 0;
      event.text = `ส่งที่ ${event.id} นอกลำดับภารกิจ`;
      if (!rules.excessPenalty) continue;
      progress = { ...progress, penalty: progress.penalty + (event.n ?? 0) * rules.excessPenalty };
    } else continue;
    event.missionProgress = progress;
    event.points = missionPoints(flight, progress) - before;
    if (event.kind === 'info') events.push(event);
    if (event.points) breakdown.push({ label: event.text, points: event.points });
  }
  return breakdown;
}
