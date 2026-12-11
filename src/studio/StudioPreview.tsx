'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { Grid, Line, OrbitControls, useGLTF } from '@react-three/drei';
import { Suspense, useMemo, useRef } from 'react';
import type { Group, Object3D } from 'three';
import { DRONE_MODEL, DRACO_DECODER_PATH } from '@/lib/drone-assets';
import type { Frame } from '@/flight/engine';

const legHeight = 0.0702;
const radians = Math.PI / 180;

function Drone({ pose }: { pose: Frame }) {
  const { scene } = useGLTF(DRONE_MODEL.low, DRACO_DECODER_PATH);
  const model = useMemo(() => scene.clone(true), [scene]);
  const propellers = useMemo(() => [1, 2, 3, 4].flatMap(index => {
    const propeller = model.getObjectByName(`Prop_${index}`);
    return propeller ? [propeller] : [];
  }), [model]);
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    if (!group.current) return;
    group.current.position.set(pose.x / 100, pose.z / 100 + legHeight, -pose.y / 100);
    group.current.rotation.set((pose.pitch ?? 0) * radians, -pose.yaw * radians, (pose.roll ?? 0) * radians, 'YXZ');
    propellers.forEach((propeller: Object3D, index) => {
      propeller.rotation.y += delta * (pose.rpm ?? 0) * 80 * (index % 2 ? -1 : 1);
    });
  });
  return <group ref={group}><primitive object={model} scale={0.16} /></group>;
}

function Plan({ pose, frames }: { pose: Frame; frames: Frame[] }) {
  const limit = Math.max(250, ...frames.filter((_, index) => index % 10 === 0).map(frame => Math.max(Math.abs(frame.x), Math.abs(frame.y))), Math.abs(pose.x), Math.abs(pose.y));
  const pixel = (cm: number) => 110 + cm / limit * 95;
  const points = frames.filter((_, index) => index % 8 === 0).map(frame => `${pixel(frame.x)},${pixel(-frame.y)}`).join(' ');
  return (
    <svg viewBox="0 0 220 220" aria-label="เส้นทางบินมุมสูง" className="h-full w-full">
      {[25, 53, 81, 110, 139, 167, 195].map(p => <path key={p} d={`M${p} 25v170M25 ${p}h170`} stroke="var(--line)" fill="none" />)}
      <polyline points={points} stroke="var(--color-brand-blue)" fill="none" strokeWidth="2" />
      <circle cx="110" cy="110" r="4" fill="var(--muted-foreground)" />
      <path d="M0 -9L6 6L0 3L-6 6Z" transform={`translate(${pixel(pose.x)} ${pixel(-pose.y)}) rotate(${pose.yaw})`} fill="var(--foreground)" />
    </svg>
  );
}

export function StudioPreview({ pose, frames, mode }: { pose: Frame; frames: Frame[]; mode: '3d' | '2d' }) {
  const points = useMemo(() => frames.filter((_, index) => index % 5 === 0)
    .map(frame => [frame.x / 100, frame.z / 100 + legHeight, -frame.y / 100] as [number, number, number]), [frames]);
  if (mode === '2d') return <Plan pose={pose} frames={frames} />;
  return (
    <Canvas camera={{ position: [2.1, 1.65, 2.8], fov: 38, near: 0.03, far: 200 }} dpr={[1, 1.5]}
      fallback={<Plan pose={pose} frames={frames} />} aria-label="สนามทดสอบการบินสามมิติ">
      <ambientLight intensity={2.2} />
      <directionalLight position={[3, 6, 4]} intensity={2.5} />
      <Grid infiniteGrid cellSize={0.25} sectionSize={1} cellColor="#9299a0" sectionColor="#6c737b" fadeDistance={18} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]}>
        <ringGeometry args={[0.22, 0.24, 40]} /><meshBasicMaterial color="#78818b" />
      </mesh>
      {points.length > 1 && <Line points={points} color="#3283ca" lineWidth={2} />}
      <Suspense fallback={null}><Drone pose={pose} /></Suspense>
      <OrbitControls makeDefault target={[0, 0.5, 0]} minDistance={0.7} maxDistance={35} maxPolarAngle={Math.PI / 2} />
    </Canvas>
  );
}
