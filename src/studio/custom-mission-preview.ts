import { customMissionCode, type RouteOptions } from './custom-mission-code';
import { emptyMissionProgress, missionPoints, missionProgressAt, prepareMissionLoad } from '@/flight/custom-mission';
import { LIGHTS_OFF } from '@/flight/environment';
import { simulate, insideFootprint, RCSA_LEGS_CM, type FlightConfig } from '@/flight/engine';
import { restingLaunch } from '@/flight/placement';
import { EMPTY_PAYLOAD } from '@/flight/payload';
import { parseProgram } from './program';
import { simulatorSource } from './simulator-adapter';

export function endMissionPreview(source: string, flight: FlightConfig) {
  const rules = flight.missionRules;
  if (!rules) return null;
  const code = simulatorSource(parseProgram(source), flight.motionModel?.takeoffHeightCm ?? 120, 30);
  let mission = emptyMissionProgress;
  let launch: ReturnType<typeof restingLaunch> = null;
  let payload = flight.initialPayload ?? EMPTY_PAYLOAD;
  let problem: string | undefined;
  let timeLeft = rules.seconds * 1000;
  for (const key of new Set(rules.steps.map(step => step.key))) {
    const result = simulate(code, { ...flight, initialPayload: payload }, 0, key, {
      difficulty: 'easy', lights: LIGHTS_OFF, launch: launch ?? undefined, timeLimitMs: timeLeft,
      completed: { mission, balls: [], balloons: [], boards: [], platforms: [], visits: [] },
    });
    mission = missionProgressAt(result, Infinity, mission);
    launch = restingLaunch(result, (x, y) => ((flight.platforms.find(pad => insideFootprint(pad, x, y))?.height ?? 0) + RCSA_LEGS_CM) / 100);
    const liftoff = result.events.find(event => event.kind === 'takeoff');
    if (liftoff) timeLeft -= result.duration - liftoff.t;
    payload = result.payloadRemaining;
    const next = rules.steps[mission.next];
    const load = prepareMissionLoad(flight, launch, payload, next?.action === 'reload' ? next.objectId : undefined);
    if (load && next?.action === 'reload' && next.objectId === load.pad.id) {
      payload = load.payload;
      mission = { ...mission, next: mission.next + 1 };
    }
    problem = result.events.find(event => event.kind === 'error')?.text;
    if (!launch || result.timedOut || problem) break;
  }
  return { score: missionPoints(flight, mission), remaining: rules.steps[mission.next], ...(problem ? { problem } : {}) };
}


export function searchMissionRoute(flight: FlightConfig) {
  let code = customMissionCode(flight);
  let result = code ? endMissionPreview(code, flight) : null;
  const options: RouteOptions[] = [45, 65, 95].flatMap(approach =>
    [60, 95, 140].flatMap(transit => [false, true].map(forwardFirst => ({
      approach, transit, forwardFirst, closestSide: true,
    }))));
  for (const variant of options) {
    if (result?.score === 100 && !result.remaining && !result.problem) break;
    const candidate = customMissionCode(flight, variant);
    if (!candidate || candidate === code) continue;
    const preview = endMissionPreview(candidate, flight);
    if (preview && (!result || preview.score > result.score || (preview.score === result.score && result.problem && !preview.problem))) {
      code = candidate;
      result = preview;
    }
  }
  return { code, result };
}
