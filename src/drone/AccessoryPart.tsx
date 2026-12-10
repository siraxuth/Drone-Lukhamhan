'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { ACCESSORY_MODEL } from '@/lib/drone-assets';
import { modulePulseAngle, type DroneModule } from './blueprint';
import { accessoryDims, accessoryScale, LED_PITCH, type AccessoryKind } from './accessories';

const DEFAULT_COLOR = '#64748b';
const up = new THREE.Vector3(0, 1, 0);
const side = new THREE.Vector3(1, 0, 0);

type Moving = { node: THREE.Object3D; home: THREE.Quaternion; axis: THREE.Vector3; angle: number };

/** One add-on drawn from its CAD model (assets/blender/build_accessories.py). */
export function AccessoryPart({ module, selected, xray, pulse }: {
  module: DroneModule;
  selected: boolean;
  xray: boolean;
  pulse?: number;
}) {
  const kind = module.kind as AccessoryKind;
  const { scene } = useGLTF(ACCESSORY_MODEL);
  const count = kind === 'led' ? Math.max(1, Math.min(60, Math.round(module.ledCount))) : 1;
  const loaded = kind === 'cargo' ? module.loaded : 0;
  const ball = module.itemRadiusM;
  const { root, materials, moving, dart } = useMemo(() => {
    const source = scene.getObjectByName(`acc-${kind}`);
    const root = new THREE.Group();
    if (!source) return { root, materials: [], moving: null, dart: null };
    for (let i = 0; i < count; i++) {
      const copy = source.clone(true);
      copy.position.set((i - (count - 1) / 2) * LED_PITCH, 0, 0);
      root.add(copy);
    }
    const first = root.children[0];
    if (kind === 'cargo') {
      // the two pockets come from the Blender file (mm, Blender axes: x, y, z, width, length, height)
      const pockets = (first.userData.pockets ?? []) as number[][];
      const d = ball * 2000;
      pockets.forEach(([x, y, z, , , h], p) => {
        const fit = Math.max(1, Math.floor(h / d));
        for (let i = 0; i < fit && p * fit + i < loaded; i++) {
          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(ball * 1000, 24, 16),
            new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.45, name: 'Ball' }),
          );
          sphere.userData.ball = true;
          sphere.position.set(x, z - h / 2 + d / 2 + i * d, -y);
          first.add(sphere);
        }
      });
    }
    const materials: THREE.MeshStandardMaterial[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const own = (m: THREE.Material) => {
        const copy = m.clone() as THREE.MeshStandardMaterial;
        copy.userData.base = copy.color.clone();
        copy.userData.opacity = copy.opacity;
        copy.userData.transparent = copy.transparent;
        materials.push(copy);
        return copy;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
    const hinge = first.getObjectByName(kind === 'cargo' ? 'acc-cargo-gate' : `acc-${kind}-horn`);
    const moving: Moving | null = hinge
      ? { node: hinge, home: hinge.quaternion.clone(), axis: kind === 'cargo' ? side : up, angle: 0 }
      : null;
    return { root, materials, moving, dart: first.getObjectByName('acc-shooter-dart') ?? null };
  }, [scene, kind, count, loaded, ball]);

  useEffect(() => () => {
    materials.forEach((m) => m.dispose());
    root.traverse((o) => { if (o.userData.ball) (o as THREE.Mesh).geometry.dispose(); });
  }, [materials, root]);
  useEffect(() => {
    const tint = module.color !== DEFAULT_COLOR;
    for (const m of materials) {
      const lamp = m.name === 'LED lens';
      if (lamp) {
        m.color.set(module.color);
        m.emissive.set(module.color);
        m.emissiveIntensity = 1.4;
      } else {
        m.color.copy(tint && m.name.startsWith('Print PLA') ? new THREE.Color(module.color) : m.userData.base);
        m.emissive.set(selected ? '#38bdf8' : '#000000');
        m.emissiveIntensity = selected ? 0.18 : 1;
      }
      m.transparent = xray || m.userData.transparent;
      m.opacity = xray ? 0.35 * m.userData.opacity : m.userData.opacity;
      m.depthWrite = !xray;
      m.needsUpdate = true;
    }
  }, [materials, module.color, selected, xray]);
  useEffect(() => {
    if (dart) dart.visible = kind !== 'shooter' || module.loaded > 0;
  }, [dart, kind, module.loaded]);

  useFrame((_, dt) => {
    if (!moving) return;
    const now = pulse ?? module.pulse;
    // servo and dart latch: horn angle from the pulse · ball gate: tilts away from its rest pulse
    const target = THREE.MathUtils.degToRad(
      kind === 'cargo'
        ? (modulePulseAngle(module, now) - modulePulseAngle(module, module.pulse)) * 0.45
        : modulePulseAngle(module, now) - 90,
    );
    moving.angle = THREE.MathUtils.damp(moving.angle, target, Math.max(1, module.speedDegSec / 60), dt);
    moving.node.quaternion.copy(moving.home).multiply(new THREE.Quaternion().setFromAxisAngle(moving.axis, moving.angle));
  });

  const centre = accessoryDims[kind].centre;
  return (
    <group scale={accessoryScale(module)}>
      <group position={[-centre[0], -centre[1], -centre[2]]}>
        <primitive object={root} />
      </group>
    </group>
  );
}

/** The kit's own 11-hole beam, stretched to reach a motor that is not on a stock arm. */
export function KitBeam({ from, to }: { from: [number, number]; to: [number, number] }) {
  const { scene } = useGLTF(ACCESSORY_MODEL);
  const beam = useMemo(() => {
    const source = scene.getObjectByName('Kit 11-hole beam');
    return source ? source.clone(true) : null;
  }, [scene]);
  if (!beam) return null;
  const dx = to[0] - from[0], dz = to[1] - from[1];
  const length = Math.hypot(dx, dz);
  return (
    <group position={[(from[0] + to[0]) / 2, 0.0102, (from[1] + to[1]) / 2]} rotation={[0, -Math.atan2(dz, dx), 0]}>
      {/* the beam alone, in mm like the rest of accessories.glb */}
      <group scale={[(0.001 * length) / accessoryDims.decoration.size[0], 0.001, 0.001]}>
        <primitive object={beam} />
      </group>
    </group>
  );
}
useGLTF.preload(ACCESSORY_MODEL);
