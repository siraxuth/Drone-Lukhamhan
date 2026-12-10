import { Euler, Quaternion, Vector3 } from 'three';
import type { DroneBlueprint, DroneModule, Vec3 } from './blueprint';
import { isRcsaFrame, rcsaMounts } from './rcsa-parts';
export function mountPoints(blueprint: DroneBlueprint, exclude: string) {
  return blueprint.modules
    .filter((m) => m.id !== exclude)
    .flatMap((m) => isRcsaFrame(m) ? rcsaMounts.map((mount) => ({
      name: `ลำโดรน · ${mount.label}`,
      normal: new Vector3(...mount.normal).applyEuler(new Euler(...m.rotation)).toArray() as Vec3,
      position: new Vector3(...mount.position).applyEuler(new Euler(...m.rotation)).add(new Vector3(...m.position)).toArray() as Vec3,
    })) :
      [
        ['บน', [0, m.size[1] / 2, 0]],
        ['ใต้', [0, -m.size[1] / 2, 0]],
        ['ซ้าย', [-m.size[0] / 2, 0, 0]],
        ['ขวา', [m.size[0] / 2, 0, 0]],
        ['หน้า', [0, 0, -m.size[2] / 2]],
        ['หลัง', [0, 0, m.size[2] / 2]],
      ].map(([label, p]) => ({
        name: `${m.name} · ${label}`,
        normal: new Vector3(...(p as Vec3))
          .normalize()
          .applyEuler(new Euler(...m.rotation))
          .toArray() as Vec3,
        position: new Vector3(...(p as Vec3))
          .applyEuler(new Euler(...m.rotation))
          .add(new Vector3(...m.position))
          .toArray() as Vec3,
      })),
    );
}
export function transformGroup(
  blueprint: DroneBlueprint,
  id: string,
  patch: Partial<DroneModule>,
): DroneBlueprint {
  const selected = blueprint.modules.find((m) => m.id === id);
  if (!selected) return blueprint;
  const origin = new Vector3(...selected.position);
  const basis = new Quaternion().setFromEuler(new Euler(...selected.rotation));
  const nextOrigin = new Vector3(...(patch.position ?? selected.position));
  const deltaRotation = new Quaternion()
    .setFromEuler(new Euler(...(patch.rotation ?? selected.rotation)))
    .multiply(
      new Quaternion().setFromEuler(new Euler(...selected.rotation)).invert(),
    );
  const ratio = (patch.size ?? selected.size).map(
    (n, i) => n / selected.size[i],
  );
  return {
    ...blueprint,
    modules: blueprint.modules.map((m) => {
      if (m.id === id) return { ...m, ...patch };
      if (!selected.group || m.group !== selected.group || m.locked) return m;
      const position = new Vector3(...m.position)
        .sub(origin)
        .applyQuaternion(basis.clone().invert())
        .multiply(new Vector3(...ratio))
        .applyQuaternion(basis)
        .applyQuaternion(deltaRotation)
        .add(nextOrigin)
        .toArray() as Vec3;
      const angle = new Euler().setFromQuaternion(
        deltaRotation
          .clone()
          .multiply(new Quaternion().setFromEuler(new Euler(...m.rotation))),
      );
      return {
        ...m,
        position,
        rotation: [angle.x, angle.y, angle.z],
        size: m.size.map((n, i) => n * ratio[i]) as Vec3,
      };
    }),
  };
}

export function snapToMount(
  module: DroneModule,
  mount: { position: Vec3; normal: Vec3 },
): Vec3 {
  const normal = new Vector3(...mount.normal);
  const rotation = new Euler(...module.rotation);
  const extent = module.size.reduce((sum, size, i) => {
    const axis = new Vector3(
      i === 0 ? 1 : 0,
      i === 1 ? 1 : 0,
      i === 2 ? 1 : 0,
    ).applyEuler(rotation);
    return sum + (Math.abs(axis.dot(normal)) * size) / 2;
  }, 0);
  return new Vector3(...mount.position)
    .addScaledVector(normal, extent + 0.001)
    .toArray() as Vec3;
}
