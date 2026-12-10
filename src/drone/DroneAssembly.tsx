'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { getAsset } from './assets';
import {
  modulePulseAngle,
  type DroneBlueprint,
  type DroneModule,
} from './blueprint';
import { RcsaPart } from './RcsaPart';
import { rcsaDefault } from './rcsa-parts';

function ImportedMesh({
  module,
  xray,
}: {
  module: DroneModule;
  xray: boolean;
}) {
  const [object, setObject] = useState<THREE.Object3D | null>(null);
  const dimensions = useRef(new THREE.Vector3(1, 1, 1));
  useEffect(() => {
    let active = true;
    let loaded: THREE.Object3D | undefined;
    const dispose = (root: THREE.Object3D) =>
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material]
          ).forEach((m) => {
            for (const value of Object.values(m))
              if (value instanceof THREE.Texture) value.dispose();
            m.dispose();
          });
        }
      });
    setObject(null);
    void (async () => {
      const asset = module.asset && (await getAsset(module.asset));
      if (!asset) return;
      const bytes = asset.bytes.slice().buffer;
      const root =
        asset.type === 'glb'
          ? (await new GLTFLoader().parseAsync(bytes, '')).scene
          : new THREE.Mesh(
              new STLLoader().parse(bytes),
              new THREE.MeshStandardMaterial(),
            );
      if (!active) {
        dispose(root);
        return;
      }
      const box = new THREE.Box3().setFromObject(root);
      dimensions.current = box.getSize(new THREE.Vector3());
      root.position.sub(box.getCenter(new THREE.Vector3()));
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.isMesh)
          for (const material of Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material]) {
            material.userData.originalOpacity = material.opacity;
            material.userData.originalTransparent = material.transparent;
          }
      });
      const wrapper = new THREE.Group();
      wrapper.add(root);
      loaded = wrapper;
      setObject(wrapper);
    })().catch(() => {});
    return () => {
      active = false;
      if (loaded) dispose(loaded);
    };
  }, [module.asset]);
  useEffect(() => {
    if (!object) return;
    const size = dimensions.current;
    object.scale.set(
      module.size[0] / (size.x || 1),
      module.size[1] / (size.y || 1),
      module.size[2] / (size.z || 1),
    );
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        if (material instanceof THREE.MeshStandardMaterial && !material.map)
          material.color.set(module.color);
        material.transparent = xray || material.userData.originalTransparent;
        material.opacity = xray ? 0.35 : material.userData.originalOpacity;
        material.needsUpdate = true;
      }
    });
  }, [object, module.size, module.color, xray]);
  return object ? (
    <primitive object={object} />
  ) : (
    <mesh>
      <boxGeometry args={module.size} />
      <meshStandardMaterial color={module.color} wireframe />
    </mesh>
  );
}
export function ModuleMesh({
  module,
  selected = false,
  xray = false,
  explode = 0,
  pulse,
  onSelect,
  spin,
}: {
  spin?: () => boolean;
  module: DroneModule;
  selected?: boolean;
  xray?: boolean;
  explode?: number;
  pulse?: number;
  onSelect?: (id: string, object: THREE.Group) => void;
}) {
  const root = useRef<THREE.Group>(null);
  const moving = useRef<THREE.Group>(null);
  const base = module.position;
  useFrame((_, dt) => {
    if (!moving.current) return;
    if (module.kind === 'servo' || module.kind === 'cargo') {
      const target = THREE.MathUtils.degToRad(
        modulePulseAngle(module, pulse ?? module.pulse) - 90,
      );
      const axis = module.axis;
      moving.current.rotation[axis] = THREE.MathUtils.damp(
        moving.current.rotation[axis],
        target,
        Math.max(1, module.speedDegSec / 60),
        dt,
      );
    }
  });
  const material = {
    color: selected ? '#38bdf8' : module.color,
    roughness: 0.6,
    transparent: xray,
    opacity: xray ? 0.35 : 1,
  };
  const mesh = (
    <mesh castShadow receiveShadow>
      <boxGeometry args={module.size} />
      <meshStandardMaterial {...material} />
    </mesh>
  );
  const click = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    if (root.current) onSelect?.(module.id, root.current);
  };
  if (!module.visible) return null;
  const real = rcsaDefault(module);
  return (
    <group
      ref={root}
      name={module.id}
      position={[
        base[0] * (1 + explode),
        base[1] * (1 + explode) + explode * 0.05,
        base[2] * (1 + explode),
      ]}
      rotation={module.rotation}
      onPointerDown={click}
    >
      {module.asset ? (
        <ImportedMesh module={module} xray={xray} />
      ) : real ? (
        <RcsaPart module={module} fallback={real} selected={selected} xray={xray} explode={explode} spin={spin} />
      ) : module.kind === 'motor' ? (
        <>
          <mesh castShadow>
            <cylinderGeometry
              args={[
                module.size[0] / 2,
                module.size[0] / 2,
                module.size[1],
                16,
              ]}
            />
            <meshStandardMaterial {...material} />
          </mesh>
          <mesh position={[0, module.size[1] / 2 + 0.002, 0]}>
            <boxGeometry args={[0.075, 0.002, 0.008]} />
            <meshStandardMaterial {...material} />
          </mesh>
        </>
      ) : module.kind === 'guard' ? (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[module.size[0] / 2, 0.002, 6, 32]} />
          <meshStandardMaterial {...material} />
        </mesh>
      ) : module.kind === 'cargo' ? (
        <>
          {mesh}
          <group ref={moving} position={module.pivot}>
            <mesh
              position={[
                -module.pivot[0],
                -module.size[1] / 2 - module.pivot[1],
                -module.pivot[2],
              ]}
            >
              <boxGeometry
                args={[module.size[0] * 1.1, 0.003, module.size[2] * 1.1]}
              />
              <meshStandardMaterial color="#94a3b8" />
            </mesh>
          </group>
          {Array.from({ length: Math.min(20, module.loaded) }, (_, i) => (
            <mesh
              key={i}
              position={[
                ((i % 2) - 0.5) * module.itemRadiusM * 2,
                ((Math.floor(i / 2) % 5) - 2) * module.itemRadiusM * 2,
                (Math.floor(i / 10) - 0.5) * module.itemRadiusM * 2,
              ]}
            >
              <sphereGeometry args={[module.itemRadiusM, 8, 6]} />
              <meshStandardMaterial color="#fbbf24" />
            </mesh>
          ))}
        </>
      ) : module.kind === 'servo' ? (
        <>
          {mesh}
          <group ref={moving} position={module.pivot}>
            <mesh
              position={[
                0.015 - module.pivot[0],
                module.size[1] / 2 + 0.003 - module.pivot[1],
                -module.pivot[2],
              ]}
            >
              <boxGeometry args={[0.035, 0.003, 0.006]} />
              <meshStandardMaterial color="#e2e8f0" />
            </mesh>
          </group>
        </>
      ) : module.kind === 'shooter' || module.kind === 'needle' ? (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry
            args={[module.size[0] / 2, module.size[0] / 2, module.size[2], 12]}
          />
          <meshStandardMaterial {...material} />
        </mesh>
      ) : module.kind === 'shade' ? (
        // กรวยเปิดบนล่างครอบเซ็นเซอร์ใต้ลำ บังแสงจากไฟพื้นด้านข้าง
        <mesh castShadow>
          <cylinderGeometry args={[module.size[0] * 0.32, module.size[0] / 2, module.size[1], 32, 1, true]} />
          <meshStandardMaterial {...material} side={THREE.DoubleSide} />
        </mesh>
      ) : module.kind === 'led' ? (
        <>
          {Array.from({ length: Math.min(module.ledCount, 60) }, (_, i) => (
            <mesh
              key={i}
              position={[
                (i / Math.max(1, module.ledCount - 1) - 0.5) * module.size[0],
                0,
                0,
              ]}
            >
              <sphereGeometry args={[0.0025, 6, 4]} />
              <meshStandardMaterial
                color={module.color}
                emissive={module.color}
                emissiveIntensity={1}
              />
            </mesh>
          ))}
        </>
      ) : (
        mesh
      )}
      {selected && <axesHelper args={[0.07]} />}
    </group>
  );
}
export function DroneAssembly({
  blueprint,
  pulses = {},
  xray = false,
  explode = 0,
  onSelect,
  selected,
  spin,
}: {
  spin?: () => boolean;
  blueprint: DroneBlueprint;
  pulses?: Record<number, number>;
  xray?: boolean;
  explode?: number;
  selected?: string;
  onSelect?: (id: string, object: THREE.Group) => void;
}) {
  const motors = useMemo(
    () => blueprint.modules.filter((m) => m.kind === 'motor' && !rcsaDefault(m)),
    [blueprint],
  );
  return (
    <group>
      {motors.map((m) => (
        <mesh
          key={`arm-${m.id}`}
          position={[m.position[0] / 2, 0, m.position[2] / 2]}
          rotation={[0, -Math.atan2(m.position[2], m.position[0]), 0]}
        >
          <boxGeometry
            args={[Math.hypot(m.position[0], m.position[2]), 0.008, 0.008]}
          />
          <meshStandardMaterial color="#475569" />
        </mesh>
      ))}
      {blueprint.modules.map((module) => (
        <ModuleMesh
          key={module.id}
          spin={spin}
          module={module}
          selected={selected === module.id}
          pulse={pulses[module.port]}
          xray={xray}
          explode={explode}
          onSelect={onSelect}
        />
      ))}
    </group>
  );
}
