'use client';

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

export type RingRgb = readonly [number, number, number];

// CAD measurements in mm. The 88 mm board sits just inside the 90 mm shell.
const HALF_WIDTH = 44;
const FLAT_END = 23;
const TRACK_WIDTH = 8;
const BOARD_Y = -20;
const PIN_PITCH = 1.25;
const PINS = [-PIN_PITCH, 0, PIN_PITCH];
const WIRE_COLORS = ['#26272b', '#c12e38', '#d9a839'];

function outline(inset: number) {
  const half = HALF_WIDTH - inset;
  const end = FLAT_END - inset * (Math.SQRT2 - 1);
  return [
    new THREE.Vector2(-end, -half), new THREE.Vector2(end, -half),
    new THREE.Vector2(half, -end), new THREE.Vector2(half, end),
    new THREE.Vector2(end, half), new THREE.Vector2(-end, half),
    new THREE.Vector2(-half, end), new THREE.Vector2(-half, -end),
  ];
}

const track = outline(TRACK_WIDTH / 2);
const lenses = track.flatMap((start, edge) => {
  const end = track[(edge + 1) % track.length];
  const count = edge % 2 === 0 ? 4 : 1;
  return Array.from({ length: count }, (_, index) => start.clone().lerp(end, (index + 0.5) / count));
});

function lensHaloTexture() {
  const size = 24;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    pixels[(y * size + x) * 4 + 3] = 255 * Math.max(0, 1 - radius) ** 2.7;
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function Connector() {
  const harness = useMemo(() => PINS.map(offset => new THREE.CatmullRomCurve3([
    new THREE.Vector3(51, -14, 10 + offset),
    new THREE.Vector3(53.3, -15.5, 11 + offset),
    new THREE.Vector3(52.3, -21.5, 12 + offset),
    new THREE.Vector3(46.5, -24.2, 13 + offset),
    new THREE.Vector3(42, -23, 13 + offset),
  ])), []);
  return <group name="GH 1.25 mm · 3 positions">
    <mesh position={[45, -14, 10]}>
      <boxGeometry args={[3.2, 4.3, 6.8]} />
      <meshStandardMaterial color="#d6d3c9" roughness={0.5} />
    </mesh>
    <mesh position={[48.2, -14, 10]}>
      <boxGeometry args={[5.4, 3.5, 5.8]} />
      <meshStandardMaterial color="#efede4" roughness={0.42} />
    </mesh>
    <mesh position={[47.9, -11.9, 10]}>
      <boxGeometry args={[3, 1, 2.8]} />
      <meshStandardMaterial color="#f2f0e8" roughness={0.42} />
    </mesh>
    {harness.map((curve, index) => <group key={index}>
      <mesh position={[50.9, -14, 10 + PINS[index]]}>
        <boxGeometry args={[0.25, 0.95, 0.82]} />
        <meshStandardMaterial color="#343333" roughness={0.48} />
      </mesh>
      <mesh>
        <tubeGeometry args={[curve, 12, 0.39, 6, false]} />
        <meshStandardMaterial color={WIRE_COLORS[index]} roughness={0.68} />
      </mesh>
    </group>)}
  </group>;
}

export function DroneLedRing({ rgb, statusKey = null, low }: { rgb?: RingRgb; statusKey?: number | null; low: boolean }) {
  const board = useMemo(() => {
    const shape = new THREE.Shape(outline(0));
    const opening = new THREE.Path();
    outline(TRACK_WIDTH).reverse().forEach(({ x, y }, i) => i === 0 ? opening.moveTo(x, y) : opening.lineTo(x, y));
    opening.closePath();
    shape.holes.push(opening);
    return shape;
  }, []);
  const lensGlass = useRef<THREE.InstancedMesh>(null);
  const packages = useRef<THREE.InstancedMesh>(null);
  const emitters = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.InstancedMesh>(null);
  const haloTexture = useMemo(lensHaloTexture, []);
  useEffect(() => () => haloTexture.dispose(), [haloTexture]);
  const socketTarget = useMemo(() => {
    const target = new THREE.Object3D();
    target.position.y = -1;
    return target;
  }, []);
  const keyIndex = statusKey == null ? -1 : statusKey - 1;
  const statusLit = keyIndex >= 0 && keyIndex < lenses.length;
  const color = useMemo(() => rgb
    ? new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace)
    : new THREE.Color().setHSL((keyIndex * 137.508 % 360) / 360, 0.9, 0.54, THREE.SRGBColorSpace),
  [rgb, keyIndex]);
  const strength = rgb ? Math.max(color.r, color.g, color.b) : statusLit ? 1 : 0;
  const statusLens = rgb || !statusLit ? null : lenses[keyIndex];
  const darkEmitter = useMemo(() => new THREE.Color('#b6a788'), []);

  useLayoutEffect(() => {
    const glass = lensGlass.current;
    const bases = packages.current;
    const cores = emitters.current;
    const glow = halos.current;
    if (!glass || !bases || !cores || !glow) return;
    const matrix = new THREE.Matrix4();
    lenses.forEach(({ x, y: z }, index) => {
      bases.setMatrixAt(index, matrix.makeTranslation(x, -22.2, z));
      glass.setMatrixAt(index, matrix.makeTranslation(x, -22.8, z));
      cores.setMatrixAt(index, matrix.makeTranslation(x, -23.4, z));
      glow.setMatrixAt(index, matrix.makeRotationX(Math.PI / 2).setPosition(x, -25.25, z));
    });
    for (const part of [bases, glass, cores, glow]) {
      part.instanceMatrix.needsUpdate = true;
      part.computeBoundingSphere();
    }
  }, [low]);

  useLayoutEffect(() => {
    const cores = emitters.current;
    const glow = halos.current;
    if (!cores || !glow) return;
    const lit = color.clone().multiplyScalar(2.7);
    const off = new THREE.Color(0);
    lenses.forEach((_, index) => {
      const on = strength > 0 && (rgb !== undefined || index === keyIndex);
      cores.setColorAt(index, on ? lit : darkEmitter);
      glow.setColorAt(index, on ? lit : off);
    });
    if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
    if (glow.instanceColor) glow.instanceColor.needsUpdate = true;
  }, [color, darkEmitter, keyIndex, rgb, strength]);

  return <>
    <group scale={0.001} name="20 LED octagonal board">
      <mesh position-y={BOARD_Y} rotation-x={Math.PI / 2} castShadow receiveShadow>
        <extrudeGeometry args={[board, { depth: 2, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.18, bevelThickness: 0.18 }]} />
        <meshStandardMaterial color="#d9d9cf" roughness={0.49} metalness={0.12} />
      </mesh>
      <instancedMesh ref={packages} args={[undefined, undefined, lenses.length]} receiveShadow>
        <cylinderGeometry args={[2.65, 2.65, 0.62, 12]} />
        <meshStandardMaterial color="#e9e7de" roughness={0.37} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={emitters} args={[undefined, undefined, lenses.length]}>
        <sphereGeometry args={[1.32, 10, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={lensGlass} args={[undefined, undefined, lenses.length]} renderOrder={2}>
        <sphereGeometry args={[2.4, low ? 10 : 16, low ? 6 : 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshPhysicalMaterial color="#e4f3ff" transparent opacity={0.36} depthWrite={false}
          roughness={0.18} metalness={0.05} clearcoat={1} clearcoatRoughness={0.13} />
      </instancedMesh>
      <instancedMesh ref={halos} args={[undefined, undefined, lenses.length]} renderOrder={3} visible={strength > 0}>
        <planeGeometry args={[8.6, 8.6]} />
        <meshBasicMaterial map={haloTexture} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </instancedMesh>
      {[[-32, -28], [28, -32], [32, 28], [-28, 32]].map(([x, z]) => <mesh key={x} position={[x, -22.6, z]}>
        <cylinderGeometry args={[1.45, 1.45, 0.8, 12]} />
        <meshStandardMaterial color="#65696b" roughness={0.29} metalness={0.7} />
      </mesh>)}
      <Connector />
    </group>
    <group position={[(statusLens?.x ?? 0) * 0.001, -0.026, (statusLens?.y ?? 0) * 0.001]}>
      <primitive object={socketTarget} />
      <spotLight target={socketTarget} color={color} intensity={strength > 0 ? (rgb ? 1.45 : 0.42) : 0}
        angle={0.8} penumbra={0.95} decay={1.2} distance={3.4} />
      {!low && <pointLight color={color} intensity={strength > 0 ? (rgb ? 0.035 : 0.012) : 0} decay={2} distance={0.25} />}
    </group>
  </>;
}
