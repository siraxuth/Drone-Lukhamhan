import { maxPayloadKg } from './airframe';
import type { ManualStick } from '@/flight/environment';
import { blocked, makeLandscape, obstacleAt } from '@/flight/rescue-landscape';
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
    vx: 0, vz: 0, vh: 0, contact: 0, contactReason: '', lastImpact: null as { obstacle: string; speed: number } | null, elapsed: 0, spin: 0,
    stick: NEUTRAL_STICK, dynamics: radioDynamics(),
    armSince: null as number | null, landingSince: null as number | null, controlsReleased: false,
    paused:false, propeller:100, motor:100,
    impacts: [] as {part:"motor"|"propeller"; damage:number}[],
    cable:0, winch:"idle" as "idle"|"lower"|"raise",
    carrying: false, payloadKg: 0, bottleDown: false, transfer: 0,
    missionTime: 0, batteryPct: 100, touchdownSpeed: 0, gimbalPitch: 0, surveyCamera: false,
    gridCells: [] as number[], holdTime: 0, hazardMistakes: 0, accuracy: [] as number[],
    readings: [] as { time: number; label: string; value: number; unit: string }[],
    hazards: [] as { label: string; hazard: 'flooded' | 'dead_end' | 'clear' }[],
    photos: [] as { label: string; image: string }[], pendingPhoto: '', previewImage:'', previewResult:'', previewAccepted:false, report: '',
  };
}

export type RescueFlight = ReturnType<typeof newFlight>;

export function prepareFlight(scenario: RescueScenario) {
  const flight = newFlight(scenario);
  openBriefing(flight);
  return flight;
}

function beginLanding(flight: RescueFlight) {
  flight.touchdownSpeed = Math.hypot(flight.vx * 5, flight.vz * 5);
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
  if (flight.paused) return 0;
  const dt = Math.min(delta, 0.05);
  if (flight.mission.status === 'active') {
    const { constraints } = flight.scenario.mission;
    flight.missionTime += dt;
    if (flight.phase !== 'ground') {
      const demand = Math.abs(flight.stick.up) + .5 * Math.hypot(flight.stick.right, flight.stick.forward);
      flight.batteryPct = Math.max(0, flight.batteryPct - dt * (.125 + demand * .075 + (flight.payloadKg / maxPayloadKg) * .18));
    }
    if (flight.batteryPct <= 0) failMission(flight, 'battery_empty');
    else if (constraints && flight.batteryPct < constraints.minBatteryPct) failMission(flight, 'low_battery');
    if (constraints && flight.missionTime >= constraints.timeLimit) failMission(flight, 'timeout');
  }
  if (flight.mission.status === 'fail' && (flight.phase === 'flight' || flight.phase === 'launch')) beginLanding(flight);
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
    const payload = (0.65 + flight.motor * .0035) / (1 + (flight.payloadKg / maxPayloadKg) * .75);
    const stick = {
      forward: flight.stick.forward * payload, right: flight.stick.right * payload + Math.sin(now*.011)*(100-flight.propeller)*.0018,
      yaw: flight.stick.yaw, up: flight.stick.up > 0 ? flight.stick.up * payload : flight.stick.up,
    };
    const velocity = stepRadio(
      flight.dynamics, stick, flight.yaw, { x: flight.vx, y: flight.vz, z: flight.vh },
      dt, 1, 'easy', flight.batteryPct, (flight.h - floor) * 100, now, 0,
    );
    velocity.x += flight.scenario.map.wind.x * .035 * dt;
    velocity.y += flight.scenario.map.wind.z * .035 * dt;
    flight.vx = velocity.x;
    flight.vz = velocity.y;
    flight.vh = velocity.z;
    flight.yaw = velocity.yaw;
    const x = clamp(flight.x + velocity.x * dt * 5, minX, maxX);
    const z = clamp(flight.z + velocity.y * dt * 5, minZ, maxZ);
    const h = clamp(flight.h + velocity.z * dt * 3, floor + 0.25, maxAltitude);
    flight.contact = Math.max(0, flight.contact - dt);
    const freshContact = flight.contact === 0;
    // The reference height follows the landing skids. Test the aircraft body above them.
    const obstacle = (px: number, pz: number, ph: number) => obstacleAt(terrain, px, pz, ph + .55, .32);
    const before = obstacle(flight.x, flight.z, flight.h);
    const vertical = h !== flight.h ? obstacle(flight.x, flight.z, h) : undefined;
    const verticalHit = vertical && vertical !== before ? vertical : undefined;
    if (verticalHit) flight.vh = 0;
    else flight.h = h;

    const moving = x !== flight.x || z !== flight.z;
    const here = obstacle(flight.x, flight.z, flight.h);
    const ahead = moving ? obstacle(x, z, flight.h) : undefined;
    const horizontalHit = ahead && ahead !== here ? ahead : undefined;
    const risingGround = moving && flight.h < terrain.surfaceAt(x, z) + .25;
    if (horizontalHit || risingGround) {
      flight.vx = 0;
      flight.vz = 0;
    } else {
      flight.x = x;
      flight.z = z;
    }
    const hit = horizontalHit ?? verticalHit;
    if (hit || risingGround) {
      flight.contact = 1;
      flight.contactReason = hit ? 'แตะ' + hit.name + ' · ถอยออกแล้วบินอ้อม' : 'พื้นสูงขึ้นด้านหน้า · ไต่ขึ้นก่อนบินต่อ';
    }
    if (flight.scenario.map.noFlyZones.some(zone => flight.x > zone.minX && flight.x < zone.maxX &&
      flight.z > zone.minZ && flight.z < zone.maxZ && flight.h < zone.ceiling)) failMission(flight, 'enter_no_fly');
    if (hit && freshContact) {
      const speed = Math.max(horizontalHit ? Math.hypot(velocity.x, velocity.y) * 5 : 0, verticalHit ? Math.abs(velocity.z) * 3 : 0);
      if (speed > .65) {
        const part = speed > 5.1 ? 'motor' : 'propeller';
        const damage = speed > 5.1 ? 85 : Math.min(45, Math.ceil(speed * 7));
        flight[part] = Math.max(0, flight[part] - damage);
        flight.impacts.push({ part, damage });
        flight.lastImpact = { obstacle: hit.name, speed };
        if (flight[part] <= 25 || speed > 5.1) failMission(flight, 'crash');
      }
    }
    tickObjective(flight, dt);
  } else if (flight.phase === 'landing') {
    const surface = flight.terrain.surfaceAt(flight.x, flight.z);
    const crashed=flight.mission.status==='fail' && flight.mission.reason==='crash';
    if(crashed) {
      flight.spin=Math.max(0,flight.spin-dt*2);
      flight.vh=Math.min(0,flight.vh)-dt*9.8;
      flight.dynamics.roll=Math.min(1.3,flight.dynamics.roll+dt*2.5);
    }
    flight.h = Math.max(surface, flight.h - dt * (crashed ? -flight.vh : 1.5));
    if (flight.h === surface) {
      completeTouchdown(flight);
      Object.assign(flight, { phase: 'ground', vx:0, vz:0, vh:0, bottleDown: false, spin: 0, transfer: 0, landingSince: null });
    }
  }
  return dt;
}
