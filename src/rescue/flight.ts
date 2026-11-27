import type { ManualStick } from '@/flight/environment';
import { blocked, makeLandscape } from '@/flight/rescue-landscape';
import { NEUTRAL_STICK, radioDynamics, stepRadio } from '@/flight/radio-physics';
import type { RescueScenario } from './content';
import { completeTouchdown, failMission, openBriefing, startMission, tickObjective, type MissionState } from './mission-engine';

export const LAND_HEIGHT = 1.2;
const LAND_HOLD_MS = 600;
const ARM_HOLD_MS = 800;
type FlightPhase = 'ground' | 'launch' | 'flight' | 'landing';

export function newFlight(scenario: RescueScenario) {
  const terrain = makeLandscape(scenario.map);
  const { x, z } = scenario.map.spawn;
  return {
    scenario,
    terrain,
    mission: { status: 'idle' } as MissionState,
    phase: 'ground' as FlightPhase,
    x, z, h: terrain.surfaceAt(x, z), yaw: 0,
    vx: 0, vz: 0, vh: 0, contact: 0, elapsed: 0, spin: 0,
    stick: NEUTRAL_STICK, dynamics: radioDynamics(),
    armSince: null as number | null, landingSince: null as number | null, controlsReleased: false,
    carrying: false, bottleDown: false, transfer: 0,
    photos: [] as { label: string; image: string }[], pendingPhoto: '', report: '',
  };
}

export type RescueFlight = ReturnType<typeof newFlight>;

export function prepareFlight(scenario: RescueScenario) {
  const flight = newFlight(scenario);
  openBriefing(flight);
  return flight;
}

function beginLanding(flight: RescueFlight) {
  flight.phase = 'landing';
  flight.stick = NEUTRAL_STICK;
  flight.transfer = 0;
  flight.landingSince = null;
}

export function applyStick(flight: RescueFlight, stick: ManualStick, now: number) {
  if (flight.phase === 'ground') {
    if (flight.mission.status === 'idle') return;
    const held = stick.yaw > 0.65 && stick.up < -0.65 && stick.right < -0.65 && stick.forward < -0.65;
    if (!held) {
      flight.armSince = null;
      return;
    }
    flight.armSince ??= now;
    if (now - flight.armSince < ARM_HOLD_MS) return;
    if (flight.mission.status === 'success' || flight.mission.status === 'fail') {
      Object.assign(flight, prepareFlight(flight.scenario));
    }
    startMission(flight);
    Object.assign(flight, {
      phase: 'launch', elapsed: 0, spin: 0, vx: 0, vz: 0, vh: 0, stick: NEUTRAL_STICK,
      controlsReleased: false, armSince: null,
    });
    return 'launch';
  }

  if (Object.values(stick).every(value => Math.abs(value) < 0.28)) flight.controlsReleased = true;
  flight.stick = flight.controlsReleased ? stick : NEUTRAL_STICK;
  const wantsLanding = flight.phase === 'flight' && flight.controlsReleased && stick.up <= -0.85 && flight.h - flight.terrain.surfaceAt(flight.x, flight.z) <= LAND_HEIGHT;
  if (!wantsLanding) {
    flight.landingSince = null;
    return;
  }
  flight.landingSince ??= now;
  if (now - flight.landingSince < LAND_HOLD_MS) return;
  if (flight.terrain.wet(flight.x, flight.z)) return 'over_water';
  if (blocked(flight.terrain, flight.x, flight.z, flight.terrain.surfaceAt(flight.x, flight.z))) return 'blocked_landing';
  beginLanding(flight);
}

export function disconnectRemote(flight: RescueFlight) {
  flight.armSince = null;
  flight.landingSince = null;
  flight.controlsReleased = false;
  flight.stick = NEUTRAL_STICK;
  if (flight.phase !== 'flight' && flight.phase !== 'launch') return false;
  failMission(flight, 'signal_lost');
  beginLanding(flight);
  return true;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function flightStep(flight: RescueFlight, delta: number, now: number) {
  const dt = Math.min(delta, 0.05);
  if (flight.phase === 'launch') {
    flight.elapsed += dt;
    flight.spin = Math.min(1, flight.elapsed / 3);
    const rise = Math.min(2, Math.max(0, flight.elapsed - 3));
    flight.h = flight.terrain.surfaceAt(flight.x, flight.z) + rise;
    if (rise === 2) flight.phase = 'flight';
  } else if (flight.phase === 'flight') {
    const { terrain } = flight;
    const floor = terrain.surfaceAt(flight.x, flight.z);
    const { minX, maxX, minZ, maxZ, maxAltitude } = flight.scenario.map.bounds;
    const velocity = stepRadio(
      flight.dynamics, flight.stick, flight.yaw, { x: flight.vx, y: flight.vz, z: flight.vh },
      dt, 1, 'easy', 100, (flight.h - floor) * 100, now, 0,
    );
    flight.vx = velocity.x;
    flight.vz = velocity.y;
    flight.vh = velocity.z;
    flight.yaw = velocity.yaw;
    const x = clamp(flight.x + velocity.x * dt * 5, minX, maxX);
    const z = clamp(flight.z + velocity.y * dt * 5, minZ, maxZ);
    const h = clamp(flight.h + velocity.z * dt * 3, floor + 0.25, maxAltitude);
    flight.contact = Math.max(0, flight.contact - dt);
    if (blocked(terrain, flight.x, flight.z, h)) {
      flight.vh = 0;
      flight.contact = 1;
    } else {
      flight.h = h;
    }
    if (flight.h < terrain.surfaceAt(x, z) + 0.25 || blocked(terrain, x, z, flight.h)) {
      flight.vx = 0;
      flight.vz = 0;
      flight.contact = 1;
    } else {
      flight.x = x;
      flight.z = z;
    }
    tickObjective(flight, dt);
  } else if (flight.phase === 'landing') {
    const surface = flight.terrain.surfaceAt(flight.x, flight.z);
    flight.h = Math.max(surface, flight.h - dt * 1.5);
    if (flight.h === surface) {
      completeTouchdown(flight);
      Object.assign(flight, { phase: 'ground', bottleDown: false, spin: 0, transfer: 0, landingSince: null });
    }
  }
  return dt;
}
