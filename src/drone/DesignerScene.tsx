'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import { DroneAssembly } from './DroneAssembly';
import {
  blueprintMass,
  type DroneBlueprint,
  type DroneModule,
  type Vec3,
} from './blueprint';
export function DesignerScene({
  blueprint,
  selected,
  mode,
  snap,
  xray,
  explode,
  center,
  view,
  onSelect,
  onTransform,
}: {
  blueprint: DroneBlueprint;
  selected: string;
  mode: 'translate' | 'rotate' | 'scale';
  snap: boolean;
  xray: boolean;
  explode: number;
  center: boolean;
  view: 'free' | 'top' | 'front' | 'side';
  onSelect: (id: string) => void;
  onTransform: (patch: Partial<DroneModule>) => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const [object, setObject] = useState<THREE.Group | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  useEffect(() => {
    setObject(
      (assembly.current?.getObjectByName(selected) as THREE.Group) ?? null,
    );
  }, [selected, blueprint.modules.length]);
  const mass = blueprintMass(blueprint);
  const module = blueprint.modules.find((m) => m.id === selected);
  return (
    <Canvas
      shadows
      camera={{ position: [0.48, 0.35, 0.48], near: 0.001, far: 50, fov: 45 }}
      onPointerMissed={() => {
        setObject(null);
        onSelect('');
      }}
    >
      <CameraView view={view} />
      <color attach="background" args={['#20252c']} />
      <ambientLight intensity={1.6} />
      <directionalLight position={[2, 4, 2]} intensity={3} castShadow />
      <Suspense fallback={null}>
        <group ref={assembly}>
          <DroneAssembly
            blueprint={blueprint}
            selected={selected}
            xray={xray}
            explode={explode}
            onSelect={(id, node) => {
              onSelect(id);
              setObject(node);
            }}
          />
        </group>
        {object && module && !module.locked && !explode && (
          <TransformControls
            object={object}
            mode={mode}
            translationSnap={snap ? 0.005 : null}
            rotationSnap={snap ? Math.PI / 12 : null}
            scaleSnap={snap ? 0.1 : null}
            onMouseUp={() => {
              if (object.name !== selectedRef.current) return;
              const position = object.position.toArray() as Vec3;
              const rotation = [
                object.rotation.x,
                object.rotation.y,
                object.rotation.z,
              ] as Vec3;
              const scale = object.scale.toArray();
              onTransform({
                position,
                rotation,
                size: module.size.map((n, i) =>
                  Math.max(0.001, n * scale[i]),
                ) as Vec3,
              });
              object.scale.set(1, 1, 1);
            }}
          />
        )}
      </Suspense>
      {center && (
        <group position={mass.center}>
          <mesh>
            <sphereGeometry args={[0.006, 12, 10]} />
            <meshBasicMaterial color="#f43f5e" />
          </mesh>
          <axesHelper args={[0.07]} />
        </group>
      )}
      <Grid
        position={[0, -0.1, 0]}
        args={[2, 2]}
        cellSize={0.01}
        sectionSize={0.1}
        fadeDistance={2}
      />
      <OrbitControls
        makeDefault
        target={[0, 0, 0]}
        minDistance={0.08}
        maxDistance={3}
      />
    </Canvas>
  );
}

function CameraView({ view }: { view: 'free' | 'top' | 'front' | 'side' }) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    const positions = {
      free: [0.48, 0.35, 0.48],
      top: [0, 0.65, 0.0001],
      front: [0, 0.18, -0.65],
      side: [0.65, 0.18, 0],
    };
    camera.position.fromArray(positions[view]);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [view, camera, invalidate]);
  return null;
}
