'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { DRACO_DECODER_PATH } from '@/lib/drone-assets';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { getAsset } from './assets';
import {
  createModule,
  rcsaBlueprint,
  type DroneBlueprint,
  type DroneModule,
} from './blueprint';
import { RcsaPart } from './RcsaPart';
import { rcsaDefault } from './rcsa-parts';
import { AccessoryPart, KitBeam } from './AccessoryPart';
import { isAccessory } from './accessories';

const template = rcsaBlueprint('template').modules;
const guardOnly = /^Guard|^Cage/;
/** ชิ้นจริงของลำที่ใช้วาดโมดูลแบบเดียวกันซึ่งเพิ่มจากคลัง */
function stockPart(module: DroneModule) {
  if (module.kind === 'motor') return { slot: 'motor-1', fallback: template.find((m) => m.id === 'motor-1')! };
  if (module.kind === 'guard') return { slot: 'motor-1', only: guardOnly, fallback: { ...template.find((m) => m.id === 'motor-1')!, size: createModule('guard', 'g').size } };
  if (module.kind === 'frame' || module.kind === 'battery') return { slot: module.kind, fallback: template.find((m) => m.id === module.kind)! };
  return null;
}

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
      let root: THREE.Object3D;
      if (asset.type === 'glb') {
        const decoder = new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH).setWorkerLimit(1);
        try { root = (await new GLTFLoader().setDRACOLoader(decoder).parseAsync(bytes, '')).scene; }
        finally { decoder.dispose(); }
      } else root = new THREE.Mesh(new STLLoader().parse(bytes), new THREE.MeshStandardMaterial());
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
  const base = module.position;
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
  const stock = real ? null : stockPart(module);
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
      ) : isAccessory(module.kind) ? (
        <AccessoryPart module={module} selected={selected} xray={xray} pulse={pulse} />
      ) : stock ? (
        <RcsaPart module={module} {...stock} selected={selected} xray={xray} explode={explode} spin={spin} />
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
      {motors.map((m) => {
        // แขนของมอเตอร์ที่ย้ายออกจากแขนเดิม: คานเจาะรู 11 รูของชุดคิท
        const corner = [Math.sign(m.position[0]) * 0.045, Math.sign(m.position[2]) * 0.045] as [number, number];
        return <KitBeam key={`arm-${m.id}`} from={corner} to={[m.position[0], m.position[2]]} />;
      })}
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
