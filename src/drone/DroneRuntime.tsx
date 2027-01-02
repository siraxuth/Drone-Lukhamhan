'use client';
import { Object3D } from 'three';
import { createContext, useContext, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { DroneAssembly } from './DroneAssembly';
import type { DroneBlueprint } from './blueprint';
import type { PhysicalRun } from './simulation';
export const DroneRuntimeContext = createContext<{
  studioAirframe?: boolean;
  blueprint?: DroneBlueprint;
  run?: PhysicalRun;
  time?: React.RefObject<number>;
}>({});
export function RuntimeDrone() {
  const runtime = useContext(DroneRuntimeContext);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(-1);
  useFrame(() => {
    if (!runtime.run) return;
    const i = Math.max(
      0,
      Math.min(
        runtime.run.mechanisms.length - 1,
        Math.floor((runtime.time?.current ?? 0) / 25),
      ),
    );
    if (i !== indexRef.current) {
      indexRef.current = i;
      setIndex(i);
    }
  });
  const frame = runtime.run?.mechanisms[index];
  const blueprint = useMemo(
    () =>
      runtime.blueprint && {
        ...runtime.blueprint,
        modules: runtime.blueprint.modules.map((m) =>
          frame?.modules[m.id]
            ? {
                ...m,
                loaded: frame.modules[m.id].loaded,
                pulse: frame.modules[m.id].pulse,
                color: frame.modules[m.id].rgb
                  ? '#' +
                    frame.modules[m.id]
                      .rgb!.map((n) =>
                        Math.max(0, Math.min(255, Math.round(n)))
                          .toString(16)
                          .padStart(2, '0'),
                      )
                      .join('')
                  : m.color,
              }
            : m,
        ),
      },
    [runtime.blueprint, frame?.modules],
  );
  return blueprint ? <DroneAssembly blueprint={blueprint} spin={() => (runtime.time?.current ?? 0) > 0} /> : null;
}

export function PhysicalParticles() {
  const runtime = useContext(DroneRuntimeContext);
  const mesh = useRef<import('three').InstancedMesh>(null);
  const scratch = useMemo(() => new Object3D(), []);
  useFrame(() => {
    if (!mesh.current) return;
    // Without a run there is nothing to draw: unset instances are unit (1 m) spheres at the origin.
    if (!runtime.run) { mesh.current.count = 0; return; }
    const index = Math.max(
      0,
      Math.min(
        runtime.run.mechanisms.length - 1,
        Math.floor((runtime.time?.current ?? 0) / 25),
      ),
    );
    const frame = runtime.run.mechanisms[index];
    if (!frame) return;
    mesh.current.count = frame.particles.length;
    for (let i = 0; i < frame.particles.length; i++) {
      const p = frame.particles[i];
      const next =
        runtime.run.mechanisms[
          Math.min(index + 1, runtime.run.mechanisms.length - 1)
        ];
      const q = next?.particles[i];
      const alpha = Math.max(
        0,
        Math.min(1, ((runtime.time?.current ?? 0) - frame.t) / 25),
      );
      const position = p.position.map(
        (n, j) => n + (q?.id === p.id ? (q.position[j] - n) * alpha : 0),
      );
      scratch.position.set(position[0] - 5, position[1], position[2] - 5);
      scratch.scale.setScalar(p.radius);
      scratch.updateMatrix();
      mesh.current.setMatrixAt(i, scratch.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, 200]}
      count={0}
      frustumCulled={false}
    >
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial color="#fbbf24" />
    </instancedMesh>
  );
}
