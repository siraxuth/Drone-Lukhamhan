import { blocked, obstacleCeiling } from '../../src/flight/rescue-landscape';
import type { ManualStick } from '../../src/flight/environment';
import { NEUTRAL_STICK } from '../../src/flight/radio-physics';
import type { RescueScenario, ResolvedObjective } from '../../src/rescue/content';
import { applyStick, flightStep, prepareFlight, type RescueFlight } from '../../src/rescue/flight';
import { currentObjective, expectedKey, objectiveIndex, pressMissionKey } from '../../src/rescue/mission-engine';
import { CAMERA_PITCHES, cameraReading, objectiveTarget, relaySignal, sampleHold } from '../../src/rescue/objectives';
import { flightFailure, missionResult } from '../../src/rescue/result';

type Point = { x: number; z: number };
type Destination = Point & { h: number; yaw?: number; pitch?: number };
const stepSeconds = .05;
const clamp = (value: number, min = -1, max = 1) => Math.min(max, Math.max(min, value));
const deltaAngle = (target: number, yaw: number) => ((target - yaw) % 360 + 540) % 360 - 180;
const aimYaw = (from: Point, to: Point) => Math.atan2(to.x - from.x, from.z - to.z) * 180 / Math.PI;

export function insideNoFly(flight: RescueFlight, { x, z, h }: Destination) {
  return flight.scenario.map.noFlyZones.some(zone => x > zone.minX && x < zone.maxX &&
    z > zone.minZ && z < zone.maxZ && h < zone.ceiling);
}

function clearance(flight: RescueFlight, target: Destination) {
  const { x, z, h, terrain } = flight;
  const length = Math.hypot(x - target.x, z - target.z);
  let safe = Math.max(h, target.h, terrain.surfaceAt(x,z) + 2.4, terrain.surfaceAt(target.x,target.z) + 2.4);
  for (let d = 0; d <= Math.ceil(length); d++) {
    const t = length ? Math.min(1, d / length) : 0;
    const px = x + (target.x-x)*t, pz = z + (target.z-z)*t;
    safe = Math.max(safe, terrain.surfaceAt(px,pz) + 1.35, obstacleCeiling(terrain,px,pz,.95) + 1);
    while (safe < flight.scenario.map.bounds.maxAltitude &&
      insideNoFly(flight, { x:px, z:pz, h:safe - 1 })) safe += 1;
  }
  return safe;
}

export function objectivePosition(flight: RescueFlight, objective: ResolvedObjective): Destination {
  const point = objectiveTarget(flight, objective);
  const { terrain, scenario } = flight;
  const [low,high] = objective.altitude;
  const basic = { ...point, h: terrain.surfaceAt(point.x,point.z) + (low + high) / 2 };
  if (objective.kind === 'return_and_land') return { ...basic, h: terrain.surfaceAt(point.x, point.z) + .85 };
  if (objective.kind === 'relay_hold') {
    const candidates = [low+.3, (low+high)/2, high-.25].map(above => ({
      ...basic, h: terrain.surfaceAt(point.x,point.z) + above,
    }));
    const best = candidates.find(candidate => relaySignal({ ...flight, ...candidate }, objective) >= objective.minSignal &&
      !blocked(terrain,candidate.x,candidate.z,candidate.h));
    if (best) return best;
  }
  if (objective.kind !== 'find_target' && objective.kind !== 'inspect_photo') return basic;
  const subject = scenario.map.poi[objective.subject.slice(4)];
  const candidates: (Destination & { accuracy: number })[] = [];
  for (const dx of [0,-1,1,-2,2]) for (const dz of [0,-1,1,-2,2]) {
    if (Math.hypot(dx,dz) > objective.radius - .55) continue;
    const x = point.x + dx, z = point.z + dz;
    for (let agl = low+.4; agl < high-.15; agl += .5) {
      const h = terrain.surfaceAt(x,z)+agl;
      if (blocked(terrain,x,z,h) || insideNoFly(flight,{x,z,h})) continue;
      const yaw = aimYaw({ x,z },subject);
      for (const pitch of CAMERA_PITCHES) {
        const reading = cameraReading({ ...flight,x,z,h,yaw,gimbalPitch:pitch },objective);
        if (reading.ready) candidates.push({ x,z,h,yaw,pitch,accuracy:reading.accuracy - Math.hypot(dx,dz)*5 });
      }
    }
  }
  const chosen = candidates.sort((a,b) => b.accuracy-a.accuracy)[0];
  if (!chosen) throw new Error('no safe camera position for ' + objective.label);
  return chosen;
}

export function flyMission(scenario: RescueScenario) {
  const flight = prepareFlight(scenario);
  let steps = 0;
  let latestMessage = '';
  function step(stick: ManualStick) {
    const now = steps++ * stepSeconds * 1000;
    applyStick(flight, stick, now);
    flightStep(flight, stepSeconds, now);
    if (flight.mission.status === 'fail') throw new Error(`${flightFailure(flight)} at ${flight.missionTime.toFixed(1)}s, ${currentObjective(flight).label} (${flight.x.toFixed(1)}, ${flight.z.toFixed(1)}, ${flight.h.toFixed(1)})`);
  }
  function steer(goal: Destination) {
    const dx = goal.x - flight.x, dz = goal.z - flight.z;
    const yaw = flight.yaw * Math.PI / 180;
    const x = dx * .31 - flight.vx * .29 - scenario.map.wind.x * .011;
    const z = dz * .31 - flight.vz * .29 - scenario.map.wind.z * .011;
    const right = Math.cos(yaw)*x + Math.sin(yaw)*z;
    const forward = Math.sin(yaw)*x - Math.cos(yaw)*z;
    const mag = Math.max(1, Math.hypot(right,forward));
    step({
      right:right/mag, forward:forward/mag,
      up: clamp((goal.h-flight.h)*.54 - flight.vh*.31,-.82,1),
      yaw: goal.yaw === undefined ? 0 : clamp(deltaAngle(goal.yaw, flight.yaw)*.046),
    });
  }
  function reach(goal: Destination, radius: number, maxSeconds = 100) {
    for (let i = 0; i < maxSeconds / stepSeconds; i++) {
      if (Math.hypot(flight.x-goal.x,flight.z-goal.z) < radius &&
        Math.abs(flight.h-goal.h) < .27 && Math.hypot(flight.vx,flight.vz) < .095 &&
        Math.abs(flight.vh) < .09 && (goal.yaw === undefined || Math.abs(deltaAngle(goal.yaw,flight.yaw)) < 3)) return;
      steer(goal);
    }
    throw new Error(`cannot reach ${goal.x.toFixed(1)},${goal.z.toFixed(1)},${goal.h.toFixed(1)} from ${flight.x.toFixed(1)},${flight.z.toFixed(1)},${flight.h.toFixed(1)}`);
  }
  function visit(goal: Destination) {
    const safe = clearance(flight,goal);
    if (safe - flight.h > .45) reach({ x:flight.x,z:flight.z,h:safe },.6);
    if (Math.hypot(flight.x-goal.x,flight.z-goal.z) >= .62) reach({ ...goal,h:safe },.62);
    reach(goal,.58);
  }
  function launch() {
    for (let i = 0; i < 18; i++) step({ right:-1,forward:-1,yaw:1,up:-1 });
    while (flight.phase === 'launch') step(NEUTRAL_STICK);
    step(NEUTRAL_STICK);
  }
  try {
    launch();
    while (flight.mission.status === 'active') {
      const active = objectiveIndex(flight);
      const objective = currentObjective(flight);
      const goal = objectivePosition(flight,objective);
      if (goal.pitch !== undefined) flight.gimbalPitch = goal.pitch;
      visit(goal);
      if (objective.kind === 'return_and_land' || (objective.kind === 'drop_off' && objective.delivery === 'land')) {
        for (let i = 0; i < 45; i++) {
          if (flight.phase === 'ground') break;
          step({ ...NEUTRAL_STICK,up:-1 });
        }
        if (objective.kind === 'drop_off') {
          latestMessage = pressMissionKey(flight,3);
          launch();
        }
      } else if (objective.kind === 'drop_off' && objective.delivery === 'winch') {
        pressMissionKey(flight,3);
        for (let i=0;i<14/stepSeconds && objectiveIndex(flight)===active;i++) {
          steer(goal);
          if (flight.winch === 'lower') pressMissionKey(flight,3);
        }
      } else if (objective.kind === 'survey_grid') {
        // A cell is recorded by the engine as the drone crosses it.
        continue;
      } else if (objective.kind === 'relay_hold') {
        for (let i = 0; i < (objective.duration+6)/stepSeconds && objectiveIndex(flight) === active; i++) steer(goal);
      } else {
        const key = objective.kind === 'mark_hazard'
          ? { flooded:6,dead_end:7,clear:8 }[objective.hazard] : expectedKey(flight);
        if (key) latestMessage = pressMissionKey(flight,key);
        if (objective.kind === 'collect_sample') {
          for (let i = 0; i < (sampleHold(objective)+.12)/stepSeconds; i++) steer(goal);
          latestMessage = pressMissionKey(flight,9);
        } else if (objective.kind === 'monitor_read' && objectiveIndex(flight) === active) {
          for (let i = 0; i < (objective.interval+.15)/stepSeconds; i++) steer(goal);
          latestMessage = pressMissionKey(flight,6);
        }
      }
      if (objectiveIndex(flight) === active) throw new Error(latestMessage || 'objective did not advance');
    }
    if (flight.mission.status !== 'success') throw new Error('flight never reached success');
    return { ok:true as const, ...missionResult(flight) };
  } catch (error) {
    return { ok:false as const, error:`${currentObjective(flight).label}: ${error instanceof Error ? error.message : String(error)}` };
  }
}
