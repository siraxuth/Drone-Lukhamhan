'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { LANDING_DRONE_MODEL, DRACO_DECODER_PATH } from '@/lib/drone-assets';
import { paintForTheme } from '@/scene/paint';
import type { DroneModule } from './blueprint';
import { rcsaSlot } from './rcsa-parts';

const DEFAULT_COLOR = '#64748b';

/** ชิ้นส่วนจริงของโดรน (ไฟล์เดียวกับหน้าแรก) เฉพาะช่องของโมดูลนี้ */
export function RcsaPart({ module, fallback, selected, xray, explode, spin, slot, only }: {
  module: DroneModule;
  /** ช่องในไฟล์โมเดลที่จะวาด (ค่าเริ่มต้นคือ id ของโมดูล) ใช้กับชิ้นที่เพิ่มจากคลัง */
  slot?: string;
  /** วาดเฉพาะชิ้นที่ชื่อตรงกับแบบนี้ เช่น การ์ดใบพัด */
  only?: RegExp;
  /** โมดูลต้นแบบ: ใช้หาว่าผู้ใช้ย้ายหรือย่อขยายไปเท่าไร */
  fallback: DroneModule;
  selected: boolean;
  xray: boolean;
  explode: number;
  spin?: () => boolean;
}) {
  const { scene } = useGLTF(LANDING_DRONE_MODEL.high, DRACO_DECODER_PATH);
  const props = useRef<THREE.Object3D[]>([]);
  const { root, materials, parts } = useMemo(() => {
    const root = new THREE.Group();
    const parts: { node: THREE.Object3D; home: THREE.Vector3; offset: THREE.Vector3 }[] = [];
    const spinning: THREE.Object3D[] = [];
    for (const original of scene.children) {
      const mount = String(original.userData.mount ?? '');
      if (rcsaSlot(mount) !== (slot ?? module.id) || (only && !only.test(original.name))) continue;
      let node = original.clone(true);
      const arm = Number(mount.split('-')[1]) || 0;
      const x = arm === 1 || arm === 4 ? 1 : arm ? -1 : 0;
      const z = arm ? (arm <= 2 ? 1 : -1) : 0;
      // แยกชิ้นแบบเดียวกับหน้าแรก (หน่วยของไฟล์โมเดล)
      const offset = new THREE.Vector3(
        x * (/^Guard|^Cage/.test(original.name) ? 0.16 : 0),
        mount.startsWith('prop') ? 0.45 : /^MotorCap|^Motor_bell/.test(original.name) ? 0.26 : /^Leg/.test(original.name) ? -0.4 : mount === 'battery' || mount === 'plug' ? 0.35 : 0,
        z * (/^Guard|^Cage/.test(original.name) ? 0.16 : 0),
      );
      if (/^Prop_/.test(original.name)) {
        // ไฟล์บีบอัดย้ายจุดหมุนใบพัดไปกึ่งกลางกรอบ จึงหมุนรอบแกนด้วยกลุ่มครอบ
        const center = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
        const wrap = new THREE.Group();
        wrap.position.copy(center);
        node.position.sub(center);
        wrap.add(node);
        node = wrap;
        spinning.push(wrap);
      }
      parts.push({ node, home: node.position.clone(), offset });
      root.add(node);
    }
    paintForTheme(root, false);
    const materials: THREE.MeshStandardMaterial[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
        if (m instanceof THREE.MeshStandardMaterial) {
          m.userData.base = m.color.clone();
          materials.push(m);
        }
    });
    props.current = spinning;
    return { root, materials, parts };
  }, [scene, module.id, slot, only]);

  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  useEffect(() => {
    for (const m of materials) {
      m.color.copy(module.color === DEFAULT_COLOR ? m.userData.base : new THREE.Color(module.color));
      m.emissive.set(selected ? '#38bdf8' : '#000000');
      m.emissiveIntensity = selected ? 0.18 : 1;
      m.transparent = xray;
      m.opacity = xray ? 0.35 : 1;
      m.needsUpdate = true;
    }
  }, [materials, module.color, selected, xray]);
  useEffect(() => {
    for (const part of parts) part.node.position.copy(part.home).addScaledVector(part.offset, Math.min(1, explode));
  }, [parts, explode]);
  useFrame((_, dt) => {
    if (!spin?.()) return;
    props.current.forEach((prop) => { prop.rotation.y += dt * (module.spin === 'cw' ? -38 : 38); });
  });

  const ratio = module.size.map((n, i) => n / fallback.size[i]) as [number, number, number];
  return (
    <group scale={ratio}>
      <group position={[-fallback.position[0], -fallback.position[1], -fallback.position[2]]}>
        {/* ไฟล์โมเดล: หัว +Z หน่วยมม./160 · แอป: หัว -Z หน่วยเมตร */}
        <primitive object={root} rotation={[0, Math.PI, 0]} scale={0.16} />
      </group>
    </group>
  );
}
useGLTF.preload(LANDING_DRONE_MODEL.high, DRACO_DECODER_PATH);
