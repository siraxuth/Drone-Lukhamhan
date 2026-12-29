import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Quaternion, Vector3 } from 'three';
import {
  blueprintMass,
  blueprintIssues,
  type DroneBlueprint,
} from './blueprint';
import type { FlightConfig, Frame, Result } from '@/flight/engine';
import { releaseOffset } from './accessories';
import type { MechanismFrame, PhysicalRun } from './simulation';
let ready: Promise<void> | undefined;
const dt = 1 / 120;
function solve(matrix: number[][], b: number[]) {
  const a = matrix.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < 4; i++) {
    let pivot = i;
    for (let k = i + 1; k < 4; k++)
      if (Math.abs(a[k][i]) > Math.abs(a[pivot][i])) pivot = k;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    if (Math.abs(a[i][i]) < 1e-10)
      throw new Error('ตำแหน่งมอเตอร์ไม่สามารถควบคุมลำได้');
    const divisor = a[i][i];
    for (let j = i; j < 5; j++) a[i][j] /= divisor;
    for (let k = 0; k < 4; k++)
      if (k !== i) {
        const factor = a[k][i];
        for (let j = i; j < 5; j++) a[k][j] -= factor * a[i][j];
      }
  }
  return a.map((row) => row[4]);
}
export async function createPhysicalSession(
  blueprint: DroneBlueprint,
  initialResult: Result,
  config: FlightConfig,
) {
  let result = initialResult;
  ready ??= RAPIER.init();
  await ready;
  const issues = blueprintIssues(blueprint);
  if (blueprint.modules.filter((m) => m.kind === 'motor').length !== 4)
    throw new Error(issues[0]);
  if (!result.frames.length) throw new Error('ไม่พบเฟรมเริ่มต้น');
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = dt;
  try {
    const first = result.frames[0];
    const corners = blueprint.modules.flatMap((m) =>
      [-1, 1].flatMap((x) =>
        [-1, 1].flatMap((y) =>
          [-1, 1].map(
            (z) =>
              new Vector3(
                (x * m.size[0]) / 2,
                (y * m.size[1]) / 2,
                (z * m.size[2]) / 2,
              ).applyEuler(new Euler(...m.rotation)).y + m.position[1],
          ),
        ),
      ),
    );
    const clearance = Math.max(0.005, -Math.min(0, ...corners) + 0.005);
    const heightOffset = Math.max(0, clearance - 0.07);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(20, 0.02, 20).setTranslation(5, -0.02, 5),
    );
    const pad = config.padAt === undefined ? config.start : config.padAt;
    if (pad)
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(
          config.pad.half / 100,
          0.1,
          config.pad.half / 100,
        ).setTranslation(pad.x / 100, 0.1, pad.y / 100),
      );
    for (const platform of config.platforms)
      world.createCollider(
        (platform.padRole
          ? RAPIER.ColliderDesc.cuboid(platform.r / 100, (platform.height ?? 20) / 200, platform.r / 100)
          : RAPIER.ColliderDesc.cylinder((platform.height ?? 20) / 200, platform.r / 100)).setTranslation(
          platform.x / 100,
          (platform.height ?? 20) / 200,
          platform.y / 100,
        ),
      );
    for (const board of config.boards)
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.005, board.r / 100)
          .setRotation(
            new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)),
          )
          .setTranslation(board.x / 100, board.cz / 100, board.y / 100),
      );
    for (const hoop of config.hoops ?? []) {
      const half = hoop.size / 200;
      const q = new Quaternion().setFromEuler(
        new Euler(0, (-hoop.yaw * Math.PI) / 180, 0),
      );
      for (const side of [-1, 1]) {
        const offset = new Vector3(side * half, 0, 0).applyQuaternion(q);
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(
            0.012,
            (hoop.zMin <= 12 ? hoop.zMax + 12 : hoop.zMax - hoop.zMin) / 200,
            0.012,
          )
            .setTranslation(
              hoop.x / 100 + offset.x,
              (hoop.zMin <= 12 ? hoop.zMax + 12 : hoop.zMax + hoop.zMin) / 200,
              hoop.y / 100 + offset.z,
            )
            .setRotation(q),
        );
      }
    }

    for (const hoop of config.hoops ?? []) {
      const half = hoop.size / 200;
      const q = new Quaternion().setFromEuler(
        new Euler(0, (-hoop.yaw * Math.PI) / 180, 0),
      );
      for (const height of hoop.zMin <= 12 ? [hoop.zMax + 12] : [hoop.zMin, hoop.zMax])
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(half, 0.012, 0.012)
            .setTranslation(hoop.x / 100, height / 100, hoop.y / 100)
            .setRotation(q),
        );
    }
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(
          first.x / 100,
          first.z / 100 + heightOffset,
          first.y / 100,
        )
        .setRotation(
          new Quaternion().setFromEuler(
            new Euler(0, (-first.yaw * Math.PI) / 180, 0),
          ),
        )
        .setCanSleep(false),
    );
    if (blueprint.modules.reduce((n, m) => n + m.loaded, 0) > 200)
      throw new Error('ฟิสิกส์รองรับสิ่งบรรทุกไม่เกิน 200 ชิ้นต่อเที่ยว');
    const modules = blueprint.modules.map((m) => ({
      ...m,
      position: [...m.position] as [number, number, number],
    }));
    const colliders = new Map<string, RAPIER.Collider>();
    const states: MechanismFrame['modules'] = Object.create(null);
    for (const m of modules) {
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(m.size[0] / 2, m.size[1] / 2, m.size[2] / 2)
          .setTranslation(...m.position)
          .setRotation(new Quaternion().setFromEuler(new Euler(...m.rotation)))
          .setMass(m.massKg + m.loaded * m.itemMassKg),
        body,
      );
      colliders.set(m.id, collider);
      states[m.id] = { pulse: m.pulse, loaded: m.loaded };
    }
    const startMass = body.mass();
    const motors = modules.filter((m) => m.kind === 'motor');
    const motorAxes = motors.map((m) =>
      new Vector3(0, 1, 0).applyEuler(new Euler(...m.rotation)),
    );
    const power = motors.map(() => 0);
    const frames: Frame[] = [];
    const mechanisms: MechanismFrame[] = [];
    const particles: Array<{
      id: string;
      kind: 'ball' | 'dart';
      radius: number;
      body: RAPIER.RigidBody;
    }> = [];
    const targetPulses = Object.fromEntries(
      modules.map((m) => [m.id, m.pulse]),
    );
    let refIndex = 0,
      eventIndex = 0;
    let lastRelease: Record<string, number> = {};
    let serial = 0;
    let stateVersion = 0;
    let snapshotVersion = -1;
    let snapshot: MechanismFrame['modules'] = {};
    const integral = new Vector3();
    const clamp = (n: number, l: number, h: number) =>
      Math.max(l, Math.min(h, n));
    let completedStep = -1;
    const advance = (
      reference: Result,
      until = reference.duration,
    ): PhysicalRun => {
      result = reference;
      for (
        let step = completedStep + 1;
        step <=
        Math.floor(Math.min(180000, result.duration, until) / 1000 / dt);
        step++
      ) {
        completedStep = step;
        const t = step * dt * 1000;
        while (
          refIndex < result.frames.length - 2 &&
          result.frames[refIndex + 1].t < t
        )
          refIndex++;
        const a = result.frames[refIndex],
          b = result.frames[Math.min(refIndex + 1, result.frames.length - 1)];
        const f = clamp((t - a.t) / Math.max(1, b.t - a.t), 0, 1);
        const ref = {
          x: (a.x + (b.x - a.x) * f) / 100,
          y: (a.z + (b.z - a.z) * f) / 100 + heightOffset,
          z: (a.y + (b.y - a.y) * f) / 100,
        };
        const targetVelocity = new Vector3(
          (b.x - a.x) / 100,
          (b.z - a.z) / 100,
          (b.y - a.y) / 100,
        ).multiplyScalar(1000 / Math.max(20, b.t - a.t));
        while (
          eventIndex < result.events.length &&
          result.events[eventIndex].t <= t
        ) {
          const event = result.events[eventIndex++];
          if (event.actuation?.type === 'servo')
            for (const p of event.actuation.ports)
              for (const m of modules)
                if (m.port === p.port) {
                  targetPulses[m.id] = p.pulse;
                }
          if (event.actuation?.type === 'led')
            for (const m of modules)
              if (m.kind === 'led' && m.port === event.actuation.port) {
                states[m.id].rgb = event.actuation.rgb;
                stateVersion++;
              }
          if (event.actuation?.type === 'mechanism')
            for (const id of event.actuation.ids) {
              const m = modules.find((m) => m.id === id);
              if (m) targetPulses[id] = m.maxPulse;
            }
          if (event.kind === 'drop') {
            const cargo = modules.filter((m) => m.kind === 'cargo');
            for (const m of cargo) targetPulses[m.id] = m.maxPulse;
            stateVersion++;
          }
          if (event.kind === 'shot' || event.kind === 'shot_b')
            for (const m of modules.filter((m) => m.kind === 'shooter')) {
              if (
                states[m.id].loaded > 0 &&
                t - (lastRelease[m.id] ?? -Infinity) >= m.reloadMs
              ) {
                targetPulses[m.id] = m.maxPulse;
                stateVersion++;
              }
            }
        }
        for (const m of modules) {
          const state = states[m.id];
          const difference = targetPulses[m.id] - state.pulse;
          if (difference) {
            state.pulse +=
              Math.sign(difference) *
              Math.min(
                Math.abs(difference),
                (dt * m.speedDegSec * (m.maxPulse - m.minPulse)) /
                  (m.maxAngle - m.minAngle),
              );
            stateVersion++;
          }
        }
        const orientation = body.rotation();
        const q = new Quaternion(
          orientation.x,
          orientation.y,
          orientation.z,
          orientation.w,
        );
        const position = body.translation();
        const velocity = body.linvel();
        for (const m of modules) {
          const state = states[m.id];
          if (
            !['cargo', 'shooter'].includes(m.kind) ||
            !state.loaded ||
            state.pulse < m.minPulse + (m.maxPulse - m.minPulse) * 0.7 ||
            t - (lastRelease[m.id] ?? -Infinity) <
              (m.kind === 'cargo' ? 80 : m.reloadMs)
          )
            continue;
          // leave from the gate / muzzle of the CAD part, one item radius clear of it
          const outlet = releaseOffset(m) ?? [0, m.kind === 'cargo' ? -m.size[1] / 2 : 0, m.kind === 'shooter' ? -m.size[2] / 2 : 0];
          const local = new Vector3(...m.position).add(
            new Vector3(
              outlet[0],
              outlet[1] - (m.kind === 'cargo' ? m.itemRadiusM + 0.003 : 0),
              outlet[2] - (m.kind === 'shooter' ? m.itemRadiusM + 0.003 : 0),
            ).applyEuler(new Euler(...m.rotation)),
          );
          const offset = local.applyQuaternion(q);
          const point = offset
            .clone()
            .add(new Vector3(position.x, position.y, position.z));
          const direction = new Vector3(
            0,
            m.kind === 'cargo' ? -0.1 : 0,
            m.kind === 'shooter' ? -m.muzzleVelocity : 0,
          )
            .applyEuler(new Euler(...m.rotation))
            .applyQuaternion(q);
          direction
            .add(new Vector3(velocity.x, velocity.y, velocity.z))
            .add(
              new Vector3(
                body.angvel().x,
                body.angvel().y,
                body.angvel().z,
              ).cross(offset),
            );
          const projectile = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(point.x, point.y, point.z)
              .setLinvel(direction.x, direction.y, direction.z)
              .setCcdEnabled(true),
          );
          world.createCollider(
            RAPIER.ColliderDesc.ball(m.itemRadiusM).setMass(
              Math.max(0.0001, m.itemMassKg),
            ),
            projectile,
          );
          particles.push({
            id: `${m.id}-${serial++}`,
            kind: m.kind === 'cargo' ? 'ball' : 'dart',
            radius: m.itemRadiusM,
            body: projectile,
          });
          state.loaded--;
          stateVersion++;
          lastRelease[m.id] = t;
          colliders.get(m.id)?.setMass(m.massKg + state.loaded * m.itemMassKg);
          if (m.kind === 'shooter') targetPulses[m.id] = m.minPulse;
        }
        const error = new Vector3(
          ref.x - position.x,
          ref.y - position.y,
          ref.z - position.z,
        );
        const heightIntegral = integral.y;
        integral.addScaledVector(error, dt);
        integral.clampScalar(-1, 1);
        // Height integral only trims a hover. Winding it up during a climb threw
        // the drone well past the height the program asked for.
        if (Math.abs(targetVelocity.y) > 0.02 || Math.abs(error.y) > 0.08)
          integral.y = heightIntegral;
        const acceleration = error
          .multiplyScalar(5)
          .add(
            targetVelocity
              .clone()
              .sub(new Vector3(velocity.x, velocity.y, velocity.z))
              .multiplyScalar(3),
          )
          .addScaledVector(integral, 1.2);
        // extra vertical damping against motor lag
        acceleration.y += (targetVelocity.y - velocity.y) * 1.8;
        acceleration.x = clamp(acceleration.x, -5, 5);
        acceleration.z = clamp(acceleration.z, -5, 5);
        const yaw = ((a.yaw + (b.yaw - a.yaw) * f) * Math.PI) / 180;
        const targetRotation = new Quaternion().setFromEuler(
          new Euler(
            Math.atan2(acceleration.z, 9.81),
            -yaw,
            -Math.atan2(acceleration.x, 9.81),
            'YXZ',
          ),
        );
        const rotationError = targetRotation.multiply(q.clone().invert());
        if (rotationError.w < 0) {
          rotationError.x *= -1;
          rotationError.y *= -1;
          rotationError.z *= -1;
          rotationError.w *= -1;
        }
        const torque = new Vector3(
          rotationError.x,
          rotationError.y,
          rotationError.z,
        )
          .multiplyScalar(0.12)
          .sub(
            new Vector3(
              body.angvel().x,
              body.angvel().y,
              body.angvel().z,
            ).multiplyScalar(0.018),
          )
          .applyQuaternion(q.clone().invert());
        const center = body.localCom();
        const moments = motors.map((m, i) =>
          new Vector3(
            m.position[0] - center.x,
            m.position[1] - center.y,
            m.position[2] - center.z,
          )
            .cross(motorAxes[i])
            .addScaledVector(motorAxes[i], (m.spin === 'cw' ? 1 : -1) * 0.006),
        );
        const matrix = [
          motorAxes.map((axis) => axis.y),
          moments.map((m) => m.x),
          moments.map((m) => m.z),
          moments.map((m) => m.y),
        ];
        const throttle = a.rpm ?? 1;
        const desired = solve(matrix, [
          Math.max(0, startMass * (9.81 + acceleration.y)) /
            Math.max(0.65, new Vector3(0, 1, 0).applyQuaternion(q).y),
          torque.x,
          torque.z,
          torque.y,
        ]);
        body.resetForces(true);
        body.resetTorques(true);
        for (let i = 0; i < 4; i++) {
          const target =
            throttle <= 0
              ? 0
              : clamp(desired[i], 0, motors[i].thrustN) * Math.min(1, throttle);
          power[i] +=
            (target - power[i]) *
            (1 - Math.exp(-dt / (blueprint.motorResponseMs / 1000)));
          const force = motorAxes[i]
            .clone()
            .multiplyScalar(power[i])
            .applyQuaternion(q);
          const point = new Vector3(...motors[i].position)
            .applyQuaternion(q)
            .add(new Vector3(position.x, position.y, position.z));
          body.addForceAtPoint(force, point, true);
          body.addTorque(
            motorAxes[i]
              .clone()
              .multiplyScalar(
                power[i] * (motors[i].spin === 'cw' ? 1 : -1) * 0.006,
              )
              .applyQuaternion(q),
            true,
          );
        }
        body.addForce(
          {
            x: -velocity.x * Math.abs(velocity.x) * blueprint.drag,
            y: -velocity.y * Math.abs(velocity.y) * blueprint.drag,
            z: -velocity.z * Math.abs(velocity.z) * blueprint.drag,
          },
          true,
        );
        world.step();
        if (step % 3 === 0) {
          const p = body.translation(),
            r = body.rotation();
          const angles = new Euler().setFromQuaternion(
            new Quaternion(r.x, r.y, r.z, r.w),
            'YXZ',
          );
          frames.push({
            t,
            x: p.x * 100,
            y: p.z * 100,
            z: p.y * 100,
            yaw: (-angles.y * 180) / Math.PI,
            pitch: (angles.x * 180) / Math.PI,
            roll: (angles.z * 180) / Math.PI,
            rpm: throttle,
          });
          if (stateVersion !== snapshotVersion) {
            snapshot = structuredClone(states);
            snapshotVersion = stateVersion;
          }
          mechanisms.push({
            t,
            modules: snapshot,
            particles: particles.map((p) => ({
              id: p.id,
              kind: p.kind,
              radius: p.radius,
              position: [
                p.body.translation().x,
                p.body.translation().y,
                p.body.translation().z,
              ],
            })),
          });
        }
      }
      return {
        frames,
        mechanisms,
        massStartKg: startMass,
        massEndKg: body.mass(),
      };
    };
    return { advance, dispose: () => world.free() };
  } catch (error) {
    world.free();
    throw error;
  }
}
export async function runPhysical(
  blueprint: DroneBlueprint,
  result: Result,
  config: FlightConfig,
): Promise<PhysicalRun> {
  const session = await createPhysicalSession(blueprint, result, config);
  try {
    return session.advance(result);
  } finally {
    session.dispose();
  }
}
